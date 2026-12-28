<script lang="ts">
    import { afterNavigate, goto } from '$app/navigation'
    import { resolve } from '$app/paths'
    import { page } from '$app/state'
    import { CARD_WINDOW_FROM, CARDS_ALWAYS_SHOWN, CardWindow } from '#lib/grid/card_window.svelte.ts'
    import NoteView from '#lib/components/Note.svelte'
    import NoteCell from '#lib/components/NoteCell.svelte'
    import NoteMenu from '#lib/components/NoteMenu.svelte'
    import NotesEmpty from '#lib/components/NotesEmpty.svelte'
    import NoteToolbar from '#lib/components/NoteToolbar.svelte'
    import StackCard from '#lib/components/StackCard.svelte'
    import StackHead from '#lib/components/StackHead.svelte'
    import { masonry } from '#lib/grid/masonry.ts'
    import { rise } from '#lib/motion.ts';
    import { NoteDrag } from '#lib/grid/note_drag.ts';
    import { noteEditor } from '#lib/notes/note_editor.svelte.ts';
    import { NoteGrid } from '#lib/grid/note_grid.svelte.ts';
    import { NoteOpening } from '#lib/grid/note_opening.svelte.ts';
    import { canEdit } from '#lib/notes/access.ts';
    import { removeImage } from '#lib/notes/image_actions.ts';
    import { imageUrl } from '#lib/notes/images.ts';
    import { hiddenNotes, removeNotes } from '#lib/notes/note_removal.ts';
    import { onAndroidEvent } from '#lib/android.ts';
    import { takeShare } from '#lib/android_share.ts';
    import { restoreDrafts } from '#lib/notes/draft_restore.ts'
    import { keepEvents } from '#lib/notes/note_list.ts'
    import { reveal } from '#lib/notes/note_lock.svelte.ts'
    import { notify } from '#lib/notifications.svelte.ts'
    import { dialogOpen, menuOpen, typing } from '#lib/overlays.ts'
    import { onCollectionChange } from '#lib/realtime.ts'
    import { Selection } from '#lib/grid/selection.svelte.ts'
    import type { Note } from '#lib/schemas/notes.ts';
    import { StackFan } from '#lib/grid/stack_fan.svelte.ts';
    import { barActions as pickedBarActions } from '#lib/selection_bar.ts';
    import { stackInto } from '#lib/grid/stack_actions.ts';
    import { arrange, footOf, indexStacks, notesIn, shownIn, type GridEntry } from '#lib/grid/stacks.ts';
    import type { ViewFilter, ViewSort } from '#lib/schemas/views.ts';
    import { autoColorOrder } from '#lib/auto_colors.ts';
    import { groupReminders } from '#lib/reminders/reminders.ts';
    import { freshDefaults } from '#lib/notes/notes.ts';
    import { defaultSort, emptyFilter, matchesView, noteDefaults, noteText, sortNotes, wordsOf } from '#lib/views.ts';
    import { linkedNote, linkedReschedule } from '#lib/links.ts';
    import RescheduleDialog from '#lib/components/RescheduleDialog.svelte'
    import { NEW_CELL } from '#lib/grid/relayout.ts';
    import { tip } from '#lib/tooltip.svelte.ts'
    import { Check, CheckCheck, X } from '@lucide/svelte'
    import RisoIcon from '#lib/ui/RisoIcon.svelte'
    import { ContextMenu } from 'bits-ui'
    import { onMount, untrack } from 'svelte'
    import { MediaQuery } from 'svelte/reactivity'
    import { getLabels } from '#api/labels.remote.ts'
    import { getNotes } from '#api/notes.remote.ts'
    import { getReminders } from '#api/reminders.remote.ts'
    import { getStacks } from '#api/stacks.remote.ts'
    import { getPeople } from '#api/users.remote.ts'
    import { getViews } from '#api/views.remote.ts';

    // DATA | saves and realtime events merge single notes into the list, the rest refresh
    let [stored, labels, reminders, views, people, stackList] = $derived(await Promise.all([getNotes(), getLabels(), getReminders(), getViews(), getPeople(), getStacks()]))
    let notes = $derived(reveal(hiddenNotes.size ? stored.filter((note) => !hiddenNotes.has(note.id)) : stored))      // Locked notes with their text once unlocked
    let me: string = $derived(page.data.user.id)

    let remindersByNote = $derived(groupReminders(reminders))

    $effect(() => onCollectionChange<Note>('notes', keepEvents, shown))
    $effect(() => onCollectionChange('labels', () => getLabels().refresh()))
    $effect(() => onCollectionChange('reminders', () => getReminders().refresh()));
    $effect(() => onCollectionChange('stacks', () => getStacks().refresh()));

    // Own saves echo back through realtime, a second copy of every note would be wasted
    function shown({ action, record }: { action: string; record: Note }): boolean {
        const note = stored.find((item) => item.id === record.id)
        return action === 'delete' ? !note : note?.updated === record.updated
    }

    // VIEW | the first one lives at the root, a deleted one leaves an empty page behind
    let view = $derived(page.params.view ? views.find((item) => item.id === page.params.view) : views[0]);

    // TWEAKS | a scratch copy of the view's filter until it gets saved, dropped on every navigation
    let draft = $state<{ filter: ViewFilter; sort: ViewSort } | null>(null)
    let search = $state('')

    afterNavigate(({ type }) => {
        draft = null
        fan.reset()
        arranging = false
        selected.clear()
        if (type === 'enter') return
        opening.shut()
    })

    let filter = $derived(draft?.filter ?? view?.filter ?? emptyFilter())
    let sort = $derived(draft?.sort ?? view?.sort ?? defaultSort());

    // A label picked on a card's tab narrows the view to it, the Filter popover can save or clear that
    function showOnly(id: string){
        draft = { filter: { ...filter, include: [id], exclude: filter.exclude.filter((item) => item !== id) }, sort }
    }

    // EDITING | one card at a time opens, the grid holds its order meanwhile
    const grid = new NoteGrid()
    const opening = new NoteOpening(grid, () => visible.map((entry) => entry.id))
    const { enter, retreat } = opening      // Transition directives take plain names
    let editing = $derived(opening.current);

    // A note opened from elsewhere first fans its stack out, its card has to be in the grid
    function openNote(note: Note, focus?: string) {
        fan.reveal(note.id)
        opening.edit(note, focus)
    }

    // A new note made while a stack is fanned out goes into it
    function created(id: string) {
        opening.created(id)
        join(id)
    }

    // STACKS | notes stacked together share one cell, a click fans them out in the grid
    let stacks = $derived(indexStacks(notes, stackList))
    const fan = new StackFan(grid, {
        stacks: () => stacks,
        editing: () => editing,
        busy: () => !!editing || selection.length > 0,
        swallow: (event) => drag.swallow(event),
        join
    })

    // ADD TO STACK | the fanned one takes a note made meanwhile, or a loose one clicked while it takes new ones
    function join(id: string) {
        const stack = stacks.stacks.find((one) => one.id === fan.current)
        if (stack) stackInto([{ id }], stack, stacks)
    }

    // The open note stays even once it stops matching, a new one keeps its blank card up front
    let visible: GridEntry[] = $derived.by(() => {
        if (!view) return []
        const context = { reminders: remindersByNote, now: new Date(), autoColors: autoColorOrder(labels) }
        const words = wordsOf(search)
        const matches = (note: Note) => {
            if (note.id === editing?.id) return !editing.fresh
            if (!matchesView(note, filter, context)) return false
            const text = words.length ? noteText(note) : ''
            return words.every((word) => text.includes(word))
        }
        return grid.ordered(arrange(notes, stacks, { matches, sort: (list) => sortNotes(list, sort, remindersByNote), fanned: fan.current }))
    });

    fan.followSearch(() => search, () => visible)

    // The notes in grid order, a folded stack gives all of its own
    let order = $derived(visible.flatMap((entry) => notesIn(entry).map((note) => note.id)))

    // The notes the view shows, which decide toggles like Archive for the notes of a folded stack
    let showing = $derived(new Set(visible.flatMap(shownIn).map((note) => note.id)))

    // Where the fanned notes start, they rise one after another from there
    let fanStart = $derived(visible.findIndex((entry) => entry.kind === 'head'))

    grid.follow(() => [visible, editing?.id, editing?.key, !!noteEditor.component]);

    // Cards coming out of a stack glide from it, the rest rise
    const appear = (node: Element, args: { id: string, index: number }) => grid.emerges(args.id) ? {} : enter(node, args)

    // The last cards go with the grid, the empty page takes their place at once
    const leave = (node: HTMLElement, id: string) => visible.length || editing?.fresh ? grid.leave(node, id) : {}

    // LONG LISTS | cards far off screen wait as empty boxes
    const cards = new CardWindow()
    let windowed = $derived(visible.length > CARD_WINDOW_FROM)

    // SHARED FROM ANOTHER APP | waits in the Android app until this page is up
    function takeShared() {
        const shared = takeShare()
        if (!shared) return
        if (shared.unread) notify('Some of the shared images could not be read.', { type: 'error' })
        opening.openShared(shared)
    }

    onMount(() => {
        restoreDrafts(() => notes, () => labels, me)
        takeShared()
        return onAndroidEvent(takeShared)
    })

    // Notification taps land on noteLink() | the address drops it first, that navigation would close the note again
    // Reschedule asks for the new time instead of opening the note
    let rescheduling = $state<{ occurrence: string, title: string } | null>(null)

    $effect(() => {
        const id = linkedNote(page.url)
        if (!id) return
        const occurrence = linkedReschedule(page.url)
        const note = untrack(() => notes.find((item) => item.id === id))
        goto(resolve('/(app)/[[view]]', { view: page.params.view }), { shallow: true, replace: true }).then(() => {
            if (occurrence) rescheduling = { occurrence, title: note?.title || 'Reschedule' }
            else if (note) openNote(note)
        })
    });

    // The open note got deleted or unshared elsewhere, its card is gone so the editor goes too
    $effect(() => {
        if (!editing?.id || editing.fresh || notes.some((note) => note.id === editing?.id)) return
        untrack(opening.shut)
    });

    // SELECTION | a card click toggles while anything is selected, notes that vanished drop out on their own
    const selected = new Selection()
    let selection = $derived.by(() => {
        const rank = new Map(order.map((id, index) => [id, index]))
        return notes.filter((note) => selected.has(note.id)).toSorted((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity))      // Grid order, a new stack's head is the first card
    });

    // Ctrl picks a single note, shift a range, a stack goes as a whole | an open card keeps its clicks
    function modifiedClick(event: MouseEvent, entry: GridEntry) {
        const ids = notesIn(entry).map((note) => note.id)
        if (!ids.length || editing?.id === entry.id || (!event.shiftKey && !event.ctrlKey && !event.metaKey)) return
        event.stopPropagation()
        event.preventDefault()
        if (event.shiftKey) selected.toggleRange(ids, order)
        else selected.toggleGroup(ids)
    }

    // A shift press would otherwise mark the text between two cards
    function holdTextSelection(event: MouseEvent, id: string) {
        if (event.shiftKey && editing?.id !== id) event.preventDefault()
    }

    // Cards move by pointer, the browser's own drag would carry images and text off | the editor drags its checklist items itself
    function stopNativeDrag(event: DragEvent) {
        if (!(event.target as Element).closest?.('.ProseMirror')) event.preventDefault()
    }

    // A right click on a selected card acts on the whole selection
    function targetsOf(entry: GridEntry): Note[] {
        const own = notesIn(entry)
        return own.every((note) => selected.has(note.id)) ? selection : own
    }

    // IMAGE UNDER THE MENU | a closed card's cover takes every press, so the image is found by position
    let pressed = $state<{ note: string, name: string } | null>(null)

    function pressImage(event: PointerEvent, note: Note) {
        const cell = event.currentTarget as HTMLElement
        const found = [...cell.querySelectorAll<HTMLElement>('[data-image]')].find((image) => {
            const box = image.getBoundingClientRect()
            return event.clientX >= box.left && event.clientX < box.right && event.clientY >= box.top && event.clientY < box.bottom
        })
        pressed = found ? { note: note.id, name: found.dataset.image! } : null
    }

    function imageOf(note: Note) {
        if (pressed?.note !== note.id || !note.images.includes(pressed.name)) return null
        const { name } = pressed
        return { src: imageUrl(note.id, name, 'full'), onremove: canEdit(note, me) ? () => removeImage(note.id, name) : undefined }
    }

    let barActions = $derived(pickedBarActions(page.data.user.selectionBar))

    function selectAll() {
        selected.add(order)
    }

    function removeSelection() {
        removeNotes(selection, me)
        selected.clear()
    }

    function onKey(event: KeyboardEvent) {
        const menu = event.defaultPrevented || menuOpen(); // Escape closes the menu first, the selection stays
        if (event.key === 'Escape' && arranging && !menu) {
            event.preventDefault()
            arranging = false
        }
        else if (event.key === 'Escape' && selection.length && !editing && !menu) {
            event.preventDefault()
            selected.clear()
        }
        else if (event.key === 'Escape' && fan.adding && !editing && !menu && !dialogOpen()) {
            event.preventDefault()
            fan.adding = false
        }
        else if (event.key === 'Escape' && fan.current && !editing && !menu && !dialogOpen()) {
            event.preventDefault()
            fan.fold()
        }
        else if (event.key === 'Delete' && selection.length && !editing && !menu && !typing(event)) removeSelection()
        else if (event.key.toLowerCase() === 'a' && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && visible.length && !editing && !menu && !typing(event) && !dialogOpen()) {
            event.preventDefault()
            selectAll()
        }
        else if (event.key === 'n' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.repeat && !editing && !selection.length && !menu && !typing(event) && !dialogOpen()) {
            event.preventDefault()
            opening.edit(null)
        }
    }

    // DRAG
    const drag = new NoteDrag(grid, {
        visible: () => visible,
        stacks: () => stacks,
        sort: () => sort,
        me: () => me,
        editing: () => !!editing,
        selecting: () => selection.length > 0,
        arranging: () => arranging,
        fanned: () => fan.current
    })

    onMount(() => {
        addEventListener('touchmove', drag.holdPage, { passive: false })
        return () => removeEventListener('touchmove', drag.holdPage)
    })

    // ARRANGING | fingers can't drag like a mouse, so phones move cards in a mode of their own where cards wiggle and take no clicks
    const touch = new MediaQuery('(hover: none)')
    let arranging = $state(false)
    let arrangeable = $derived(touch.current && !editing && !selection.length && (!!fan.current || sort.by === 'manual'))

    $effect(() => {
        if (!arrangeable) untrack(() => arranging = false)
    })

    // The sort popover switches to your order first, a fanned stack keeps its own in any sort
    function startArranging() {
        if (!fan.current && sort.by !== 'manual') draft = { filter, sort: { ...sort, by: 'manual' } }
        arranging = true
    }

    // Links, task boxes and the card itself stay still
    function holdClick(event: MouseEvent) {
        if (!arranging) return false
        event.stopPropagation()
        event.preventDefault()
        return true
    }
