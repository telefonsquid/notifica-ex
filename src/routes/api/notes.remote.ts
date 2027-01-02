import z from 'zod';
import { LIMITS } from '#lib/schema_limits.ts';
import { idSchema } from '#lib/schemas/base.ts';
import { keyOf } from '#lib/notes/note_crypto.ts';
import { fileFieldSchema, fileNameSchema, noteContentSchema, notePositionSchema, removalSchema, sealedSchema } from '#lib/schemas/notes.ts';
import { error } from '@sveltejs/kit';
import { collaboratorChanges, dropLostReminders, notesOf, ownLabels, removeAllFor, requireEditableNote, requireOwnNote } from '#lib/server/note_access.ts';
import { peopleFor } from '#lib/server/contacts.ts';
import { checkSealed, checkText } from '#lib/server/limits.ts';
import { duplicateFor } from '#lib/server/note_duplicate.ts';
import { removeNoteFile } from '#lib/server/note_files.ts';
import { insertOnePartial, updateOnePartial } from '#lib/server/queries.ts';
import { unwrap } from '#lib/server/result.ts';
import { command, query } from '#lib/server/remote_function_error_trace.ts';
import { signedIn } from '#lib/server/signed_in.ts';
import { getReminders } from '#api/reminders.remote.ts';
import { getStacks } from '#api/stacks.remote.ts';

// NOTES ============================================================
// Commands on one note answer with that note, #lib/notes/note_list.ts puts it into the list | the whole list would weigh hundreds of KB per save
export const getNotes = query(async () => {

    const me = signedIn()
    return await notesOf(me.id)

});

export const createNote = command(noteContentSchema, async (content) => {

    const me = signedIn()

    await checkText(me, content.body)
    const labels = await ownLabels(me.id, content.labels)
    return unwrap(await insertOnePartial('notes', { ...content, labels, owner: me.id }), 'Could not save the note.')

});

export const duplicateNote = command(idSchema, async (id) => {

    const me = signedIn()
    const copy = await duplicateFor(me.id, id)
    await getStacks().refresh()
    return copy

});

// A locked note takes its text sealed only, locking and unlocking go through the commands below
export const updateNote = command(noteContentSchema.partial().extend({ id: idSchema, sealed: sealedSchema.optional() }), async ({ id, ...changes }) => {

    const me = signedIn()
    const stored = await requireEditableNote(id, me.id) // Deleted or unshared meanwhile, the 404 tells the open note's writer

    if(stored.sealed && changes.body !== undefined) error(409, 'This note is locked, reload the page to edit it.')
    if(changes.sealed !== undefined && (!stored.sealed || stored.owner !== me.id)) error(400, 'This note is not locked.')
    await checkText(me, changes.body, stored)
    await checkSealed(me, changes.sealed, stored)

    const update = stored.owner !== me.id ? collaboratorChanges(changes) : { ...changes, ...(changes.labels ? { labels: await ownLabels(me.id, changes.labels) } : {}) }
    return unwrap(await updateOnePartial('notes', id, update), 'Could not save the note.')

});

// LOCKING | locked notes stay private and hold no files, the browser alone can read them
export const lockNote = command(z.object({ id: idSchema, sealed: sealedSchema }), async ({ id, sealed }) => {

    const me = signedIn()
    const stored = await requireOwnNote(id, me.id)

    if(stored.sealed) error(409, 'This note is locked already.')
    if(stored.shared.length || stored.linkMode) error(400, 'Shared notes cannot be locked, stop sharing it first.')
    if(stored.images.length || stored.attachments.length) error(400, 'Notes with files cannot be locked, remove the files first.')
    if(!me.noteLock || keyOf(sealed) !== me.noteLock.id) error(409, 'Locked notes changed meanwhile, reload the page and try again.')
    await checkSealed(me, sealed, stored)

    return unwrap(await updateOnePartial('notes', id, { sealed, body: '' }), 'Could not lock the note.')

});

export const unlockNote = command(z.object({ id: idSchema, body: noteContentSchema.shape.body }), async ({ id, body }) => {

    const me = signedIn()
    const stored = await requireOwnNote(id, me.id)
    if(!stored.sealed) error(409, 'This note is not locked.')
    await checkText(me, body, stored)

    return unwrap(await updateOnePartial('notes', id, { sealed: '', body }), 'Could not unlock the note.')

});

// A drag to a new place in a manual sort
export const moveNote = command(z.object({ id: idSchema, position: notePositionSchema }), async ({ id, position }) => {

    const me = signedIn()
    await requireOwnNote(id, me.id)
    return unwrap(await updateOnePartial('notes', id, { position }), 'Could not move the note.')

});

// Adding goes through POST /api/notes/[id]/images or attachments, files don't fit through a command | stays possible with attachments turned off, to free storage
export const removeFile = command(z.object({ id: idSchema, field: fileFieldSchema, name: fileNameSchema }), async ({ id, field, name }) => {

    const me = signedIn()
    return await removeNoteFile(await requireEditableNote(id, me.id), field, name)

});

// Their reminders go with them | notes shared with the user are only left, the owner keeps them | answers the ones gone, the browser takes those off its list
export const removeNotes = command(removalSchema, async (ids) => {

    const me = signedIn()
    const gone = await removeAllFor(ids, me.id)

    await Promise.all([getReminders().refresh(), getStacks().refresh()])
    return gone

});



// SHARING ============================================================

// Only the owner picks who else sees the note | only people they may see, inactive accounts and the owner themself drop out
export const shareNote = command(z.object({ id: idSchema, people: z.array(idSchema).max(LIMITS.NOTE_SHARES, `A note can be shared with at most ${LIMITS.NOTE_SHARES} people.`) }), async ({ id, people }) => {

    const me = signedIn()
    const stored = await requireOwnNote(id, me.id)
    if(stored.sealed && people.length) error(400, 'Locked notes cannot be shared, unlock it first.')

    const allowed = new Set((await peopleFor(me)).filter((person) => !person.viaLink).map((person) => person.id))
    const shared = [...new Set(people)].filter((person) => person !== me.id && allowed.has(person))
    const note = unwrap(await updateOnePartial('notes', id, { shared }), 'Could not share the note.')

    // Whoever lost the note loses their reminders on it too, they would push about something they can't open
    await dropLostReminders(note, stored.shared)

    return note

});
