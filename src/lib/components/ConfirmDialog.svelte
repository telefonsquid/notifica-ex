<script lang="ts">
    import { confirmation, settleConfirmation } from '#lib/singletons/confirm.svelte.ts';
    import Button from '#lib/ui/Button.svelte';
    import CenteredDialog from '#lib/ui/CenteredDialog.svelte';
    import { TriangleAlert } from '@lucide/svelte';
    import { Dialog } from 'bits-ui';

    // Asks before something can't be undone, mounted once in the root layout. Opens with confirmAction().
</script>

<CenteredDialog open={confirmation.open} onclose={() => settleConfirmation(false)}>
    {#if confirmation.request}
        {@const request = confirmation.request}
        <div class="flex items-start gap-3">
            <span class="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-accent"><TriangleAlert class="size-4.5" /></span>
            <div class="grid gap-1.5 pt-1">
                <Dialog.Title class="type-title text-lg">{request.title}</Dialog.Title>
                <Dialog.Description class="text-sm text-ink-muted">{request.message}</Dialog.Description>
            </div>
        </div>
        <div class="mt-6 flex justify-end gap-2">
            <Button style="ghost" onclick={() => settleConfirmation(false)}>Cancel</Button>
            <Button onclick={() => settleConfirmation(true)} {@attach (node) => node.focus({ preventScroll: true })}>{request.action}</Button>
        </div>
    {/if}
</CenteredDialog>
