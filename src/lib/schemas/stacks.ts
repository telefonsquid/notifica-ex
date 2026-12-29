import { LIMITS } from '#lib/schema_limits.ts';
import { idSchema, limitedText, type RecordModel } from '#lib/schemas/base.ts';
import z from 'zod';

// Empty shows as Stack
export const stackNameSchema = limitedText('Stack name', LIMITS.STACK_NAME).trim();

// One note can join a stack that exists, a new one needs STACK_LEAST
export const stackNotesSchema = z.array(idSchema).min(1, 'Pick a note to stack.').max(LIMITS.STACK_NOTES, `A stack holds at most ${LIMITS.STACK_NOTES} notes.`);

// Fewer notes are no stack
export const STACK_LEAST = 2;
export const isStack = (notes: unknown[]) => notes.length >= STACK_LEAST;

// Belongs to whoever stacked it | the notes in it may be shared, the stack never is
export type Stack = RecordModel & {
    owner: string;
    name: string;
    notes: string[];        // A note sits in at most one stack of each person
}
