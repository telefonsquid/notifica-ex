<script lang="ts">
    import { copyText } from '#lib/clipboard.ts';
    import { unfold } from '#lib/motion.ts';
    import { tip } from '#lib/tooltip.svelte.ts';
    import { Copy, X } from '@lucide/svelte';

    // A key or link right after it was made | stays until dismissed, the server keeps only its hash

    // PROPS
    let { secret, noun, hint, onclose }: {
        secret: string
        noun: string            // names it on the copy button
        hint: string
        onclose: () => void
    } = $props()
</script>

<div class="grid gap-3 rounded-card border border-accent bg-card p-card" transition:unfold>
    <div class="flex items-start justify-between gap-3">
        <p class="text-ink">{hint}</p>
        <button type="button" class="icon-button" aria-label="Close" onclick={onclose}><X class="size-4" /></button>
    </div>
    <div class="flex items-center gap-2 rounded-control bg-raised py-2 pr-2 pl-4">
        <code class="min-w-0 flex-1 break-all text-ink">{secret}</code>
        <button type="button" class="icon-button" aria-label={`Copy ${noun}`} onclick={() => copyText(secret)} {@attach tip(`Copy ${noun}`)}><Copy class="size-4" /></button>
    </div>
</div>
