import { kept } from '#lib/notes/note_list.ts';
import { notify } from '#lib/notifications.svelte.ts';
import { safeAction } from '#lib/safe_action.ts';
import { removeFile } from '#api/notes.remote.ts';

// What the menu of an image does, wherever the image shows | src is always the full size

// FINDING | a closed card is covered by one big button, so an image under the pointer is found by position
export function imageAt(card: HTMLElement, { clientX, clientY }: PointerEvent): string | null {
    const found = [...card.querySelectorAll<HTMLElement>('[data-image]')].find((image) => {
        const box = image.getBoundingClientRect()
        return clientX >= box.left && clientX < box.right && clientY >= box.top && clientY < box.bottom
    })
    return found?.dataset.image ?? null
}

// DOWNLOAD | the Android app catches the link and hands it to the system
export function downloadImage(src: string){
    const link = document.createElement('a')
    link.href = src
    link.download = ''
    link.click()
}

// COPY | as PNG, the one image type every clipboard takes
async function asPng(src: string): Promise<Blob> {
    const response = await fetch(src)
    if(!response.ok) throw new Error('Could not load the image.')

    const bitmap = await createImageBitmap(await response.blob())
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0)
    bitmap.close()
    return canvas.convertToBlob({ type: 'image/png' })
}

function base64(blob: Blob): Promise<string> {
    return new Promise((done, fail) => {
        const reader = new FileReader()
        reader.onload = () => done((reader.result as string).split(',')[1])
        reader.onerror = () => fail(new Error('Could not read the image.'))
        reader.readAsDataURL(blob)
    })
}

async function toClipboard(src: string){

    // Android app
    const app = window.NotificaAndroid
    if(app?.copyImage){
        if(!app.copyImage(await base64(await asPng(src)))) throw new Error('Could not copy the image.')
        return true
    }

    // Browser
    if(!navigator.clipboard?.write) throw new Error('This browser cannot copy images here.')
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': asPng(src) })])      // Safari refuses once the tap is over, so the image comes as a promise
    return true

}

export async function copyImage(src: string){
    if(await safeAction(toClipboard(src))) notify('Image copied')
}

// REMOVE | for a closed card, an open note removes through its NoteExtras
export function removeImage(note: string, name: string){
    return safeAction(kept(removeFile({ id: note, field: 'images', name })))
}
