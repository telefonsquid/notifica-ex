---
name: motion
description: Easing and duration tokens, the helpers in motion.ts (rise, sink, unfold, morph, stagger, measure, glide), grid glides and masonry, view transitions between pages, reduced motion. Use when anything moves, appears, disappears or changes size.
---

# Motion

Motion is deliberate: everything that changes place or size glides, nothing pops. Keep it calm, no springs on navigation.

## Tokens

- Easings in `src/app.css` `@theme`: `--ease-out`, `--ease-in`, `--ease-in-out`, `--ease-emphasized`, `--ease-spring`.
- Durations on `:root`: instant 90, fast 160, base 280, slow 460, page 560 ms. All drop to 1ms under `prefers-reduced-motion`.
- `#lib/motion.ts` reads them for JS: `duration(name)`, `cssEasing(name)`, `easing` (cached bezier functions). Under reduced motion durations come back as 0.

## Helpers in `#lib/motion.ts`

| Helper | Use |
|---|---|
| `rise` / `sink` | Soft appear and disappear (popovers, tooltips, toasts) |
| `appear` | `rise` with the delay for what only an open note has |
| `stagger` | Delay for lists that come in together |
| `unfold` | Height changes inside a card, `in:` and `out:` both. Animates size, padding, margin and flex gap with a symmetric easing, so swapping two branches keeps the sum steady |
| `morph` | Attachment, lets a band's height follow its content. Its own easing while the card is open and settled, the glide's while it closes. Animates to the height the layout grants, never past a capped scroll area, and never clips scroll areas (that reset the scroll and looped) |
| `measure` / `glide` | FLIP for grids: `measure()` before the update, `glide()` after. `glide()` takes a duration token, `slow` by default, a closing note goes back with `base` |
| `rowTops` / `glideRows` | FLIP for the items of one list after a reorder, with the Web Animations API |
| `withoutLeaving` | Filters out cells mid outro |

## Grid glides

- Cells carry `data-flip`, the part that resizes `data-flip-body`. The cell keeps its final size for the grid while the body animates width and height under `[data-resizing]`. What the card holds gets its final width at once (`hold()`), the growing card only uncovers it: text wrapped anew every frame dropped frames on phones. Parts marked `data-flip-edge` (reminder band, images) run edge to edge and follow the card instead, leaving parts are hidden since folding them would move the text.
- A resizing cell keeps its final spot and only its body travels, a full size cell far off stretched the page into scrollbars.
- `data-flip-part="name"` marks a part pinned to its body's top left, it travels in a straight line from the part of that name the cell had before (a folded stack's caption name into the head's name field). `data-flip-from` lets a new cell start from the cell it replaces, its own entrance finished at once (a new stack from its head note).
- A cell's own inline style belongs to the packer: `NoteCell` sets its custom properties one by one (`style:`), a whole `style` attribute wiped the placement once the landing ended and the note jumped off.
- `glide()` packs, measures and reads heights inside one `withoutLeaving()`, a call nested in another leaves the hiding to the outer one. Each hiding forces a layout of its own.
- `measure()` and the cell height `glide()` holds skip `inert` elements (Svelte sets `inert` on everything mid outro), so leaving parts count as gone and the grid doesn't jump when they finish.
- Opening and closing a card call the page's `snapshot()` themselves, since a card's blocks can update before the page's `$effect.pre`.
- The page's glide runs from `queueMicrotask` + `flushSync`. `tick()` waits a frame in async mode.
- `html` keeps `scrollbar-gutter: stable`, the grid `overflow-anchor: none`.
- A floating note (`afloat` on the cell, from `NoteOpening`) is centred by `margin: auto` in an inset box around its spot, so its top moves while its height glides. Never centre it by a transform: Chrome then selects the wrong text once a drag leaves the note. `data-flip-centred` makes `glide()` take dy from the centres. The cell's `::before` is the dim, it fades in through `@starting-style` and out with `closing`, no scrim element. Its `::after` is the ghost, which stays through the glide home (`landing`) and fades only then.

## Masonry

