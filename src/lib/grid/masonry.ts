import { withoutLeaving } from '#lib/grid/relayout.ts';
import type { Attachment } from 'svelte/attachments';

/*
    Notes tile without holes: each one takes the highest free spot, in order. A card that only changes height keeps its column.
    CSS still decides the columns, this module stacks every cell in the one row and pushes it down by a top margin.
    Rows of a pixel each ran out past 10000 px in Firefox, its grids end there and the rest piled up.
*/



// PACK | glide() runs it too, so cards glide straight to their packed place
// Anchored keeps the first card on screen where it was, the observers ask for it
export function pack(grid: HTMLElement, anchored = false){
    const cells = [...grid.children].filter((cell): cell is HTMLElement => cell instanceof HTMLElement)
    const style = getComputedStyle(grid)
    const columns = columnsOf(grid, cells, style)
    const gap = Math.round(parseFloat(style.getPropertyValue('--note-row-gap')) || 0)

    // An open card shows its full label tabs, on the edge the settings picked
    const openGap = Math.round(parseFloat(style.getPropertyValue('--note-open-gap')) || 0)
    const room = Math.max(0, openGap - gap)
    const roomBelow = document.documentElement.dataset.labels === 'bottom'

    // Leaving cards float above the grid and keep no spot | a placed one would measure from its old spot
    const placed = cells.filter((cell) => cell.dataset.floating === undefined)
    cells.forEach((cell) => { if(cell.dataset.floating !== undefined) placements.delete(cell) })
    const heights = withoutLeaving(grid, () => placed.map((cell) => Math.ceil(cell.offsetHeight)))
    const spans = placed.map((cell) => spanOf(cell, columns))

    // Same cards in the same order keep their columns, a card that only changed height would reshuffle all after it
    const layout = `${columns}|${placed.map((cell, index) => `${cell.dataset.flip}:${spans[index]}`).join(',')}`
    const keep = grid.dataset.layout === layout
    grid.dataset.layout = layout

    // Nothing changed size, like a box swapped for a card of the same height
    const sizes = `${heights.join()}|${gap}|${room}|${roomBelow}|${placed.findIndex((cell) => cell.classList.contains('wide'))}`
    if(keep && packedSizes.get(grid) === sizes) return
    packedSizes.set(grid, sizes)

    const anchor = anchored ? anchorOf(grid, placed) : undefined
    const anchorTop = anchor && placements.get(anchor)?.top

    // Every column remembers where it ends | a wide card needs neighbours that are free at once
    const bottoms: number[] = new Array(columns).fill(0)
    const tops: number[] = []
    placed.forEach((cell, index) => {
        const span = spans[index]
        const kept = placements.get(cell)?.column

        let column = 0, top = Infinity
        if(keep && kept !== undefined && kept + span <= columns){
            column = kept
            top = Math.max(...bottoms.slice(kept, kept + span))
        } else {
            for(let start = 0; start + span <= columns; start++){
                const free = Math.max(...bottoms.slice(start, start + span))
                if(free < top) [column, top] = [start, free]
            }
        }

        const open = cell.classList.contains('wide')
        if(open && !roomBelow && top > 0) top += room

        place(cell, { column, top, end: cell.dataset.full !== undefined ? `span ${span}` : '' })
        tops[index] = top
        bottoms.fill(top + heights[index] + gap + (open && roomBelow ? room : 0), column, column + span)
    })

    // BACKDROPS | a fanned stack's tint reaches from its head to its foot
    placed.forEach((cell, index) => {
        const end = cell.dataset.spanTo ? placed.findIndex((other) => other.dataset.flip === cell.dataset.spanTo) : -1
        if(end >= 0) cell.style.setProperty('--span-height', `${tops[end] + heights[end] - tops[index]}px`)
    })

    if(grid.style.minHeight) grid.style.minHeight = ''      // Held while the columns were counted
    if(grid.dataset.packed === undefined) grid.dataset.packed = ''

    // Cards above the screen that changed size would otherwise push the page under the reader
    // Counted from the placements, asking the page would lay it out twice per frame
    const shift = anchor && anchorTop !== undefined ? placements.get(anchor)!.top - anchorTop : 0
    if(Math.abs(shift) >= 1 && !movesItself(grid)) scrollBy({ top: shift, behavior: 'instant' })
}

