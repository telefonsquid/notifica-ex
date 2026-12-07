import { describe, expect, test } from 'bun:test';
import type { Note } from '#lib/schemas/notes.ts';
import type { Stack } from '#lib/schemas/stacks.ts';
import { arrange, indexStacks, notesIn, placeOf, planStacks, shownIn, stackTitle } from '#lib/grid/stacks.ts';

const note = (id: string, title = id) => ({ id, title, archived: false }) as Note
const stack = (id: string, notes: string[], name = '') => ({ id, name, notes }) as unknown as Stack

const NOTES = ['a', 'b', 'c', 'd', 'e'].map((id) => note(id))
const byTitle = (notes: Note[]) => notes.toSorted((x, y) => x.title.localeCompare(y.title))
const all = () => true

describe('indexStacks', () => {
    test('skips notes out of sight and stacks left with one note', () => {
        const index = indexStacks(NOTES, [stack('s1', ['a', 'x', 'b']), stack('s2', ['c', 'y'])])
        expect(index.members.get('s1')?.map((one) => one.id)).toEqual(['a', 'b'])
        expect(index.stacks.map((one) => one.id)).toEqual(['s1'])
        expect(index.of.has('c')).toBe(false)
    })

    test('a note in two stacks stays in the first', () => {
        const index = indexStacks(NOTES, [stack('s1', ['a', 'b']), stack('s2', ['b', 'c', 'd'])])
        expect(index.members.get('s2')?.map((one) => one.id)).toEqual(['c', 'd'])
        expect(index.of.get('b')?.id).toBe('s1')
    })
})

describe('arrange', () => {
    const stacks = indexStacks(NOTES, [stack('s1', ['d', 'b'])])

    test('a stack takes one cell where its best placed note sits, its head on top', () => {
        const cells = arrange(NOTES, stacks, { matches: all, sort: byTitle, fanned: null })
        expect(cells.map((cell) => cell.id)).toEqual(['a', 's1', 'c', 'e'])
        expect([cells[1].note.id, placeOf(cells[1]).id]).toEqual(['d', 'b'])
    })

    test('one matching note is enough, the head stays on top', () => {
        const cells = arrange(NOTES, stacks, { matches: (one) => one.id === 'b', sort: byTitle, fanned: null })
        expect(cells.map((cell) => [cell.kind, cell.note.id])).toEqual([['stack', 'd']])
    })

    test('no matching note hides the stack', () => {
        const cells = arrange(NOTES, stacks, { matches: (one) => one.id === 'a', sort: byTitle, fanned: null })
        expect(cells.map((cell) => cell.id)).toEqual(['a'])
    })

    test('fanned out the notes follow the stack order, the ones not matching faded', () => {
        const cells = arrange(NOTES, stacks, { matches: (one) => one.id !== 'b', sort: byTitle, fanned: 's1' })
        expect(cells.map((cell) => cell.id)).toEqual(['a', 'c', 's1', 'd', 'b', 's1-end', 'e'])
        expect(cells.map((cell) => cell.kind === 'note' && !!cell.faded)).toEqual([false, false, false, false, true, false, false])
        expect(notesIn(cells[2])).toEqual([])
    })
})

describe('shownIn', () => {
    const stacks = indexStacks(NOTES, [stack('s1', ['d', 'b', 'c'])])

    test('a folded stack shows only its matching notes, all of them still act', () => {
        const [cell] = arrange(NOTES, stacks, { matches: (one) => one.id === 'b', sort: byTitle, fanned: null })
        expect(shownIn(cell).map((one) => one.id)).toEqual(['b'])
        expect(notesIn(cell).map((one) => one.id)).toEqual(['d', 'b', 'c'])
    })

    test('a faded note of a fanned stack shows nothing', () => {
        const cells = arrange(NOTES, stacks, { matches: (one) => one.id !== 'b', sort: byTitle, fanned: 's1' })
        expect(cells.flatMap(shownIn).map((one) => one.id)).toEqual(['a', 'd', 'c', 'e'])
    })
})

describe('planStacks', () => {
    const index = indexStacks(NOTES, [stack('s1', ['a', 'b'], 'First'), stack('s2', ['c', 'd'])])
    const pick = (...ids: string[]) => ids.map((id) => NOTES.find((one) => one.id === id)!)

    test('loose notes make a new stack', () => {
        const plan = planStacks(pick('e', 'a'), indexStacks(NOTES, []))
        expect([plan.into, plan.stackable, plan.loose.length]).toEqual([null, true, 2])
    })

    test('loose notes join the one stack among them', () => {
        const plan = planStacks(pick('a', 'b', 'e'), index)
        expect([plan.into?.id, plan.stackable]).toEqual(['s1', true])
    })

    test('two stacks merge into the first one picked', () => {
        const plan = planStacks(pick('c', 'd', 'a', 'b'), index)
        expect([plan.into?.id, plan.among.length, plan.stackable]).toEqual(['s2', 2, true])
    })

    test('one whole stack has nothing to stack, the other stacks are offered', () => {
        const plan = planStacks(pick('a', 'b'), index)
        expect([plan.stackable, plan.others.map((one) => one.id)]).toEqual([false, ['s2']])
    })

    test('an unnamed stack goes by its first titled note', () => {
        expect([stackTitle(index.stacks[0], index), stackTitle(index.stacks[1], index)]).toEqual(['First', 'c'])
    })
})
