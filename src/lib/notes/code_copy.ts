import { copyText } from '#lib/clipboard.ts';
import { tip } from '#lib/tooltip.svelte.ts';

// COPY BUTTON | in the corner of a .code-block, on rendered notes and in the rich editor | its look lives in markdown.css
export function addCopyButton(block: HTMLElement): () => void {

    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'copy-code'
    button.contentEditable = 'false'
    button.setAttribute('aria-label', 'Copy code')

    button.addEventListener('mousedown', (event) => event.preventDefault())     // The editor keeps its caret
    button.addEventListener('click', () => copyText(codeIn(block)))
    const removeTip = tip('Copy code')(button)

    block.append(button)
    return () => {
        removeTip?.()
        button.remove()
    }
}

// Rendered code ends in a line break that is no part of it
function codeIn(block: HTMLElement): string {
    return (block.querySelector('code')?.textContent ?? '').replace(/\n$/, '')
}

export function addCopyButtons(content: HTMLElement): () => void {
    const removals = [...content.querySelectorAll<HTMLElement>('.code-block')].map(addCopyButton)
    return () => removals.forEach((remove) => remove())
}
