<script lang="ts">
    import { COLOR_GROUPS, colorName } from '#lib/note_colors.ts';
    import { offerArchiveUndo, removeNotes } from '#lib/notes/note_removal.ts';
    import { safeAction } from '#lib/safe_action.ts';
    import { describeRule, NEW_REMINDER } from '#lib/reminders/reminders.ts';
    import { archiveChange } from '#lib/notes/notes.ts';
    import type { Label, Note, NoteColor } from '#lib/schemas/notes.ts';
    import type { Reminder } from '#lib/schemas/reminders.ts';
    import { tip } from '#lib/tooltip.svelte.ts';
    import { showHistory } from '#lib/singletons/reminder_history.svelte.ts';
    import { planStacks, stackTitle, type StackIndex } from '#lib/grid/stacks.ts';
    import { stackInto, unstack } from '#lib/grid/stack_actions.ts';
    import type { Stack } from '#lib/schemas/stacks.ts';
    import { DEFAULT_BAR, type BarAction } from '#lib/selection_bar.ts';
    import ColorPicker from './ColorPicker.svelte';
    import { Archive, ArchiveRestore, BellOff, BellPlus, Check, ChevronRight, Copy, History, Layers, LayersMinus, LayersPlus, Lock, LockOpen, LogOut, Minus, Move, Palette, Pin, PinOff, SquareCheck, Tag, Trash2, X } from '@lucide/svelte';
    import { DropdownMenu as Menu } from 'bits-ui';
    import { kept } from '#lib/notes/note_list.ts';
    import { lost, toggleLock } from '#lib/notes/note_lock.svelte.ts';
    import { duplicateNote, updateNote } from '#api/notes.remote.ts';
    import { removeReminder } from '#api/reminders.remote.ts';

    /*
        Actions for the right click menu of a card, or as icon buttons for the selection bar. Bits shares the item parts
        between its menus, so the menu renders inside a context menu as well as a dropdown.
    */

    // PROPS
    let {
        notes,
        labels,
        me,
        reminders,
        stacks,
        showing,
        selected = false,
        bar = false,
        barActions = DEFAULT_BAR,
        onselect,
        onedit,
        onfan,
        onarrange,
        onfinish
    }: {
        notes: Note[]                                           // one card, or the whole selection
        labels: Label[]
        me: string                                              // the signed in user, owner only actions skip notes shared with them
        reminders: Map<string, Reminder[]>
        stacks?: StackIndex                                     // your stacks, which notes can join or leave
        showing?: Set<string>                                   // the notes the view shows, a folded stack hides some of the notes it acts on
        selected?: boolean
        bar?: boolean                                           // icon buttons for the selection bar instead of menu items
        barActions?: BarAction[]                                // the ones the account picked for the bar
        onselect?: () => void                                   // adds the card to the selection or takes it out
        onedit?: (note: Note, focus: string) => void            // opens the card with a reminder form, NEW_REMINDER for a blank one
        onfan?: () => void                                      // spreads out the folded stack the menu belongs to
        onarrange?: () => void                                  // lets a finger move the cards, phones only
        onfinish?: () => void                                   // the notes are gone from view, the selection can go
    } = $props()

    let single = $derived(notes.length === 1 ? notes[0] : null)
    let attached = $derived(notes.flatMap((note) => reminders.get(note.id) ?? []))
    let owned = $derived(notes.filter((note) => note.owner === me))
    let paintable = $derived(notes.filter((note) => note.owner === me || note.shared.includes(me) || note.linkMode === 'write' && note.linked.includes(me)))     // Read only links leave the colour alone

    // Pin and archive say what they do to the notes in sight | all of them change
    let deciding = $derived(owned.some((note) => showing?.has(note.id)) ? owned.filter((note) => showing?.has(note.id)) : owned)
    let allPinned = $derived(deciding.every((note) => note.pinned))
    let allArchived = $derived(deciding.every((note) => note.archived))

    // Deleting a note shared with you only takes you off it
    let removeLabel = $derived(!owned.length ? 'Leave' : owned.length < notes.length ? 'Delete or leave' : 'Delete')

    // ACTIONS | every note gets its own update, the list stays short enough for that
    async function each(change: (note: Note) => Promise<Note>, among = notes){
        await Promise.all(among.map((note) => safeAction(kept(change(note)))))
    }

    function paint(color: NoteColor){
        each((note) => updateNote({ id: note.id, color }), paintable)
    }

    // A label goes on every note once one lacks it, otherwise it comes off all of them
    function toggleLabel(label: Label){
        const add = !owned.every((note) => note.labels.includes(label.id))
        each((note) => updateNote({ id: note.id, labels: add ? [...new Set([...note.labels, label.id])] : note.labels.filter((id) => id !== label.id) }), owned)
    }

    function pin(){
        each((note) => updateNote({ id: note.id, pinned: !allPinned }), owned)
    }

    async function archive(){
        const before = owned.map(({ id, archived, pinned }) => ({ id, archived, pinned }))
        const archiving = !allArchived
        await each((note) => updateNote({ id: note.id, ...archiveChange(note, archiving) }), owned)
        offerArchiveUndo(before, archiving)
        onfinish?.()
    }

    // One after another, copies of one stack would each change it at once otherwise
    async function duplicate(){
        for(const note of notes) await safeAction(kept(duplicateNote(note.id)))
        onfinish?.()
    }

    // One owned note at a time, the password prompt is about a single one
    let lockable = $derived(!!single && single.owner === me && !lost(single) && (!!single.sealed || !single.shared.length && !single.linkMode && !single.images.length && !single.attachments.length))

    function lock(){
        if(single) toggleLock(single)
    }

    function removeReminders(){
        Promise.all(attached.map((reminder) => safeAction(removeReminder(reminder.id))))
    }

    function remove(){
        removeNotes(notes, me)
        onfinish?.()
    }

    // STACKS | loose notes join the one stack among them, notes of several stacks go into the first
    const title = (stack: Stack) => stacks ? stackTitle(stack, stacks) : stack.name

    let plan = $derived(stacks ? planStacks(notes, stacks) : null)
    let stackLabel = $derived(!plan?.into ? 'Stack' : plan.among.length > 1 ? `Merge into ${title(plan.into)}` : `Add to ${title(plan.into)}`)

    async function stack(into = plan?.into ?? null){
        if(stacks && await stackInto(notes, into, stacks)) onfinish?.()
    }

    async function takeOut(){
        if(stacks) await unstack(notes, stacks)
        onfinish?.()
    }

    // The same actions in the same order for the bar and the menu
    // The bar keeps only what the account picked
    const inBar = (key: BarAction) => !bar || barActions.includes(key)

    let actions = $derived([
        { key: 'pin', shown: owned.length > 0, label: allPinned ? 'Unpin' : 'Pin', icon: allPinned ? PinOff : Pin, run: pin },
        { key: 'duplicate', shown: true, label: 'Duplicate', icon: Copy, run: duplicate },
        { key: 'stack', shown: !!plan?.stackable, label: stackLabel, icon: plan?.into ? LayersPlus : Layers, run: () => stack() },
        { key: 'unstack', shown: !!plan && !plan.loose.length && !onfan, label: single ? 'Remove from stack' : 'Unstack', icon: LayersMinus, run: takeOut },
        { key: 'lock', shown: lockable, label: single?.sealed ? 'Unlock' : 'Lock', icon: single?.sealed ? LockOpen : Lock, run: lock },
        { key: 'archive', shown: owned.length > 0, label: allArchived ? 'Unarchive' : 'Archive', icon: allArchived ? ArchiveRestore : Archive, run: archive },
        { key: 'delete', shown: true, label: removeLabel, detail: notes.length > 1 ? ` ${notes.length} notes` : '', icon: owned.length ? Trash2 : LogOut, run: remove }
    ].filter((action) => action.shown && inBar(action.key as BarAction)))

    // The colour they share, none picked while they differ
    let sharedColor = $derived(paintable.every((note) => note.color === paintable[0]?.color) ? paintable[0]?.color ?? null : null)
