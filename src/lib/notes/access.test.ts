import { canEdit, canLock, canSee } from '#lib/notes/access.ts';
import { describe, expect, test } from 'bun:test';

const note = { owner: 'owner', shared: ['friend'], linkMode: '' as const, linked: ['guest'], sealed: '', images: [], attachments: [] }

describe('note access', () => {
    test('owner and collaborators see and edit, nobody else', () => {
        for(const user of ['owner', 'friend']){
            expect(canSee(note, user)).toBe(true)
            expect(canEdit(note, user)).toBe(true)
        }
        expect(canSee(note, 'stranger')).toBe(false)
        expect(canEdit(note, 'stranger')).toBe(false)
    })

    test('people from a link lose access once it is off, a read link never lets them edit', () => {
        expect(canSee(note, 'guest')).toBe(false)
        expect(canSee({ ...note, linkMode: 'read' }, 'guest')).toBe(true)
        expect(canEdit({ ...note, linkMode: 'read' }, 'guest')).toBe(false)
        expect(canEdit({ ...note, linkMode: 'write' }, 'guest')).toBe(true)
    })

    test('someone taken off the share list still sees a note they also joined by link', () => {
        const both = { ...note, linkMode: 'read' as const, linked: ['friend'] }
        expect(canSee({ ...both, shared: [] }, 'friend')).toBe(true)
        expect(canSee({ ...both, shared: [], linkMode: '' }, 'friend')).toBe(false)
    })

    test('only the owner locks, and only a private note without files', () => {
        const own = { ...note, shared: [] }
        expect(canLock(own, 'owner')).toBe(true)
        expect(canLock(note, 'friend')).toBe(false)
        expect(canLock(note, 'owner')).toBe(false)
        expect(canLock({ ...own, linkMode: 'read' }, 'owner')).toBe(false)
        expect(canLock({ ...own, images: ['a.webp'] }, 'owner')).toBe(false)
        expect(canLock({ ...own, attachments: ['a.zip'] }, 'owner')).toBe(false)
    })

    test('a locked note can always be unlocked', () => {
        expect(canLock({ ...note, sealed: 'x' }, 'owner')).toBe(true)
    })
})
