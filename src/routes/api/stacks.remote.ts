import { LIMITS } from '#lib/schema_limits.ts';
import { idSchema } from '#lib/schemas/base.ts';
import { isStack, stackNameSchema, stackNotesSchema, type Stack } from '#lib/schemas/stacks.ts';
import { getNoteFor, requireNote } from '#lib/server/note_access.ts';
import { deleteOne, getOwned, insertOnePartial, updateOnePartial } from '#lib/server/queries.ts';
import { command, query } from '#lib/server/remote_function_error_trace.ts';
import { unwrap } from '#lib/server/result.ts';
import { signedIn } from '#lib/server/signed_in.ts';
import { keepOnly, stacksOf } from '#lib/server/stacks.ts';
import { error } from '@sveltejs/kit';
import { z } from 'zod';

// STACKS ============================================================
// Private to whoever made them | notes gone or unshared meanwhile stay listed, the browser skips what it can't see
export const getStacks = query(async () => {

    const me = signedIn()
    return await stacksOf(me.id)

});

// Stacks the notes, or adds them to one of your stacks | they leave any other stack they sat in
export const stackNotes = command(z.object({ notes: stackNotesSchema, into: idSchema.optional() }), async ({ notes, into }) => {

    // NOTES AND TARGET
    const me = signedIn()
    if(!into && !isStack(notes)) error(400, 'A stack needs at least two notes.')
    await Promise.all(notes.map((id) => requireNote(id, me.id)))
    const target = into ? unwrap(await getOwned('stacks', into, me.id), 'Stack not found.') : null

    // INTO THE STACK
    const members = [...new Set([...(target?.notes ?? []), ...notes])]
    if(members.length > LIMITS.STACK_NOTES) error(400, `A stack holds at most ${LIMITS.STACK_NOTES} notes.`)
    const { losing, left } = await planRelease(me.id, notes, target?.id)
    if(!target && left.length >= LIMITS.STACKS) error(400, `You can have at most ${LIMITS.STACKS} stacks.`)
    await release(losing)

    const stack = target
        ? unwrap(await updateOnePartial('stacks', target.id, { notes: members }), 'Could not add to the stack.')
        : unwrap(await insertOnePartial('stacks', { owner: me.id, name: '', notes: members }), 'Could not stack the notes.')

    await getStacks().refresh()
    return stack

});

// Takes notes out of a stack, the last one left goes back to being a note
export const unstackNotes = command(z.object({ id: idSchema, notes: stackNotesSchema }), async ({ id, notes }) => {

    const me = signedIn()
    const stack = unwrap(await getOwned('stacks', id, me.id), 'Stack not found.')

    await keepOnly(stack, stack.notes.filter((note) => !notes.includes(note)))
    await getStacks().refresh()
    return true

});

// Puts a stack back as it was before an unstack, under a new id once it fell apart | notes gone meanwhile stay out
export const restoreStack = command(z.object({ id: idSchema, name: stackNameSchema, notes: stackNotesSchema }), async ({ id, name, notes }) => {

    // NOTES STILL THERE
    const me = signedIn()
    const found = await Promise.all(notes.map((note) => getNoteFor(note, me.id)))
    const members = notes.filter((_, index) => found[index].success)
    if(!isStack(members)) return null

    // BACK IN PLACE | the old record if it is still around
    const { losing, left } = await planRelease(me.id, members, id)
    await release(losing)
    const kept = left.find((stack) => stack.id === id)
    const stack = kept
        ? unwrap(await updateOnePartial('stacks', id, { name, notes: members }), 'Could not restore the stack.')
        : unwrap(await insertOnePartial('stacks', { owner: me.id, name, notes: members }), 'Could not restore the stack.')

    await getStacks().refresh()
    return stack

});

export const renameStack = command(z.object({ id: idSchema, name: stackNameSchema }), async ({ id, name }) => {

    const me = signedIn()
    unwrap(await getOwned('stacks', id, me.id), 'Stack not found.')

    const stack = unwrap(await updateOnePartial('stacks', id, { name }), 'Could not rename the stack.')
    await getStacks().refresh()
    return stack

});

// New order from the browser, the first note becomes the head | notes it can't see keep their place at the end
export const reorderStack = command(z.object({ id: idSchema, notes: stackNotesSchema }), async ({ id, notes }) => {

    const me = signedIn()
    const stack = unwrap(await getOwned('stacks', id, me.id), 'Stack not found.')

    // ORDER | only notes already in the stack count
    const moved = [...new Set(notes)].filter((note) => stack.notes.includes(note))
    const order = [...moved, ...stack.notes.filter((note) => !moved.includes(note))]

    const updated = unwrap(await updateOnePartial('stacks', id, { notes: order }), 'Could not reorder the stack.')
    await getStacks().refresh()
    return updated

});

// Takes the stack apart
export const dissolveStack = command(idSchema, async (id) => {

    const me = signedIn()
    unwrap(await getOwned('stacks', id, me.id), 'Stack not found.')

    unwrap(await deleteOne('stacks', id), 'Could not unstack the notes.')
    await getStacks().refresh()
    return true

});

// TAKING NOTES OUT OF OTHER STACKS ===================================
type Losing = { stack: Stack, notes: string[] }[]

// The stacks that lose some of the notes, with what stays in them, and the ones still there afterwards | the stack they go into keeps them
async function planRelease(owner: string, notes: string[], keep?: string): Promise<{ losing: Losing, left: Stack[] }> {

    const stacks = await stacksOf(owner)
    const losing = stacks
        .filter((stack) => stack.id !== keep && stack.notes.some((id) => notes.includes(id)))
        .map((stack) => ({ stack, notes: stack.notes.filter((id) => !notes.includes(id)) }))

    const fallen = new Set(losing.filter((one) => !isStack(one.notes)).map((one) => one.stack))
    return { losing, left: stacks.filter((stack) => !fallen.has(stack)) }
}

async function release(losing: Losing) {
    for(const { stack, notes } of losing) await keepOnly(stack, notes)
}
