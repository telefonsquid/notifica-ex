<script lang="ts">
    import { safeAction } from '#lib/safe_action.ts';
    import type { Stack } from '#lib/schemas/stacks.ts';
    import { tip } from '#lib/tooltip.svelte.ts';
    import InlineInput from '#lib/ui/InlineInput.svelte';
    import { ChevronsDownUp, Layers, LayersMinus, LayersPlus } from '@lucide/svelte';
    import { dissolve } from '#lib/grid/stack_actions.ts';
    import { renameStack } from '#api/stacks.remote.ts';

    /*
        Heads a fanned out stack across the whole grid: its name to rename in place, a switch that lets
        clicks on other notes add them, and the ways back, folding it up or taking it apart.
    */

    // PROPS
    let {
        stack,
        adding,
        onadd,
        onfold
    }: {
        stack: Stack
        adding: boolean                 // clicks on loose notes add them
        onadd: () => void               // switches adding on and off
        onfold: () => void
    } = $props()

    // The page folds once the stack is gone from its list, folding earlier sends the notes off and back
    const unstack = () => dissolve(stack)
</script>

<!-- The row sits at the top, the name glides in from the folded stack's caption while the body grows around it -->
<div class="head rounded-card" data-flip-body data-flip-card>
    <div class="flex items-center gap-2 py-1.5 pr-1.5 pl-2">
        <Layers class="extra size-4 shrink-0 text-ink-faint" />
        <InlineInput
            value={stack.name}
            label="Stack name"
            placeholder="Stack"
            class="type-title flex-1 truncate rounded-control px-1 py-1 text-ink placeholder:text-ink-faint focus:bg-card"
            data-flip-part="title"
            onsave={(name) => safeAction(renameStack({ id: stack.id, name }))}
        />
        <button class={['extra icon-button', adding && 'adding']} aria-label="Add to stack" aria-pressed={adding} onclick={onadd} {@attach tip('Add to stack')}><LayersPlus class="size-4" /></button>
        <button class="extra icon-button" aria-label="Unstack" onclick={unstack} {@attach tip('Unstack')}><LayersMinus class="size-4" /></button>
        <button class="extra icon-button" aria-label="Fold stack" onclick={onfold} {@attach tip('Fold')}><ChevronsDownUp class="size-4" /></button>
    </div>
</div>

<style>
    /* What only the head has fades in once it grew out of the caption */
    .head :global(.extra) {
        animation: fade-in var(--duration-base) var(--ease-out) var(--duration-fast) backwards;
    }

    .adding {
        background: var(--theme-accent-soft);
        color: var(--theme-accent);
    }

    @keyframes fade-in {
        from { opacity: 0; }
    }
</style>
