import { page } from '$app/state';
import { longestText } from '#lib/limits.ts';
import { asOwnNote, claimTab, fitted, forgetDraft, oneAtATime, orphanedDrafts, restoreOf } from '#lib/notes/drafts.ts';
import { kept } from '#lib/notes/note_list.ts';
import { notify } from '#lib/notifications.svelte.ts';
import { safeAction } from '#lib/safe_action.ts';
import type { Label, Note } from '#lib/schemas/notes.ts';
import { createNote, updateNote } from '#api/notes.remote.ts';

// Hands what pages now gone left behind to the server | a failed one stays for the next load
export async function restoreDrafts(notes: () => Note[], labels: () => Label[], me: string){
    claimTab()

    const restored = await oneAtATime(async () => {
        let count = 0

        for(const { key, draft } of await orphanedDrafts(me)){
            const action = restoreOf(draft, notes())
            if(action === 'drop'){
                forgetDraft(key)
                continue
            }

            const stored = notes().find((note) => note.id === draft.id)
            const owned = stored?.owner === me
            const most = longestText(page.data.limits, action === 'update' ? stored?.body.length : 0)
            const known = labels().map((label) => label.id)
            const sent = action === 'update'
                ? kept(updateNote({ id: draft.id!, ...fitted(draft.content, most, owned ? known : undefined) }))
                : kept(createNote(fitted(asOwnNote(draft.content, !draft.id || owned), most, known)))

            if(await safeAction(sent)){
                forgetDraft(key)
                count++
            }
        }
        return count
    })

    if(restored) notify(restored === 1 ? 'Restored an unsaved note.' : `Restored ${restored} unsaved notes.`, { type: 'info' })
}
