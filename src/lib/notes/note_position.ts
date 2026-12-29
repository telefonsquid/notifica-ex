import { parseTimestamp } from '#lib/timestamps.ts';
import type { Note } from '#lib/schemas/notes.ts';
import type { ViewSort } from '#lib/schemas/views.ts';

// Creation time stands in until a drag gives the note a place of its own
export function positionOf(note: Note): number {
    return note.position || parseTimestamp(note.created)?.getTime() || 0
}

// A dropped note lands halfway between its new neighbours | either side may be missing at the ends, on top it stays behind now so the next new note still lands first
export function positionBetween(before: Note | undefined, after: Note | undefined, direction: ViewSort['direction']): number {
    const [higher, lower] = direction === 'desc' ? [before, after] : [after, before]
    if(higher && lower) return (positionOf(higher) + positionOf(lower)) / 2
    if(higher) return positionOf(higher) / 2
    if(lower){
        const under = positionOf(lower)
        return Math.max(under + 1, Math.min(under + 60_000, Date.now()))
    }
    return Date.now()
}

// Above every other note | null while it leads already
export function topPosition(note: Note, others: Note[], now: number): number | null {
    const highest = Math.max(0, ...others.map(positionOf))
    return positionOf(note) > highest ? null : Math.max(now, highest + 1000)
}
