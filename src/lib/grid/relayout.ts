import { cssEasing, duration, stagger, type DurationToken } from '#lib/motion.ts';

/*
    What the grid's markup promises this file and the masonry packer:
    data-flip on every cell, holding the id it is measured under
    data-flip-body on the part inside that resizes
    data-flip-card on the card inside it, whose corners follow the glide
    data-note-open on the body of the open note
    data-flip-centred on a cell whose body is centred on a spot, it grows from its middle
    data-resizing on that part while it glides to a new size
    data-dragging on a cell that follows the pointer instead of gliding
    data-floating on a leaving cell out of the flow, the packer gives it no spot
    data-full on a cell that crosses every column
    data-span-to on a cell whose backdrop reaches down to the end of the cell it names, the packer sets --span-height
    data-stack on every cell of a fanned stack, holding its id, on a dropped note's cell too while it flies in
    data-stack-caption and data-stack-front on the name and the head note of a folded stack, they turn into the head and the first note
    the class wide on the open cell that takes two columns
    data-stays on an inert part that never leaves, like a folded stack's front note, it keeps its space
    data-flip-from on a cell that takes the place of another, a new stack of the note it grew from, it glides from that one's rect
    data-flip-edge on a part of the card that runs from edge to edge, it follows the card's width while the rest has its final one
    data-flip-part on a part pinned to its body's top left corner, it travels from the part of that name the cell had before
*/

// The cell of a note not stored yet, the create button stands in for its old rect
export const NEW_CELL = 'new'

export const idOf = (cell: HTMLElement) => cell.dataset.flip
export const cellOf = (node: Element | null | undefined) => node?.closest<HTMLElement>('[data-flip]') ?? null
export const cellById = (root: ParentNode, id: string) => root.querySelector<HTMLElement>(`[data-flip="${id}"]`)
export const heirOf = (root: ParentNode, id: string) => root.querySelector<HTMLElement>(`[data-flip-from="${id}"]`)

// A cell on its way out, the glides leave it alone from here on
export function forgetCell(cell: HTMLElement){
    delete cell.dataset.flip
}

// Out of the grid flow so the others can glide into its place | its old spot goes too, left and top would count from there
export function floatCell(cell: HTMLElement, style: Partial<CSSStyleDeclaration>){
    Object.assign(cell.style, { position: 'absolute', gridRow: '', gridColumnStart: '', gridColumnEnd: '', marginTop: '', ...style })
    cell.dataset.floating = ''
}

// Rects of every cell marked with data-flip, keyed by its value | taken before an update, mid glide too
// Named parts inside go under the cell's id and their name
export function measure(root: ParentNode): Map<string, DOMRect> {
    screenHeight = innerHeight
    const cells = root.querySelectorAll<HTMLElement>('[data-flip]')
    const parts = root.querySelectorAll<HTMLElement>('[data-flip] [data-flip-part]')
    return withoutLeaving(root, () => new Map([
        ...[...cells].map((cell) => [cell.dataset.flip!, bodyOf(cell).getBoundingClientRect()] as const),
        ...[...parts].flatMap((part) => partKey(part) ? [[partKey(part)!, part.getBoundingClientRect()] as const] : [])
    ]))
}

const partKey = (part: HTMLElement) => {
    const id = cellOf(part)?.dataset.flip
    return id && `${id}/${part.dataset.flipPart}`
}

// Svelte makes leaving elements inert until their outro ends, so their space counts as gone already | data-stays marks one inert for good
// Nested calls find them hidden already and leave them to the outer one
export function withoutLeaving<T>(root: ParentNode, read: () => T): T {
    const leaving = [...root.querySelectorAll<HTMLElement>('[data-flip] [inert]:not([data-stays])')].filter((node) => node.style.display !== 'none')
    leaving.forEach((node) => node.style.display = 'none')
    const result = read()
    leaving.forEach((node) => node.style.display = '')
    return result
}

// GLIDE | cells move from where they were to where the update put them | data-flip-body marks the part inside that resizes
// Layout runs once the cells hold their natural size, before the new rects are read
// Late cells leave after the others, in order, the earlier on top | cells coming out of one spot
export type Staggered = Map<string, number>

