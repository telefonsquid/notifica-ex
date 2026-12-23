import { contentOf } from '#lib/notes/notes.ts';
import type { Note } from '#lib/schemas/notes.ts';
import { ownLabels, requireNote } from '#lib/server/note_access.ts';
import { duplicateWithFiles } from '#lib/server/note_files.ts';
import { placeBeside } from '#lib/server/stacks.ts';

// Copies leave reminders and sharing behind | someone else's labels stay with them, a stack takes the copy right behind the original
export async function duplicateFor(user: string, id: string): Promise<Note> {

    const stored = await requireNote(id, user)

    const content = contentOf(stored)
    const labels = await ownLabels(user, content.labels)
    const copy = await duplicateWithFiles(stored, { ...content, labels, owner: user, sealed: stored.sealed })

    await placeBeside(user, id, copy.id)
    return copy
}
