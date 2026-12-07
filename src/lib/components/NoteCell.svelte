<script lang="ts">
    import type { NoteOpening } from '#lib/grid/note_opening.svelte.ts';
    import type { Snippet } from 'svelte';
    import type { TransitionConfig } from 'svelte/transition';

    /*
        One cell of the note grid: where a card sits, glides, floats over the dimmed page and lands back.
        The new note's cell is one too, it floats without a spot of its own and leaves the way it came.
    */

    type Transition<T> = (node: HTMLElement, args: T) => TransitionConfig
    type Entering = { id: string, index: number }

    // PROPS
    let {
        id,
        opening,
        open = false,
        fresh = false,
        faded = false,
        stack,
        full = false,
        spanTo,
        from,
        fixed = false,
        intro = () => ({}),
        introArgs,
        outro,
        children,
        ...events
    }: {
        id: string                                  // its data-flip, what glides follow
        opening: NoteOpening
        open?: boolean
        fresh?: boolean                             // the new note, which leaves even when the whole grid goes
        faded?: boolean                             // a note the view would hide, shown inside its fanned stack
        stack?: string                              // the fanned stack it belongs to
        full?: boolean                              // crosses every column, the head and foot of a fanned stack
        spanTo?: string                             // the head's foot, the panel behind the stack reaches down to it
        from?: string                               // the cell it replaces when new, a folded stack's head note
        fixed?: boolean                             // stays still while the others wiggle
        intro?: Transition<Entering>
        introArgs?: Entering
        outro: Transition<string>
        children: Snippet
        onpointerdown?: (event: PointerEvent) => void
        onclickcapture?: (event: MouseEvent) => void
        onmousedown?: (event: MouseEvent) => void
        ondragstart?: (event: DragEvent) => void
    } = $props()

    let afloat = $derived(open ? opening.current?.afloat : null)
    let landing = $derived(!open && opening.landing?.id === id ? opening.landing : null)

    // The same cell either way, only how it leaves differs
    let attributes = $derived({
        class: ['note-cell', open && !afloat && 'wide', fresh && 'fresh', afloat && 'afloat', afloat?.top && 'hanging', afloat && opening.closing && 'closing', landing && 'landing', faded && 'faded'],
        'data-flip': id,
        'data-stack': stack,
        'data-full': full ? '' : undefined,
        'data-span-to': spanTo,
        'data-flip-from': from,
        'data-fixed': fixed ? '' : undefined,
        'data-floating': fresh && afloat ? '' : undefined,
        'data-flip-centred': afloat && !afloat.top ? '' : undefined,
        ...events
    })

    const px = (value?: number) => value === undefined ? undefined : `${value}px`
</script>

