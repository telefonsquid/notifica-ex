import { LIMITS } from '#lib/schema_limits.ts';
import { idSchema, limitedText, type RecordModel } from '#lib/schemas/base.ts';
import z from 'zod';

// STACKS ===================================================================
// Empty shows as Stack
export const stackNameSchema = limitedText('Stack name', LIMITS.STACK_NAME).trim();

// A new stack needs two, one can join a stack that exists
export const stackNotesSchema = z.array(idSchema).min(1, 'Pick a note to stack.').max(LIMITS.STACK_NOTES, `A stack holds at most ${LIMITS.STACK_NOTES} notes.`);

// The notes of a stack in a new order
export const stackOrderSchema = z.array(idSchema).min(1, 'The stack has no notes.').max(LIMITS.STACK_NOTES, `A stack holds at most ${LIMITS.STACK_NOTES} notes.`);

// Belongs to whoever stacked it | the notes in it may be shared, the stack never is
export type Stack = RecordModel & {
    owner: string;
    name: string;
    notes: string[];        // A note sits in at most one stack of each person
}
