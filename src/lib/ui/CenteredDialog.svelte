<script lang="ts">
    import { duration, easing, rise, sink } from '#lib/motion.ts';
    import { Dialog } from 'bits-ui';
    import type { Snippet } from 'svelte';
    import { fade } from 'svelte/transition';

    // A small card in the middle of a dimmed page | the content brings the Dialog.Title and focuses what it wants

    // PROPS
    let { open, onclose, children }: {
        open: boolean
        onclose: () => void         // Escape or a click beside the card
        children: Snippet
    } = $props()
</script>

<Dialog.Root {open} onOpenChange={(open) => { if(!open) onclose() }}>
    <Dialog.Portal>
        <Dialog.Overlay forceMount>
            {#snippet child({ props, open })}
                {#if open}
                    <div {...props} class="scrim fixed inset-0 z-[90]" transition:fade={{ duration: duration('base'), easing: easing('out') }}></div>
                {/if}
            {/snippet}
        </Dialog.Overlay>
        <Dialog.Content forceMount onOpenAutoFocus={(event) => event.preventDefault()}>
            {#snippet child({ props, open })}
                {#if open}
                    <div {...props} class="fixed inset-0 z-[91] grid place-items-center p-gutter outline-none" onclick={(event) => { if(event.target === event.currentTarget) onclose() }}>
                        <div class="w-full max-w-sm rounded-card border border-line-strong bg-raised p-card text-ink shadow-2xl" in:rise={{ duration: 'base', easing: 'spring' }} out:sink>
                            {@render children()}
                        </div>
                    </div>
                {/if}
            {/snippet}
        </Dialog.Content>
    </Dialog.Portal>
</Dialog.Root>
