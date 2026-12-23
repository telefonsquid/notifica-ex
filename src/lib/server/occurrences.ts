import { describeRule, occurrenceAfter } from '#lib/reminders/reminders.ts';
import { parseTimestamp, pbTime } from '#lib/timestamps.ts';
import { LIMITS } from '#lib/schema_limits.ts';
import type { Occurrence, Reminder } from '#lib/schemas/reminders.ts';
import { dismiss } from '#lib/server/app_stream.ts';
import { slotOf } from '#lib/server/push.ts';
import { deleteOne, findOne, getOne, getOwned, insertOnePartial, run, updateOnePartial } from '#lib/server/queries.ts';
import { requireReminder } from '#lib/server/reminder_rules.ts';
import { orNull, unwrap } from '#lib/server/result.ts';
import { error } from '@sveltejs/kit';
import type PocketBase from 'pocketbase';
import type { ListResult } from 'pocketbase';

// The log of every time a reminder went off | the open count on a reminder follows it, so changes to the log go through here

// Times still waiting for their Done button
const OPEN = 'task = true && done = ""'

// READING ====================================================================================================

// What a device missed while it had no connection, newest first
export async function getOccurrencesSince(owner: string, after: string, limit: number) {
    return run((pb) => {
        const filter = pb.filter('owner = {:owner} && created > {:after} && done = ""', { owner, after })   // What got checked off meanwhile stays quiet
        return pb.collection('occurrences').getList(1, limit, { filter, sort: '-created', expand: 'note', skipTotal: true }) as Promise<ListResult<Occurrence>>
    })
}

// Times checked off or snoozed since then, a phone clears their notifications on its next sync
export async function getSettledSince(owner: string, after: Date, limit: number) {
    return run((pb) => {
        const filter = pb.filter('owner = {:owner} && reminder != "" && done >= {:after}', { owner, after: pbTime(after) })
        return pb.collection('occurrences').getList(1, limit, { filter, sort: '-done', fields: 'reminder,at', skipTotal: true }) as Promise<ListResult<Pick<Occurrence, 'reminder' | 'at'>>>
    })
}

// The newest times on a note and how many are still open in total
export async function historyOf(note: string, owner: string, limit: number) {
    const [page, open] = await Promise.all([getOccurrences(note, owner, limit), getOpenOccurrences(note, owner)])
    const { items, totalItems } = unwrap(page, 'Could not load the history.')
    return { items, total: totalItems, open: unwrap(open, 'Could not load the history.').length }
}

// Newest first, one page at a time since a minute reminder logs a lot
async function getOccurrences(note: string, owner: string, perPage: number) {
    return run((pb) => {
        const filter = pb.filter('note = {:note} && owner = {:owner}', { note, owner })
        return pb.collection('occurrences').getList(1, perPage, { filter, sort: '-at,-created' }) as Promise<ListResult<Occurrence>>
    })
}

// Times on a note still waiting for their Done button, oldest first
export async function getOpenOccurrences(note: string, owner: string) {
    return run((pb) => {
        const filter = pb.filter(`note = {:note} && owner = {:owner} && ${OPEN}`, { note, owner })
        return pb.collection('occurrences').getFullList({ filter, sort: 'at', fields: 'id,reminder,done' }) as Promise<Checkable[]>
    })
}

// The one logged for a phone's alarm | null until the dispatch run reached that time
export async function getOccurrenceAt(reminder: string, at: Date) {
    return orNull(await findOne('occurrences', 'reminder = {:reminder} && at = {:at}', undefined, { reminder, at: pbTime(at) }), 'Occurrence not found.')
}

async function getNewestOpenOccurrence(reminder: string) {
    return findOne('occurrences', `reminder = {:reminder} && ${OPEN}`, { sort: '-at' }, { reminder })
}



// LOGGING ====================================================================================================

// Whatever happens to the reminder later, its history keeps this time
export async function logOccurrence(reminder: Reminder) {
    return insertOnePartial('occurrences', {
        owner: reminder.owner,
        note: reminder.note,
        reminder: reminder.id,
        at: reminder.next,
        rule: describeRule(reminder).slice(0, LIMITS.OCCURRENCE_RULE),
        timezone: reminder.timezone,
        task: reminder.task,
    })
}

// A push that reached nowhere gets retried, the history must hold it once
export async function forgetOccurrence(id: string) {
    return deleteOne('occurrences', id)
}



