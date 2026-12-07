import { cssEasing, duration } from '#lib/motion.ts';
import type { NoteGrid } from '#lib/grid/note_grid.svelte.ts';
import { kept } from '#lib/notes/note_list.ts';
import { positionBetween } from '#lib/notes/note_position.ts';
import { cellById, cellOf } from '#lib/grid/relayout.ts';
import { safeAction } from '#lib/safe_action.ts';
import type { Note } from '#lib/schemas/notes.ts';
import type { ViewSort } from '#lib/schemas/views.ts';
import { stackInto, unstack } from '#lib/grid/stack_actions.ts';
import { placeOf, type GridEntry, type StackIndex } from '#lib/grid/stacks.ts';
import { moveNote } from '#api/notes.remote.ts';
import { reorderStack } from '#api/stacks.remote.ts';

type Spot = 'before' | 'after' | 'into'

type Held = {
    id: string
    cell: HTMLElement
    start: { x: number, y: number }
    touch: boolean                          // A finger, only while arranging
    offset: { x: number, y: number }        // Where on the card it was grabbed
    from: string[] | null                   // The order when the drag began, null until the pointer really moved
    target: { cell: HTMLElement, spot: Spot } | null           // The card it lands beside, or the folded stack it goes into
    out: boolean                            // Pulled out of its fanned stack
}

type Page = {
    visible: () => GridEntry[]
    stacks: () => StackIndex
    sort: () => ViewSort
    me: () => string
    editing: () => boolean
    selecting: () => boolean
    arranging: () => boolean                // phones move cards by finger only in this mode
    fanned: () => string | null             // the stack spread out in the grid
}

const LIFT_DELAY = 250         // A finger holds still this long before the card lifts
const SCROLL_EDGE = 80          // Pixels at the top and bottom of the screen that scroll the page while a finger holds a card

/*
    The mouse moves cards in a manual sort, a finger only while arranging. The grid holds still, a bar in the gap marks where the card lands.
    A loose note dropped on the middle of a folded stack goes into it, on the very middle of another loose note the two
    become a new stack, both in any sort. Inside a fanned stack its notes move among
    themselves in any sort, that order is the stack's own, and one pulled out past the stack's head or foot leaves it.
*/
export class NoteDrag {
    #grid: NoteGrid
    #page: Page
    #held: Held | null = null
    #pointer = { x: 0, y: 0 }
    #dropped = false
    #lift: ReturnType<typeof setTimeout> | undefined

    constructor(grid: NoteGrid, page: Page){
        this.#grid = grid
        this.#page = page
    }

    // FANNED STACK | only its notes move, the order is yours even for shared ones
    // GRID | a manual sort only, the order of a shared note is its owner's | a loose note may still go into a stack
    canMove = (id: string) => {

        const fanned = this.#page.fanned()
        if(fanned) return this.#stackOf(id) === fanned
        return this.#placeable(id) || this.#joinable(id)
    }

    #placeable = (id: string) => this.#page.sort().by === 'manual' && this.#movable(id)?.owner === this.#page.me()

    // Loose notes join any stack or stack up with another loose one, yours even when the note is shared
    #joinable = (id: string) => this.#loose(id) && this.#page.visible().length > 1

