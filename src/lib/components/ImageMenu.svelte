<script lang="ts">
    import { copyImage, downloadImage } from '#lib/notes/image_actions.ts';
    import { Copy, Download, ImageMinus } from '@lucide/svelte';
    import { DropdownMenu as Menu } from 'bits-ui';

    // Items for the menu of one image, on a card, in an open note and in the viewer

    // PROPS
    let {
        src,
        onremove
    }: {
        src: string                     // full size
        onremove?: () => void           // without it the image can only be taken along
    } = $props()
</script>

<Menu.Item class="menu-item" onSelect={() => downloadImage(src)}><Download class="size-4" />Download image</Menu.Item>
<Menu.Item class="menu-item" onSelect={() => copyImage(src)}><Copy class="size-4" />Copy image</Menu.Item>
{#if onremove}
    <Menu.Item class="menu-item" onSelect={onremove}><ImageMinus class="size-4" />Remove image</Menu.Item>
{/if}
