// IMPORTS
import { INTERNAL_POCKETBASE_URL } from '$app/env/private'
import { readPreferences } from '#lib/preferences.ts'
import type { User } from '#lib/schemas/users.ts';
import { isOutage, outage } from '#lib/server/outage.ts'
import { sequence, type Handle, type HandleServerError } from '@sveltejs/kit/hooks'
import PocketBase, { getTokenPayload, isTokenExpired } from 'pocketbase'

// Seconds before its end a session token gets renewed, so anyone back within a week stays logged in
const REFRESH_BEFORE = 2 * 24 * 60 * 60

const authenticate = (async ({ event, resolve }) => {

    // RECREATE POCKETBASE OBJECT ON EVERY REQUEST
    event.locals.pb = new PocketBase(INTERNAL_POCKETBASE_URL) // holds no connection, only what is needed to make requests, so it is cheap

    // LOAD STORED DATA FROM COOKIE IF IT EXISTS
    event.locals.pb.authStore.loadFromCookie(event.request.headers.get('cookie') || '')

    // REMEMBER LOGIN STATE BEFORE REQUEST RESOLVE
    const wasAuthenticated = event.locals.pb.authStore.isValid

    // VERIFY THE COOKIE WITH POCKETBASE, ITS CONTENT IS CLIENT CONTROLLED AND UNSIGNED
    // A token close to its end gets swapped for a fresh one, so active users stay logged in
    if(wasAuthenticated){
        const { authStore } = event.locals.pb
        try {
            const record = isTokenExpired(authStore.token, REFRESH_BEFORE)
                ? (await event.locals.pb.collection('users').authRefresh()).record
                : await event.locals.pb.collection('users').getOne(getTokenPayload(authStore.token).id)
            if(record.state === 'inactive') throw new Error('Deactivated') // deactivation must end running sessions too
            authStore.save(authStore.token, record)
        } catch(err) {
            if(!isOutage(err)) authStore.clear()

            // AN OUTAGE KEEPS THE SESSION | pages show it, everything else answers 503
            else if(event.isRemoteRequest || event.url.pathname.startsWith('/api/')) outage()
            else event.locals.serverDown = true
        }
    }

    // GRAB USER FROM COOKIE AND MAKE IT AVAILABLE AS POJO
    if(event.locals.pb.authStore.isValid && !event.locals.serverDown){
        const user: User = structuredClone(event.locals.pb.authStore.record) as User // structured clone strips the record class down to plain data
        event.locals.user = user
    } else {
        event.locals.user = undefined
    }

    // WAIT UNTIL REQUEST IS RESOLVED
    const response = await resolve(event)

    // SET COOKIE BECAUSE SOMETHING MIGHT HAVE CHANGED WHEN RESOLVING THE REQUEST (I.E. LOGIN) OR SKIP IT FOR VISITORS WHO NEVER HAD A SESSION
    if(wasAuthenticated || event.locals.pb.authStore.isValid){
        response.headers.append('set-cookie', event.locals.pb.authStore.exportToCookie({ secure: true }))
    }

    // RETURN RESPONSE
    return response

}) satisfies Handle

const applyPreferences = (async ({ event, resolve }) => {

    event.locals.preferences = readPreferences((name) => event.cookies.get(name))

    // RENDER THEM INTO THE HTML | set before first paint so the page never flashes the wrong look
    return resolve(event, {
        transformPageChunk: ({ html }) => Object.entries(event.locals.preferences).reduce((page, [name, value]) => page.replace(`%${name}%`, value), html)
    })

}) satisfies Handle

const keepPagesFresh = (async ({ event, resolve }) => {
    const response = await resolve(event)

    // NEVER STORE A PAGE | a restarted browser brings tabs back from its cache, with the notes and reminders of back then
    if(response.headers.get('content-type')?.startsWith('text/html')) response.headers.set('cache-control', 'private, no-store')

    return response

}) satisfies Handle

export const handle = sequence(authenticate, applyPreferences, keepPagesFresh)



// ERROR HANDLING ====================================================================================================
export const handleError: HandleServerError = ({ kind, error, issues }) => {

    // UNEXPECTED ERRORS | a custom hook replaces the default logging
    if(kind === 'unknown'){ console.error(error) }

    // ONLY VALIDATION ERRORS GET A CUSTOM MESSAGE | spells out remote function schema mismatches for debugging
    if(kind !== 'validation'){ return }

    // LOG THE RAW ISSUES => THE CALL AND THE REJECTED VALUES ARE ALREADY REPORTED IN #lib/server/remote_function_error_trace
    console.dir(issues, { depth: null });

    const lines = issues.map((issue) => issue.message || (issue.path?.length ? `${issue.path}: validation failed` : 'Unknown'))

    return {
        message: ['ERROR:', ...lines].join('\n– ')
    };
};
