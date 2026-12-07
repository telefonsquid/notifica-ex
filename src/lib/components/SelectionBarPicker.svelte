<script lang="ts">
    import { BAR_ACTIONS, type BarAction } from '#lib/selection_bar.ts';
    import { Archive, CheckCheck, Copy, Layers, LayersMinus, Lock, Palette, Pin, Tag, Trash2, BellOff } from '@lucide/svelte';

    /*
        Which actions the selection bar shows, one toggle each in the bar's order.
    */

    // PROPS
    let { value, onpick }: { value: BarAction[], onpick: (actions: BarAction[]) => void } = $props()

    const ICONS: Record<BarAction, typeof Palette> = {
        color: Palette,
        labels: Tag,
        pin: Pin,
        reminders: BellOff,
        duplicate: Copy,
        stack: Layers,
        unstack: LayersMinus,
        lock: Lock,
        archive: Archive,
        delete: Trash2,
        selectAll: CheckCheck
    }

    // Kept in the bar's order whatever order they were switched on in
    function flip(key: BarAction){
        const next = value.includes(key) ? value.filter((one) => one !== key) : [...value, key]
        onpick(BAR_ACTIONS.map((action) => action.key).filter((one) => next.includes(one)))
    }
</script>

<div class="flex flex-wrap gap-2">
    {#each BAR_ACTIONS as action (action.key)}
        {@const on = value.includes(action.key)}
        {@const Icon = ICONS[action.key]}
        <button type="button" class={['pick motion-interactive', on && 'on']} aria-pressed={on} onclick={() => flip(action.key)}>
            <Icon class="size-4" />{action.name}
        </button>
    {/each}
</div>

<style>
    .pick {
        display: inline-flex;
        align-items: center;
        gap: 0.5rem;
        height: 2.25rem;
        padding-inline: 0.875rem;
        border: 1px solid var(--theme-line);
        border-radius: 999px;
        background: var(--theme-card);
        color: var(--theme-ink-muted);
        font-size: 0.875rem;
        transition: color var(--duration-fast) var(--ease-out), background-color var(--duration-fast) var(--ease-out), border-color var(--duration-fast) var(--ease-out);
    }

    .pick:hover {
        border-color: var(--theme-line-strong);
        color: var(--theme-ink);
    }

    .pick.on {
        border-color: transparent;
        background: var(--theme-accent-soft);
        color: var(--theme-accent);
    }
</style>
