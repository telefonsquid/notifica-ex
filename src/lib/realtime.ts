import { refreshAll } from '$app/navigation';
import { pb } from '#lib/pocketbase.ts';
import { busy } from '#lib/singletons/busy.svelte.ts';
import type { Collection } from '#lib/schemas/collections.ts';
import type { RecordModel, RecordSubscription } from 'pocketbase';

/*
    Live updates straight from PocketBase, so no page ever needs a reload.
    The browser subscribes with the token of the server session, so PocketBase filters
    every event through the same list and view rules as a normal request.
*/



// CONNECTION ====================================================================================================
const LOOK_EVERY = 10_000
const ASLEEP_AFTER = 60_000

let missedEvents = false

// CONNECT | call with the token from the root layout data, returns the disconnect
export function connectRealtime(token: string): () => void {
    pb.authStore.save(token, null)

    // RELOAD DATA AFTER A RECONNECT | events sent while offline are lost
    const resync = pb.realtime.subscribe('PB_CONNECT', () => {
        if(missedEvents) refreshAll()
        missedEvents = true // Any later connect follows a gap
    })

    // FIRST CONNECT FAILED | a tab restored before the network is up
    let stopped = false
    resync.catch(() => { if(!stopped) reconnect() })

    const stopWatching = watchSleep()

    return () => {
        stopped = true
        stopWatching()
        resync.then((unsubscribe) => unsubscribe()).catch(() => {})
        disconnectRealtime()
    }
}

// DISCONNECT | also on logout, so the next user on this device starts clean
export function disconnectRealtime(){
    pb.realtime.unsubscribe().catch(() => {})
    pb.authStore.clear()
    missedEvents = false
}

// RENEW TOKEN | the session got a new one, PocketBase sends nothing to a connection made with an expired one
export function renewToken(token: string){
    if(token === pb.authStore.token) return

    pb.authStore.save(token, null)
    reconnect()
}

// RECONNECT | PB_CONNECT reloads the data once it is through
function reconnect(){
    missedEvents = true
    pb.realtime['reconnectAttempts'] = 1 // At zero the SDK gives up after one failed try
    pb.realtime['initConnect']()
}

// WATCH SLEEP | a connection cut while the tab or the device slept still looks open, so a fresh one replaces it
function watchSleep(): () => void {
    let lastSeen = Date.now()

    const look = () => {
        if(document.hidden) return

        const away = Date.now() - lastSeen
        lastSeen = Date.now()
        if(away > ASLEEP_AFTER) reconnect()
    }

    const restored = (event: PageTransitionEvent) => { if(event.persisted) reconnect() }

    // A device sleeping with the tab in view only shows as a gap between two looks
    const timer = setInterval(look, LOOK_EVERY)
    document.addEventListener('visibilitychange', look)
    window.addEventListener('pageshow', restored)
    window.addEventListener('online', reconnect)

    return () => {
        clearInterval(timer)
        document.removeEventListener('visibilitychange', look)
        window.removeEventListener('pageshow', restored)
        window.removeEventListener('online', reconnect)
    }
}



// SUBSCRIPTIONS ====================================================================================================
// ON RECORD CHANGE | topic is a record id or '*' for the whole collection, returns the unsubscribe for $effect cleanups
export function onRecordChange<T extends RecordModel = RecordModel>(
    collection: Collection,
    callback: (event: RecordSubscription<T>) => void,
    topic: string = '*'
): () => void {
    let unsubscribe: (() => Promise<void>) | undefined
    let cancelled = false

    // Subscribing is async, the cleanup may run before it finished
    // After a failed first connect the SDK keeps the subscription but hands out no unsubscribe
    pb.collection(collection).subscribe<T>(topic, (event) => { if(!cancelled) callback(event) })
        .then((fn) => {
            if(cancelled) fn().catch(() => {})
            else unsubscribe = fn
        })
        .catch((err) => console.error(`Realtime subscription to ${collection}/${topic} failed`, err))

    return () => {
        cancelled = true
        unsubscribe?.().catch(() => {})
    }
}

// ON COLLECTION CHANGE | a burst of events, like a reorder touching every record, turns into one call
// Known says the page already shows an event, like the echo of its own save | the call gets only the others, a burst of only those calls nothing
export function onCollectionChange<T extends RecordModel = RecordModel>(
    collection: Collection,
    callback: (events: RecordSubscription<T>[]) => void,
    known?: (event: RecordSubscription<T>) => boolean
): () => void {
    const WAIT = 60
    let timer: ReturnType<typeof setTimeout> | undefined
    let burst: RecordSubscription<T>[] = []

    const settle = () => {
        if(busy.actions){ timer = setTimeout(settle, WAIT); return } // A save on its way brings the fresh data along

        const events = known ? burst.filter((event) => !known(event)) : burst
        burst = []
        if(events.length) callback(events)
    }

    const stop = onRecordChange<T>(collection, (event) => {
        burst.push(event)
        clearTimeout(timer)
        timer = setTimeout(settle, WAIT)
    })

    return () => {
        clearTimeout(timer)
        stop()
    }
}
