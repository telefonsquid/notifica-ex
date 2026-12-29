import { notify } from '#lib/notifications.svelte.ts';

export async function copyText(text: string, done = 'Copied.') {
    const copied = await navigator.clipboard?.writeText(text).then(() => true, () => false)
    if(copied || copyOnPlainHttp(text)) notify(done)
    else notify('Could not copy, select the text instead.', { type: 'error' })
}

// Browsers offer the clipboard only over https, a server at home often runs without
function copyOnPlainHttp(text: string) {

    const fill = (event: ClipboardEvent) => {
        event.clipboardData?.setData('text/plain', text)
        event.preventDefault()
        event.stopImmediatePropagation()
    }

    addEventListener('copy', fill, { capture: true, once: true })
    const copied = document.execCommand('copy')
    removeEventListener('copy', fill, { capture: true })
    return copied
}