// CHECKING OFF ===============================================================================================
type Checkable = Pick<Occurrence, 'id' | 'reminder' | 'done'>

// Those already in that state stay as they are, so a second press keeps the first time
export async function setDone(occurrences: Checkable[], done: boolean, comment?: string) {
    const changing = occurrences.filter((occurrence) => !!occurrence.done !== done)
    const changes = { done: done ? new Date().toISOString() : '', ...(comment ? { comment } : {}) }

    return run(async (pb) => {
        const updated: Occurrence[] = []
        for(const { id } of changing) updated.push(await pb.collection('occurrences').update(id, changes))

        // Recount each reminder once
        for(const reminder of new Set(changing.map((occurrence) => occurrence.reminder).filter(Boolean))) await recount(pb, reminder)

        // Phones listening live drop the notification right away
        if(done) for(const owner of new Set(updated.map((occurrence) => occurrence.owner))) {
            dismiss(owner, slotsOf(updated.filter((occurrence) => occurrence.owner === owner)))
        }
        return updated
    })
}

// Ticks off the newest time of a reminder still open
export async function checkOffNewest(owner: string, reminder: string) {
    await requireReminder(reminder, owner)
    const occurrence = unwrap(await getNewestOpenOccurrence(reminder), 'Nothing left to check off.')
    const [done] = unwrap(await setDone([occurrence], true), 'Could not check off the reminder.')
    return done ?? occurrence
}

// Done and undo for any time in the history
export async function setOneDone(owner: string, id: string, done: boolean, comment?: string) {
    const occurrence = unwrap(await getOwned('occurrences', id, owner), 'Occurrence not found.')
    if(!occurrence.task) error(400, 'This reminder had no Done button.')

    const [updated] = unwrap(await setDone([occurrence], done, comment), 'Could not update the reminder.')
    return updated ?? occurrence
}

// The slots phones know these times by
export function slotsOf(occurrences: Pick<Occurrence, 'reminder' | 'at'>[]) {
    return occurrences.flatMap(({ reminder, at }) => {
        const time = parseTimestamp(at)
        return reminder && time ? [slotOf(reminder, time)] : []
    })
}

export async function countOpenOccurrences(reminder: string) {
    return run((pb) => recount(pb, reminder))
}

// Keeps the count and the oldest open time on the reminder in step with its log, the card and filters read them from there
async function recount(pb: PocketBase, reminder: string) {
    const filter = pb.filter(`reminder = {:reminder} && ${OPEN}`, { reminder })
    const page = await pb.collection('occurrences').getList(1, 1, { filter, sort: 'at', fields: 'at' })
    return await pb.collection('reminders').update(reminder, { open: page.totalItems, openSince: page.items[0]?.at ?? '' }) as Reminder
}



// COMPLETING EARLY ===========================================================================================

// Too close to the dispatch run, which would log it a second time
const EARLY_MARGIN = 60_000

// Logs the coming time as done before it goes off, the rule moves on without a push | false once it is too late for that
export async function completeEarly(reminder: Reminder) {
    const at = parseTimestamp(reminder.next)
    if(!at || at.getTime() - Date.now() < EARLY_MARGIN) return false

    // Moving on first keeps a dispatch run in between from sending it
    const next = occurrenceAfter(reminder, at)?.toISOString() ?? ''
    unwrap(await updateOnePartial('reminders', reminder.id, { next }), 'Could not complete the reminder.')

    const logged = unwrap(await logOccurrence(reminder), 'Could not complete the reminder.')
    unwrap(await setDone([logged], true, 'Completed early'), 'Could not complete the reminder.')
    return true
}



// SNOOZING ===================================================================================================

// Regular times before the new one are skipped, the rule resumes after it | false once the reminder is gone
export async function snooze(occurrence: Occurrence, next: (reminder: Reminder) => Date) {
    const reminder = occurrence.reminder ? orNull(await getOne('reminders', occurrence.reminder), 'Could not snooze the reminder.') : null
    if(!reminder) return false

    unwrap(await updateOnePartial('reminders', reminder.id, { next: next(reminder).toISOString() }), 'Could not snooze the reminder.')

    // A task fires a new occurrence later, this one must not stay open beside it
    if(occurrence.task) unwrap(await setDone([occurrence], true, 'Snoozed'), 'Could not snooze the reminder.')
    return true
}
