import { UNDO_TIME } from '#lib/notes/note_removal.ts';
import { notify } from '#lib/notifications.svelte.ts';
import { safeAction } from '#lib/safe_action.ts';
import type { Note } from '#lib/schemas/notes.ts';
import type { Stack } from '#lib/schemas/stacks.ts';
import type { StackIndex } from '#lib/grid/stacks.ts';
import { dissolveStack, restoreStack, stackNotes, unstackNotes } from '#api/stacks.remote.ts';

/*
    Stack changes from the menu, the stack head and a drag. Taking notes out comes with an Undo
    that puts the stacks back with their names and order.
*/

// Into a stack you have, or a new one for null | notes already in it stay where they are
export async function stackInto(notes: Note[], into: Stack | null, { of }: StackIndex) {
    const moving = into ? notes.filter((note) => of.get(note.id) !== into) : notes
    if(!moving.length) return true
    return !!await safeAction(stackNotes({ notes: moving.map((note) => note.id), into: into?.id }))
}

// Each stack lets go of its own notes, one left alone stops being a stack
export async function unstack(notes: Note[], { of }: StackIndex) {

    const stacks = [...new Set(notes.flatMap((note) => of.get(note.id) ?? []))]
    const results = await Promise.all(stacks.map((stack) => safeAction(unstackNotes({ id: stack.id, notes: notes.filter((note) => of.get(note.id) === stack).map((note) => note.id) }))))
    offerUndo(stacks.filter((_, index) => results[index]), notes.length === 1 ? 'Note taken out of its stack' : 'Notes unstacked')
}

export async function dissolve(stack: Stack) {
    if(await safeAction(dissolveStack(stack.id))) offerUndo([stack], 'Stack taken apart')
}

function offerUndo(before: Stack[], text: string) {
    if(!before.length) return
    notify(text, {
        type: 'info',
        duration: UNDO_TIME,
        action: { label: 'Undo', run: () => {
            for(const { id, name, notes } of before) safeAction(restoreStack({ id, name, notes }))
        } }
    })
}
