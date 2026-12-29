import { canEdit, canSee } from '#lib/notes/access.ts';
import type { FetchOptions } from '#lib/schemas/base.ts';
import type { Note, NoteContent } from '#lib/schemas/notes.ts';
import { deleteOne, getAllOwned, getOwned, run } from '#lib/server/queries.ts';
import { unwrap, type Result } from '#lib/server/result.ts';
import { dropFromStacks, pruneStacks } from '#lib/server/stacks.ts';
import { error } from '@sveltejs/kit';
import type PocketBase from 'pocketbase';

// Who may see and change which note | every note read on behalf of a person goes through here

// READING ====================================================================================================

// canSee() as a filter, the notes listRule and viewRule in pb_schema.json say the same for a signed in request
const ACCESS = '(owner = {:user} || shared.id ?= {:user} || (linkMode != "" && linked.id ?= {:user}))'

export async function getAllNotesFor(user: string, options?: Omit<FetchOptions, 'filter'>) {
    return run((pb) => {
        const filter = pb.filter(ACCESS, { user })
        return pb.collection('notes').getFullList({ ...options, filter }) as Promise<Note[]>
    })
}

export async function notesOf(user: string) {
    return unwrap(await getAllNotesFor(user, { sort: '-pinned,-updated' }), 'Could not load notes.')
}

export async function getNoteFor(id: string, user: string) {
    return run((pb) => {
        const filter = pb.filter(`id = {:id} && ${ACCESS}`, { id, user })
        return pb.collection('notes').getFirstListItem(filter) as Promise<Note>
    })
}

export async function requireNote(id: string, user: string) {
    return unwrap(await getNoteFor(id, user), 'Note not found.')
}

export async function requireEditableNote(id: string, user: string) {
    const note = await requireNote(id, user)
    if(!canEdit(note, user)) error(403, 'This note is read only for you.')
    return note
}

export async function requireOwnNote(id: string, user: string) {
    return unwrap(await getOwned('notes', id, user), 'Note not found.')
}



// CHANGING ===================================================================================================

// Pin, archive and labels stay the owner's, the others edit only what the note says
export function collaboratorChanges({ title, body, color, colorDefault }: Partial<NoteContent>): Partial<NoteContent> {
    return { title, body, color, colorDefault }
}

// Drops label ids of other users, a note may only point at its owner's labels
export async function ownLabels(owner: string, ids: string[]): Promise<string[]> {
    if(!ids.length) return []
    const own = new Set(unwrap(await getAllOwned('labels', owner), 'Could not load labels.').map((label) => label.id))
    return [...new Set(ids)].filter((id) => own.has(id))
}

// Takes the note as it is stored now | someone taken off one list may still see it through the other, their history stays theirs either way
export async function dropLostReminders(note: Note, people: string[]) {
    const gone = people.filter((person) => !canSee(note, person))
    unwrap(await run((pb) => dropReminders(pb, note.id, gone)), 'Could not remove their reminders.')
}

async function dropReminders(pb: PocketBase, note: string, owners: string[]) {
    if(!owners.length) return true
    const people = owners.map((owner, index) => pb.filter(`owner = {:owner${index}}`, { [`owner${index}`]: owner })).join(' || ')
    const found = await pb.collection('reminders').getFullList({ filter: `${pb.filter('note = {:note}', { note })} && (${people})`, fields: 'id' })
    for(const reminder of found){ await pb.collection('reminders').delete(reminder.id) }
    return true
}

async function leave(id: string, user: string) {
    return run(async (pb) => {
        await pb.collection('notes').update(id, { 'shared-': [user], 'linked-': [user] })
        return await dropReminders(pb, id, [user])
    })
}

// Answers the ones gone for the user afterwards
export async function removeAllFor(ids: string[], user: string): Promise<string[]> {

    const gone: string[] = []
    for(const id of ids){
        const result = await removeFor(id, user)
        if(result.success || result.status === 404) gone.push(id)
    }

    await pruneStacks().catch(() => {})     // A failure only leaves stacks the browser skips anyway
    return gone
}

// A note shared with the user is only left
async function removeFor(id: string, user: string): Promise<Result<unknown>> {

    const note = await getNoteFor(id, user)
    if(!note.success) return note
    if(note.data.owner === user) return await deleteOne('notes', id)

    const left = await leave(id, user)
    if(left.success) await dropFromStacks(user, id).catch(() => {})
    return left
}
