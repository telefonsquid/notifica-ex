<script lang="ts">
    import { invalidateAll, replaceState } from '$app/navigation'
    import { resolve } from '$app/paths'
    import { page } from '$app/state'
    import AboutSettings from '#lib/components/AboutSettings.svelte'
    import AccountSettings from '#lib/components/AccountSettings.svelte'
    import Administration from '#lib/components/Administration.svelte'
    import AutoColorPriority from '#lib/components/AutoColorPriority.svelte'
    import ChangelogSettings from '#lib/components/ChangelogSettings.svelte'
    import DefaultColorPicker from '#lib/components/DefaultColorPicker.svelte'
    import DensityPicker from '#lib/components/DensityPicker.svelte'
    import ImageFitPicker from '#lib/components/ImageFitPicker.svelte'
    import LabelFields from '#lib/components/LabelFields.svelte'
    import LabelPositionPicker from '#lib/components/LabelPositionPicker.svelte'
    import NotificationSettings from '#lib/components/NotificationSettings.svelte'
    import SelectionBarPicker from '#lib/components/SelectionBarPicker.svelte'
    import SettingsSection from '#lib/components/SettingsSection.svelte'
    import SettingsTabs from '#lib/components/SettingsTabs.svelte'
    import ThemePicker from '#lib/components/ThemePicker.svelte'
    import UserAdmin from '#lib/components/UserAdmin.svelte'
    import ViewSettings from '#lib/components/ViewSettings.svelte'
    import { freeName } from '#lib/free_name.ts'
    import { linkedView, NEW_VIEW } from '#lib/links.ts'
    import { randomLabelColor } from '#lib/note_colors.ts'
    import { onCollectionChange } from '#lib/realtime.ts'
    import { safeAction } from '#lib/safe_action.ts'
    import Button from '#lib/ui/Button.svelte'
    import Switch from '#lib/ui/Switch.svelte'
    import { SettingsScroll } from '#lib/settings_scroll.svelte.ts'
    import { hasPermission } from '#lib/user.ts'
    import { Bell, CircleUserRound, Info, Palette, PanelsTopLeft, Plus, ScrollText, ShieldCheck, SlidersHorizontal, Tag, Users } from '@lucide/svelte'
    import { untrack } from 'svelte'
    import { createLabel, getLabels } from '#api/labels.remote.ts'
    import type { NoteColor } from '#lib/schemas/notes.ts'
    import { barActions, type BarAction } from '#lib/selection_bar.ts'
    import { setCheckedLast, setNoteColor, setRemindersStay, setSelectionBar } from '#api/settings.remote.ts'
    import type { PageProps } from './$types';

    // PROPS
    let { data }: PageProps = $props();

    // LABELS
    let labels = $derived(await getLabels())

    $effect(() => onCollectionChange('labels', () => getLabels().refresh()));

    // NEW NOTES | auto color labels still paint over this color
    async function pickNoteColor(color: NoteColor){
        if(await safeAction(setNoteColor(color))) await invalidateAll()
    }

    // CHECKLISTS
    async function pickCheckedLast(on: boolean){
        if(await safeAction(setCheckedLast(on))) await invalidateAll()
    }

    // REMINDERS
    async function pickRemindersLift(on: boolean){
        if(await safeAction(setRemindersStay(!on))) await invalidateAll()
    }

    // SELECTION BAR | shows at once, saved in the background
    let barPick = $state<BarAction[] | null>(null)
    let barShown = $derived(barPick ?? barActions(data.user.selectionBar))

    async function pickBar(actions: BarAction[]){
        barPick = actions
        if(await safeAction(setSelectionBar(actions))) await invalidateAll()
        if(barPick === actions) barPick = null      // a later pick still on its way stays
    }

    // SECTIONS | each one lives here, the tabs and the stage follow | the app group sits apart from the settings
    const SECTIONS = [
        { id: 'appearance', label: 'Appearance', icon: Palette, body: appearanceSection },
        { id: 'behaviour', label: 'Behaviour', icon: SlidersHorizontal, body: behaviourSection },
        { id: 'views', label: 'Views', icon: PanelsTopLeft, body: viewsSection },
        { id: 'labels', label: 'Labels', icon: Tag, body: labelsSection },
        { id: 'notifications', label: 'Notifications', icon: Bell, body: notificationsSection },
        { id: 'account', label: 'Account', icon: CircleUserRound, body: accountSection },
        { id: 'users', label: 'Users', icon: Users, body: usersSection, admin: true },
        { id: 'administration', label: 'Administration', icon: ShieldCheck, body: administrationSection, admin: true, group: 'app' },
        { id: 'about', label: 'About', icon: Info, body: aboutSection, group: 'app' },
        { id: 'changelog', label: 'Changelog', icon: ScrollText, body: changelogSection, group: 'app' }
    ]

    let sections = $derived(SECTIONS
        .filter((section) => !section.admin || hasPermission(data.user, 'admin'))
        .map((section, index, all) => ({ ...section, opensGroup: index > 0 && section.group !== all[index - 1].group })))

    const scroll = new SettingsScroll(() => sections.map((section) => section.id))

    // The rail's Edit view lands here through viewSettingsLink() and opens that view's filters, New view creates one first
    let editing = $state<string | null>(null)
    let viewSettings = $state<ReturnType<typeof ViewSettings>>()

    $effect(() => {
        const id = linkedView(page.url)
        if (!id || !scroll.stage || !viewSettings) return

        if(id === NEW_VIEW){
            // Dropped from the address so a reload doesn't create another
            replaceState(resolve('/(app)/settings'), {})
            untrack(() => viewSettings?.add())
        } else {
            editing = id
        }
        requestAnimationFrame(() => scroll.go('views'))
    });

    // NEW LABEL | its name field takes the focus to be renamed
    let creatingLabel = $state(false)
    let freshLabel = $state<string | null>(null)

    async function addLabel(){
        creatingLabel = true
        const created = await safeAction(createLabel({ name: freeName('Label', labels), color: randomLabelColor() }))
        if(created) freshLabel = created.id
        creatingLabel = false
    }
