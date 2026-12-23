import { lastPriority } from '#lib/auto_colors.ts';
import { randomLabelColor } from '#lib/note_colors.ts';
import { labelNameSchema, type Label } from '#lib/schemas/notes.ts';
import { deleteOne, getAllOwned, getOwned, insertOnePartial, updateOnePartial } from '#lib/server/queries.ts';
import { unwrap } from '#lib/server/result.ts';

// LOOKUP =====================================================================================================
export async function labelsOf(owner: string) {
    return unwrap(await getAllOwned('labels', owner, { sort: 'name' }), 'Could not load labels.')
}

// By id, else by name in any case
export function findLabel(labels: Label[], wanted: string) {
    return labels.find((label) => label.id === wanted) ?? labels.find((label) => label.name.toLowerCase() === wanted.toLowerCase())
}

// Names or ids to ids of the owner's labels | unknown names become new labels and join known
export async function labelIds(owner: string, wanted: string[], known: Label[]) {
    const ids = new Set<string>()
    for(const name of wanted){
        const found = findLabel(known, name)
        if(found){ ids.add(found.id); continue }

        const label = unwrap(await insertOnePartial('labels', { name: labelNameSchema.parse(name), color: randomLabelColor(), owner }), `Could not create the label ${name}.`)
        known.push(label)
        ids.add(label.id)
    }
    return [...ids]
}



// CHANGING ===================================================================================================
const TAKEN = 'A label with that name already exists.'

export async function addLabel(owner: string, label: Pick<Label, 'name' | 'color'>) {
    return unwrap(await insertOnePartial('labels', { ...label, owner }), TAKEN)
}

export async function changeLabel(owner: string, id: string, changes: Partial<Pick<Label, 'name' | 'color' | 'autoColor'>>) {

    const current = unwrap(await getOwned('labels', id, owner), 'Label not found.')

    // Switched on, it joins the priority chart at the bottom
    const joining = changes.autoColor && !current.autoColor
    const place = joining ? { colorPriority: lastPriority(await labelsOf(owner)) + 1 } : {}

    return unwrap(await updateOnePartial('labels', id, { ...changes, ...place }), TAKEN)
}

// Pocketbase takes the id off every note that carried it
export async function dropLabel(owner: string, id: string) {
    unwrap(await getOwned('labels', id, owner), 'Label not found.')
    unwrap(await deleteOne('labels', id), 'Could not delete the label.')
}
