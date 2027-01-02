import { DEFAULT_LIMITS, effectiveLimits, longestText, sealedLength } from '#lib/limits.ts';
import type { Note } from '#lib/schemas/notes.ts';
import type { FileLimits, User } from '#lib/schemas/users.ts';
import { findOne, insertOnePartial, updateOnePartial } from '#lib/server/queries.ts';
import { orNull, unwrap } from '#lib/server/result.ts';
import { error } from '@sveltejs/kit';

// One process, so what was read or saved here stays true | every page load asks for it
let known: FileLimits | null = null

// What counts for everyone without a limit of their own
export async function serverLimits() {
    if(known) return known

    const found = orNull(await findOne('app_settings', 'id != ""'), 'Could not read the limits.')
    if(!found) return DEFAULT_LIMITS // Nothing saved so far

    known = { ...DEFAULT_LIMITS, ...found.limits }
    return known
}

export async function limitsFor(user: Pick<User, 'limits'>) {
    return effectiveLimits(await serverLimits(), user.limits)
}

// The writer's limit counts, a guest writes on the owner's
export async function checkText(writer: Pick<User, 'limits'>, body: string | undefined, stored?: Pick<Note, 'body' | 'sealed'>) {
    if(body === undefined) return
    const most = longestText(await limitsFor(writer), stored && Math.max(stored.body.length, stored.sealed.length))     // Unlocking must never fail on text the note already held
    if(body.length > most) error(400, `Text must not be longer than ${most} characters.`)
}

// Only the browser can count the characters of a locked text, the server caps what they take up
export async function checkSealed(writer: Pick<User, 'limits'>, sealed: string | undefined, stored: Pick<Note, 'body' | 'sealed'>) {
    if(sealed === undefined) return
    const most = sealedLength(longestText(await limitsFor(writer), stored.body.length))
    if(sealed.length > Math.max(most, stored.sealed.length)) error(400, 'The locked text is too long.')
}

export async function saveServerLimits(limits: FileLimits) {
    const found = orNull(await findOne('app_settings', 'id != ""'), 'Could not save the limits.')
    const saved = found
        ? await updateOnePartial('app_settings', found.id, { limits })
        : await insertOnePartial('app_settings', { limits })
    unwrap(saved, 'Could not save the limits.')

    known = limits
    return limits
}
