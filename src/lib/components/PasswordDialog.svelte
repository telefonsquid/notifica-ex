<script lang="ts">
    import { page } from '$app/state';
    import { passwordPrompt, settlePassword } from '#lib/singletons/password.svelte.ts';
    import Button from '#lib/ui/Button.svelte';
    import CenteredDialog from '#lib/ui/CenteredDialog.svelte';
    import Input from '#lib/ui/Input.svelte';
    import { KeyRound, LockKeyhole } from '@lucide/svelte';
    import { Dialog } from 'bits-ui';

    // Asks for the account password, mounted once in the root layout. Opens with askPassword().

    let password = $state('')
    let problem = $state('')
    let checking = $state(false)

    // Every opening starts empty
    $effect.pre(() => {
        if(!passwordPrompt.open) return
        password = ''
        problem = ''
        checking = false
    })

    function submit(event: SubmitEvent) {
        event.preventDefault()
        const request = passwordPrompt.request
        if(request && password) settleBy(() => request.check(password))
    }

    async function settleBy(check: () => Promise<string | null>) {
        if(checking) return
        checking = true
        const answer = await check().catch(() => 'Something went wrong, try again.')
        checking = false
        if(answer === null) settlePassword(true)
        else problem = answer
    }
</script>

<CenteredDialog open={passwordPrompt.open} onclose={() => { if(!checking) settlePassword(false) }}>
    {#if passwordPrompt.request}
        {@const request = passwordPrompt.request}
        <form onsubmit={submit}>
            <div class="flex items-start gap-3">
                <span class="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-accent"><LockKeyhole class="size-4.5" /></span>
                <div class="grid gap-1.5 pt-1">
                    <Dialog.Title class="type-title text-lg">{request.title}</Dialog.Title>
                    <Dialog.Description class="text-sm text-ink-muted">{request.message}</Dialog.Description>
                </div>
            </div>

            <!-- The username field lets password managers fill the right entry -->
            <input type="text" name="username" autocomplete="username" value={page.data.user?.email ?? ''} hidden />
            <div class="mt-5 grid gap-2">
                <Input id="note-lock-password" label="Account password" type="password" autocomplete="current-password" bind:value={password} disabled={checking} {@attach (node) => node.querySelector('input')?.focus({ preventScroll: true })} />
                {#if problem}<p class="text-sm text-accent" role="alert">{problem}</p>{/if}
            </div>

            <div class="mt-6 flex flex-wrap justify-end gap-2">
                {#await request.passkey then passkey}
                    {#if passkey}
                        <Button type="button" style="ghost" class="mr-auto" icon={KeyRound} disabled={checking} onclick={() => settleBy(passkey)}>Use passkey</Button>
                    {/if}
                {/await}
                <Button type="button" style="ghost" disabled={checking} onclick={() => settlePassword(false)}>Cancel</Button>
                <Button type="submit" loading={checking} disabled={!password}>{request.action}</Button>
            </div>
        </form>
    {/if}
</CenteredDialog>
