import { estimatedHeight } from '#lib/notes/notes.ts';
import { idOf } from '#lib/grid/relayout.ts';
import type { Note } from '#lib/schemas/notes.ts';
import { flushSync } from 'svelte';
import type { Attachment } from 'svelte/attachments';
import { SvelteSet } from 'svelte/reactivity';

/*
    Very long lists keep only the cards near the screen, the others are empty boxes of the same height.
    The boxes stay in the grid, so masonry and glides work as if every card were there.
*/

// Small lists stay fully rendered, the browser's own find only sees rendered cards
export const CARD_WINDOW_FROM = 60

// Up front before the first scroll report, the page's first paint shows these
export const CARDS_ALWAYS_SHOWN = 24

// Far enough that a card is ready and measured before it scrolls into sight
const REACH = '1500px 0px'

// Share of a frame that goes into mounting cards, at least one each | a whole screenful at once froze phones mid scroll
const MOUNT_TIME = 4        // ms

// After a jump the cards on screen come first
function fromCentre({ boundingClientRect: cell, rootBounds: reach }: IntersectionObserverEntry){
    return reach ? Math.abs(cell.top + cell.bottom - reach.top - reach.bottom) : 0
}

export class CardWindow {
    #near = new SvelteSet<string>()

    // Read when a card turns into a box, nothing has to react to a change
    // eslint-disable-next-line svelte/prefer-svelte-reactivity
    #heights = new Map<string, number>()

    // Cards waiting to be mounted or to turn back into boxes, in order
    #arriving = new Set<string>()       // eslint-disable-line svelte/prefer-svelte-reactivity
    #leaving = new Set<string>()        // eslint-disable-line svelte/prefer-svelte-reactivity
    #frame = 0

    shows(id: string) {
        return this.#near.has(id)
    }

    // Its real height once it has been on screen, a guess until then
    height(id: string, note: Note) {
        return this.#heights.get(id) ?? estimatedHeight(note)
    }

    watch: Attachment<HTMLElement> = (grid) => {
        const scrolled = new IntersectionObserver((entries) => {
            for(const { target, isIntersecting } of entries.toSorted((a, b) => fromCentre(a) - fromCentre(b))){
                const cell = target as HTMLElement
                const id = idOf(cell)
                if(!id) continue

                if(isIntersecting){
                    this.#leaving.delete(id)
                    if(!this.#near.has(id)) this.#arriving.add(id)
                    continue
                }
                this.#arriving.delete(id)
                if(!this.#near.has(id)) continue
                this.#leaving.add(id)
                if(cell.dataset.full === undefined) this.#heights.set(id, cell.offsetHeight)      // A fanned stack's head shares the folded card's id, not its height
            }
            if(!this.#frame) this.#frame = requestAnimationFrame(this.#step)
        }, { rootMargin: REACH })

        const changes = new MutationObserver((records) => {
            for(const { addedNodes, removedNodes } of records){
                for(const node of addedNodes) if(node instanceof HTMLElement) scrolled.observe(node)
                for(const node of removedNodes) if(node instanceof HTMLElement) scrolled.unobserve(node)
            }
        })
        changes.observe(grid, { childList: true })
        for(const cell of grid.children) scrolled.observe(cell)

        return () => {
            scrolled.disconnect()
            changes.disconnect()
            cancelAnimationFrame(this.#frame)
            this.#frame = 0
            this.#arriving.clear()
            this.#leaving.clear()
            this.#near.clear()
        }
    }

    // What comes into reach goes first, boxes can wait
    #step = () => {
        const start = performance.now()
        do {
            const [arriving] = this.#arriving
            const [leaving] = this.#leaving
            if(arriving !== undefined){
                this.#arriving.delete(arriving)
                this.#near.add(arriving)
            } else if(leaving !== undefined){
                this.#leaving.delete(leaving)
                this.#near.delete(leaving)
            }
            flushSync()
        } while((this.#arriving.size || this.#leaving.size) && performance.now() - start < MOUNT_TIME)

        this.#frame = this.#arriving.size || this.#leaving.size ? requestAnimationFrame(this.#step) : 0
    }
}
