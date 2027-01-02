import { GB, LIMITS, MB } from '#lib/schema_limits.ts';
import type { FileInfo } from '#lib/schemas/notes.ts';
import type { FileLimits, LimitOverrides } from '#lib/schemas/users.ts';

export const DEFAULT_LIMITS: FileLimits = {
    attachments: true,
    attachmentBytes: LIMITS.UPLOAD_BYTES,
    imageBytes: 15 * MB,
    storageBytes: GB,
    noteChars: 20_000,
    aiAccess: true
}

export function effectiveLimits(defaults: FileLimits, overrides?: LimitOverrides | null): FileLimits {
    return { ...defaults, ...overrides }
}

// Text that was there before may stay, a lowered limit only keeps it from growing
export function longestText(limits: Pick<FileLimits, 'noteChars'>, stored = 0) {
    return Math.max(limits.noteChars, stored)
}

// Room a locked body needs, encrypted text runs up to four times longer
export function sealedLength(chars: number) {
    return chars * 4 + 1000
}

export function usedBytes(notes: { fileInfo?: FileInfo | null }[]) {
    let total = 0
    for(const note of notes){
        for(const file of Object.values(note.fileInfo ?? {})) total += file.bytes
    }
    return total
}

export function formatBytes(bytes: number) {
    if(bytes < 1024) return `${bytes} B`
    if(bytes < MB) return `${Math.round(bytes / 1024)} KB`
    if(bytes < GB) return `${round(bytes / MB)} MB`
    return `${round(bytes / GB)} GB`
}

// One decimal while the number is small, whole above that
function round(value: number) {
    return value < 100 ? Math.round(value * 10) / 10 : Math.round(value)
}
