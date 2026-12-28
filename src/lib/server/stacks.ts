import { LIMITS } from '#lib/schema_limits.ts';
import type { Stack } from '#lib/schemas/stacks.ts';
import { deleteOne, getAll, getAllOwned, run, updateOnePartial } from '#lib/server/queries.ts';
import { unwrap } from '#lib/server/result.ts';

/*
    Stack upkeep the remote functions, note removal and the dispatch run share. A stack lives only while it holds two notes,
    the browser shows one with fewer as loose notes and the server drops it here.
*/

// Everyone's stacks with this note in them
async function stacksHolding(note: string) {
    return run((pb) => pb.collection('stacks').getFullList<Stack>({ filter: pb.filter('notes.id ?= {:note}', { note }) }))
}

// A stack left with fewer than two notes falls apart | true if it survived
export async function keepOnly(stack: Stack, notes: string[]) {
    const survives = notes.length >= 2
    if(survives) unwrap(await updateOnePartial('stacks', stack.id, { notes }), 'Could not change the stack.')
    else unwrap(await deleteOne('stacks', stack.id), 'Could not unstack the notes.')
    return survives
}

// Stacks of anyone that a deleted note left with fewer than two | pocketbase already took the note off them
export async function pruneStacks() {
    const dead = unwrap(await getAll('stacks', { filter: 'notes:length < 2', fields: 'id' }), 'Could not load stacks.')
    for(const stack of dead) unwrap(await deleteOne('stacks', stack.id), 'Could not unstack the notes.')
}

// Someone who leaves a shared note takes it out of their own stacks
export async function dropFromStacks(user: string, note: string) {
    const stacks = unwrap(await stacksHolding(note), 'Could not load stacks.').filter((stack) => stack.owner === user)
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

// A note that goes off heads every stack it sits in, unless the stack's owner turned that off | answers what failed, the dispatch run goes on either way
export async function liftInStacks(note: string) {

    const stacks = await run((pb) => pb.collection('stacks').getFullList<Stack>({ filter: pb.filter('notes.id ?= {:note} && owner.remindersStay != true', { note }) }))
    if(!stacks.success) return [stacks.error]

    const failed: string[] = []
    for(const stack of stacks.data){
        if(stack.notes[0] === note) continue
        const lifted = await updateOnePartial('stacks', stack.id, { notes: [note, ...stack.notes.filter((id) => id !== note)] })
        if(!lifted.success) failed.push(lifted.error)
    }
    return failed
}
