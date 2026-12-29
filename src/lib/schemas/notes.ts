import { NOTE_COLORS, type NoteColor } from '#lib/note_colors.ts';
import { LIMITS } from '#lib/schema_limits.ts';
import { idSchema, limitedText, type RecordModel } from '#lib/schemas/base.ts';
import z from 'zod';

// COLORS ===================================================================
export type { NoteColor };
export const noteColorSchema = z.enum(NOTE_COLORS).or(z.literal(''));



// LABELS ===================================================================
export const labelNameSchema = limitedText('Label', LIMITS.LABEL_NAME).trim().min(1, 'Label needs a name.');

export type Label = RecordModel & {
    owner: string;
    name: string;
    color: NoteColor;
    autoColor: boolean;         // Colors the notes it sits on
    colorPriority: number;      // Lowest wins among auto colors
}



// NOTES ===================================================================
export type NoteContent = z.infer<typeof noteContentSchema>;
export const noteContentSchema = z.object({
    title: limitedText('Title', LIMITS.NOTE_TITLE).trim(),
    body: limitedText('Text', LIMITS.NOTE_BODY), // Markdown, checklists included
    color: noteColorSchema,
    colorDefault: z.boolean().optional(),      // The color came from the account's default, auto color labels still win over it
    labels: z.array(idSchema).max(LIMITS.NOTE_LABELS, `A note carries at most ${LIMITS.NOTE_LABELS} labels.`),
    pinned: z.boolean(),
    archived: z.boolean()
});

// A locked body as the browser encrypted it, see #lib/notes/note_lock.svelte.ts
export const sealedSchema = limitedText('Locked text', LIMITS.NOTE_SEALED).regex(/^v1\.[\w-]{8,32}\.[\w-]{16}\.[\w-]+$/, 'Locked text is malformed.');

// The two fields that hold files
export const fileFieldSchema = z.enum(['images', 'attachments']);
export type FileField = z.infer<typeof fileFieldSchema>;

// Name pocketbase gave an uploaded file
export const fileNameSchema = limitedText('File name', LIMITS.FILE_NAME).regex(/^[\w.-]+$/, 'File name may only contain letters, numbers, dots, underscores and dashes.');

// Deleted or left in one go
export const removalSchema = z.array(idSchema).max(LIMITS.NOTE_REMOVALS);

// Zero until the note gets dragged, it sorts by its creation time until then
export const notePositionSchema = z.number().min(0).max(LIMITS.NOTE_POSITION);

// Per stored file name | attachments keep the name they came with, the stored one carries a random suffix
export type FileInfo = Record<string, { bytes: number, name?: string }>

export type Note = RecordModel & NoteContent & {
    owner: string;
    position: number; // Order in a manual sort
    images: string[]; // Uploaded through /api/notes/[id]/images, never part of a draft
    attachments: string[]; // Uploaded through /api/notes/[id]/attachments, likewise
    fileInfo: FileInfo | null; // Sizes of both, what storage limits count
    shared: string[]; // People who may see and edit it besides the owner
    sealed: string; // The encrypted body of a locked note, its body stays empty meanwhile
    linkMode: NoteLinkMode; // Empty while the note has no link
    linked: string[]; // People who joined through the link
    linkToken?: string; // Hidden in pocketbase, only the server reads it
    unreadable?: boolean; // Browser only, a locked note whose text isn't decrypted
}

// What anyone holding a note's link may do with it
export type NoteLinkMode = '' | 'read' | 'write'

// A note as a visitor without an account sees it through the link
export type LinkedNote = Pick<Note, 'id' | 'title' | 'body' | 'color' | 'images' | 'attachments' | 'fileInfo' | 'updated'> & { mode: NoteLinkMode, owner: string }

// What the others on a shared note get to know about someone | people met only through a link can't be picked for sharing
export type Person = { id: string, name: string, viaLink?: boolean }
