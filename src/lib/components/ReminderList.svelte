<script lang="ts">
    import ReminderEditor from '#lib/components/ReminderEditor.svelte';
    import { appear, cssEasing, duration, morph, rise, sink, unfold } from '#lib/motion.ts';
    import { NEW_REMINDER } from '#lib/reminders/reminders.ts';
    import type { Reminder } from '#lib/schemas/reminders.ts';
    import { safeAction } from '#lib/safe_action.ts';
    import { tip } from '#lib/tooltip.svelte.ts';
    import { BellPlus, History } from '@lucide/svelte';
    import { setReminderDone } from '#api/reminders.remote.ts';

    // PROPS
    let {
        reminders,
        ensureNote,
        editable = false,
        focus,
        onhistory
    }: {
        reminders: Reminder[]
        ensureNote: () => Promise<string | null>
        editable?: boolean                          // an open card edits them and can add more
        focus?: string                              // reminder id to start open, NEW_REMINDER starts the add form
        onhistory: (anchor: HTMLElement) => void
    } = $props()

    // ADDING | a full row while there are none, then a button on the first line opens the form below
    let adding = $derived(editable && focus === NEW_REMINDER)
    let added = $state(0)
    let arriving = $state(false)     // a saved first reminder is on its way, the empty row waits for it

    $effect(() => {
        void reminders.length
        arriving = false
    })

    // Changes animate only once the card finished growing, before that its glide takes care of them
    // Derived, so a closing card drops it before any transition starts
    let ready = $state(false)
    let settled = $derived(editable && ready)
    let shrinking = $state(false)       // the card closes, the band shrinks along with its glide

    $effect(() => {
        if(!editable){
            if(ready) shrinking = true
            ready = false
            if(!shrinking) return
        }
        const timer = setTimeout(() => editable ? ready = true : shrinking = false, duration('slow'))
        return () => clearTimeout(timer)
    })

    function timing(){
        if(settled) return { duration: duration('fast'), easing: cssEasing('out') }
        if(shrinking) return { duration: duration('slow'), easing: cssEasing('emphasized') }
        return null
    }

    // TRANSITIONS | the band and its add button drift in with the other open only controls
    function drift(node: Element){
        return settled ? rise(node, { y: 0, scale: 0.6, duration: 'fast' }) : appear(node)
    }

    // Local, so a line turning into its form drops them at once instead of holding the line below the form
    function leave(node: Element){
        return settled ? sink(node, { y: 0, scale: 0.6 }) : {}
    }

    function finish(saved: boolean){
        adding = false
        added++
        if(saved && !reminders.length) arriving = true
    }
</script>

{#snippet addButton()}
    {#if !adding}
        <button class="slot-history icon-button" aria-label="Reminder history" onclick={(event) => onhistory(event.currentTarget)} in:drift|global out:leave {@attach tip('History')}>
            <History class="size-4" />
        </button>
        <button class="slot-add open-only icon-button" aria-label="Add reminder" onclick={() => adding = true} in:drift|global out:leave {@attach tip('Add reminder')}>
            <BellPlus class="size-4" />
        </button>
    {/if}
{/snippet}

<!-- BAND | a darker strip across the bottom of the card, the shade follows the note color | its height morphs around every swap inside -->
{#if reminders.length || editable}
    <footer class={['band -mx-card mt-auto -mb-card flex flex-col px-card py-1 text-ink-muted', !editable && 'pointer-events-none', !reminders.length && 'open-only']} data-flip-edge in:drift out:unfold {@attach morph(timing)}>
        <div class={['rows', editable && '-mr-2']}>
            {#each reminders as reminder, index (reminder.id)}
                <ReminderEditor
                    {reminder}
                    {ensureNote}
                    {editable}
                    animate={settled}
                    open={focus === reminder.id}
                    trailing={editable && index === 0 ? addButton : undefined}
                    ondone={() => safeAction(setReminderDone(reminder.id))}
                    {onhistory}
                />
            {/each}
            {#if editable && (adding || (!reminders.length && !arriving))}
                {#key added}
                    <ReminderEditor {ensureNote} editable animate={settled} open={adding} onclose={finish} />
                {/key}
            {/if}
        </div>
    </footer>
{/if}

<style>
    /* ROWS | every line and form lays its buttons into these named columns, an unused one takes no room */
    .rows {
        display: grid;
        grid-template-columns: [main] minmax(0, 1fr) [lead] auto [early] auto [remove] auto [history] auto [add] auto;
        container: reminders / inline-size;
    }

    .slot-history {
        grid-column: history;
    }

    .slot-add {
        grid-column: add;
    }

    .band {
        border-bottom-left-radius: calc(var(--layout-radius-card) - 1px);
        border-bottom-right-radius: calc(var(--layout-radius-card) - 1px);
        background-color: var(--theme-note-shade);
    }
</style>
