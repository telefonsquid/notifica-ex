<script lang="ts">
    import { autoColorOrder, shownColor } from '#lib/auto_colors.ts';
    import { longPress } from '#lib/long_press.ts';
    import type { Label, Note } from '#lib/schemas/notes.ts';
    import type { Stack } from '#lib/schemas/stacks.ts';
    import { stackName } from '#lib/grid/stacks.ts';
    import { tip } from '#lib/tooltip.svelte.ts';
    import { Check } from '@lucide/svelte';
    import type { Snippet } from 'svelte';

    /*
        A folded stack in the grid: its head note as it looks anywhere else, the stack's name above it and
        the next notes peeking out behind, slipped and turned a little. Hovered they lean apart, a click fans it out.
    */

    // PROPS
    let {
        stack,
        top,
        members,
        matching = members.length,
        labels,
        selected = false,
        onopen,
        onselect,
        onlongpress,
        children
    }: {
        stack: Stack
        top: Note                       // the head note, rendered in front
        members: Note[]
        matching?: number               // how many of them the view and search show
        labels: Label[]
        selected?: boolean
        onopen?: () => void             // fans the stack out or joins the selection
        onselect?: () => void           // the select button on a hovered stack
        onlongpress?: () => void        // mouse only, a finger opens the context menu instead
        children: Snippet               // the head note's card
    } = $props()

    let order = $derived(autoColorOrder(labels))
    let behind = $derived(members.filter((note) => note.id !== top.id).slice(0, 2).map((note) => shownColor(note, order)))
    let name = $derived(stackName(stack))
    let count = $derived(matching < members.length ? `${matching} of ${members.length}` : `${members.length}`)
</script>

<!-- The sheets behind sit inside the cell's box, the masonry only counts the caption and the front note -->
<div class="stack relative isolate flex flex-col gap-1.5" data-flip-body {@attach longPress(() => true, () => onlongpress?.())}>

    <!-- CAPTION | the stack's own name over its notes, not on them -->
    <!-- The name turns into the head's name field when the stack fans out, the padding matches it -->
    <header class="caption flex items-baseline gap-2 pr-1" data-stack-caption>
        <span class="type-title -my-1 truncate p-1 text-ink" data-flip-part="title">{name}</span>
        <span class="type-meta ml-auto shrink-0 text-ink-faint tabular-nums">{count}</span>
    </header>

    <div class="pile relative">
        {#each behind as shade, index (index)}
            <div class={['sheet note-surface absolute inset-0 rounded-card border border-line', `sheet-${index + 1}`]} data-note={shade || undefined} aria-hidden="true"></div>
        {/each}

        <!-- FRONT | the head note as is, the cover takes its clicks -->
        <div class="front" inert data-stays data-stack-front>{@render children()}</div>

        <!-- SELECT | on the corner like a note's, it picks every note of the stack -->
        <button
            class={['select-mark absolute -top-2 -right-2 z-20 grid size-6 place-items-center rounded-full border', selected ? 'selected border-accent bg-accent text-on-accent shadow-md' : 'border-line-strong bg-raised text-ink-faint hover:text-accent']}
            aria-label={selected ? 'Deselect stack' : 'Select stack'}
            aria-pressed={selected}
            onclick={onselect}
            {@attach tip(selected ? 'Deselect' : 'Select')}
        >
            <Check class="size-3.5" strokeWidth={3} />
        </button>
    </div>

    <button class="cover absolute inset-0 z-10" aria-label={`Open stack ${name}`} aria-pressed={selected || undefined} onclick={onopen}></button>
</div>

<style>
    /* SHEETS | slipped down and turned, as if dropped on top of each other */
    .sheet {
        transition: translate var(--duration-base) var(--ease-out), rotate var(--duration-base) var(--ease-out);
        animation: slip-out var(--duration-base) var(--ease-out) var(--duration-base) backwards;
    }

    /* Sheets slip out from under the front once the folding notes landed */
    @keyframes slip-out {
        from {
            translate: 0 0;
            rotate: 0deg;
        }
    }

    .sheet-1 {
        z-index: -1;
        translate: 0.3rem 0.35rem;
        rotate: 1.5deg;
    }

    .sheet-2 {
        z-index: -2;
        translate: -0.25rem 0.55rem;
        rotate: -2deg;
    }

    .front {
        transition: translate var(--duration-base) var(--ease-out), rotate var(--duration-base) var(--ease-out), scale var(--duration-fast) var(--ease-out);
    }

    /* Hovered the sheets lean apart, the front one lifts a little */
    .stack:hover .front {
        translate: 0 -0.15rem;
        rotate: -0.5deg;
    }

    .stack:hover .sheet-1 {
        translate: 0.75rem 0.5rem;
        rotate: 3.5deg;
    }

    .stack:hover .sheet-2 {
        translate: -0.7rem 0.7rem;
        rotate: -4deg;
    }

    .stack:has(> .cover:active) .front {
        scale: 0.985;
    }

    /* SELECT MARK | stays while selected, else shows on hover only */
    .select-mark {
        transition: opacity var(--duration-fast) var(--ease-out);
    }

    .select-mark:not(.selected) {
        opacity: 0;
        pointer-events: none;
    }

    .stack:hover .select-mark,
    .stack:focus-within .select-mark {
        opacity: 1;
        pointer-events: auto;
    }

    /* Fingers select by long press, a tap leaves focus behind that would show it */
    @media (hover: none) {
        .select-mark:not(.selected) { display: none; }
    }
</style>
