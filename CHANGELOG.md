# Changelog

## 0.7.0 · 2027-01-02

- fixed empty space at the top of pinned notes without a title
- fixed phone keyboards correcting the wrong text in checklists
- opening a note shows its text in its final form right away
- scrolling long lists and switching views are smoother on phones
- cards build label menus and hover buttons only when needed
- the longest note is now set in administration
- added a copy button to code blocks that shows on hover
- big open notes on compact phones stay clear of the bottom controls and leave room to tap them away

## 0.6.0 · 2026-12-29

- removing many notes takes one request
- a full stack list no longer takes notes out of other stacks
- app and mcp share lists, search and stack rules
- keys and links are made and hashed in one place
- android contract tests follow the server's types
- linting uses all cores
- account settings are saved through one command
- fixed copying on plain http
- notes dragged to the top no longer stay above newer ones
- image downloads refuse more private addresses
- removing a file under the wrong kind changes nothing
- fixed reminder history breaking when a day shows up twice
- checking off in the history draws its tick again
- history and advanced reminders use the shared centered dialog
- opening and closing notes, loading and switching views are several times faster
- long lists render only the cards near the screen from 60 notes on
- the editor loads once the page is idle, one that fails to load can be tried again
- added behaviour settings
- notes move to the top when their reminder goes off, can be turned off
- settings tabs fit small tablets
- long pressing an image offers to download, copy or remove it
- downloads work in the android app

## 0.5.2 · 2026-12-23

- app and mcp share the label, stack and search rules
- server error messages are read in one place
- unsharing a note keeps the reminders of people who still see it through the link, they show once
- removed comments that only restate the code
- state machine and reminder docs name the right files
- tests check results instead of repeating the code
- added tests for note access, picked colors and free names
- phone stream tests wait for lines instead of a timer
- one card for every centered dialog
- theme choice, fresh keys and links, free names and import sources are built in one place
- stacks and account settings load before the page switches
- untangled schemas from colors, limits and reminders
- time and timezone helpers have a module of their own
- password, passkey and phone sync limits are set once
- one rule each for who may edit or lock a note
- archiving, stacking by drag and undo toasts are built in one place
- colors picked in the menu or by an ai count as picked, archiving over mcp unpins
- one note access rule for people pickers
- moved all stack upkeep into one module
- disconnecting phones after a password change is one step
- app and mcp share one implementation for duplicating notes, reminders and their history
- fixed notes of the last view staying below a filtered view
- leaving cards fade out again and folding stacks gather their notes
- updated svelte to 5.60.2

## 0.5.1 · 2026-12-20

- fixed the done pill's column and when narrow cards shorten a reminder
- tabs waking from sleep reconnect and reload their data
- restarted browsers no longer restore an old copy of the page

## 0.5.0 · 2026-12-13

- moved lib modules into grid, notes, import and reminders folders
- added the #api import alias
- reminder buttons now line up across rows
- added note stacks
- phones move cards in an arrange mode
- selection bar actions are picked in settings
- the bar's colour button is the rainbow picker
- added the svelte mcp config
- made gradlew executable

## 0.4.7 · 2026-12-06

- floating notes on phones now hang from the top of the visible screen and follow the keyboard
- fixed the dim around a floating note widening the page and ending while scrolling
- backspace at the start of a list item joins it to the one above instead of splitting the list
- fixed backspace on some android keyboards not deleting list items
- updated prosemirror-view to 1.44.1 against words lost on enter on android
- autofocused fields no longer scroll the page
- the android app's page now shrinks for the keyboard
- fixed archive and pin placement on cards that only hold files

## 0.4.6 · 2026-11-26

- added passkeys for sign in and locked notes
- readme and android start screen are light only
- added phone screenshots
- new readme blurb
- updated readme screenshots
- rewrote the readme with screenshots, setup guide and f-droid qr
- added mit license
- default color card shows a skeleton note
- fixed hover cursor
- made the whole default color card clickable
- updated logo hover and font
- renamed no link to share via link
- added note links anyone can view or edit
- sharing now goes through contacts from invite links
- updated share marks, selection, list dragging and filter wording
- tasks can be completed early
- fixed colour button wiggle and empty list rendering
- dragged notes mark their landing spot with a bar in the gap instead of moving the grid
- cards show how long a task has waited to be checked off

## 0.4.5 · 2026-11-15

