import { notify } from '#lib/notifications.svelte.ts';

export async function copyText(text: string, done = 'Copied.') {
    await navigator.clipboard.writeText(text)
    notify(done)
}
