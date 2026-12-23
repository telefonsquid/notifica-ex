<script lang="ts">
    import { tip } from '#lib/tooltip.svelte.ts';
    import { Check } from '@lucide/svelte';

    // On the corner of a note or a folded stack, filled once selected | the parent shows it on hover

    // PROPS
    let { selected, noun = '', onclick }: {
        selected: boolean
        noun?: string           // names what gets picked, only for screen readers
        onclick?: () => void
    } = $props()

    let action = $derived(selected ? 'Deselect' : 'Select')
</script>

<button
    class={['select-mark absolute -top-2 -right-2 z-20 grid size-6 place-items-center rounded-full border', selected ? 'selected border-accent bg-accent text-on-accent shadow-md' : 'border-line-strong bg-raised text-ink-faint hover:text-accent']}
    aria-label={`${action} ${noun}`.trim()}
    aria-pressed={selected}
    {onclick}
    {@attach tip(action)}
>
    <Check class="size-3.5" strokeWidth={3} />
</button>

<style>
    .select-mark {
        transition: opacity var(--duration-fast) var(--ease-out), color var(--duration-fast) var(--ease-out), background-color var(--duration-fast) var(--ease-out), border-color var(--duration-fast) var(--ease-out);
    }

    .select-mark:not(.selected) {
        opacity: 0;
        pointer-events: none;
    }

    /* Fingers select by long press, a tap leaves focus behind that would show it */
    @media (hover: none) {
        .select-mark:not(.selected) { display: none; }
    }
</style>
