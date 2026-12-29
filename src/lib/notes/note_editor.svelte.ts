import type MarkdownEditor from '#lib/components/MarkdownEditor.svelte';

// Tiptap is heavy, so it comes once the page has settled | opening a note waits for it
let component = $state.raw<typeof MarkdownEditor>()
let loading: Promise<unknown> | undefined

export const noteEditor = {
    get component(){ return component },

    // Throws when it can't be fetched, the next call tries again
    load(){
        loading ??= import('#lib/components/MarkdownEditor.svelte').then((module) => component = module.default).catch(() => {
            loading = undefined
            throw new Error('Could not load the editor, try again.')
        })
        return loading
    },

    preload(){
        const load = () => noteEditor.load().catch(() => {})
        if('requestIdleCallback' in window) requestIdleCallback(load)
        else setTimeout(load, 1000)     // Safari
    }
}
