<script lang="ts">
    import { addCopyButtons } from '#lib/notes/code_copy.ts';
    import { renderMarkdown } from '#lib/notes/markdown.ts';
    import type { ClassValue } from 'svelte/elements';

    // PROPS
    let { source, class: className = '' }: { source: string, class?: ClassValue } = $props()

    let html = $derived(renderMarkdown(source))

    // Again for every new text, which replaces the blocks
    function copyButtons(node: HTMLElement){
        void html
        return addCopyButtons(node)
    }
</script>

<!-- Safe to inject, the renderer escapes raw html and drops unsafe links | styles live in #lib/notes/markdown.css -->
<!-- eslint-disable-next-line svelte/no-at-html-tags -->
<div class={['markdown', className]} {@attach copyButtons}>{@html html}</div>