</script>

<svelte:head>
    <title>{view?.name ?? 'Notes'} · Notifica Ex</title>
</svelte:head>

<svelte:window onkeydown={onKey} onclickcapture={fan.foldOutside} onpointermove={drag.move} onpointerup={drag.drop} onpointercancel={drag.drop} />

<!-- Centered as a whole while few notes are around, the page scrolls once they fill the screen -->
<div class="my-auto flex flex-col pb-[calc(var(--layout-bottom-clear)+1rem)] sm:pb-20">

<!-- NOTES | the open card counts twice, it spans two columns where they fit -->
{#if visible.length || editing?.fresh}
    <div class="@container">
        <div bind:this={grid.element} class="note-grid relative items-start" data-selecting={selection.length > 0 || undefined} data-arranging={arranging || undefined} data-fanned={fan.current ? '' : undefined} data-adding={fan.adding || undefined} {@attach masonry} {@attach windowed && cards.watch} style:--notes={visible.length + (editing ? 1 : 0) + (editing?.fresh ? 1 : 0)}>

            <!-- NEW NOTE | a floating one takes no spot in the grid, its cell waits on the grid's corner -->
            {#if editing?.fresh}
                {#key editing.key}
                    <NoteCell id={editing.id ?? NEW_CELL} {opening} open fresh outro={retreat}>
                        <NoteView
                            bind:this={opening.freshNote}
                            note={null}
                            defaults={freshDefaults(noteDefaults(filter), page.data.user.noteColor)}
                            seed={editing.shared}
                            open
                            closing={opening.closing}
                            {labels}
                            {me}
                            {people}
                            reminders={(editing.id && remindersByNote.get(editing.id)) || []}
                            oncreate={created}
                            onclose={opening.close}
                        />
                    </NoteCell>
                {/key}
            {/if}

            {#each visible as entry, index (entry.id)}
                {@const note = entry.note}
                {@const open = editing?.id === entry.id}
                {@const fannedPart = entry.kind !== 'stack' ? entry.stack?.id : undefined}
                {@const group = notesIn(entry).map((member) => member.id)}
                {@const picked = group.length > 0 && group.every((id) => selected.has(id))}
                <NoteCell
                    id={entry.id}
                    {opening}
                    {open}
                    faded={entry.kind === 'note' && entry.faded}
                    stack={fannedPart}
                    full={entry.kind === 'head' || entry.kind === 'foot'}
                    spanTo={entry.kind === 'head' ? footOf(entry.id) : undefined}
                    from={entry.kind === 'stack' ? entry.note.id : undefined}
                    fixed={arranging && !drag.canMove(entry.id)}
                    intro={appear}
                    introArgs={{ id: entry.id, index: fannedPart && fanStart >= 0 ? index - fanStart : index }}
                    outro={leave}
                    onpointerdown={(event) => drag.grab(event, entry.id)}
                    onclickcapture={(event) => drag.swallow(event) || holdClick(event) || modifiedClick(event, entry)}
                    onmousedown={(event) => holdTextSelection(event, entry.id)}
                    ondragstart={stopNativeDrag}
                >
                    {#if entry.kind === 'head'}
                        <StackHead stack={entry.stack} adding={fan.adding} onadd={() => (fan.adding = !fan.adding)} onfold={fan.fold} />
                    {:else if entry.kind === 'foot'}
                        <div class="stack-foot" data-flip-body></div>
                    {:else if !windowed || open || index < CARDS_ALWAYS_SHOWN || cards.shows(entry.id)}
                    <!-- A finger opens the menu with a long press | the open note keeps the trigger but turns it off -->
                    <ContextMenu.Root>
                        <ContextMenu.Trigger class="block" disabled={open || arranging} onpointerdowncapture={(event: PointerEvent) => pressImage(event, note)}>
                            {#if entry.kind === 'stack'}
                            <StackCard
                                stack={entry.stack}
                                top={note}
                                members={entry.members}
                                matching={entry.matching.length}
                                {labels}
                                selected={picked}
                                onopen={() => (selection.length ? selected.toggleGroup(group) : fan.open(entry.stack.id))}
                                onselect={() => selected.toggleGroup(group)}
                                onlongpress={() => selected.toggleGroup(group)}
                            >
                                <NoteView {note} {labels} {me} {people} reminders={remindersByNote.get(note.id) ?? []} selected={picked} />
                            </StackCard>
                            {:else}
                            <NoteView
                                {note}
                                {open}
                                closing={open && opening.closing}
                                {labels}
                                {me}
                                {people}
                                reminders={remindersByNote.get(note.id) ?? []}
                                selected={selected.has(note.id)}
                                focus={open ? editing?.focus : undefined}
                                onopen={() => (selection.length ? selected.toggle(note.id) : opening.edit(note))}
                                onlongpress={() => selected.toggle(note.id)}
                                onselect={() => selected.toggle(note.id)}
                                onlabel={showOnly}
                                onclose={opening.close}
                            />
                            {/if}
                        </ContextMenu.Trigger>
                        <ContextMenu.Portal>
                            <ContextMenu.Content class="menu" collisionPadding={12}>
                                <NoteMenu
                                    notes={targetsOf(entry)}
                                    {labels}
                                    {me}
                                    {stacks}
                                    {showing}
                                    reminders={remindersByNote}
                                    image={imageOf(note)}
                                    selected={picked}
                                    onselect={() => selected.toggleGroup(group)}
                                    onfan={entry.kind === 'stack' ? () => fan.open(entry.stack.id) : undefined}
                                    onarrange={arrangeable ? startArranging : undefined}
                                    onedit={openNote}
                                    onfinish={() => selected.clear()}
                                />
                            </ContextMenu.Content>
                        </ContextMenu.Portal>
                    </ContextMenu.Root>
                    {:else}
                        <div style:height="{cards.height(entry.id, note)}px"></div>
                    {/if}
                </NoteCell>
            {/each}
        </div>
    </div>
{:else}
    <NotesEmpty gone={!view} blank={notes.length === 0} />
{/if}

</div>

<RescheduleDialog occurrence={rescheduling?.occurrence ?? null} title={rescheduling?.title ?? ''} onclose={() => rescheduling = null} />

<!-- TOOLBAR | floats at the bottom, on phones in one row with the menu button -->
<div class="toolbar vt-toolbar pointer-events-none fixed inset-x-0 z-30 flex justify-end px-gutter sm:left-rail sm:justify-center">
    {#if arranging}
        <!-- DONE | stands in for the toolbar while cards wiggle, in the create button's place and print -->
        <button class="riso-print riso-print-ink pointer-events-auto ml-auto grid size-16 shrink-0 place-items-center rounded-full" aria-label="Done" onclick={() => (arranging = false)} in:rise={{ y: 8, duration: 'base' }}>
            <RisoIcon icon={Check} class="size-7" strokeWidth={2.5} />
        </button>
    {:else if selection.length}
        <!-- SELECTION BAR | stands in for the toolbar while notes are selected -->
        <div class="pointer-events-auto flex min-w-0 items-center gap-0.5 rounded-full border border-line bg-raised p-1 pl-4 shadow-xl sm:gap-1 sm:pl-5" in:rise={{ y: 8, duration: 'base' }}>
            <span class="type-meta mr-1 text-ink sm:mr-2">{selection.length}<span class="ml-[0.3em] max-sm:hidden">selected</span></span>
            <NoteMenu bar {barActions} notes={selection} {labels} {me} {stacks} {showing} reminders={remindersByNote} onfinish={() => selected.clear()} />
            <span class="mx-1 h-6 w-px bg-line"></span>
            {#if barActions.includes('selectAll')}
                <button class="icon-button size-10 rounded-full" aria-label="Select all" disabled={selection.length >= order.length} onclick={selectAll} {@attach tip('Select all')}><CheckCheck class="size-4" /></button>
            {/if}
            <button class="icon-button size-10 rounded-full" aria-label="Clear selection" onclick={() => selected.clear()}><X class="size-4" /></button>
        </div>
    {:else}
    <div class="tools pointer-events-auto flex min-w-0 items-center gap-3" in:rise={{ y: 8, duration: 'base' }}>
        <NoteToolbar
            {view}
            {filter}
            {sort}
            {labels}
            bind:search
            bind:button={opening.createButton}
            creating={!!editing?.fresh}
            ontweak={(filter, sort) => (draft = { filter, sort })}
            onsaved={() => (draft = null)}
            oncreate={() => opening.edit(null)}
            onarrange={touch.current ? startArranging : undefined}
        />
    </div>
    {/if}
</div>

<style>
    /* TOOLBAR | leaves room for the phone menu button on its left */
    .toolbar {
        --menu-room: calc(var(--layout-menu-button) + 0.75rem);
        bottom: var(--layout-bottom-row);
    }

    /* On phones search and filter sit centred between the menu button and the create button */
    @media (width < 40rem) {
        .tools {
            display: grid;
            flex: 1;
            grid-template-columns: minmax(var(--layout-menu-button), 1fr) minmax(0, auto) 1fr;
        }

        .tools > :global(:first-child) {
            grid-column: 2;
        }

        .tools > :global(:last-child) {
            justify-self: end;
        }
    }

    @media (width >= 40rem) {
        .toolbar {
            --menu-room: 0rem;
            bottom: 1.5rem;
        }
    }

    /* STACKS | the sheet behind a fanned stack sits under its cells */
    .note-grid[data-fanned] {
        isolation: isolate;
    }

    /* ARRANGING | nothing inside a card takes a finger, the cell does */
    .note-grid[data-arranging] {
        user-select: none;
        -webkit-touch-callout: none;
    }

    .note-grid[data-arranging] :global(.select-mark) {
        display: none;
    }

    :global(body:has([data-dragging])) {
        cursor: grabbing;
        user-select: none;
    }
</style>
