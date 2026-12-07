import { LIMITS } from '#lib/schema_limits.ts';
import type { Stack } from '#lib/schemas/stacks.ts';
import { deleteOne, getAll, getAllOwned, run, updateOnePartial } from '#lib/server/queries.ts';
import { unwrap } from '#lib/server/result.ts';

/*
    Stack upkeep the remote functions and note removal share. A stack lives only while it holds two notes,
    the browser shows one with fewer as loose notes and the server drops it here.
*/

// A stack left with fewer than two notes falls apart
export async function keepOnly(stack: Stack, notes: string[]) {
    if(notes.length < 2) unwrap(await deleteOne('stacks', stack.id), 'Could not unstack the notes.')
    else unwrap(await updateOnePartial('stacks', stack.id, { notes }), 'Could not change the stack.')
}

// Stacks of anyone that a deleted note left with fewer than two | pocketbase already took the note off them
export async function pruneStacks() {
    const dead = unwrap(await getAll('stacks', { filter: 'notes:length < 2', fields: 'id' }), 'Could not load stacks.')
    for(const stack of dead) unwrap(await deleteOne('stacks', stack.id), 'Could not unstack the notes.')
}

// Someone who leaves a shared note takes it out of their own stacks
export async function dropFromStacks(user: string, note: string) {
    const stacks = unwrap(await run((pb) => pb.collection('stacks').getFullList({ filter: pb.filter('owner = {:user} && notes.id ?= {:note}', { user, note }) }) as Promise<Stack[]>), 'Could not load stacks.')
    for(const stack of stacks) await keepOnly(stack, stack.notes.filter((id) => id !== note))
}

// A copy joins the original's stack right behind it, a full stack leaves it loose
export async function placeBeside(user: string, original: string, copy: string) {

    const stacks = unwrap(await getAllOwned('stacks', user), 'Could not load stacks.')
    const stack = stacks.find((one) => one.notes.includes(original))
    if(!stack || stack.notes.length >= LIMITS.STACK_NOTES) return

    const notes = stack.notes.toSpliced(stack.notes.indexOf(original) + 1, 0, copy)
    unwrap(await updateOnePartial('stacks', stack.id, { notes }), 'Could not add the copy to the stack.')
}