// Where each cell sits, kept here since reading it back from the styles costs more than all the rest
type Placement = { column: number, top: number, end: string }
const placements = new WeakMap<HTMLElement, Placement>()
const packedSizes = new WeakMap<HTMLElement, string>()

// Only what changed, a write alone already costs a layout of the grid
function place(cell: HTMLElement, { column, top, end }: Placement){
    const now = placements.get(cell)
    if(now?.column !== column) cell.style.gridColumnStart = `${column + 1}`
    if(now?.top !== top) cell.style.marginTop = `${top}px`
    if(now?.end !== end) cell.style.gridColumnEnd = end
    if(!now) cell.style.gridRow = '1'
    placements.set(cell, { column, top, end })
}

function unplace(cell: HTMLElement){
    Object.assign(cell.style, { gridRow: '', gridColumnStart: '', gridColumnEnd: '', marginTop: '' })
    placements.delete(cell)
}

// Tracks each grid had when its columns were last counted
const counted = new WeakMap<HTMLElement, string>()

// Counted without the old placements, a card left past the last column keeps an extra one alive, squeezed to its narrowest
// The same tracks as last time hold the same columns, most packs end here
function columnsOf(grid: HTMLElement, cells: HTMLElement[], style: CSSStyleDeclaration){
    if(style.gridTemplateColumns !== counted.get(grid)){

        // Holds the page's height meanwhile, without placements it collapses and the browser scrolls to the top
        grid.style.minHeight = `${grid.offsetHeight}px`
        cells.forEach(unplace)
        packedSizes.delete(grid)
        counted.set(grid, style.gridTemplateColumns)
    }
    return counted.get(grid)!.split(' ').length
}

// A full cell crosses every column, like the head of a fanned stack | an open card as many as its styles give it
function spanOf(cell: HTMLElement, columns: number){
    if(cell.dataset.full !== undefined) return columns
    if(!cell.classList.contains('wide')) return 1
    return Math.min(columns, parseInt(getComputedStyle(cell).gridColumnEnd.replace('span', '')) || 1)
}

// The first card fully on screen
function anchorOf(grid: HTMLElement, cells: HTMLElement[]){
    if(!scrollY) return

    const gridTop = grid.getBoundingClientRect().top
    const screen = innerHeight
    return cells.find((cell) => {
        const placed = placements.get(cell)
        const top = placed ? gridTop + placed.top : -1      // New ones have no spot to keep
        return top >= 0 && top < screen
    })
}

// An open, gliding or dragged card moves the page on its own
const movesItself = (grid: HTMLElement) => !!grid.querySelector('[data-note-open], [data-resizing], [data-dragging], [data-floating]')

// MASONRY | packs again whenever a card changes size, the cards change or the window does
// Only the cards get observed: every pack changes the grid's height, and an observed grid would trip the observer's loop guard
export const masonry: Attachment<HTMLElement> = (grid) => {
    const resizes = new ResizeObserver(() => pack(grid, true))
    const watch = () => {
        resizes.disconnect()
        for(const cell of grid.children) resizes.observe(cell)
    }

    // The column count follows the grid's width, which only the window changes
    let width = grid.clientWidth
    const resized = () => {
        if(grid.clientWidth === width) return
        width = grid.clientWidth
        pack(grid)
    }
    addEventListener('resize', resized)

    // A late image grows its card, catch it even when the resize got lost to a running glide
    const loaded = () => requestAnimationFrame(() => pack(grid, true))
    grid.addEventListener('load', loaded, true)

    // Watching a cell reports its size once, before the next paint, and that is what packs them
    const changes = new MutationObserver(watch)
    changes.observe(grid, { childList: true })
    watch()

    return () => {
        resizes.disconnect()
        changes.disconnect()
        grid.removeEventListener('load', loaded, true)
        removeEventListener('resize', resized)
    }
}
