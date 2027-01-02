<script lang="ts">
    import LabelAdder from '#lib/components/LabelAdder.svelte';
    import LabelEditor from '#lib/components/LabelEditor.svelte';
    import { deleteLabelEverywhere } from '#lib/deletions.ts';
    import { appear, unfold } from '#lib/motion.ts';
    import type { Label } from '#lib/schemas/notes.ts';
    import { ListFilter, Pencil, Trash2, X } from '@lucide/svelte';
    import { ContextMenu, DropdownMenu } from 'bits-ui';

    /*
        A note's labels as folder tabs on the top or bottom edge of its card, named on hover
        and while open. The add tab keeps to the far end and shows with the names.
    */

    // PROPS
    let {
        picked = $bindable(),
        labels,
        open,
        owned,
        onfilter
    }: {
        picked: string[]                    // Label ids on the note
        labels: Label[]
        open: boolean
        owned: boolean                      // Only the owner gets to add labels
        onfilter?: (id: string) => void     // Narrows the view to this label
    } = $props()

    let tabs = $derived(picked.flatMap((id) => labels.find((label) => label.id === id) ?? []))

    // Both tab menus open the same editor, it hangs from the tab
    let editing = $state<string | null>(null)
    let anchors = $state<Record<string, HTMLElement>>({})

    // Its menu and editor sit outside the card, so hover alone would fold the tab under them
    let menu = $state<string | null>(null)
    let adding = $state(false)
    let held = $derived(editing !== null || menu !== null || adding)

    // The menus and the picker only get built for a card the mouse or the keyboard reached, on every card they were a third of its cost
    let woken = $state(false)
    let awake = $derived(open || woken)

    $effect(() => { if(open) woken = true })        // Stays so, the names fade out after closing

    function wakeOnUse(tabs: HTMLElement){
        const note = tabs.parentElement
        if(!note) return

        const wake = (event: Event) => { if(!(event instanceof PointerEvent) || event.pointerType !== 'touch') woken = true }
        note.addEventListener('pointerenter', wake)
        note.addEventListener('focusin', wake)
        return () => {
            note.removeEventListener('pointerenter', wake)
            note.removeEventListener('focusin', wake)
        }
    }

    function drop(id: string){
        picked = picked.filter((item) => item !== id)
    }

    // Waits for the menu to close, its focus return would shut the popover again
    function edit(id: string){
        setTimeout(() => editing = id)
    }
</script>

