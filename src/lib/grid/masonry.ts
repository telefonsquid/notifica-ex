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
    const anchor = anchored ? anchorOf(grid, cells) : undefined
    const anchorTop = anchor?.getBoundingClientRect().top

    const before = new Map(cells.map((cell) => [cell, parseInt(cell.style.gridColumnStart) - 1]))
    const style = getComputedStyle(grid)
    const columns = columnsOf(grid, cells, style)
    const gap = Math.round(parseFloat(style.getPropertyValue('--note-row-gap')) || 0)

    // An open card shows its full label tabs, on the edge the settings picked
    const openGap = Math.round(parseFloat(style.getPropertyValue('--note-open-gap')) || 0)
    const room = Math.max(0, openGap - gap)
    const roomBelow = document.documentElement.dataset.labels === 'bottom'

    // Leaving cards float above the grid and keep no spot | a placed one would measure from its old spot
    const floating = cells.filter((cell) => cell.dataset.floating !== undefined)
    const placed = cells.filter((cell) => !floating.includes(cell))
    const heights = withoutLeaving(grid, () => placed.map((cell) => Math.ceil(cell.offsetHeight)))
    const spans = placed.map((cell) => spanOf(cell, columns))

    // Same cards in the same order keep their columns, a card that only changed height would reshuffle all after it
    const layout = `${columns}|${placed.map((cell, index) => `${cell.dataset.flip}:${spans[index]}`).join(',')}`
    const keep = grid.dataset.layout === layout
    grid.dataset.layout = layout

    // Every column remembers where it ends | a wide card needs neighbours that are free at once
    const bottoms: number[] = new Array(columns).fill(0)
    const tops: number[] = []
    placed.forEach((cell, index) => {
        const span = spans[index]
        const kept = before.get(cell) ?? -1

        let column = 0, top = Infinity
        if(keep && kept >= 0 && kept + span <= columns){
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

        place(cell, { gridRow: '1', gridColumnStart: `${column + 1}`, gridColumnEnd: cell.dataset.full !== undefined ? `span ${span}` : '', marginTop: `${top}px` })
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
    if(anchor && anchorTop !== undefined){
        const shift = anchor.getBoundingClientRect().top - anchorTop
        if(Math.abs(shift) >= 1) scrollBy({ top: shift, behavior: 'instant' })
    }
}

type Placement = { gridRow: string, gridColumnStart: string, gridColumnEnd: string, marginTop: string }

// Only what changed, a write alone already costs a layout of the grid
function place(cell: HTMLElement, placement: Placement){
    for(const [name, value] of Object.entries(placement) as [keyof Placement, string][]){
        if(cell.style[name] !== value) cell.style[name] = value
    }
}

// Tracks each grid had when its columns were last counted
const counted = new WeakMap<HTMLElement, string>()

// Counted without the old placements, a card left past the last column keeps an extra one alive, squeezed to its narrowest
// The same tracks as last time hold the same columns, most packs end here
function columnsOf(grid: HTMLElement, cells: HTMLElement[], style: CSSStyleDeclaration){
    if(style.gridTemplateColumns !== counted.get(grid)){

        // Holds the page's height meanwhile, without placements it collapses and the browser scrolls to the top
        grid.style.minHeight = `${grid.offsetHeight}px`
        cells.forEach((cell) => place(cell, { gridRow: '', gridColumnStart: '', gridColumnEnd: '', marginTop: '' }))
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

// The first card fully on screen | an open, gliding or dragged card moves the page itself
function anchorOf(grid: HTMLElement, cells: HTMLElement[]){
    if(!scrollY || grid.querySelector('[data-note-open], [data-resizing], [data-dragging], [data-floating]')) return
    return cells.find((cell) => {
        const { top } = cell.getBoundingClientRect()
        return top >= 0 && top < innerHeight
    })
}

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