    #loose = (id: string) => {
        const entry = this.#page.visible().find((other) => other.id === id)
        return entry?.kind === 'note' && !entry.stack
    }

    grab = (event: PointerEvent, id: string) => {

        const page = this.#page
        const touch = event.pointerType === 'touch'
        if((touch && !page.arranging()) || event.button !== 0 || page.editing() || page.selecting() || !this.canMove(id)) return

        const cell = event.currentTarget as HTMLElement
        const rect = cell.getBoundingClientRect()
        const start = { x: event.clientX, y: event.clientY }
        this.#pointer = start
        this.#held = { id, cell, start, touch, offset: { x: event.clientX - rect.left, y: event.clientY - rect.top }, from: null, target: null, out: false }

        // A finger lifts the card after holding still, a swipe before that scrolls the page
        if(touch) this.#lift = setTimeout(this.#begin, LIFT_DELAY)
    }

    move = (event: PointerEvent) => {

        const held = this.#held
        if(!held) return
        const pointer = this.#pointer = { x: event.clientX, y: event.clientY }

        // NOT LIFTED YET | a few pixels of slack keep a plain click a click, a finger that moves early scrolls
        if(!held.from){
            if(Math.hypot(pointer.x - held.start.x, pointer.y - held.start.y) < 6) return
            if(held.touch) return this.#letGo()
            this.#begin()
        }
        this.#track()
    }

    // A finger holding a card doesn't scroll the page | needs a listener that isn't passive
    holdPage = (event: TouchEvent) => {
        if(this.#held?.from && this.#held.touch) event.preventDefault()
    }

    #begin = () => {

        const held = this.#held
        if(!held || held.from) return
        held.from = this.#page.visible().map((entry) => entry.id)
        this.#grid.frozen = held.from
        held.cell.dataset.dragging = ''

        // FINGER | a short buzz where the phone has one, the page scrolls near the screen's edges
        if(!held.touch) return
        navigator.vibrate?.(10)
        this.#follow()
        this.#edgeScroll(held)
    }

    #letGo = () => {
        clearTimeout(this.#lift)
        this.#held = null
    }

    #track = () => {

        const held = this.#held!
        this.#follow()

        // OUT OF ITS STACK | past the fanned stack's head or foot, or off the grid
        const fanned = this.#page.fanned()
        if(fanned){
            held.out = this.#outside(fanned)
            if(held.out) held.cell.dataset.unstacking = ''
            else delete held.cell.dataset.unstacking
            if(held.out) return this.#mark(null)
        }

        // The card under the pointer, the dragged one itself left out
        const over = document.elementsFromPoint(this.#pointer.x, this.#pointer.y).map(cellOf).find((cell) => cell && cell !== held.cell) ?? null
        if(!over && this.#inGrid()) return      // Gaps between cards keep the last mark
        this.#mark(over ? this.#spotOn(over) : null)
    }

    // The middle of a folded stack takes the note in, the very middle of a loose note stacks the two, the sides place it beside
    #spotOn = (cell: HTMLElement): Held['target'] => {

        const id = cell.dataset.flip!
        const joining = !this.#page.fanned() && this.#joinable(this.#held!.id)
        const stack = joining && this.#page.visible().find((entry) => entry.id === id)?.kind === 'stack'
        const note = joining && this.#loose(id)
        const beside = this.#accepts(id)
        if(stack && (!beside || this.#central(cell, 0.2))) return { cell, spot: 'into' }
        if(note && this.#central(cell, 0.35)) return { cell, spot: 'into' }
        return beside ? { cell, spot: this.#past(cell) ? 'after' : 'before' } : null
    }

    // Margin is the share of the card on each side that doesn't count, reordering keeps most of a note
    #central = (cell: HTMLElement, margin: number) => {
        const rect = cell.getBoundingClientRect()
        const x = (this.#pointer.x - rect.left) / rect.width
        const y = (this.#pointer.y - rect.top) / rect.height
        return x > margin && x < 1 - margin && y > margin && y < 1 - margin
    }

    // The fanned stack spans from its head to its foot, across the whole grid
    #outside = (fanned: string) => {
        const grid = this.#grid.element
        const head = grid && cellById(grid, fanned)?.getBoundingClientRect()
        const foot = grid && cellById(grid, `${fanned}-end`)?.getBoundingClientRect()
        if(!head || !foot) return false
        return !this.#inGrid() || this.#pointer.y < head.top || this.#pointer.y > foot.bottom
    }

    // Faster the closer the finger gets to the edge, until the card drops
    #edgeScroll = (held: Held) => {

        if(this.#held !== held) return
        const { y } = this.#pointer
        const depth = y < SCROLL_EDGE ? y - SCROLL_EDGE : y > innerHeight - SCROLL_EDGE ? y - innerHeight + SCROLL_EDGE : 0
        if(depth){
            scrollBy(0, Math.max(-1, Math.min(1, depth / SCROLL_EDGE)) * 16)
            this.#track()
        }
        requestAnimationFrame(() => this.#edgeScroll(held))
    }

    #inGrid = () => {
        const rect = this.#grid.element?.getBoundingClientRect()
        return !!rect && this.#pointer.x >= rect.left && this.#pointer.x <= rect.right && this.#pointer.y >= rect.top && this.#pointer.y <= rect.bottom
    }

    // A note or a folded stack, which moves as the note it sorts in as
    #movable = (id: string) => {
        const entry = this.#page.visible().find((other) => other.id === id)
        return entry?.kind === 'note' || entry?.kind === 'stack' ? placeOf(entry) : undefined
    }

    // The fanned stack a note's cell belongs to
    #stackOf = (id: string) => {
        const entry = this.#page.visible().find((other) => other.id === id)
        return entry?.kind === 'note' ? entry.stack?.id : undefined
    }

    // Pinned notes stay among themselves while they sort first | a fanned stack's notes only among each other
    #accepts = (id: string) => {
        const fanned = this.#page.fanned()
        if(fanned) return this.#stackOf(id) === fanned

        const held = this.#held?.id ?? ''
        const moving = this.#movable(held)
        const passed = this.#movable(id)
        return this.#placeable(held) && !!moving && !!passed && (!this.#page.sort().pinnedFirst || moving.pinned === passed.pinned)
    }

    // Past the card's middle lands after it | a single column reads top to bottom, else left to right
    #past = (cell: HTMLElement) => {
        const rect = cell.getBoundingClientRect()
        const single = rect.width >= (this.#grid.element?.clientWidth ?? Infinity) - 1
        return single ? this.#pointer.y > rect.top + rect.height / 2 : this.#pointer.x > rect.left + rect.width / 2
    }

    #mark = (target: Held['target']) => {
        const held = this.#held!
        if(held.target?.cell === target?.cell && held.target?.spot === target?.spot) return

        if(held.target) delete held.target.cell.dataset.drop
        held.target = target
        if(target) target.cell.dataset.drop = target.spot
    }

    // Under the pointer wherever the grid placed the cell | offsets ignore the lift's scale
    #follow = () => {
        const held = this.#held
        const element = this.#grid.element
        if(!held?.from || !element) return

        const frame = element.getBoundingClientRect()
        const x = this.#pointer.x - held.offset.x - frame.left - held.cell.offsetLeft
        const y = this.#pointer.y - held.offset.y - frame.top - held.cell.offsetTop
        held.cell.style.translate = `${x}px ${y}px`
    }

    // Lands in its new place, between the neighbours it ended up with
    drop = async () => {
        if(!this.#held?.from) return this.#letGo()
        const { id, cell, from, target, out } = this.#held
        const grid = this.#grid
        this.#held = null
        this.#dropped = true
        setTimeout(() => this.#dropped = false)
        if(target) delete target.cell.dataset.drop
        delete cell.dataset.unstacking

        // INTO A STACK | the card flies from the pointer into it once the stack has it, back home if it fails
        if(target?.spot === 'into' && this.#loose(target.cell.dataset.flip!)) return this.#dropOnto(id, cell, target.cell.dataset.flip!)
        if(target?.spot === 'into') return this.#dropInto(id, cell, target.cell.dataset.flip!)

        // OUT OF ITS STACK | glides home first, then to its own place once loose
        if(out){
            this.#settle(cell)
            grid.frozen = null
            const note = this.#page.visible().find((entry) => entry.id === id)?.note
            if(note) await unstack([note], this.#page.stacks())
            return
        }

        // The grid reorders only now
        const order = target ? from.filter((other) => other !== id) : from
        if(target) order.splice(order.indexOf(target.cell.dataset.flip!) + (target.spot === 'after' ? 1 : 0), 0, id)
        const moved = order.some((other, index) => other !== from[index])

        // Measured while still lifted, so the card glides from under the pointer along with the rest
        if(moved){
            grid.snapshot()
            cell.style.translate = ''
            delete cell.dataset.dragging
            grid.frozen = order
        }
        else this.#settle(cell)

        const visible = this.#page.visible().map(placeOf)
        const index = this.#page.visible().findIndex((entry) => entry.id === id)
        const note = visible[index]
        if(!note || from.indexOf(id) === index){
            grid.frozen = null
            return
        }

        // STACK ORDER | a fanned stack stores its notes as they stand now
        const fanned = this.#page.fanned()
        if(fanned){
            const members = this.#page.visible().flatMap((entry) => entry.kind === 'note' && entry.stack?.id === fanned ? [entry.id] : [])
            await safeAction(reorderStack({ id: fanned, notes: members }))
        }

        // POSITION | between the neighbours it landed beside
        else {
            const { pinnedFirst, direction } = this.#page.sort()
            const neighbour = (other: Note | undefined) => other && (!pinnedFirst || other.pinned === note.pinned) ? other : undefined
            await safeAction(kept(moveNote({ id: note.id, position: positionBetween(neighbour(visible[index - 1]), neighbour(visible[index + 1]), direction) })))
        }
        if(!this.#page.editing()) grid.frozen = null
    }

    // Back home from under the pointer
    #settle = (cell: HTMLElement) => {
        const lifted = cell.style.translate
        cell.style.translate = ''
        delete cell.dataset.dragging
        cell.animate({ translate: [lifted, '0 0'] }, { duration: duration('base'), easing: cssEasing('emphasized') })
    }

    // Measured under the pointer, hidden until the grid lets it go, then it flies from there into the stack's card
    #dropInto = async (id: string, cell: HTMLElement, stack: string) => {

        const index = this.#page.stacks()
        const into = index.stacks.find((one) => one.id === stack)
        const note = this.#page.visible().find((entry) => entry.id === id)?.note
        this.#grid.snapshot()
        this.#grid.gather(stack)
        cell.dataset.stack = stack
        cell.style.opacity = '0'
        cell.style.translate = ''
        delete cell.dataset.dragging
        this.#grid.frozen = null
        if(into && note && await stackInto([note], into, index)) return

        // Stays loose
        delete cell.dataset.stack
        cell.style.opacity = ''
        this.#grid.gather(null)
    }

    // A new stack takes the note under it as head, the stack card grows from that note and the dropped one flies in
    #dropOnto = async (id: string, cell: HTMLElement, onto: string) => {

        const visible = this.#page.visible()
        const notes = [onto, id].flatMap((one) => visible.find((entry) => entry.id === one)?.note ?? [])
        this.#grid.snapshot()
        this.#grid.gather(onto)
        cell.dataset.stack = onto
        cell.style.opacity = '0'
        cell.style.translate = ''
        delete cell.dataset.dragging
        this.#grid.frozen = null
        if(notes.length === 2 && await stackInto(notes, null, this.#page.stacks())) return

        // Stays loose
        delete cell.dataset.stack
        cell.style.opacity = ''
        this.#grid.gather(null)
    }

    // The release over its own card would open it
    swallow = (event: MouseEvent): boolean => {
        if(!this.#dropped) return false
        event.stopPropagation()
        event.preventDefault()
        return true
    }
}
