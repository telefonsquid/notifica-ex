<script lang="ts">
    import { duration, easing, emerge, rise, sink } from '#lib/motion.ts';
    import { Dialog } from 'bits-ui';
    import type { Snippet } from 'svelte';
    import type { ClassValue, HTMLAttributes } from 'svelte/elements';
    import { fade } from 'svelte/transition';

    // A card in the middle of a dimmed page | the content brings the Dialog.Title and focuses what it wants

    // PROPS
    let {
        open,
        onclose,
        onescape,
        anchor,
        class: look = 'max-w-sm bg-raised p-card',
        children,
        ...panel
    }: {
        open: boolean
        onclose: () => void                         // Escape or a click beside the card
        onescape?: (event: KeyboardEvent) => void   // hears Escape first, a prevented one keeps the card open
        anchor?: HTMLElement | null                 // the button the card grows out of and shrinks back into
        class?: ClassValue                          // width, surface and layout of the card
        children: Snippet
    } & Omit<HTMLAttributes<HTMLDivElement>, 'class' | 'children'> = $props()

    // MOTION
    const enter = (node: Element) => anchor ? emerge(node, { anchor }) : rise(node, { duration: 'base', easing: 'spring' })
    const leave = (node: Element) => anchor ? emerge(node, { anchor, leaving: true }) : sink(node)

    function returnFocus(event: Event){
        if(!anchor) return
        event.preventDefault()
        anchor.focus({ preventScroll: true })
    }
</script>

<Dialog.Root {open} onOpenChange={(open) => { if(!open) onclose() }}>
    <Dialog.Portal>
        <Dialog.Overlay forceMount>
            {#snippet child({ props, open })}
                {#if open}
                    <div {...props} class="scrim fixed inset-0 z-[72]" transition:fade={{ duration: duration('base'), easing: easing('out') }}></div>
                {/if}
            {/snippet}
        </Dialog.Overlay>
        <Dialog.Content forceMount onOpenAutoFocus={(event) => event.preventDefault()} onCloseAutoFocus={returnFocus} onEscapeKeydown={onescape}>
            {#snippet child({ props, open })}
                {#if open}
                    <div {...props} class="fixed inset-0 z-[73] grid place-items-center p-gutter outline-none" onclick={(event) => { if(event.target === event.currentTarget) onclose() }}>
                        <div {...panel} class={['w-full rounded-card border border-line-strong text-ink shadow-2xl', look]} in:enter out:leave>
                            {@render children()}
                        </div>
                    </div>
                {/if}
            {/snippet}
        </Dialog.Content>
    </Dialog.Portal>
</Dialog.Root>
