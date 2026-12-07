import type { NoteGrid } from '#lib/grid/note_grid.svelte.ts';
import type { GridEntry, StackIndex } from '#lib/grid/stacks.ts';
import { untrack } from 'svelte';

type Page = {
    stacks: () => StackIndex
    editing: () => { id: string | null, fresh: boolean } | null
    busy: () => boolean                             // a note open or notes selected, a click beside then does its own thing
    swallow: (event: MouseEvent) => boolean         // the release of a drag, which is no click
    join: (note: string) => void                    // puts a loose note into the fanned stack
}

/*
    The one stack spread out in the grid, or none. Its notes come out from under its front note one after another
    and fly back in when it folds, its caption turns into the head and back. An open stacked note keeps its stack fanned, a search down to one stack fans it.
*/
export class StackFan {
    current = $state<string | null>(null)
    adding = $state(false)                          // a click on a loose note puts it into the stack

    #grid: NoteGrid
    #page: Page
    #bySearch = false

    constructor(grid: NoteGrid, page: Page){
        this.#grid = grid
        this.#page = page

        // A stacked note opens with its stack fanned out, any other one folds it | a new note goes into the fanned stack
        $effect(() => {
            const editing = page.editing()
            if(!editing || editing.fresh) return
            untrack(() => this.current = (editing.id && page.stacks().of.get(editing.id)?.id) || null)
        })

        // The fanned stack fell apart or went elsewhere
        $effect(() => {
            if(this.current && !page.stacks().members.has(this.current)) untrack(this.fold)
        })
    }

    // Measured first, the cells swap before any effect runs
    open = (id: string) => {
        if(id === this.current) return
        this.#grid.snapshot()
        this.#grid.gather(null)
        this.#grid.spread(id, this.#page.stacks().members.get(id)?.map((note) => note.id) ?? [])
        this.current = id
        this.adding = false
    }

    fold = () => {
        if(!this.current) return
        this.#grid.snapshot()
        this.#grid.gather(this.current, this.#page.stacks().members.get(this.current)?.[0]?.id)
        this.current = null
        this.adding = false
        this.#bySearch = false
    }

    // Before a note opens from elsewhere, a link for one | its card has to be in the grid when the order freezes
    reveal = (note: string) => {
        const stack = this.#page.stacks().of.get(note)
        if(stack) this.open(stack.id)
    }

    // A new page starts folded, nothing to glide from
    reset = () => {
        this.current = null
        this.adding = false
        this.#bySearch = false
    }

    // A click beside the fanned notes folds them back, one on another card does only that | controls around the grid keep them out
    foldOutside = (event: MouseEvent) => {

        if(!this.current || this.#page.busy() || this.#page.swallow(event)) return
        const target = event.target as Element
        if(target.closest(`[data-stack="${this.current}"], [role=menu], [data-dialog-content], .toolbar`)) return
        if(this.adding) return this.#addFrom(event, target)

        const inGrid = !!target.closest('.note-grid')
        if(!inGrid && target.closest('button, a, input, textarea')) return
        this.fold()
        if(!inGrid) return
        event.stopPropagation()
        event.preventDefault()
    }

    // ADDING | a loose note joins and the mode stays for the next one, a click anywhere else ends it
    #addFrom(event: MouseEvent, target: Element){
        const cell = target.closest<HTMLElement>('.note-grid > [data-flip]')
        const loose = cell && cell.dataset.stack === undefined && cell.dataset.full === undefined && !this.#page.stacks().members.has(cell.dataset.flip!)
        if(loose) this.#page.join(cell.dataset.flip!)
        else this.adding = false
        if(!cell && target.closest('button, a, input, textarea')) return
        event.stopPropagation()
        event.preventDefault()
    }

    // SEARCH | words that leave a single stack fan it out, clearing them folds it again | only a change of words, a fold by hand stays
    followSearch(search: () => string, visible: () => GridEntry[]){
        $effect(() => {
            const words = search().trim()
            untrack(() => {
                const cells = visible()
                const only = cells.length === 1 && cells[0].kind === 'stack' ? cells[0].id : null
                if(words && only && !this.current){
                    this.open(only)
                    this.#bySearch = true
                }
                else if(!words && this.#bySearch) this.fold()
            })
        })
    }
}
