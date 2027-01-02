import { onNavigate } from '$app/navigation';
import { page } from '$app/state';
import { pack } from '#lib/grid/masonry.ts';
import { duration, easing } from '#lib/motion.ts';
import { bodyOf, cellById, floatCell, forgetCell, glide, heirOf, measure, NEW_CELL, offscreen, type Staggered } from '#lib/grid/relayout.ts';
import { flushSync, untrack } from 'svelte';
import type { TransitionConfig } from 'svelte/transition';

// An outro without a duration ends at once, Svelte then never removes the card while others still fade | reduced motion has none
const SHORTEST = 1

/*
    The note grid's layout: every change glides the cells from where they were, the editor arriving late too.
    Opening a note and dragging one both hold the order still through frozen.
*/
export class NoteGrid {
    element = $state<HTMLElement>()
    frozen = $state.raw<string[] | null>(null)

    #before: Map<string, DOMRect> | undefined
    #pending = false
    #quick = false
    // eslint-disable-next-line svelte/prefer-svelte-reactivity
    #late: Staggered = new Map()        // Read once by the glide, nothing renders from it
    #gather: string | null = null
    #frame: DOMRect | undefined
    #away = false

    // Rects before the next change, the first one wins until its glide ran | the create button joins it even then
    // Quick glides back faster, a closing note shouldn't keep the grid waiting
    snapshot(origin?: DOMRect | null, quick = false){
        if(!this.element) return
        this.#before ??= measure(this.element)
        if(origin) this.#before.set(NEW_CELL, origin)
        if(quick) this.#quick = true
    }

    // FANNING | the stack's caption grows into the head, its notes come out from under the front one, which is the first of them
    spread(stack: string, ids: string[]){
        this.snapshot()
        const cell = this.element && cellById(this.element, stack)
        const caption = cell?.querySelector('[data-stack-caption]')?.getBoundingClientRect()
        const front = cell?.querySelector('[data-stack-front]')?.getBoundingClientRect()
        if(!this.#before || !caption || !front) return

        this.#before.set(stack, caption)
        ids.forEach((id, index) => {
            this.#before!.set(id, front)
            this.#late.set(id, index)
        })
    }

    // Cards coming out of a stack glide there, they don't rise
    emerges = (id: string) => this.#late.has(id)

    // FOLDING | the stack's notes leaving from now on fly into its card, until the next fan | outros may start after the glide
    // The card starts as the head over the first note, so the caption comes from the head and the front from that note
    gather(stack: string | null, first?: string){
        this.#gather = stack
        if(stack) this.snapshot()
        const head = stack && this.#before?.get(stack)
        const note = first && this.#before?.get(first)
        if(!head || !note) return
        this.#before!.set(stack!, new DOMRect(note.left, head.top, note.width, note.bottom - head.top))
    }

    // Order holds still while frozen, every autosave would reshuffle an open card otherwise
    ordered<T extends { id: string }>(sorted: T[]): T[] {
        if(!this.frozen) return sorted
        const rank = Object.fromEntries(this.frozen.map((id, index) => [id, index]))
        return sorted.toSorted((a, b) => (rank[a.id] ?? -1) - (rank[b.id] ?? -1))
    }

    // Glides whenever one of these inputs changes | called by the page once they exist
    follow(inputs: () => unknown[]){

        // Opening and closing take the snapshot themselves, a card may change before this runs then
        // Untracked, the grid binding alone would leave a snapshot that no glide ever takes
        $effect.pre(() => {
            inputs()
            untrack(() => this.snapshot())
        })

        // Another view swaps the cells before the effect above runs, so cards on both glide from here
        onNavigate(({ to }) => {
            this.#away = to?.route.id !== page.route.id
            if(!this.#away) this.snapshot()
        })

        // Waits for the effects of the cells too, the editor fills in its text only then
        // Not tick(), which waits a frame in async mode and shows the new layout unanimated meanwhile
        $effect(() => {
            inputs()
            if(!this.#before || this.#pending) return
            this.#pending = true
            queueMicrotask(() => {
                flushSync()
                const from = this.#before
                const element = this.element
                const speed = this.#quick ? 'base' : 'slow'
                const late = this.#late
                this.#before = undefined
                this.#pending = false
                this.#quick = false
                this.#late = new Map()      // eslint-disable-line svelte/prefer-svelte-reactivity
                if(element && from) glide(element, from, () => pack(element), speed, late)
            })
        })
    }

    // Leaving cards fade where they stood, out of the flow so the rest glide into their place
    leave = (node: HTMLElement, id: string): TransitionConfig => {
        if(this.#away) return {}        // The next page shouldn't wait for the fade

        const from = this.#before?.get(id) ?? node.getBoundingClientRect()
        forgetCell(node)
        if(offscreen(from)){
            node.style.display = 'none'
            return { duration: SHORTEST }
        }

        const frame = this.#leavingFrame()
        if(frame) floatCell(node, { left: `${from.left - frame.left}px`, top: `${from.top - frame.top}px`, width: `${from.width}px` })

        const into = this.#gather && node.dataset.stack === this.#gather && node.dataset.full === undefined && this.element ? heirOf(this.element, this.#gather) ?? cellById(this.element, this.#gather) : null
        if(into) return this.#flyInto(node, from, into)

        return {
            duration: Math.max(SHORTEST, duration('fast')),
            easing: easing('out'),
            css: (t) => `opacity: ${t}; scale: ${0.97 + 0.03 * t};`
        }
    }

    // Read once for all cards leaving together, each that floats off would make the next read lay out the page again
    #leavingFrame(){
        if(!this.#frame){
            this.#frame = this.element?.getBoundingClientRect()
            queueMicrotask(() => this.#frame = undefined)
        }
        return this.#frame
    }

    // Follows the stack card while it glides home, under it, fading on the last stretch
    #flyInto = (node: HTMLElement, from: DOMRect, into: HTMLElement): TransitionConfig => {

        const grid = this.element!
        node.style.zIndex = '0'

        return {
            duration: Math.max(SHORTEST, duration('slow')),
            easing: easing('emphasized'),
            tick: (t) => {
                const u = 1 - t
                const to = (into.querySelector('[data-stack-front]') ?? bodyOf(into)).getBoundingClientRect()
                const frame = grid.getBoundingClientRect()
                node.style.left = `${from.left + u * (to.left - from.left) - frame.left}px`
                node.style.top = `${from.top + u * (to.top - from.top) - frame.top}px`
                node.style.opacity = `${Math.min(1, t * 2.5)}`
            }
        }
    }
}
