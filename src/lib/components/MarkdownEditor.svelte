<script lang="ts">
    import { page } from '$app/state';
    import { addCopyButton } from '#lib/notes/code_copy.ts';
    import { isSafeUrl, sunkOrder } from '#lib/notes/markdown.ts';
    import { markVisited } from '#lib/visited_links.ts';
    import { sortable } from '#lib/drag_list.ts';
    import { appear, glideRows, rowTops } from '#lib/motion.ts';
    import { tip } from '#lib/tooltip.svelte.ts';
    import { Bold, Check, FileCode, Heading, Italic, Link, List, ListOrdered, ListTodo, Unlink, X } from '@lucide/svelte';
    import { Editor, Extension, type NodeViewRenderer } from '@tiptap/core';
    import { CodeBlock } from '@tiptap/extension-code-block';
    import { BulletList, ListItem, OrderedList, TaskItem, TaskList } from '@tiptap/extension-list';
    import { Placeholder } from '@tiptap/extensions';
    import { Markdown } from '@tiptap/markdown';
    import { joinTextblockBackward } from '@tiptap/pm/commands';
    import { Fragment } from '@tiptap/pm/model';
    import { TextSelection, type EditorState } from '@tiptap/pm/state';
    import type { EditorView, ViewMutationRecord } from '@tiptap/pm/view';
    import StarterKit from '@tiptap/starter-kit';
    import { untrack } from 'svelte';

    const PLACEHOLDER = 'Write something'

    // PROPS
    let {
        value = $bindable(''),
        autofocus = false
    }: {
        value?: string          // markdown source, rich and raw mode both write it
        autofocus?: boolean
    } = $props()

    let raw = $state(false)
    let editor = $state.raw<Editor>()
    let version = $state(0)     // bumps on every editor change so the toolbar reads it again
    let linking = $state(false)
    let href = $state('')

    // TOOLBAR | groups get a line between them
    type Chain = ReturnType<Editor['chain']>
    type Format = { label: string, icon: typeof Bold, name: string, attributes?: Record<string, unknown>, run: (chain: Chain) => Chain }

    const FORMATS: Format[][] = [
        [
            { label: 'Bold', icon: Bold, name: 'bold', run: (chain) => chain.toggleBold() },
            { label: 'Italic', icon: Italic, name: 'italic', run: (chain) => chain.toggleItalic() },
            { label: 'Heading', icon: Heading, name: 'heading', attributes: { level: 2 }, run: (chain) => chain.toggleHeading({ level: 2 }) }
        ],
        [
            { label: 'Bullet list', icon: List, name: 'bulletList', run: (chain) => chain.toggleBulletList() },
            { label: 'Numbered list', icon: ListOrdered, name: 'orderedList', run: (chain) => chain.toggleOrderedList() },
            { label: 'Checklist', icon: ListTodo, name: 'taskList', run: (chain) => chain.toggleTaskList() }
        ]
    ]

    // LIST ITEMS | a handle at the right end drags the item through sortable(), its neighbours glide aside
    // The drag styles the rows itself, the editor must not read them back as edits
    const draggingStyle = (mutation: ViewMutationRecord, node: Node) => mutation.type === 'attributes' && mutation.target === node && ['style', 'data-lifted', 'data-sorting', 'data-drop'].includes(mutation.attributeName ?? '')

    // Items move between lists of this note that hold the same kind, bullets and numbers share theirs
    const editorKey = crypto.randomUUID()
    const listPositions = new WeakMap<HTMLElement, () => number | undefined>()

    function sortableList(tag: 'ul' | 'ol', type: string): NodeViewRenderer {
        return ({ editor, getPos, HTMLAttributes }) => {
            const list = withAttributes(document.createElement(tag), HTMLAttributes)
            if(type === 'taskList') list.dataset.type = type
            listPositions.set(list, getPos)
            const detach = sortable((from, to) => moveItem(editor, getPos(), from, to), {
                handleOnly: true,
                group: `${editorKey}:${type === 'taskList' ? 'tasks' : 'items'}`,
                transfer: (from, target, to) => transferItem(editor, getPos(), from, listPositions.get(target)?.(), to)
            })(list)
            return { dom: list, contentDOM: list, ignoreMutation: (mutation) => draggingStyle(mutation, list), destroy: () => detach?.() }
        }
    }

    // Unset attributes stay off, a numbered list would read type="null"
    function withAttributes<T extends HTMLElement>(element: T, attributes: Record<string, unknown>){
        for(const [name, value] of Object.entries(attributes)) if(value != null) element.setAttribute(name, String(value))
        return element
    }

    function dragHandle(){
        const handle = document.createElement('span')
        handle.className = 'drag-handle'
        handle.contentEditable = 'false'
        handle.dataset.dragHandle = ''
        handle.setAttribute('aria-hidden', 'true')
        return handle
    }

    const SortableBulletList = BulletList.extend({ addNodeView: () => sortableList('ul', 'bulletList') })
    const SortableOrderedList = OrderedList.extend({ addNodeView: () => sortableList('ol', 'orderedList') })
    const SortableTaskList = TaskList.extend({ addNodeView: () => sortableList('ul', 'taskList') })

    // The text goes in a box of its own, the handle beside it is no part of the note
    const HandledListItem = ListItem.extend({
        addNodeView(){
            return ({ HTMLAttributes }) => {
                const item = withAttributes(document.createElement('li'), HTMLAttributes)
                const content = document.createElement('div')
                item.append(content, dragHandle())     // Behind the text, an uneditable element before it breaks Backspace on Android keyboards
                return { dom: item, contentDOM: content, ignoreMutation: (mutation) => draggingStyle(mutation, item) }
            }
        }
    })

    const HandledTaskItem = TaskItem.extend({
        addNodeView(){
            const base = this.parent?.()
            if(!base) return null
            return (props) => {
                const view = base(props)
                view.dom.querySelector('label > span')?.remove()     // Hidden copy of the item's text, keyboards count it in and lose their place while it grows | the checkbox has it as aria-label
                view.dom.append(dragHandle())
                view.dom.querySelector('input')?.addEventListener('change', () => sinkItem(props.editor, props.getPos()))     // Runs after Tiptap's own, which ticks the item
                return { ...view, ignoreMutation: (mutation) => draggingStyle(mutation, view.dom) }
            }
        }
    })

    // CODE BLOCKS | the same box and copy button as on a rendered note
    const CopyableCodeBlock = CodeBlock.extend({
        addNodeView(){
            return ({ HTMLAttributes }) => {
                const block = document.createElement('div')
                block.className = 'code-block'
                const pre = withAttributes(document.createElement('pre'), HTMLAttributes)
                const code = document.createElement('code')
                pre.append(code)
                block.append(pre)
                const removeButton = addCopyButton(block)
                return { dom: block, contentDOM: code, destroy: removeButton }
            }
        }
    })

    // BACKSPACE | at the start of an item joins it to the one above, Tiptap would lift it out and split the list in two
    // The first item of a list still leaves it through Tiptap
    const JoinListItems = Extension.create({
        name: 'joinListItems',
        priority: 110,
        addKeyboardShortcuts: () => ({
            Backspace: ({ editor }) => startsLaterItem(editor.state) && editor.commands.command(({ state, dispatch }) => joinTextblockBackward(state, dispatch))
        })
    })

    function startsLaterItem(state: EditorState){

        // Caret at the start of a textblock
        const { selection } = state
        if(!(selection instanceof TextSelection) || !selection.$cursor || selection.$cursor.parentOffset > 0) return false

        // First textblock of an item with another before it
        const caret = selection.$cursor
        const itemDepth = caret.depth - 1
        if(itemDepth < 1 || caret.index(itemDepth) > 0) return false
        return ['listItem', 'taskItem'].includes(caret.node(itemDepth).type.name) && caret.index(itemDepth - 1) > 0
    }

    // Android keyboards send no Backspace key, only the delete it leads to | across a block edge some delete the wrong thing or only move the caret, the keymap does it instead
    function backspaceAtBlockStart(view: EditorView, event: InputEvent){

        // Only a delete the page may take over
        if(event.inputType !== 'deleteContentBackward' || !event.cancelable) return false
        const { selection } = view.state
        if(!(selection instanceof TextSelection) || !selection.$cursor || selection.$cursor.parentOffset > 0) return false

        // Through the keymap like a real Backspace
        const handled = view.someProp('handleKeyDown', (handle) => handle(view, new KeyboardEvent('keydown', { key: 'Backspace' }))) ?? false
        if(handled) event.preventDefault()
        return handled
    }

    function moveItem(instance: Editor, at: number | undefined, from: number, to: number){
        const list = at === undefined ? null : instance.state.doc.nodeAt(at)
        if(at === undefined || !list) return
        const items = [...list.children]
        items.splice(to, 0, ...items.splice(from, 1))
        instance.view.dispatch(instance.state.tr.replaceWith(at + 1, at + list.nodeSize - 1, Fragment.fromArray(items)))
    }

    // Checked items go last when the account wants that, the caret stays in its text
    function sinkItem(instance: Editor, at: number | undefined){
        if(at === undefined || !page.data.user?.checkedLast) return
        const { doc, selection, tr } = instance.state
        const place = doc.resolve(at)
        const list = place.parent
        if(list.type.name !== 'taskList') return

        const items = list.children
        const order = sunkOrder(items.map((item) => !!item.attrs.checked), place.index())
        if(order.every((from, to) => from === to)) return

        // Where each item starts, before and after
        const start = place.start()
        const before: number[] = []
        items.reduce((position, item, i) => (before[i] = position) + item.nodeSize, start)
        const after: number[] = []
        order.reduce((position, from) => (after[from] = position) + items[from].nodeSize, start)
        const moved = (position: number) => {
            const item = before.findLastIndex((from) => position >= from)
            return position < start || position >= place.end() ? position : position - before[item] + after[item]
        }

        const rows = instance.view.nodeDOM(place.before())
        const tops = rows instanceof Element ? rowTops(rows) : []
        tr.replaceWith(start, place.end(), Fragment.fromArray(order.map((from) => items[from])))
        if(selection instanceof TextSelection) tr.setSelection(TextSelection.create(tr.doc, moved(selection.anchor), moved(selection.head)))
        instance.view.dispatch(tr)

        const sunk = instance.view.nodeDOM(place.before())
        if(sunk instanceof Element) glideRows(sunk, order.map((from) => tops[from]))
    }

    // The item goes in first, then leaves its old list, which goes too once empty
    function transferItem(instance: Editor, at: number | undefined, from: number, targetAt: number | undefined, to: number){
        const { doc } = instance.state
        const source = at === undefined ? null : doc.nodeAt(at)
        const target = targetAt === undefined ? null : doc.nodeAt(targetAt)
        if(at === undefined || targetAt === undefined || !source || !target) return

        const offset = (list: typeof source, index: number) => list.children.slice(0, index).reduce((sum, item) => sum + item.nodeSize, 1)
        const item = source.child(from)
        const start = at + offset(source, from)

        const tr = instance.state.tr.insert(targetAt + offset(target, to), item)
        if(source.childCount === 1){
            const listStart = tr.mapping.map(at)
            tr.delete(listStart, listStart + source.nodeSize)
        }
        else {
            const itemStart = tr.mapping.map(start)
            tr.delete(itemStart, itemStart + item.nodeSize)
        }
        instance.view.dispatch(tr)
    }

    // EDITOR | built from the current text whenever rich mode comes back
    function mount(element: HTMLElement){
        const instance = untrack(() => new Editor({
            element,
            extensions: [
                StarterKit.configure({
                    heading: { levels: [1, 2, 3] },
                    dropcursor: { color: 'var(--theme-accent)', width: 2 },
                    link: { openOnClick: false, autolink: true, isAllowedUri: (url) => isSafeUrl(url) },
                    bulletList: false,
                    orderedList: false,
                    listItem: false,
                    codeBlock: false,
                }),
                SortableBulletList,
                SortableOrderedList,
                HandledListItem,
                SortableTaskList,
                HandledTaskItem.configure({ nested: true }),
                CopyableCodeBlock,
                JoinListItems,
                Placeholder.configure({ placeholder: PLACEHOLDER }),
                Markdown,
            ],
            content: value,
            contentType: 'markdown',
            editorProps: {
                attributes: { class: 'markdown min-h-32 text-ink-muted outline-none', 'aria-label': 'Text', 'data-claims-escape': '', 'data-note-text': '' },
                handleClick: (_view, _pos, event) => followLink(event),
                handleDOMEvents: { beforeinput: backspaceAtBlockStart },
            },
            onCreate: ({ editor }) => { if(autofocus) focusEnd(editor) },
            onUpdate: ({ editor }) => value = editor.getMarkdown(),
            onTransaction: () => version++,
        }))
        editor = instance

        return () => {
            instance.destroy()
            editor = undefined
        }
    }

    // The page scrolls the card in itself | Tiptap's focus command scrolls to the growing note first and cuts that short
    function focusEnd(instance: Editor){
        instance.commands.setTextSelection(instance.state.doc.content.size)
        instance.view.focus()
    }

    function active(name: string, attributes?: Record<string, unknown>): boolean {
        void version
        return editor?.isActive(name, attributes) ?? false
    }

    // A click on a link's arrow or with Ctrl opens it, a plain click places the caret for editing
    function followLink(event: MouseEvent): boolean {
        const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null
        if(!link || !isSafeUrl(link.href)) return false

        const rects = link.getClientRects()
        const last = rects[rects.length - 1]
        const onArrow = !!last && event.clientX >= last.right - parseFloat(getComputedStyle(link).fontSize)
        if(!onArrow && !event.ctrlKey && !event.metaKey) return false

        // A detached anchor instead of window.open, which the Android webview ignores
        Object.assign(document.createElement('a'), { href: link.href, target: '_blank', rel: 'noopener noreferrer' }).click()
        markVisited(link.getAttribute('href')!)
        return true
    }

    // LINKS | a bare domain gets https, anything that is not a web or mail link is dropped
    function toggleLink(){
        if(!editor) return
        if(editor.isActive('link')){
            editor.chain().focus().extendMarkRange('link').unsetLink().run()
            return
        }
        href = ''
        linking = true
    }

    function applyLink(){
        const text = href.trim()
        const url = /^[a-z]+:/i.test(text) ? text : `https://${text}`
        linking = false
        if(!editor || !text || !isSafeUrl(url)) return

        const chain = editor.chain().focus()
        if(editor.state.selection.empty) chain.insertContent({ type: 'text', text, marks: [{ type: 'link', attrs: { href: url } }] }).run()
        else chain.setLink({ href: url }).run()
    }
