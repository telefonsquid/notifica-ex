import { countOpenOccurrences } from '#lib/server/occurrences.ts';
import { getAll, getCollection, importCollections, insertOnePartial, updateCollection, updateOnePartial } from '#lib/server/queries.ts';
import { unwrap } from '#lib/server/result.ts';
import type { NoteColor } from '#lib/schemas/notes.ts';
import type { CollectionModel } from 'pocketbase';
import pbSchema from '../../../pocketbase/pb_schema.json';

/*
    Changes an existing install needs to reach this release, oldest first. Each runs once and
    gets recorded in the migrations collection. A fresh install gets the whole schema instead
    and only records them.
*/

type Migration = { version: string, run: () => Promise<void> }

const MIGRATIONS: Migration[] = [
    { version: '0.3.0', run: () => addCollections('api_keys') },
    { version: '0.3.0-locked-notes', run: async () => { await addFields('notes', 'sealed'); await addFields('users', 'noteLock') } },
    { version: '0.4.0-colors', run: async () => {
        await syncSelect('labels', 'color')
        await syncSelect('notes', 'color')
        await addFields('notes', 'colorDefault')
        await addFields('users', 'noteColor')
    } },
    { version: '0.4.0-patterns', run: async () => {
        await syncColors()
        await renameColor('terrazzo', 'sakura')
        await renameColor('marble', 'subway')
        await renameColor('lava', 'sunburst')
    } },
    { version: '0.4.0-flags', run: syncColors },
    { version: '0.4.0-asexual-flag', run: async () => {
        await syncColors()
        await renameColor('agender-flag', 'asexual-flag')
    } },
    { version: '0.4.6-open-since', run: async () => {
        await addFields('reminders', 'openSince')
        await fillOpenSince()
    } },
    { version: '0.4.6-contacts', run: () => addCollections('invites', 'contacts') },
    { version: '0.4.6-note-links', run: async () => {
        await addFields('notes', 'linkMode', 'linkToken', 'linked')
        await syncRules('notes')
    } },
    { version: '0.4.6-checked-last', run: () => addFields('users', 'checkedLast') },
    { version: '0.4.6-passkeys', run: () => addCollections('passkeys') },
    { version: '0.5.0-stacks', run: () => addCollections('stacks') },
    { version: '0.5.0-selection-bar', run: () => addFields('users', 'selectionBar') },
    { version: '0.6.0-reminders-stay', run: () => addFields('users', 'remindersStay') },
    { version: '0.7.0-note-length', run: () => syncMax('notes', 'body', 'sealed') }
]



// RUNNING ====================================================================================================
export async function runMigrations() {
    const done = await completedVersions()
    for(const migration of MIGRATIONS){
        if(done.has(migration.version)) continue
        await migration.run()
        await record(migration.version)
    }
}

// The schema it got already holds what they add
export async function skipMigrations() {
    const done = await completedVersions()
    for(const migration of MIGRATIONS){
        if(!done.has(migration.version)) await record(migration.version)
    }
}

async function completedVersions() {
    const found = unwrap(await getAll('migrations', { filter: 'completed = true', fields: 'version' }), 'Could not read the migrations.')
    return new Set(found.map((migration) => migration.version))
}

async function record(version: string) {
    unwrap(await insertOnePartial('migrations', { version, completed: true }), `Could not record migration ${version}.`)
}



// STEPS ======================================================================================================

// Leaves every other collection as it is
async function addCollections(...names: string[]) {
    const added = (pbSchema as unknown as CollectionModel[]).filter((collection) => names.includes(collection.name))
    unwrap(await importCollections(added), `Could not add ${names.join(', ')}.`)
}

type Collection = 'notes' | 'users' | 'labels' | 'reminders'

// Keeps the collection's other fields, its rules and its data
async function addFields(collection: Collection, ...names: string[]) {
    const live = unwrap(await getCollection(collection), `Could not read ${collection}.`)
    const wanted = (pbSchema as unknown as CollectionModel[]).find((model) => model.name === collection)?.fields ?? []
    const missing = wanted.filter((field) => names.includes(field.name) && !live.fields.some((have) => have.name === field.name))
    if(missing.length) unwrap(await updateCollection(collection, { fields: [...live.fields, ...missing] }), `Could not add ${names.join(', ')} to ${collection}.`)
}

// New choices for a select field | values stored before stay valid
async function syncSelect(collection: Collection, name: string) {
    const live = unwrap(await getCollection(collection), `Could not read ${collection}.`)
    const wanted = (pbSchema as unknown as CollectionModel[]).find((model) => model.name === collection)?.fields.find((field) => field.name === name)
    if(!wanted?.values) return
    const fields = live.fields.map((field) => field.name === name ? { ...field, values: [...new Set([...(field.values ?? []), ...wanted.values])] } : field)
    unwrap(await updateCollection(collection, { fields }), `Could not update ${name} in ${collection}.`)
}

// Longest text a field takes
async function syncMax(collection: Collection, ...names: string[]) {
    const live = unwrap(await getCollection(collection), `Could not read ${collection}.`)
    const wanted = (pbSchema as unknown as CollectionModel[]).find((model) => model.name === collection)?.fields ?? []
    const fields = live.fields.map((field) => names.includes(field.name) ? { ...field, max: wanted.find((one) => one.name === field.name)?.max ?? field.max } : field)
    unwrap(await updateCollection(collection, { fields }), `Could not update ${names.join(', ')} in ${collection}.`)
}

// List and view rules as the schema has them | realtime follows them
async function syncRules(collection: Collection) {
    const wanted = (pbSchema as unknown as CollectionModel[]).find((model) => model.name === collection)
    if(!wanted) return
    unwrap(await updateCollection(collection, { listRule: wanted.listRule, viewRule: wanted.viewRule }), `Could not update the rules of ${collection}.`)
}

// Every select that holds a note colour
const COLOR_FIELDS = [['notes', 'color'], ['labels', 'color'], ['users', 'noteColor']] as const

// New colours of this release become valid choices
async function syncColors() {
    for(const [collection, field] of COLOR_FIELDS) await syncSelect(collection, field)
}

// A retired pattern hands its notes, labels and account defaults to the one that replaced it
async function renameColor(from: string, to: NoteColor) {
    for(const [collection, field] of COLOR_FIELDS){
        const found = unwrap(await getAll(collection, { filter: `${field} = "${from}"`, fields: 'id' }), `Could not read ${collection}.`)
        for(const record of found) unwrap(await updateOnePartial(collection, record.id, { [field]: to }), `Could not recolor ${collection} ${record.id}.`)
    }
}

// Reminders with open times learn when the oldest went off
async function fillOpenSince() {
    const found = unwrap(await getAll('reminders', { filter: 'open > 0', fields: 'id' }), 'Could not read reminders.')
    for(const reminder of found) unwrap(await countOpenOccurrences(reminder.id), `Could not recount reminder ${reminder.id}.`)
}