</script>

{#snippet appearanceSection()}
    <div class="grid gap-10">
        <div>
            <h3 class="type-meta mb-4 text-ink-faint">Theme</h3>
            <ThemePicker current={data.preferences.theme} />
        </div>
        <div>
            <h3 class="type-meta mb-4 text-ink-faint">Density</h3>
            <DensityPicker current={data.preferences.density} />
        </div>
        <div>
            <h3 class="type-meta mb-4 text-ink-faint">Label tabs</h3>
            <LabelPositionPicker current={data.preferences.labels} />
        </div>
        <div>
            <h3 class="type-meta mb-4 text-ink-faint">Images</h3>
            <ImageFitPicker current={data.preferences.images} />
        </div>
        <div>
            <h3 class="type-meta mb-4 text-ink-faint">Default note color</h3>
            <DefaultColorPicker value={data.user.noteColor ?? ''} onpick={pickNoteColor} />
        </div>
    </div>
{/snippet}

{#snippet behaviourSection()}
    <div class="grid gap-10">
        <div>
            <h3 class="type-meta mb-4 text-ink-faint">Checklists</h3>
            <div class="flex min-h-14 items-center gap-3 rounded-card border border-line bg-card px-card">
                <span class="flex-1 text-ink">Move checked items to the bottom</span>
                <Switch checked={data.user.checkedLast ?? false} label="Move checked items to the bottom" onchange={pickCheckedLast} />
            </div>
        </div>
        <div>
            <h3 class="type-meta mb-4 text-ink-faint">Reminders</h3>
            <div class="flex min-h-14 items-center gap-3 rounded-card border border-line bg-card px-card">
                <span class="flex-1 text-ink">Move notes to the top when their reminder goes off</span>
                <Switch checked={!data.user.remindersStay} label="Move notes to the top when their reminder goes off" onchange={pickRemindersLift} />
            </div>
        </div>
        <div>
            <h3 class="type-meta mb-4 text-ink-faint">Selection bar</h3>
            <SelectionBarPicker value={barShown} onpick={pickBar} />
        </div>
    </div>
{/snippet}

{#snippet viewsSection()}
    <ViewSettings bind:this={viewSettings} {labels} bind:expanded={editing} />
{/snippet}

{#snippet labelsSection()}
    {#if labels.length}
        <ul class="grid grid-cols-1 gap-px overflow-hidden rounded-card border border-line bg-line">
            {#each labels as label (label.id)}
                <li class="flex items-center gap-3 bg-card py-2 pr-2 pl-card">
                    <LabelFields {label} focus={label.id === freshLabel} class="py-1.5 text-ink" />
                </li>
            {/each}
        </ul>
    {:else}
        <p class="text-ink-faint">No labels yet. Add them here or right in a note.</p>
    {/if}
    <div class="flex justify-center sm:justify-end">
        <Button icon={Plus} loading={creatingLabel} onclick={addLabel}>New label</Button>
    </div>
    {#if labels.length}
        <AutoColorPriority {labels} />
    {/if}
{/snippet}

{#snippet notificationsSection()}
    <NotificationSettings user={data.user} />
{/snippet}

{#snippet accountSection()}
    <AccountSettings user={data.user} />
{/snippet}

{#snippet usersSection()}
    <UserAdmin userId={data.user.id} />
{/snippet}

{#snippet aboutSection()}
    <AboutSettings />
{/snippet}

{#snippet changelogSection()}
    <ChangelogSettings />
{/snippet}

{#snippet administrationSection()}
    <Administration />
{/snippet}

<svelte:head>
    <title>Settings · Notifica Ex</title>
</svelte:head>

<div class="settings mx-auto w-full max-w-content">
    <SettingsTabs {sections} current={scroll.tab} onpick={scroll.go} />

    <!-- STAGE | scrolls on its own, the tabs follow the section at its top -->
    <div bind:this={scroll.stage} class="stage" onscroll={scroll.follow} onscrollend={scroll.land}>
        <div class="track">
            {#each sections as section (section.id)}
                <SettingsSection id={section.id} title={section.label} opensGroup={section.opensGroup}>
                    {@render section.body()}
                </SettingsSection>
            {/each}
        </div>
    </div>
</div>

<style>
    /* LAYOUT | exactly the window minus the page padding, the stage scrolls instead of the page */
    .settings {
        display: grid;
        grid-template-rows: auto minmax(0, 1fr);
        gap: 1rem;
        height: calc(100dvh - var(--page-top) - var(--page-bottom));
    }

    /* Phones scroll the stage under the section list and the bottom row, edge to edge */
    @media (width < 40rem) {
        .settings {
            display: block;
            position: relative;
            height: 100dvh;
            margin-block: calc(-1 * var(--page-top)) calc(-1 * var(--page-bottom));
        }

        .settings > :global(.picker) {
            position: absolute;
            top: var(--page-top);
            inset-inline: 0;
            z-index: 10;
        }

        .stage {
            height: 100%;
            padding-top: calc(var(--page-top) + 4rem);
            padding-bottom: var(--page-bottom);
        }
    }

    @media (width >= 64rem) {
        .settings {
            grid-template-columns: 12rem minmax(0, 1fr);
            grid-template-rows: none;
            gap: 3rem;
        }
    }

    /* The padding holds the sections' outset edge, which made the stage scroll sideways */
    .stage {
        min-height: 0;
        margin-inline: -0.25rem;
        padding-inline: 0.25rem;
        overflow-x: hidden;
        overflow-y: auto;
        overscroll-behavior: contain;
        scrollbar-width: none;
        container-type: size;
    }

    /* One column for every section, a wide row inside must not stretch them past the screen */
    .track {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: 1.5rem;
        max-width: 48rem;
    }
</style>
