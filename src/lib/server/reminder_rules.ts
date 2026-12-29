import { firstOccurrence, normalizeRule } from '#lib/reminders/reminders.ts';
import type { Reminder, ReminderRule } from '#lib/schemas/reminders.ts';
import { requireNote } from '#lib/server/note_access.ts';
import { deleteOne, getAllOwned, getOwned, insertOnePartial, updateOnePartial } from '#lib/server/queries.ts';
import { unwrap } from '#lib/server/result.ts';
import { error } from '@sveltejs/kit';

// What a reminder stores for the rule someone picked
export function ruleFields(sent: ReminderRule) {
    const rule = normalizeRule(sent)
    if(rule.repeat === 'weekdays' && !rule.weekdays.length) error(400, 'Pick at least one day.')
    if(rule.until && new Date(rule.until) < new Date(rule.at)) error(400, 'The end lies before the start.')

    // A time already passed is kept as finished
    const next = firstOccurrence(rule, new Date())

    return { ...rule, until: rule.until && new Date(rule.until).toISOString(), at: new Date(rule.at).toISOString(), next: next?.toISOString() ?? '' }
}



// ONE PERSON'S REMINDERS =====================================================================================
export async function requireReminder(id: string, owner: string): Promise<Reminder> {
    return unwrap(await getOwned('reminders', id, owner), 'Reminder not found.')
}

export async function remindersOf(owner: string) {
    return unwrap(await getAllOwned('reminders', owner, { sort: 'next' }), 'Could not load reminders.')
}

// A note holds as many as wanted
export async function storeReminder(owner: string, note: string, rule: ReminderRule) {
    await requireNote(note, owner)
    return unwrap(await insertOnePartial('reminders', { ...ruleFields(rule), note, owner }), 'Could not save the reminder.')
}

// A changed rule starts over, the history stays
export async function changeReminder(owner: string, id: string, rule: ReminderRule) {
    await requireReminder(id, owner)
    return unwrap(await updateOnePartial('reminders', id, ruleFields(rule)), 'Could not save the reminder.')
}

export async function deleteReminder(owner: string, id: string) {
    await requireReminder(id, owner)
    unwrap(await deleteOne('reminders', id), 'Could not remove the reminder.')
}