</script>

{#snippet colorItems()}
    {#each COLOR_GROUPS as group (group.name)}
        <div class="grid w-[calc(9*1.75rem+8*0.375rem)] max-w-full grid-cols-[repeat(auto-fill,1.75rem)] gap-1.5">
            {#each group.colors as color (color)}
                {@const picked = notes.every((note) => note.color === color)}
                <Menu.Item
                    class="swatch-ring size-7 rounded-full"
                    data-picked={picked ? '' : undefined}
                    aria-label={colorName(color)}
                    {@attach tip(colorName(color))}
                    closeOnSelect={false}
                    onSelect={() => paint(color)}
                >
                    <span class="swatch note-surface grid size-full place-items-center rounded-full border border-line-strong text-ink" data-note={color || undefined}>
                        {#if picked}<Check class="size-3.5" strokeWidth={3} />{/if}
                    </span>
                </Menu.Item>
            {/each}
        </div>
    {/each}
{/snippet}

<!-- A dash marks labels only some of the notes carry, notes shared with you keep their owner's -->
{#snippet labelItems()}
    {#each labels as label (label.id)}
        {@const count = owned.filter((note) => note.labels.includes(label.id)).length}
        <Menu.CheckboxItem class="menu-item" checked={count === owned.length} indeterminate={count > 0 && count < owned.length} closeOnSelect={false} onCheckedChange={() => toggleLabel(label)}>
            {#snippet children({ checked, indeterminate })}
                <span class="note-mark h-1.5 w-3 shrink-0 rounded-full" data-note={label.color || undefined}></span>
                <span class="truncate">{label.name}</span>
                {#if checked}<Check class="ml-auto size-3.5" />{:else if indeterminate}<Minus class="ml-auto size-3.5" />{/if}
            {/snippet}
        </Menu.CheckboxItem>
    {:else}
        <p class="type-meta px-2.5 py-2 text-ink-faint">No labels yet</p>
    {/each}
{/snippet}

{#snippet actionItems()}
    {#each actions as action (action.run)}
        {#if bar}
            <button class="icon-button size-10 rounded-full" aria-label={action.label} onclick={action.run} {@attach tip(action.label)}><action.icon class="size-4.5" /></button>
        {:else}
            <Menu.Item class="menu-item" onSelect={action.run}><action.icon class="size-4" />{action.label}{action.detail}</Menu.Item>
        {/if}
    {/each}
{/snippet}

{#if bar}
    <!-- BAR | the picked actions one click away, colour and labels pop up above | colour is the same rainbow as on a note -->
    {#if paintable.length && inBar('color')}
        <span class="grid size-10 place-items-center">
            <ColorPicker value={sharedColor} rainbow label="Color" onpick={paint} />
        </span>
    {/if}
    {#if owned.length && inBar('labels')}
        <Menu.Root>
            <Menu.Trigger class="icon-button size-10 rounded-full" aria-label="Labels" {@attach tip('Labels')}><Tag class="size-4.5" /></Menu.Trigger>
            <Menu.Portal>
                <Menu.Content class="menu max-h-80 overflow-y-auto" side="top" sideOffset={10} collisionPadding={12}>{@render labelItems()}</Menu.Content>
            </Menu.Portal>
        </Menu.Root>
    {/if}
    {#if attached.length && inBar('reminders')}
        <button class="icon-button size-10 rounded-full" aria-label="Remove reminders" onclick={removeReminders} {@attach tip('Remove reminders')}><BellOff class="size-4.5" /></button>
    {/if}
    {@render actionItems()}
{:else}

{#if onfan}
    <Menu.Item class="menu-item" onSelect={onfan}><Layers class="size-4" />Open stack</Menu.Item>
    <Menu.Item class="menu-item" onSelect={takeOut}><LayersMinus class="size-4" />Unstack</Menu.Item>
    <Menu.Separator class="menu-separator" />
{/if}

{#if onselect}
    <Menu.Item class="menu-item" onSelect={onselect}>
        <SquareCheck class="size-4" />{selected ? 'Deselect' : 'Select'}
    </Menu.Item>
{/if}
{#if onarrange}
    <Menu.Item class="menu-item" onSelect={onarrange}><Move class="size-4" />Arrange</Menu.Item>
{/if}
{#if onselect || onarrange}
    <Menu.Separator class="menu-separator" />
{/if}

<!-- COLOR -->
{#if paintable.length}
<Menu.Sub>
    <Menu.SubTrigger class="menu-item"><Palette class="size-4" />Color<ChevronRight class="ml-auto size-3.5" /></Menu.SubTrigger>
    <Menu.SubContent class="menu flex flex-col gap-3 p-3" sideOffset={6} collisionPadding={12}>{@render colorItems()}</Menu.SubContent>
</Menu.Sub>
{/if}

<!-- LABELS -->
{#if owned.length}
<Menu.Sub>
    <Menu.SubTrigger class="menu-item"><Tag class="size-4" />Labels<ChevronRight class="ml-auto size-3.5" /></Menu.SubTrigger>
    <Menu.SubContent class="menu max-h-80 overflow-y-auto" sideOffset={6} collisionPadding={12}>{@render labelItems()}</Menu.SubContent>
</Menu.Sub>
{/if}

<!-- STACK | loose notes join a stack you already have -->
{#if plan && plan.loose.length === notes.length && plan.others.length}
<Menu.Sub>
    <Menu.SubTrigger class="menu-item"><LayersPlus class="size-4" />Add to stack<ChevronRight class="ml-auto size-3.5" /></Menu.SubTrigger>
    <Menu.SubContent class="menu max-h-80 w-56 overflow-y-auto" sideOffset={6} collisionPadding={12}>
        {#each plan.others as other (other.id)}
            <Menu.Item class="menu-item" onSelect={() => stack(other)}>
                <span class="truncate">{title(other)}</span>
                <span class="ml-auto pl-2 text-ink-faint tabular-nums">{stacks?.members.get(other.id)?.length}</span>
            </Menu.Item>
        {/each}
    </Menu.SubContent>
</Menu.Sub>
{/if}

<!-- REMINDERS | editing needs the open card, so only a single note offers it -->
{#if single && onedit}
    <Menu.Sub>
        <Menu.SubTrigger class="menu-item"><BellPlus class="size-4" />Reminders<ChevronRight class="ml-auto size-3.5" /></Menu.SubTrigger>
        <Menu.SubContent class="menu w-64" sideOffset={6} collisionPadding={12}>
            {#each attached as reminder (reminder.id)}
                <div class="flex">
                    <Menu.Item class="menu-item min-w-0 flex-1" onSelect={() => onedit(single, reminder.id)}>
                        <span class="truncate">{describeRule(reminder)}</span>
                    </Menu.Item>
                    <Menu.Item class="menu-item" aria-label={`Remove reminder ${describeRule(reminder)}`} onSelect={() => safeAction(removeReminder(reminder.id))}>
                        <X class="size-3.5" />
                    </Menu.Item>
                </div>
            {/each}
            {#if attached.length}<Menu.Separator class="menu-separator" />{/if}
            <Menu.Item class="menu-item" onSelect={() => onedit(single, NEW_REMINDER)}><BellPlus class="size-4" />Add reminder</Menu.Item>
            <Menu.Item class="menu-item" onSelect={() => showHistory(single)}><History class="size-4" />History</Menu.Item>
        </Menu.SubContent>
    </Menu.Sub>
{:else if attached.length}
    <Menu.Item class="menu-item" onSelect={removeReminders}><BellOff class="size-4" />Remove reminders</Menu.Item>
{/if}

<Menu.Separator class="menu-separator" />

{@render actionItems()}
{/if}