export function glide(root: ParentNode, before: Map<string, DOMRect>, layout?: () => void, speed: DurationToken = 'slow', late: Staggered = new Map()){
    const time = duration(speed)
    const timing = { duration: time, easing: cssEasing('emphasized') }

    // Glides still running would skew the new rects | a dragged cell follows the pointer instead
    const cells = [...root.querySelectorAll<HTMLElement>('[data-flip]:not([data-dragging])')]
    cells.forEach(settle)
    if(!time) return layout?.()
    const { after, heights, contents } = withoutLeaving(root, () => {
        layout?.()
        const after = measure(root)
        const widened = cells.filter((cell) => {
            const from = before.get(cell.dataset.flip!) ?? before.get(cell.dataset.flipFrom ?? '')
            return from && Math.abs(from.width - (after.get(cell.dataset.flip!)?.width ?? 0)) > 1
        })
        return {
            after,
            heights: new Map(cells.map((cell) => [cell, cell.getBoundingClientRect().height])),
            contents: new Map(widened.map((cell) => [cell, contentWidths(cell)]))
        }
    })

    for(const cell of cells){
        // A new cell in another's place starts from there, its own entrance gives way
        const own = before.get(cell.dataset.flip!)
        const from = own ?? before.get(cell.dataset.flipFrom ?? '')
        const to = after.get(cell.dataset.flip!)
        if(!from || !to) continue
        if(!own) cell.getAnimations().forEach((animation) => animation.finish())

        // A centred body moves its top while its height glides, its middle stays put
        const centred = cell.dataset.flipCentred !== undefined
        const dx = from.left - to.left
        const dy = centred ? from.top + from.height / 2 - (to.top + to.height / 2) : from.top - to.top
        const resized = Math.abs(from.width - to.width) > 1 || Math.abs(from.height - to.height) > 1
        if(Math.abs(dx) < 1 && Math.abs(dy) < 1 && !resized) continue
        if(!resized && offscreen(from) && offscreen(to)) continue           // Unseen glides only cost frames on phones

        const translate = [`${dx}px ${dy}px`, '0 0']
        const animations: Animation[] = []
        const order = late.get(cell.dataset.flip!)
        const timed = order === undefined ? timing : { ...timing, delay: stagger(order), fill: 'backwards' as const }
        if(order !== undefined) cell.style.zIndex = `${late.size - order + 1}`

        // The cell keeps its final size for the grid while its card grows or shrinks inside, the text in it has its final lines from the start
        // Only the body travels then, the full size cell far from its spot would stretch the page and add scrollbars
        if(resized){
            const body = bodyOf(cell)
            cell.style.height = `${heights.get(cell)}px`
            cell.style.zIndex ||= '1'
            body.dataset.resizing = ''
            hold(cell, contents.get(cell))
            animations.push(body.animate({ translate, width: [`${from.width}px`, `${to.width}px`], height: [`${from.height}px`, `${to.height}px`] }, timed))
        }
        else animations.push(cell.animate({ translate }, timed))

        // Parts the body carries along get pushed back on the way to where they were, so they travel in a straight line
        for(const part of cell.querySelectorAll<HTMLElement>('[data-flip-part]')){
            const key = partKey(part) ?? ''
            const was = before.get(key)
            const now = after.get(key)
            if(!was || !now) continue
            const shift = `${was.left - from.left - (now.left - to.left)}px ${was.top - from.top - (now.top - to.top)}px`
            animations.push(part.animate({ translate: [shift, '0 0'] }, timed))
        }

        running.set(cell, animations)
        Promise.all(animations.map((animation) => animation.finished)).then(() => settle(cell), () => {})
    }
}

const running = new WeakMap<HTMLElement, Animation[]>()

// HELD CONTENT | what a card holds keeps the width it ends with, wrapping text anew every frame was the slowest part on phones
type Widths = Map<HTMLElement, string>
const held = new WeakMap<HTMLElement, Widths>()

function contentWidths(cell: HTMLElement): Widths {
    const card = bodyOf(cell).querySelector(':scope > [data-flip-card]')
    const parts = [...card?.children ?? []].filter((part) => part instanceof HTMLElement)
    return new Map(parts.flatMap((part) => {
        const { position, width } = getComputedStyle(part)      // Rects would shrink along with a pressed card
        return part.dataset.flipEdge === undefined && position !== 'absolute' && width.endsWith('px') ? [[part, width] as const] : []
    }))
}

function hold(cell: HTMLElement, widths: Widths | undefined){
    if(!widths) return
    widths.forEach((width, part) => part.style.width = width)
    held.set(cell, widths)

    // Parts on their way out have faded by now, folding them away would move the text
    bodyOf(cell).querySelectorAll<HTMLElement>('[inert]:not([data-stays])').forEach((part) => part.style.display = 'none')
}

// Kept from the last measure, reading it lays the page out and cards that leave together would each pay for one
let screenHeight = 0

export function offscreen(rect: DOMRect){
    return rect.bottom < 0 || rect.top > screenHeight
}

function settle(cell: HTMLElement){
    const animations = running.get(cell)
    if(!animations) return
    animations.forEach((animation) => animation.cancel())
    running.delete(cell)
    held.get(cell)?.forEach((_, part) => part.style.width = '')
    held.delete(cell)
    cell.style.height = ''
    cell.style.zIndex = ''
    delete bodyOf(cell).dataset.resizing
}

// The part that changes size, the cell itself when nothing inside is marked
export function bodyOf(cell: HTMLElement): HTMLElement {
    return cell.querySelector<HTMLElement>('[data-flip-body]') ?? cell
}
