import type { Note } from '#lib/schemas/notes.ts';

// Who may do what with a note | the server refuses by these rules, the app hides what they refuse

type Members = Pick<Note, 'owner' | 'shared' | 'linkMode' | 'linked'>

export function canSee(note: Members, user: string) {
    return note.owner === user || note.shared.includes(user) || !!note.linkMode && note.linked.includes(user)
}

// People who joined through a read only link only look
export function canEdit(note: Members, user: string) {
    return note.owner === user || note.shared.includes(user) || note.linkMode === 'write' && note.linked.includes(user)
}

// Locked notes stay private and hold no files | a locked one can always be unlocked
export function canLock(note: Omit<Members, 'linked'> & Pick<Note, 'sealed' | 'images' | 'attachments'>, user: string) {
    return note.owner === user && (!!note.sealed || !note.shared.length && !note.linkMode && !note.images.length && !note.attachments.length)
}
