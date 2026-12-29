import type { Note } from '#lib/schemas/notes.ts';
import { isStack, type Stack } from '#lib/schemas/stacks.ts';

/*
    What the grid shows once stacks fold notes together. A stack takes one cell where its best placed
    matching note would sit, and only once any of its notes matches. Its notes keep an order of their own,
    the first is the head on the front sheet. Fanned out every note gets its own cell in that order, between
    a head cell that names the stack and a foot, the ones not matching faded.
*/

// One cell of the grid | stack and head cells share the stack's id so one glides into the other, the note is the head note
export type GridEntry =
    | { kind: 'note', id: string, note: Note, stack?: Stack, faded?: boolean }
    | { kind: 'stack', id: string, note: Note, anchor: Note, stack: Stack, members: Note[], matching: Note[] }      // anchor is the note it sorts in as, matching the ones the view shows
    | { kind: 'head' | 'foot', id: string, note: Note, stack: Stack, members: Note[] }

type Arrange = {
    matches: (note: Note) => boolean        // the view's filter and the search, the open note always passes
    sort: (notes: Note[]) => Note[]         // the view's sort
    fanned: string | null                   // the stack spread out in the grid
}

// Your stacks with the notes you can still see in them | a stack down to one note is no stack
export type StackIndex = {
    stacks: Stack[]
    members: Map<string, Note[]>        // by stack id, in the stack's order
    of: Map<string, Stack>              // by note id
}

export function indexStacks(notes: Note[], all: Stack[]): StackIndex {

    const byId = new Map(notes.map((note) => [note.id, note]))
    const index: StackIndex = { stacks: [], members: new Map(), of: new Map() }

    // A note in two stacks stays in the first
    for(const stack of all){
        const found = stack.notes.flatMap((id) => byId.get(id) ?? []).filter((note) => !index.of.has(note.id))
        if(!isStack(found)) continue
        index.stacks.push(stack)
        index.members.set(stack.id, found)
        for(const note of found) index.of.set(note.id, stack)
    }
    return index
}

export function arrange(notes: Note[], { stacks, members, of }: StackIndex, { matches, sort, fanned }: Arrange): GridEntry[] {

    // ANCHORS | a stack sorts in as its best placed matching note
    const anchors = new Map<string, Stack>()
    const matching = new Map<string, Note[]>()
    for(const stack of stacks){
        const found = members.get(stack.id)!.filter(matches)
        const anchor = sort(found)[0]
        if(!anchor) continue
        anchors.set(anchor.id, stack)
        matching.set(stack.id, found)
    }
    const shown = sort(notes.filter((note) => of.has(note.id) ? anchors.has(note.id) : matches(note)))

    // CELLS | the fanned stack spreads out in its own order, a full width head and foot frame it
    return shown.flatMap((anchor): GridEntry[] => {
        const stack = anchors.get(anchor.id)
        if(!stack) return [{ kind: 'note', id: anchor.id, note: anchor }]

        const all = members.get(stack.id)!
        const note = all[0]
        if(stack.id !== fanned) return [{ kind: 'stack', id: stack.id, note, anchor, stack, members: all, matching: matching.get(stack.id)! }]
        return [
            { kind: 'head', id: stack.id, note, stack, members: all },
            ...all.map((member): GridEntry => ({ kind: 'note', id: member.id, note: member, stack, faded: !matches(member) })),
            { kind: 'foot', id: footOf(stack.id), note, stack, members: all }
        ]
    })
}

// Cell id of a fanned stack's foot
export const footOf = (stack: string) => `${stack}-end`

// The note whose position is the cell's place in the grid | head and foot have none of their own
export const placeOf = (entry: GridEntry) => entry.kind === 'stack' ? entry.anchor : entry.note

// The notes a click or a range acts on | head and foot stand for none
export function notesIn(entry: GridEntry): Note[] {
    if(entry.kind === 'head' || entry.kind === 'foot') return []
    return entry.kind === 'stack' ? entry.members : [entry.note]
}

// The notes of the cell the view shows | a folded stack shows only its matching ones
export function shownIn(entry: GridEntry): Note[] {
    if(entry.kind === 'stack') return entry.matching
    return entry.kind === 'note' && !entry.faded ? [entry.note] : []
}

export const stackName = (stack: Stack) => stack.name || 'Stack';

// Unnamed stacks go by their first titled note in lists, many would read Stack otherwise
export const stackTitle = (stack: Stack, { members }: StackIndex) => stack.name || members.get(stack.id)?.find((note) => note.title)?.title || stackName(stack)



// MENU ===========================================================================================================

// What the stack actions do for the notes of a menu
type StackPlan = {
    among: Stack[]              // the stacks they sit in, in the notes' order
    loose: Note[]               // the ones in no stack
    into: Stack | null          // where Stack puts them, the first stack among them keeps its name, null makes a new one
    others: Stack[]             // stacks loose notes can join
    stackable: boolean          // more than one note and not all of one stack already
}

export function planStacks(notes: Note[], index: StackIndex): StackPlan {

    const among = [...new Set(notes.flatMap((note) => index.of.get(note.id) ?? []))]
    const loose = notes.filter((note) => !index.of.has(note.id))
    const others = index.stacks.filter((stack) => !among.includes(stack))

    // One stack with nothing to add is already stacked
    const whole = among.length === 1 && !loose.length
    return { among, loose, into: among[0] ?? null, others, stackable: isStack(notes) && !whole }
}