`#lib/grid/masonry.ts` places every cell explicitly on 1px grid rows, each in the column (or column pair for a wide card) that ends highest, in sort order. CSS only sets the column count, the vertical gap is `--note-row-gap`. It repacks through a ResizeObserver, a new cell gets watched and its first report packs it, so a change never packs twice. `glide()` takes it as its layout step so cards glide straight to the packed spot. Leaving cells taken out of the flow by `floatCell()` (`data-floating`) are skipped. The `data-*` attributes the glides and the packer rely on are listed at the top of `#lib/grid/relayout.ts`. `pack()` reads every span before it writes a placement: one read per placement forces a full layout each time, which cost seconds at 500 notes. Placements are kept in a map, never read back from the styles, and a pack with the same sizes as the last one ends early. `innerHeight` forces a layout too, so `offscreen()` uses the one from the last `measure()`.

An open card (`.wide`) keeps `--note-open-gap` from its neighbour on the side its label tabs show, above it only when a note sits there. `pack()` clears the placements only to count the columns, once per grid width and spacing (`columnsOf()`), and holds the grid's height with `min-height` meanwhile: the collapsed page would clamp the scroll position to the top.

The grid has `overflow-anchor: none`, so the browser never anchors the scroll. Packs from the observers and image loads (`pack(grid, true)`) anchor it themselves instead: the first card fully on screen stays where it was, else a card above the screen that grew or shrank (a window box swapped for its real card, a late image) pulls the page up or down under the reader. No anchoring while a card is open, resizing, dragged or floating, those move the page themselves. Glides and window resizes pack unanchored.

## Long lists

Above `CARD_WINDOW_FROM` (60) visible notes, `#lib/grid/card_window.svelte.ts` keeps only cards within `REACH` of the screen. The others stay in the grid as empty boxes of their remembered height, `estimatedHeight()` until they were seen once, so masonry, `measure()` and `glide()` need no special case. A card swapping its guess for its real height keeps its column: the packer only places afresh when the order, the spans or the column count changed, else every scroll reshuffled the grid. Cards mount and leave a few milliseconds per frame (`MOUNT_TIME`), nearest first. The open card and the first `CARDS_ALWAYS_SHOWN` always render. Browser find only sees rendered cards, the app's search sees all. The threshold is low on purpose: mounting 150 cards costs a throttled phone over a second on every load and view switch, 60 and more windowed take a third.

## Page changes

- View transitions from the root layout. `.vt-rail`, `.vt-page`, `.vt-rail-indicator` and `.vt-toolbar` name the moving parts. The indicator glides with in-out.
- Within one route (switching views) `data-transition="same-page"` unnames `.vt-page`, so the page shows live and shared cards glide via `glide()`, snapshotted in the page's `onNavigate` since the async batch swaps cells before `$effect.pre`. Leaving cards fade in place (`leave`), the ones off screen hide at once. Phones have no rail to move, so there a view switch skips the view transition and its page snapshots. Leaving cards still need a duration: Svelte never removes a card whose outro ended instantly while others in its each block still run, reduced motion included (`SHORTEST`).
- `NoteCell` keeps one plain element as its root. Inside an `{#if}` its outro counts as local to that and never runs when the card goes. The outro is `|global` for the new note, so `leave` skips itself when the whole grid goes.
- Rail icons carry `.vt-rail-icon` (`match-element`, class `rail-icon`) so their layers sit above the indicator. The name sits on a still wrapper, the hover tilt on the svg inside: Firefox loses the new snapshot of a named element with its own transform.
- Icons crossfade with the indicator's timing. The toolbar shows live (old image hidden, new one unanimated). A part present on one side only fades with the page (`:only-child`, `:not()` never matches on these pseudos).

## Card patterns

- Open only controls fade under `.folded` first, then fold away while the card shrinks. Open only parts (`.extra`) fade in after the card grew.
- New notes grow out of the create button and shrink back into it when empty. The shrink places the note every frame, its width following the body. A floating new note's cell sits on the grid's corner (`fresh afloat`), it has no ghost and drops `afloat` before the shrink.
- Reminder band changes unfold only once the card finished growing (`settled`), before that the glide covers them.
- Segmented controls (`#lib/ui/Glider.svelte`) and tab indicators glide one thumb to the pick.
- Tooltips show after 250 ms with a soft `rise`.

## Rules

- Never hardcode a duration or easing, use the tokens.
- Every new animation must collapse under reduced motion (tokens do this for you).
- No `:has()` on `body` or `html` for a passing state: every node that comes or goes then restyles all cards. Set a marker on the root instead (`holdGrab()` in `#lib/grabbing.ts`). An inherited custom property that changes often is registered with `inherits: false` (`--notes`) for the same reason.
- Prefer animating size on a body inside a still cell over moving the cell.