{#snippet frame()}
    <div class="frame @container/note" {@attach afloat && opening.resizes ? opening.sizer : null}>
        {@render children()}
    </div>
{/snippet}

<!-- Properties one by one, a whole style attribute would wipe the packer's placement -->
<!-- A finger opens the menu with a long press, selecting goes through it | a floating note keeps its cell as a ghost, the frame inside carries the note to the centre -->
{#if fresh}
    <div {...attributes} out:outro|global={id} style:--ghost={px(afloat?.ghost)} style:--float-x={px(afloat?.x)} style:--float-y={px(afloat?.y)} style:--float-width={px(afloat?.width)} style:--float-room={px(afloat?.room)} style:--landing={landing ? `var(--duration-${landing.speed})` : undefined} {@attach afloat ? opening.float : null}>{@render frame()}</div>
{:else}
    <div {...attributes} in:intro={introArgs ?? { id, index: 0 }} out:outro={id} style:--ghost={px(afloat?.ghost)} style:--float-x={px(afloat?.x)} style:--float-y={px(afloat?.y)} style:--float-width={px(afloat?.width)} style:--float-room={px(afloat?.room)} style:--landing={landing ? `var(--duration-${landing.speed})` : undefined} {@attach afloat ? opening.float : null}>{@render frame()}</div>
{/if}

<style>
    /* Scrolling to an open note keeps it clear of the toolbar */
    .note-cell {
        scroll-margin: 1rem 0 calc(var(--layout-bottom-clear) + 1.5rem);
        transition: opacity var(--duration-base) var(--ease-out);
    }

    /* STACKS | while one is fanned out the other notes step back, its notes the view would hide stay faint */
    :global(.note-grid[data-fanned]) > .note-cell:not([data-stack]) {
        opacity: 0.35;
    }

    /* Adding to the stack, the other notes come forward to be picked */
    :global(.note-grid[data-adding]) > .note-cell:not([data-stack], [data-full], :has(.stack)) {
        opacity: 0.75;
        cursor: copy;
    }

    :global(.note-grid[data-adding]) > .note-cell:not([data-stack], [data-full], :has(.stack)):hover {
        opacity: 1;
    }

    :global(.note-grid[data-adding]) > .note-cell:not([data-stack]) > .frame {
        pointer-events: none;
    }

    .note-cell.faded {
        opacity: 0.55;
    }

    .note-cell.faded:is(:hover, :focus-within) {
        opacity: 1;
    }

    /* The sheet behind a fanned stack, from its head down to its foot | it unfolds downward while the notes come out */
    .note-cell[data-span-to] {
        --panel-pad: 0.75rem;
        position: relative;
    }

    .note-cell[data-span-to]::before {
        content: '';
        position: absolute;
        z-index: -1;
        inset: calc(var(--panel-pad) * -1) calc(var(--panel-pad) * -1) auto;
        height: calc(var(--span-height, 100%) + var(--panel-pad) * 2);
        border-radius: var(--layout-radius-control);
        background: var(--theme-stack);
        box-shadow: inset 0 0 0 1px var(--theme-line);
        pointer-events: none;
        transition: height var(--duration-slow) var(--ease-emphasized);

        @starting-style {
            height: calc(100% + var(--panel-pad) * 2);
        }
    }

    /* AFLOAT | the open note leaves the grid alone and floats over the dimmed page | its cell stays behind as a sunken ghost */
    .note-cell.afloat {
        --float-max: calc(100dvh - 10rem);
        position: relative;
        z-index: 2;
        min-height: var(--ghost);
    }

    /* Phones hang it from the top of what the keyboard leaves visible */
    .note-cell.hanging {
        --float-top: calc(env(safe-area-inset-top) + 1rem);
        --float-max: min(calc(100dvh - 10rem), calc(var(--float-room) - var(--float-top) - 1rem));
    }

    /* Room above for the label tabs */
    :global(:root:not([data-labels='bottom'])) .note-cell.hanging {
        --float-top: calc(env(safe-area-inset-top) + 1rem + var(--layout-note-tab));
    }

    /* Centred by margins in a box around its spot | under a transform Chrome selects the wrong text once the mouse leaves the note */
    .afloat > .frame {
        position: absolute;
        inset: calc(var(--float-y) - 100vmax) calc(100% - var(--float-x) - 100vmax) calc(100% - var(--float-y) - 100vmax) calc(var(--float-x) - 100vmax);
        width: var(--float-width);
        height: fit-content;
        max-height: var(--float-max);
        margin: auto;
    }

    .hanging > .frame {
        top: calc(var(--float-y) + var(--float-top));
        bottom: auto;
        margin-block: 0;
    }

    .afloat :global([data-flip-card]) {
        max-height: var(--float-max);
        overflow-y: auto;
        overscroll-behavior: contain;
    }

    /* The text scrolls on its own so the formatting bar and the reminder band stay at the card's bottom */
    .afloat :global([data-flip-card]:has(.editor)) {
        overflow: hidden;
    }

    .afloat :global(.content:has(> .editor)),
    .afloat :global(.editor) {
        flex: 1 1 auto;
        min-height: 0;
    }

    .afloat :global(.editor > :is(.rich, textarea)) {
        flex: 1 1 auto;
        min-height: 0;
        overflow-y: auto;
        overscroll-behavior: contain;
    }

    /* A note sized by its grip fills the frame */
    .afloat > .frame:global([data-resized]) > :global(:not(.resize-grip)),
    .afloat > .frame:global([data-resized]) :global(.note),
    .afloat > .frame:global([data-resized]) :global([data-flip-card]) {
        height: 100%;
    }

    /* The dim covers the whole page and takes its clicks, which land outside the note and close it | the toolbar stays above */
    .note-cell.afloat::before,
    .note-cell:is(.afloat, .landing)::after {
        content: '';
        position: absolute;
        z-index: -1;
        transition: opacity var(--duration-base) var(--ease-out);

        @starting-style {
            opacity: 0;
        }
    }

    /* Far past any page length, the clipped content wrapper keeps it from making the page bigger */
    .note-cell.afloat::before {
        inset: -1000vmax;
        background: rgb(0 0 0 / 0.3);
    }

    /* The ghost is a faint black card with a wide soft shadow, as if the note still floated above it */
    .note-cell:is(.afloat, .landing)::after {
        inset: 0;
        border-radius: var(--layout-radius-card);
        background: black;
        box-shadow: 0 0.75rem 2rem 0.5rem black;
        opacity: 0.07;
        pointer-events: none;
    }

    /* A new note has no card left behind */
    .note-cell.fresh.afloat {
        position: absolute;
        inset: 0 auto auto 0;
    }

    .note-cell.fresh.afloat::after {
        display: none;
    }

    .note-cell.afloat.closing::before {
        opacity: 0;
    }

    /* The ghost waits until the note is back on it, only then its shadow fades */
    .note-cell.landing {
        position: relative;
        z-index: 1;
    }

    .note-cell.landing::after {
        animation: ghost-fade var(--duration-fast) var(--ease-out) var(--landing) forwards;
    }

    @keyframes ghost-fade {
        to {
            opacity: 0;
        }
    }

    /* DRAG | the held card lifts above the rest */
    .note-cell:global([data-dragging]) {
        z-index: 10;
        cursor: grabbing;
    }

    .note-cell:global([data-dragging]) :global(.card) {
        scale: 1.03;
        box-shadow: 0 1.5rem 3rem -1rem rgb(0 0 0 / 0.35);
    }

    /* Dragged out of its fanned stack, it leaves the stack on drop */
    .note-cell:global([data-unstacking]) :global(.card) {
        opacity: 0.85;
        outline: 2px dashed var(--theme-signature);
        outline-offset: 3px;
    }

    /* The bar sits in the gap where the held card lands, nothing moves until the drop | above the held card, which hangs over it */
    .note-cell:global([data-drop]) {
        position: relative;
    }

    .note-cell:global([data-drop]:not([data-drop='into']))::after {
        content: '';
        position: absolute;
        inset-block: 0;
        z-index: 11;
        width: 0.25rem;
        border-radius: 999px;
        background: var(--theme-signature);
        pointer-events: none;
    }

    .note-cell:global([data-drop='before'])::after {
        left: calc(var(--layout-note-gap) / -2 - 0.125rem);
    }

    .note-cell:global([data-drop='after'])::after {
        right: calc(var(--layout-note-gap) / -2 - 0.125rem);
    }

    /* Held over a folded stack, the note goes into it */
    .note-cell:global([data-drop='into']) :global(.card) {
        outline: 3px solid var(--theme-signature);
        outline-offset: 3px;
    }

    /* One column stacks, the bar lies across the gap above or below */
    @container (width < 31rem) {
        :global(:root:not([data-density='compact'])) .note-cell:global([data-drop]:not([data-drop='into']))::after {
            inset: auto 0;
            width: auto;
            height: 0.25rem;
        }

        :global(:root:not([data-density='compact'])) .note-cell:global([data-drop='before'])::after {
            top: calc(var(--layout-note-gap) / -2 - 0.125rem);
        }

        :global(:root:not([data-density='compact'])) .note-cell:global([data-drop='after'])::after {
            bottom: calc(var(--layout-note-gap) / -2 - 0.125rem);
        }
    }

    /* ARRANGING | movable cards wiggle, neighbours out of step | nothing inside a card takes a finger, the cell does */
    :global(.note-grid[data-arranging]) > .note-cell > .frame {
        pointer-events: none;
    }

    :global(.note-grid[data-arranging]) > .note-cell:not([data-full], [data-fixed], :global([data-dragging])) > .frame {
        animation: wiggle 140ms ease-in-out infinite alternate;
    }

    :global(.note-grid[data-arranging]) > .note-cell:nth-child(2n) > .frame {
        animation-direction: alternate-reverse;
        animation-delay: -70ms;
    }

    @keyframes wiggle {
        from { rotate: -0.6deg; }
        to { rotate: 0.6deg; }
    }

    @media (prefers-reduced-motion: reduce) {
        :global(.note-grid[data-arranging]) > .note-cell > .frame { animation: none; }
    }

    /* NEW NOTE | starts in the button's colour and shape, the content follows once there is room */
    .fresh :global(.card) {
        animation: bloom var(--duration-slow) var(--ease-emphasized);
    }

    .fresh :global(.card > *) {
        animation: fade-in var(--duration-base) var(--ease-out) calc(var(--duration-slow) * 0.4) both;
    }

    @keyframes bloom {
        from { border-radius: 2rem; background-color: var(--theme-accent); }
    }

    @keyframes fade-in {
        from { opacity: 0; }
    }

    @media (prefers-reduced-motion: reduce) {
        .fresh :global(.card),
        .fresh :global(.card > *) { animation: none; }
    }
</style>
