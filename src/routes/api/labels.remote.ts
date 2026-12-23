import { error } from '@sveltejs/kit';
import { LIMITS } from '#lib/schema_limits.ts';
import { idSchema } from '#lib/schemas/base.ts';
import { labelNameSchema, noteColorSchema } from '#lib/schemas/notes.ts';
import { addLabel, changeLabel, dropLabel, labelsOf } from '#lib/server/labels.ts';
import { getAllOwned, updateOnePartial } from '#lib/server/queries.ts';
import { command, query } from '#lib/server/remote_function_error_trace.ts';
import { unwrap } from '#lib/server/result.ts';
import { signedIn } from '#lib/server/signed_in.ts';
import { z } from 'zod';
import { getNotes } from '#api/notes.remote.ts';

// LABELS ============================================================
export const getLabels = query(async () => {

    const me = signedIn()
    return labelsOf(me.id)

});

export const createLabel = command(z.object({ name: labelNameSchema, color: noteColorSchema }), async ({ name, color }) => {

    const me = signedIn()
    const label = await addLabel(me.id, { name, color })

    await getLabels().refresh()
    return label

});

export const updateLabel = command(z.object({ id: idSchema, name: labelNameSchema.optional(), color: noteColorSchema.optional(), autoColor: z.boolean().optional() }), async ({ id, ...changes }) => {

    const me = signedIn()
    const label = await changeLabel(me.id, id, changes)

    await getLabels().refresh()
    return label

});

// Takes every auto color label, highest priority first
export const reorderAutoColors = command(z.array(idSchema).max(LIMITS.AUTO_COLORS), async (ids) => {

    const me = signedIn()

    const labels = unwrap(await getAllOwned('labels', me.id), 'Could not load labels.')
    const auto = new Set(labels.filter((label) => label.autoColor).map((label) => label.id))
    if(ids.length !== auto.size || !ids.every((id) => auto.has(id))) error(400, 'Labels changed meanwhile, try again.')
    await Promise.all(ids.map((id, colorPriority) => updateOnePartial('labels', id, { colorPriority })))

    await getLabels().refresh()
    return true

});

export const deleteLabel = command(idSchema, async (id) => {

    const me = signedIn()
    await dropLabel(me.id, id)

    await Promise.all([getLabels().refresh(), getNotes().refresh()])
    return true

});