{#if tabs.length || owned}
    <ul class={['tabs absolute flex gap-1', held && 'held']} aria-label="Labels" {@attach wakeOnUse}>
        {#each tabs as label (label.id)}
            <li bind:this={anchors[label.id]} class="tab note-mark type-label min-w-6" data-note={label.color || undefined}>
                {#if awake}
                    <!-- A closed card's right click opens the note's menu, an open one gives each tab its own -->
                    <ContextMenu.Root>
                        <ContextMenu.Trigger disabled={!open} class="tab-row">
                            <!-- The name offers editing the label or narrowing the view to it, open or closed -->
                            <DropdownMenu.Root bind:open={() => menu === label.id, (value) => { if(value) menu = label.id; else if(menu === label.id) menu = null }}>
                                <DropdownMenu.Trigger class="name truncate text-left uppercase hover:underline" aria-label={`Label ${label.name}`}>
                                    {label.name}
                                </DropdownMenu.Trigger>
                                <DropdownMenu.Portal>
                                    <DropdownMenu.Content class="menu" collisionPadding={12}>
                                        <DropdownMenu.Item class="menu-item" onSelect={() => edit(label.id)}>
                                            <Pencil class="size-4" />Edit label
                                        </DropdownMenu.Item>
                                        {#if onfilter}
                                            <DropdownMenu.Item class="menu-item" onSelect={() => onfilter(label.id)}>
                                                <ListFilter class="size-4" />Show only this label
                                            </DropdownMenu.Item>
                                        {/if}
                                    </DropdownMenu.Content>
                                </DropdownMenu.Portal>
                            </DropdownMenu.Root>
                            <LabelEditor
                                {label}
                                anchor={anchors[label.id]}
                                bind:open={() => editing === label.id, (value) => editing = value ? label.id : null}
                                ondelete={open ? () => drop(label.id) : undefined}
                            />
                            {#if open}
                                <button class="remove -mr-2 grid shrink-0 place-items-center rounded-full p-0.5" aria-label={`Remove ${label.name}`} onclick={() => drop(label.id)} in:appear out:unfold={{ axis: 'x' }}>
                                    <X class="size-3" />
                                </button>
                            {/if}
                        </ContextMenu.Trigger>
                        <ContextMenu.Portal>
                            <ContextMenu.Content class="menu" collisionPadding={12}>
                                <ContextMenu.Item class="menu-item" onSelect={() => edit(label.id)}>
                                    <Pencil class="size-4" />Edit label
                                </ContextMenu.Item>
                                <ContextMenu.Item class="menu-item" onSelect={() => drop(label.id)}>
                                    <X class="size-4" />Remove from note
                                </ContextMenu.Item>
                                <ContextMenu.Separator class="menu-separator" />
                                <ContextMenu.Item class="menu-item" onSelect={async () => { if(await deleteLabelEverywhere(label)) drop(label.id) }}>
                                    <Trash2 class="size-4" />Delete label
                                </ContextMenu.Item>
                            </ContextMenu.Content>
                        </ContextMenu.Portal>
                    </ContextMenu.Root>
                {:else}
                    <div class="tab-row"><button class="name truncate text-left uppercase" tabindex="-1" aria-label={`Label ${label.name}`} onclick={() => { woken = true; menu = label.id }}>{label.name}</button></div>
                {/if}
            </li>
        {/each}
        {#if owned}
            <li class="adder-tab ml-auto shrink-0">
                {#if awake}<LabelAdder class="h-full" {labels} {picked} onadd={(id) => picked = [...picked, id]} onremove={drop} ontoggle={(value) => adding = value} />{/if}
            </li>
        {/if}
    </ul>
{/if}

<style>
    /* Inset by the corner radius so they sit on the straight part of the edge */
    .tabs {
        bottom: 100%;
        left: var(--layout-radius-card);
        right: var(--layout-radius-card);
        align-items: end;
        overflow: hidden;
        pointer-events: none;
    }

    :global(.note.open) .tabs {
        pointer-events: auto;
    }

    /* Clips the name while it shrinks | a closed card's name still takes a click */
    .tab {
        height: 0.3125rem;
        overflow: hidden;
        border-radius: 0.375rem 0.375rem 0 0;
        pointer-events: auto;
        transition: height var(--duration-base) var(--ease-spring);
    }

    .tab :global(.tab-row) {
        display: flex;
        align-items: center;
        gap: 0.125rem;
        height: 100%;
        padding-inline: 0.625rem;
    }

    /* Folded away on a closed card until it gets hovered */
    .adder-tab {
        height: 0;
        overflow: hidden;
        opacity: 0;
        pointer-events: auto;
        transition: height var(--duration-base) var(--ease-spring), opacity var(--duration-fast) var(--ease-in);
    }

    /* Bottom edge as picked in the settings, the tabs then grow downwards */
    :global([data-labels='bottom']) .tabs {
        top: 100%;
        bottom: auto;
        align-items: start;
    }

    :global([data-labels='bottom']) .tab {
        border-radius: 0 0 0.375rem 0.375rem;
    }

    :global(.note:hover) :is(.tab, .adder-tab),
    :global(.note:focus-within) :is(.tab, .adder-tab) {
        height: 1.25rem;
    }

    :global(.note.open) :is(.tab, .adder-tab) {
        height: var(--layout-note-tab);
    }

    :global(.note:not(.open)) .held :is(.tab, .adder-tab) {
        height: 1.25rem;
    }

    :global(.note.open) .adder-tab,
    :global(.note:hover) .adder-tab,
    :global(.note:focus-within) .adder-tab,
    .held .adder-tab {
        opacity: 1;
    }

    .tab :global(.name) {
        opacity: 0;
        transition: opacity var(--duration-fast) var(--ease-out);
    }

    :global(.note.open) .tab :global(.name),
    :global(.note:hover) .tab :global(.name),
    :global(.note:focus-within) .tab :global(.name),
    .held .tab :global(.name) {
        opacity: 1;
        transition-delay: calc(var(--duration-fast) * 0.5);

        /* Its menu just got built around it */
        @starting-style {
            opacity: 0;
        }
    }

    .remove {
        opacity: 0.6;
        transition: opacity var(--duration-fast) var(--ease-out), background-color var(--duration-fast) var(--ease-out);
    }

    .remove:hover {
        opacity: 1;
        background: color-mix(in oklab, currentColor 15%, transparent);
    }

    /* Fade before the card shrinks */
    :global(.note.folded) .remove,
    :global(.note.folded) .adder-tab {
        opacity: 0;
    }
</style>
