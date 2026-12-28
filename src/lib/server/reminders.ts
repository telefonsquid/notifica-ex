import { canSee } from '#lib/notes/access.ts';
import { topPosition } from '#lib/notes/note_position.ts';
import { isDue, movedOn } from '#lib/reminders/reminders.ts';
import { parseTimestamp } from '#lib/timestamps.ts';
import type { Note } from '#lib/schemas/notes.ts';
import type { Reminder } from '#lib/schemas/reminders.ts';
import type { User } from '#lib/schemas/users.ts';
import { deliver } from '#lib/server/delivery.ts';
import { countOpenOccurrences, forgetOccurrence, logOccurrence } from '#lib/server/occurrences.ts';
import { pushFor } from '#lib/server/push.ts';
import { deleteOne, run, updateOnePartial } from '#lib/server/queries.ts';
import { liftInStacks } from '#lib/server/stacks.ts';

// DISPATCH ====================================================================================================

// How long a push that reached nowhere gets retried, ntfy may just be restarting | after that the reminder moves on
const RETRY_WINDOW = 60 * 60 * 1000

// One run at a time, a slow one overlapping the next minute would push the same reminders twice
let running = false

async function getDueReminders(now: Date) {
    return run((pb) => {
        const filter = pb.filter('next != "" && next <= {:now}', { now })
        return pb.collection('reminders').getFullList<Pick<Reminder, 'id'>>({ filter, fields: 'id' })
    })
}

// As it stands right now, null once deleted
async function getReminderNow(id: string) {
    return run(async (pb) => {
        const found = await pb.collection('reminders').getList<Reminder>(1, 1, { filter: pb.filter('id = {:id}', { id }), expand: 'note,owner', skipTotal: true })
        return found.items[0] ?? null
    })
}

// The note leads its owner's manual order | a collaborator's reminder leaves the order alone, it is not theirs | answers what failed
async function liftInOrder(note: Note, owner: User) {
    if(owner.remindersStay || note.owner !== owner.id) return []

    // The highest is either the last one moved or the newest
    const others = await run((pb) => {
        const filter = pb.filter('owner = {:owner} && id != {:id}', { owner: owner.id, id: note.id })
        const first = (sort: string) => pb.collection('notes').getList<Note>(1, 1, { filter, sort, fields: 'id,position,created', skipTotal: true })
        return Promise.all([first('-position'), first('-created')])
    })
    if(!others.success) return [others.error]

    const position = topPosition(note, others.data.flatMap((page) => page.items), Date.now())
    if(position === null) return []
    const lifted = await updateOnePartial('notes', note.id, { position })
    return lifted.success ? [] : [lifted.error]
}

// Sends every reminder that is due and moves it on to its next time | runs every minute from the pocketbase cron
export async function dispatchDueReminders() {
    if(running) return { sent: 0, failed: ['The previous run is still going.'] }
    running = true
    try { return await dispatch(new Date()) }
    finally { running = false }
}

async function dispatch(at: Date) {

    // The cron sometimes fires a few ms before the full minute, so whatever falls due before the next run counts as due now
    const now = new Date(at.getTime() + 30_000)

    const due = await getDueReminders(now)
    if(!due.success) return { sent: 0, failed: [due.error] }

    let sent = 0
    const failed: string[] = []

    for(const { id } of due.data){

        // FRESH | the run may have waited minutes on slow pushes, this one may be deleted or moved by now
        const read = await getReminderNow(id)
        if(!read.success){
            failed.push(`${id}: ${read.error}`)
            continue
        }
        const reminder = read.data
        if(!reminder || !isDue(reminder, now)) continue

        const { note, owner } = reminder.expand as { note: Note, owner: User }      // Both relations are required and cascade, so they are always there
        const late = at.getTime() - (parseTimestamp(reminder.next)?.getTime() ?? 0)

        // GONE | its owner was taken off the shared note, nothing to push about any more
        if(!canSee(note, reminder.owner)){
            const removed = await deleteOne('reminders', reminder.id)
            if(!removed.success) failed.push(`${reminder.id}: ${removed.error}`)
            continue
        }

        // An inactive owner hears nothing and their history stays as it was
        if(owner.state !== 'inactive'){

            // LOG
            const logged = await logOccurrence(reminder)

            // A push without a log entry has no buttons and the history misses it | only an hour late is that better than silence
            if(!logged.success){
                failed.push(`${id}: ${logged.error}`)
                if(late < RETRY_WINDOW) continue
            }

            // TO THE TOP | in manual sorts and stacks
            failed.push(...[...await liftInOrder(note, owner), ...await liftInStacks(note.id)].map((error) => `${id}: ${error}`))

            // DELIVER | no way to reach the owner still moves on, so it does not pile up
            const results = await deliver(owner, pushFor(note, reminder.task, logged.data))
            const errors = results.filter((result) => !result.success)
            if(results.length > errors.length) sent++
            failed.push(...errors.map((result) => `${id}: ${result.error}`))

            // RETRY | only when it reached nowhere, stays due for the next run
            if(results.length && errors.length === results.length && late < RETRY_WINDOW){
                if(logged.success) await forgetOccurrence(logged.data.id)
                continue
            }
        }

        // MOVE ON | missed times while the server was down collapse into this one notification
        const latest = await getReminderNow(id)
        if(!latest.success){
            failed.push(`${id}: ${latest.error}`)
            continue
        }
        const next = movedOn(reminder, latest.data, now)
        if(next !== null){
            const moved = await updateOnePartial('reminders', id, { next })
            if(!moved.success) failed.push(`${id}: ${moved.error}`)
        }
        if(latest.data && reminder.task) await countOpenOccurrences(id)
    }

    return { sent, failed }
}