</script>

<div class="editor flex flex-col gap-2">

    <!-- TEXT -->
    {#if raw}
        <textarea
            data-note-text
            bind:value
            placeholder={PLACEHOLDER}
            aria-label="Markdown source"
            class="field-sizing-content min-h-32 resize-none bg-transparent font-mono text-sm leading-relaxed text-ink-muted outline-none placeholder:text-ink-faint"
        ></textarea>
    {:else}
        <div class="rich" {@attach mount}></div>
    {/if}

    <!-- TOOLBAR | formatting only exists in rich mode, the source toggle sits quietly at the end | drifts in with the other controls of an opening note -->
    <div class="open-only -mx-2 flex min-h-8 items-center gap-0.5" in:appear|global>
        {#if linking}
            <form class="flex flex-1 items-center gap-1" onsubmit={(event) => { event.preventDefault(); applyLink() }}>
                <Link class="mx-1.5 size-3.5 shrink-0 text-ink-faint" />
                <input
                    bind:value={href}
                    placeholder="Paste a link"
                    aria-label="Link address"
                    class="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-ink-faint"
                    onkeydown={(event) => { if(event.key === 'Escape'){ event.preventDefault(); event.stopPropagation(); linking = false } }}
                    {@attach (node) => node.focus({ preventScroll: true })}
                />
                <button type="button" class="tool" aria-label="Cancel" onclick={() => linking = false}><X class="size-3.5" /></button>
                <button type="submit" class="tool text-accent" aria-label="Add link"><Check class="size-3.5" /></button>
            </form>
        {:else}
            {#if !raw && editor}
                {#each FORMATS as group, index (index)}
                    {#each group as format (format.name)}
                        {@const on = active(format.name, format.attributes)}
                        <button class={['tool', on && 'on']} aria-label={format.label} {@attach tip(format.label)} aria-pressed={on} onclick={() => format.run(editor!.chain().focus()).run()}><format.icon class="size-3.5" /></button>
                    {/each}
                    <span class="mx-1 h-4 w-px bg-line"></span>
                {/each}
                <button class={['tool', active('link') && 'on']} aria-label={active('link') ? 'Remove link' : 'Link'} onclick={toggleLink} {@attach tip(active('link') ? 'Remove link' : 'Link')}>
                    {#if active('link')}<Unlink class="size-3.5" />{:else}<Link class="size-3.5" />{/if}
                </button>
            {/if}
            <button class={['tool ml-auto', raw && 'on']} aria-label="Markdown source" {@attach tip(raw ? 'Back to the rich editor' : 'Edit the markdown source')} aria-pressed={raw} onclick={() => raw = !raw}>
                <FileCode class="size-3.5" />
            </button>
        {/if}
    </div>

</div>

<style>
    .tool {
        display: grid;
        place-items: center;
        padding: 0.375rem;
        border-radius: calc(var(--layout-radius-control) - 0.25rem);
        color: var(--theme-ink-faint);
        transition: color var(--duration-fast) var(--ease-out), background-color var(--duration-fast) var(--ease-out);
    }

    .tool:hover {
        color: var(--theme-ink);
        background: var(--theme-line);
    }

    .tool.on {
        color: var(--theme-accent);
    }

    /* DRAG HANDLE | at the row's end, only while the item is hovered | the text scrolls in its own box, which clips anything left of it */
    .rich :global(li:has(> .drag-handle)) {
        position: relative;
        padding-right: 1.4em;
    }

    .rich :global(.drag-handle) {
        position: absolute;
        top: 0.25em;
        right: 0;
        width: 0.9em;
        height: 1.1em;
        cursor: grab;
        opacity: 0;
        background-color: var(--theme-ink-faint);
        mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Ccircle cx='9' cy='5' r='1.8'/%3E%3Ccircle cx='9' cy='12' r='1.8'/%3E%3Ccircle cx='9' cy='19' r='1.8'/%3E%3Ccircle cx='15' cy='5' r='1.8'/%3E%3Ccircle cx='15' cy='12' r='1.8'/%3E%3Ccircle cx='15' cy='19' r='1.8'/%3E%3C/svg%3E") center / contain no-repeat;
        transition: opacity var(--duration-fast) var(--ease-out), background-color var(--duration-fast) var(--ease-out);
    }

    .rich :global(li:hover:not(:has(li:hover)) > .drag-handle) {
        opacity: 1;
    }

    .rich :global(.drag-handle:hover) {
        background-color: var(--theme-ink);
    }

    .rich :global(.drag-handle:active) {
        cursor: grabbing;
    }

    /* The spot in another list a held item lands on */
    .rich :global(li[data-drop='before']) {
        box-shadow: 0 -2px 0 var(--theme-accent);
    }

    .rich :global(li[data-drop='after']) {
        box-shadow: 0 2px 0 var(--theme-accent);
    }

    /* A touch on the handle drags instead of scrolling */
    .rich :global(.drag-handle) {
        touch-action: none;
    }

    /* The held item lifts as a small card of the note's colour, its handle stays in sight */
    .rich :global(li[data-lifted]) {
        border-radius: calc(var(--layout-radius-control) - 0.25rem);
        background-color: var(--note-bg, var(--theme-card));
        box-shadow: 0 0.5rem 1.25rem -0.5rem rgb(0 0 0 / 0.35), 0 0 0 1px var(--theme-line);
    }

    .rich :global(li[data-lifted] > .drag-handle) {
        opacity: 1;
        background-color: var(--theme-ink);
    }

    /* Touch has no hover to find it by, the handle always shows there | some phones claim hover, a coarse pointer gives them away */
    @media (hover: none), (pointer: coarse) {
        .rich :global(.drag-handle) {
            opacity: 1;
        }
    }

    /* Placeholder text from the tiptap extension, only on the empty first line */
    .rich :global(p.is-editor-empty:first-child::before) {
        content: attr(data-placeholder);
        float: left;
        height: 0;
        color: var(--theme-ink-faint);
        pointer-events: none;
    }
</style>
