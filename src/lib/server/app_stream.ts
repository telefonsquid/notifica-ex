import type { Push } from '#lib/server/push.ts';
import type { User } from '#lib/schemas/users.ts';

// Who listens right now, the Android app keeps one connection per phone | lives in this process, the app runs as a single one
const listeners = new Map<string, Set<Listener>>()

// Below what phones and proxies tolerate as silence, a dead connection shows on the app's read timeout
export const HEARTBEAT = 55_000

// How far back a phone still hears of times it missed or that got settled | at least as long as it keeps missed ones, MISSED_KEEP in ReminderDelivery.kt
export const LOOK_BACK = 12 * 60 * 60 * 1000

// A notification, where a new connection starts, or slots settled elsewhere whose notifications go
export type Cursor = { cursor: string }
export type Dismissal = { dismiss: string[] }
type Line = Push | Cursor | Dismissal
type Listener = { send: (line: Line) => void, end: () => void }

function listen(user: string, listener: Listener) {
    const own = listeners.get(user) ?? new Set()
    listeners.set(user, own)
    own.add(listener)

    return () => {
        own.delete(listener)
        if(!own.size) listeners.delete(user)
    }
}

// Hangs up on every phone of the user | a phone with an old key then hears 401 when it tries again
export function endStreams(user: string) {
    for(const listener of listeners.get(user) ?? []) listener.end()
}

// How many phones got it | one that is away now catches up from the history once it reconnects
export function broadcast(user: string, line: Line) {
    const own = listeners.get(user)
    if(!own) return 0
    let reached = 0
    for(const listener of own){
        try {
            listener.send(line)
            reached++
        } catch {
            own.delete(listener) // Closed in the same moment, one dead phone must not stop the rest
        }
    }
    return reached
}

// Clears what was checked off elsewhere | a phone that is away clears it on its next schedule sync
export function dismiss(user: string, slots: string[]) {
    return slots.length ? broadcast(user, { dismiss: slots }) : 0
}

// One line of json per notification, held open for as long as the phone stays connected | nothing in here may throw, a timer that throws ends the whole server
export function streamFor(user: string, cursor: string, catchUp: () => Promise<Push[]>) {
    const encoder = new TextEncoder()
    let stop = () => {}

    return new ReadableStream<Uint8Array>({
        async start(controller) {
            const send = (line: Line) => controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`))
            const finish = () => {
                stop()
                try { controller.close() } catch { /* Closed by the other side in the same moment */ }
            }

            const timer = setInterval(() => {
                try { controller.enqueue(encoder.encode('\n')) } catch { stop() }
            }, HEARTBEAT)

            // Live pushes first, so none falls between the catch up and listening | the app drops doubles
            const leave = listen(user, { send, end: finish })
            stop = () => {
                clearInterval(timer)
                leave()
            }

            // A database gone mid request or a hang up during the catch up ends the stream, the phone tries again
            try {
                send({ cursor })
                for(const push of await catchUp()) send(push)
            } catch {
                finish()
            }
        },
        cancel() {
            stop()
        },
    })
}

// Stays valid until the account is deactivated or its password changes
export function streamSubject(user: Pick<User, 'id' | 'streamEpoch'>) {
    return `app-stream:${user.id}:${user.streamEpoch ?? 0}`
}