- added more mcp tools
- added mcp tool for changing labels
- added mcp tool for attaching images
- fixed notes beside an open note getting squished at medium widths
- fixed the color picker running off small screens

## 0.4.4 · 2026-11-15

- added the f-droid repository and its qr code to the readme
- the add label tab shows on hover over closed notes too
- debug builds install beside the release as notifica debug
- fixed links not opening on android
- a note's color button is a rainbow, label colors show only the color
- color swatches show a ring on hover instead of growing
- phone settings scroll under the section list and the bottom row
- appearance options fit two per row on phones
- themes are called light and dark
- density moved after the theme
- new notes float like opened ones

## 0.4.3 · 2026-11-14

- reminders can be removed from their line on hover
- fixed long grids reshuffling while scrolling
- centred the toolbar on phones
- the menu button's icon centres on the white
- the default note color got a card with a note preview
- new view, label, key and invite buttons are primary, right on desktop and centred on phones
- fixed phone menu icons turning dark in charcoal

## 0.4.2 · 2026-11-14

- centred the app icon

## 0.4.1 · 2026-11-14

- fixed the android app crashing at start
- fixed notes piling up in long grids in firefox
- renamed the notification channels
- instant updates got its own card with an explanation
- the phone menu prints unselected icons once and closes on a tap on empty space

## 0.4.0 · 2026-11-13

- updated the logo to a riso print of a repeat arrow around a tick
- shared notes post straight to the server from the android app
- reminders get a reschedule dialog
- pushes for notes without text show only the title
- added a default note colour per account
- patterns and pride flags joined the colour picker
- open notes float to the screen centre in big grids
- added a compact density
- list items drag by a handle
- panels resize from a corner
- settings scroll freely without snapping or fading
- buttons, rail, toasts, settings tabs and the login page are printed in riso like the logo
- added riso tokens, utilities and a two pass icon
- the login page is printed in the loop logo's blue, orange and pink riso
- buttons are printed in the loop logo's inks
- added the riso-print utilities
- the login button uses them
- the create button is printed like the buttons
- note titles run narrower
- the rail is printed like the buttons
- toasts are printed on paper over a blue pass, errors over orange
- settings tabs and section titles are printed in the new inks
- removed the old riso plate, sheet, press and ink utilities
- icons print their second pass in pink
- updated the riso print docs to the loop logo inks
- printed buttons centre both passes on their content and meet in the middle on press
- fixed the rail indicator being cut off on the first view
- settings sections got numbered headings with a printed rule
- a new group starts after a wider gap
- the about section shows the riso logo
- settings headings dropped their numbers
- links and task boxes in cards stop reacting while selecting
- opened links in notes turn darker, remembered per device
- the accent became the scarlet that orange and pink print together
- error toasts, focused fields and the phone settings list went red too
- the browser tab, android and desktop icons got the riso logo
- the connect page took the scarlet accent
- switched the font to onest
- label tabs and chips got a lighter type of their own
- hover buttons over an image wear its dark round chips
- the image's expand button moved to the bottom right
- the favicon lost its background
- kept the tile version as favicon-tile.svg
- the android notification icon shows the logo in one ink
- renamed the app to Notifica Ex
- notes shared from android or made over mcp get the default colour
- uploads without a length are refused
- colour migrations share one field list
- android reminders come from exact alarms without a permanent notification
- instant updates bring back the live connection per phone

## 0.3.2 · 2026-11-09

- added a full user delete for admins

## 0.3.1 · 2026-11-09

- added release signing for the android app
- release tags now publish the apk to an f-droid repo on pages
- fixed the sdk platform name in the android workflow
- renamed the android app to Notifica Ex

## 0.3.0 · 2026-11-08

- added an mcp server with per user api keys
- fixed api key row layout
- fixed settings scrolling sideways
- added google keep and tasks import
- added select all
- selected notes got a still shade
- added hover select and pin buttons
- added match case filter
- added locked notes
- added agent-cli with stack, pb, migrate, verify and versions commands
- locked notes now unlock one at a time and show grey stripes while closed
- select moved to a circle on the card corner
- the lock and faces step aside for the hover pin
- silenced the reactivity lint on the pending decrypt set

## 0.2.0 · 2026-11-08

- added about and changelog to the settings
- settings on phones became a section list
- added new label and new view shortcuts
- label tabs can edit or filter from any card

## 0.1.1 · 2026-11-08

- fixed pocketbase builds

## 0.1.0 · 2026-11-08

- first release
