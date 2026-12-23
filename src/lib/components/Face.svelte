<script lang="ts">
    import type { Person } from '#lib/schemas/notes.ts';

    // Someone's initial in front of their name, Faces stacks several without names
    let { person }: { person: Person } = $props()
</script>

<span class="type-meta grid size-6 shrink-0 place-items-center rounded-full bg-secondary-soft text-ink">{person.name.slice(0, 1).toUpperCase()}</span>
