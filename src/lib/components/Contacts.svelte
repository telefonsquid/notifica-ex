<script lang="ts">
    import { page } from '$app/state';
    import { resolve } from '$app/paths';
    import Face from '#lib/components/Face.svelte';
    import FreshSecret from '#lib/components/FreshSecret.svelte';
    import { unfold } from '#lib/motion.ts';
    import { safeAction } from '#lib/safe_action.ts';
    import { LIMITS } from '#lib/schema_limits.ts';
    import type { InviteSummary } from '#lib/schemas/contacts.ts';
    import type { Person } from '#lib/schemas/notes.ts';
    import { confirmAction } from '#lib/singletons/confirm.svelte.ts';
    import { formatDay } from '#lib/time_format.ts';
    import { tip } from '#lib/tooltip.svelte.ts';
    import Button from '#lib/ui/Button.svelte';
    import { localTimezone } from '#lib/timestamps.ts';
    import { Link, Trash2, UserMinus } from '@lucide/svelte';
    import { createInviteLink, deleteContact, getContacts, getInvites, revokeInviteLink } from '#api/contacts.remote.ts';

    // People this account can share notes with, and the links that add more

    // DATA
    let [contacts, invites] = $derived(await Promise.all([getContacts(), getInvites()]))

    const zone = localTimezone()

    // NEW LINK
    let creating = $state(false)
    let fresh = $state<string | null>(null)

    async function create() {
        creating = true
        const created = await safeAction(createInviteLink())
        creating = false
        if(created) fresh = page.url.origin + resolve('/invite/[token]', { token: created.token })
    }

    async function revoke(invite: InviteSummary) {
        const confirmed = await confirmAction({
            title: 'Revoke this invite link?',
            message: 'Whoever has the link can no longer use it.',
            action: 'Revoke'
        })
        if(confirmed) await safeAction(revokeInviteLink(invite.id))
    }

    async function remove(person: Person) {
        const confirmed = await confirmAction({
            title: `Remove ${person.name}?`,
            message: 'You both stop seeing each other when sharing. Notes already shared stay shared.',
            action: 'Remove'
        })
        if(confirmed) await safeAction(deleteContact(person.id))
    }
</script>

<div class="grid gap-4">
    <h3 class="type-meta text-ink-faint">Contacts</h3>

    {#if contacts.length || invites.length}
        <dl class="grid grid-cols-1 gap-px overflow-hidden rounded-card border border-line bg-line">
            {#each contacts as person (person.id)}
                <div class="flex items-center gap-3 bg-card py-3 pr-3 pl-card" transition:unfold>
                    <Face {person} />
                    <span class="min-w-0 flex-1 truncate text-ink">{person.name}</span>
                    <button type="button" class="icon-button" aria-label="Remove {person.name}" onclick={() => remove(person)} {@attach tip('Remove contact')}><UserMinus class="size-4" /></button>
                </div>
            {/each}

            {#each invites as invite (invite.id)}
                <div class="flex items-center gap-3 bg-card py-3 pr-3 pl-card" transition:unfold>
                    <Link class="size-4 shrink-0 text-ink-faint" />
                    <span class="min-w-0 flex-1">
                        <span class="block truncate text-ink-muted">Open invite link</span>
                        <span class="type-meta block text-ink-faint">Expires {formatDay(invite.expires, zone, Date.now())}</span>
                    </span>
                    <button type="button" class="icon-button" aria-label="Revoke invite link" onclick={() => revoke(invite)} {@attach tip('Revoke')}><Trash2 class="size-4" /></button>
                </div>
            {/each}
        </dl>
    {:else}
        <p class="text-ink-muted">Notes can be shared with contacts. Send someone an invite link to connect.</p>
    {/if}

    {#if fresh}
        <FreshSecret secret={fresh} noun="link" hint="Copy the link now, it won't show again. It works once, for a week." onclose={() => (fresh = null)} />
    {/if}

    {#if invites.length < LIMITS.INVITES}
        <div class="flex justify-center sm:justify-end">
            <Button type="button" icon={Link} loading={creating} onclick={create}>New invite link</Button>
        </div>
    {/if}
</div>
