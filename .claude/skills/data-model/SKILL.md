---
name: data-model
description: PocketBase collections and access rules, sharing, images, realtime, the query and remote function layers, schema changes and migrations. Use when adding a field or collection, changing who may see or edit what, or writing server data access.
---

# Data model

## Collections

Schema lives in `pocketbase/pb_schema.json`. `#lib/schemas/` holds zod for what the browser sends and plain types for stored records, size caps sit in `#lib/schema_limits.ts`. Zod stays out of the browser bundle: client code takes only types from `#lib/schemas/`, constants it needs sit in zod free modules (`schema_limits.ts`, `note_colors.ts`, `preferences.ts`), reading saved views in `#lib/server/views.ts`.

| Collection | Fields | List/view rule |
|---|---|---|
| `users` (auth) | name, authorizationLevel, state, ntfyTopic, ntfyPaused, streamEpoch (part of the app stream key, a new password raises it), appPaused, appResumed (phone reminders, see the `reminders` skill), limits (json, per user overrides), noteLock (json, the wrapped key for locked notes), noteColor (new notes start with it), checkedLast (checked items sink to the end of their list), selectionBar (json, the selection bar's actions, null for the default set in `#lib/selection_bar.ts`), remindersStay (notes keep their place when a reminder goes off, unset they move to the top) | own record, admins all (names for sharing come from `getPeople()` on the server, see Sharing) |
| `labels` | owner, name, color, autoColor, colorPriority (order in the auto color chart, lowest first) | owner |
| `notes` | owner, title, body (markdown), color, labels, pinned, archived, position, images and attachments (protected files), fileInfo (json, original name and size per file), shared (users, max 20), sealed (the body encrypted, body empty then), colorDefault (the colour came from the account default, a picked colour clears it), linkMode (read or write, empty while off), linkToken (hidden), linked (users who joined through the link, max 100) | `owner = @request.auth.id \|\| shared.id ?= @request.auth.id \|\| (linkMode != "" && linked.id ?= @request.auth.id)` (a multi relation needs `.id ?=`, plain `?=` silently matches nothing) |
| `reminders` | note, owner, at, repeat, weekdays, until, every, timezone, task, next, open, openSince (oldest open time, a closed card counts from it) | owner, so a collaborator's reminders stay private |
| `occurrences` | owner, note, reminder, at, rule, timezone, task, done, comment | owner, the reminder history |
| `views` | owner, name, icon (lucide name, text), position, filter (json), sort (json) | owner |
| `stacks` | owner, name (empty shows as Stack), notes (relation, max 100, no cascade, so a deleted note just drops out, ordered, the first is the head) | owner, see Stacks |
| `api_keys` | owner, name, prefix (first 10 chars, shown in the list), hash (sha256 of the key, unique), scope (read or write), expires, lastUsed (written at most once a minute) | superuser only, the key itself is never stored |
| `invites` | owner, hash (sha256 of the link token, unique), expires (a week) | superuser only, the link is shown once |
| `contacts` | owner, person (one row each way, unique pair) | superuser only |
| `push_subscriptions` | owner, endpoint (unique), p256dh, auth | superuser only, one per browser |
| `passkeys` | owner, name, credential (unique), publicKey, counter, transports, prf (can open locked notes), noteKey (json, the locked notes key wrapped for it), lastUsed | superuser only, the browser gets `PasskeySummary` without the public key |
| `app_settings` | limits (json, server defaults, one row, none until first changed) | superuser only |
| `migrations` | bookkeeping | superuser only |

Colours are stored as names from `NOTE_COLORS`, see the `theming` skill.

## Access

- The server talks to PocketBase as superuser, so **the query layer enforces ownership**: every query takes the user id and filters by it. Collection rules matter for realtime, which runs in the browser with the user's token.
- Every new collection needs list/view rules before anything subscribes to it.
- `hooks.server.ts` re-verifies the cookie on every request and rejects deactivated users.
- Every per user collection has `owner` with `cascadeDelete`, so `deleteUser` (`users.remote.ts`) only leaves the notes shared with them and deletes the user row, PocketBase takes the rest with their files. A new per user collection needs the same cascade.

## Sharing

- The owner picks people in `ShareEditor`, stored in `notes.shared`.
- Who shows up there comes from `peopleFor()` in `#lib/server/contacts.ts`: admins see every active account, everyone else their contacts plus the owners and co-sharers of notes they see. `shareNote` accepts only that set, so taking someone off still works after the contact is gone.
- Contacts come from invite links (Settings → Account, `Contacts.svelte`): one use, 7 days, revocable, at most `LIMITS.INVITES` open. `/invite/[token]` sends a visitor without a session through the login first, then Connect writes both contact rows and deletes the invite. Removing a contact drops both rows, notes already shared stay shared.
- Collaborators edit title, body, colour, images and attachments and add their own reminders. Pin, archive, labels, manual order and delete stay with the owner, the server strips those fields from a collaborator's update.
- `removeNotes` takes any number of notes and answers the ones gone. It deletes for the owner and leaves for a collaborator (removes them from `shared`), through `removeAllFor` in `#lib/server/note_access.ts`. Its `ACCESS` filter mirrors the notes list and view rules, a contract test keeps them equal. `removeFile` drops an image or attachment. Duplicating someone else's note drops their labels.
- Leaving, or being taken off a note, deletes that person's reminders on it (`dropLostReminders`), and dispatch drops any reminder whose owner lost the note. Their history stays.
- **Note link** (`#lib/server/note_links.ts`, `links.remote.ts`): one per note, owner only, view or edit, New link swaps the token. `/n/[token]` shows guests title, text and files, a write link lets them edit title and body (`saveLinkedNote`, 409 once `updated` moved), files load through `/n/[token]/images|attachments/[name]`. A signed in visitor joins `linked` and lands on the note. Joined people count as collaborators with the link's mode: `canSee()` and `canEdit()` in `note_access.ts`, every write goes through `requireEditableNote`. Turning the link off empties `linked`. Added by migration `0.4.6-note-links` (`addFields`, then `syncRules` for the new rules). States: [Note link](../../../docs/state-machines.md#note-link).
- UI: `owned = note.owner === me` decides which actions show.

## Stacks

- A stack is private to whoever made it, like a view: anyone can stack any note they see, shared ones included, the others never learn of it. The notes schema stays untouched.
- `stacks.remote.ts`: `stackNotes` makes a stack (two notes at least) or adds to one (`into`), pulling the notes out of any other stack of yours. `reorderStack` stores a new order (the first note is the head, notes the browser didn't send keep their place at the end), `unstackNotes` takes notes out, `dissolveStack` drops the stack, a stack left with fewer than two notes is deleted on the server (`keepOnly()` in `#lib/server/stacks.ts`). `restoreStack` is the Undo of an unstack: it puts back name and order, under a new id if the old record is gone, notes deleted meanwhile stay out. At most `LIMITS.STACKS` stacks per person.
- Deleting a note prunes stacks left with fewer than two (`pruneStacks()`), leaving a shared one drops it from your own stacks (`dropFromStacks()`), both in `removeAllFor()`. Deleting an account prunes too. A duplicate goes in right after its original (`placeBeside()`), in the remote function and the MCP tool alike. MCP lists stacks through `list_stacks`, read only.
- The browser reads them through `indexStacks()` (`#lib/grid/stacks.ts`): only notes it can see count, a stack down to one of them is shown as a loose note, a note listed twice stays in the first stack.
- Added by migration `0.5.0-stacks`. States: [Stack fan](../../../docs/state-machines.md#stack-fan).

## Locked notes

- The browser encrypts, the server only stores. `#lib/notes/note_crypto.ts` holds the format: a random AES-GCM account key, wrapped by PBKDF2 from the account password into `users.noteLock`. Sealed bodies read `v1.<keyId>.<iv>.<ct>`.
- `lockNote` and `unlockNote` in `notes.remote.ts` switch a note, owner only, unshared and without files. `updateNote` takes `sealed` in place of `body` for a locked note and refuses a plain body (409). Share, uploads and MCP body changes are refused, MCP reports the note as `locked`.
- `changePassword` takes a rewrapped lock (`relock()` in the browser), `setPassword` from a mail link clears `noteLock`, which leaves sealed notes unreadable. Duplicate copies `sealed`.
- A passkey with PRF opens them too: its secret goes through HKDF and wraps the same account key into `passkeys.noteKey` (`lockForPasskey()`, `openWithPasskey()`). It names the key by id, so it survives a password change and is ignored after a mail reset. A passkey added before the first locked note gets its own button in Settings, some devices hand out the secret only on use. The text passed to PRF (`SECRET_FOR`) must never change.
- States: [Note lock](../../../docs/state-machines.md#note-lock).

## Passkeys

- `#lib/server/passkeys.ts` makes options and checks answers, `passkeys.remote.ts` exposes them. Adding asks for the account password, an open browser alone must not be enough.
- Challenges (`passkey_challenges.ts`) are stateless: random bytes, an end 10 minutes ahead and a signature over both and the purpose (`login` or `add:<user>`). Used ones are kept in memory until they end, so each works once.
- Login options list no credentials, so they tell nobody which accounts exist.
- PocketBase has no password free login: `openSession()` (`accounts.ts`) asks `pocketbase/cronjobs/session.pb.js` (superuser only) for a token. An older image answers 404, shown as a 501 that asks for a rebuild. Deactivated accounts get a 403.
- To test: Chrome over CDP, `WebAuthn.addVirtualAuthenticator` with `hasPrf`.

## Images

- Protected `images` file field, since PocketBase is public for realtime.
- Upload through `POST /api/notes/[id]/images`, one file per request (files don't fit remote functions, `BODY_SIZE_LIMIT` raised in the Dockerfile). `shrink()` turns big photos into WebP in the browser first.
- Served through `/api/notes/[id]/images/[name]`, which checks access with `requireNote` and fetches with a file token. Names never repeat, so it caches immutable.

## Attachments and limits

- Protected `attachments` file field, same shape as images: `POST /api/notes/[id]/attachments`, one file per request, served through `/api/notes/[id]/attachments/[name]` as a forced download (`nosniff`, octet stream, original name from `fileInfo`).
- `#lib/server/limits.ts` resolves `limitsFor(user)`: the user's overrides over `app_settings` over `DEFAULT_LIMITS` (`#lib/limits.ts`). The browser gets them as `page.data.limits` to refuse early, the routes check again.
- On/off and per file size follow the uploader, storage the note's owner, so a collaborator spends the owner's quota. Usage is summed from `fileInfo`, deleting a note frees it, duplicating charges the copy.
- The longest note text is a limit too (`noteChars`, 20,000 by default, up to `LIMITS.NOTE_BODY`, which the database fields match). The writer's limit counts, a guest on a write link has the owner's. Every write of a body goes through `checkText()`, a locked one through `checkSealed()` by its encrypted size, the browser counts its characters. A note longer than a lowered limit stays and may be edited, only not grow (`longestText()`). Duplicates copy any length.
- Administration settings go through `administration.remote.ts`, admin only. A null in an override takes that limit back to the default.
- `BODY_SIZE_LIMIT` in the Dockerfile and a reverse proxy's `client_max_body_size` must stay above the largest allowed file (`LIMITS.UPLOAD_BYTES`), see the README.

## Server layers

- **Queries**: `#lib/server/queries.ts`, every function returns `Result<T>`. Callers `unwrap()` into a SvelteKit error.
- **Remote functions**: `src/routes/api/*.remote.ts`, wrapped by `#lib/server/remote_function_error_trace`. Every argument has a zod schema, each starts with `signedIn()` (`#lib/server/signed_in.ts`), which gives the user or a 403.
- **Client**: calls go through `safeAction()` (`#lib/safe_action.ts`), which turns errors into toasts. The client `pb` instance is never imported on the server.

## Realtime

The root layout hands the auth token to the browser (the cookie stays httpOnly), the `(app)` layout connects once. Pages subscribe with `onCollectionChange()` from `#lib/realtime.ts` (bursts coalesce, the third argument marks events the page already shows, the callback gets the others) and react with `query().refresh()` for remote queries, `invalidateAll()` for load data. After a reconnect everything reloads once. A tab or device back from more than a minute of sleep always reconnects (`watchSleep()`), the old connection looks open but may be dead. Pages are sent with `no-store` (`hooks.server.ts`), else Firefox restores a tab from its cache after a restart, with the data of back then. States: [Realtime connection](../../../docs/state-machines.md#realtime-connection).

Notes are the exception, with 500 of them a refresh weighs 270 KB: commands answer with their one note and `kept()` from `#lib/notes/note_list.ts` merges it into `getNotes()`, realtime events go in the same way through `keepEvents()`. Whatever isn't about one note (deleting a label, leaving) still refreshes.

## Ordering

Sort `manual` is the default. `position` stays 0 until a note is dragged, `positionOf()` falls back to creation time so new notes land first. A drop takes the midpoint of its neighbours (`positionBetween()`).

## Schema changes

- Edit `pb_schema.json`, then `POST /api/migration` with `SERVER_AUTH_SECRET`. A fresh install and dev import the whole schema (dev also drops fields it no longer lists) and record every migration as done.
- An existing install only runs what `MIGRATIONS` in `#lib/server/migrations.ts` lists and hasn't recorded yet, oldest first, each named by the release that brings it. Every schema change that ships needs an entry there, i.e. `addCollections('api_keys')` for 0.3.0. New choices for a select field go through `syncSelect()`, which merges the values from `pb_schema.json` into the live field (0.4.0-colors). A renamed choice also rewrites the stored values (0.4.0-patterns). Plain and the flags came as 0.4.0-flags, the asexual flag as 0.4.0-asexual-flag, passkeys as 0.4.6-passkeys, stacks as 0.5.0-stacks, the selection bar pick as 0.5.0-selection-bar, the reminder order switch as 0.6.0-reminders-stay, room for longer notes as 0.7.0-note-length (`syncMax()`). Never edit an entry that already went out, add a new one.
- A new field touches `pb_schema.json`, `#lib/schemas/`, the queries that write it, and any remote function schema that accepts it.
- PocketBase refuses to change a field's type. Give the field a new id in `pb_schema.json` and add a dev one off in `bootstrap.ts` that reads the values, drops the old field, adds the new one and refills them. Delete it once every dev database ran it.
