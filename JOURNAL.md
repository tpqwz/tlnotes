# TLNotes — what to keep, and what to do next

A private timeline. Notes stay on the device. The repertorium was taken out on purpose. That work continues at hyperbase and is not part of this journal.

Read this before a large change. Update it when a feature lands, is dropped, or moves up the list. Then make a restore point.

## Do not lose

- Timeline: scope gutter, sticky year / month / day on one line with TLNotes, NOW rule sitting just above the composer, period rules that run the full width, a quiet glow when something is added.
- Cards skip layout and paint while they are off screen. A selection change redraws only the cards whose mark changed.
- Types on the timeline: Note, Draft, Dream, Event, Period, Task, Link, Quote, Image, Video. Idea is gone. A picture with no words is an Image. A clip with no words is a Video. Each keeps the original file name, resolution, size, length when it is a clip, and the address when it was fetched. A video address pasted into the composer is read on add: the smallest video file, or a medium Opus track for music. When the site will not give up the file, the address, title, and picture are kept. One type showing in the filter means the composer adds that type.
- Cards: Quote is the short label and lines up with the others. A link's address, and its preview, are not live links. A long press or a double click opens Copy, Open, and, on a phone, Share. Long unbroken text wraps.
- Tasks: their own search and filter (tags, sort, done — no note types). Hold a card to move it. Dragging one onto another makes it a child. The grip is only a hint.
- Composer: paperclip inside the field. Pictures and clips are shrunk before they are kept.
- Look: a theme is the frame, and the desktop behind it has a pattern of its own. A color scheme is the palette. They are chosen apart. Motif is stippled, CDE is a paver, IRIX is a hatched indigo gradient. The set also includes journal, brutal, deco, admiralty, chapel, catalog, blueprint, terminal, broadsheet, pocket, dungeon, tavern, turbo, and Mac, plus the Turbo Vision and SCP palettes. On a timeline card the Turbo Vision shadow is the whole right edge and the whole bottom edge. Choosing a theme lays down its matching colour scheme. The scheme can be changed afterwards, including on Dungeon, Tavern, Pocket, Terminal, and Blueprint. A language other than English is fetched when it is chosen, not kept in the first load. The windowed list watches the page once, and a card beside the bar stays built. Card wrap reads a card's border and shadow once until the look changes. The patterns on those frames, and on Brutal, Deco, Admiralty, Chapel, Catalog, Broadsheet, and IRIX, scroll with the notes. A vignette stays on the glass. While a card steps, it moves in by the width of that shadow, and the block stays on the right of the narrowed card, still off the bar. The narrowed edge keeps the double line, and the band of card color between that line and the shadow.
- Search: the timeline search is BM25, with Stem and Fuzzy on the search itself. Meaning uses the open view, including notes that do not contain the words. Turning Meaning on loads E5 when no model is chosen. The model is fetched once and kept in the browser.
- Settings: choices persist. Info sits behind an i, not as a paragraph under every control. Seal is optional. Updates are offered, not forced. A check is ready only when the published stamp is later than this copy, and it says so once for that stamp. Sync, and the choice of how a share is received, are shown only in the Android or iOS app, not in the browser or a PWA. Ages lists each life by name. Laying one again replaces only that life. Removing it takes its years out of the timeline and the trash. Years laid before names stay as one life. Card wrap is off. When it is on, and the bar floats with the scope hidden, a card steps around the bar before the two meet, and they do not touch. The step is square, and the card's border follows it. The card keeps its height while it steps, so the list does not jump. A tab, a title bar, or a shadow outside the card stays. If the words need more room, the body is what is cut, and the bottom of the card stays. A period line beside the bar stops short of it, and its label does too. In a right-handed layout the type label steps with it. In a left-handed layout the tags and the date do. The card is a rectangle again once it is clear, or fully beside the bar. The period rules stay straight.
- Sharing into the Android app is a text share labeled TLNotes. The website copy gives that share a full address, so Android keeps it on the sheet. An install from before that still needs the icon removed and TLNotes installed again.
- The Android app lives in `android/` next to `package.json`. Run Capacitor from that parent folder. Do not run `cap add android`; it replaces the share and sync pieces. The WebView draws edge to edge. The header clears the status bar and the camera hole, and the composer sits on the system bar, from the safe-area inset.

## Out on purpose

- Repertorium: pages, persons, books, headwords, shelves, Bring in, and the wiki. Do not rebuild it here. Old notes of those types stay in a backup and stay off the timeline. They are not turned into ordinary notes.
- Graph query.
- Sync in a browser or an ordinary PWA.

## Next, in order

1. Keep a restore point after every large change. 0.4.0 beta is `artifacts/restore-points/tlnotes-0.4.0-beta.zip`.
2. Leave the timeline's layout alone unless something there is actually broken. Settings can build only the cards near the view. Off keeps every card. The years, the now-line, and the period rules stay either way.

## Restore points

`node scripts/restore-point.mjs "what changed"` writes a zip under `artifacts/restore-points/`. It keeps the source and leaves out installed packages. Name the point after the change.

0.4.0 beta is the named copy of an earlier tree: paste a picture into the composer, Android export opens the system save sheet, and the installer name and icon are TLNotes. The version on the package now is `0.5.0-beta`. GitHub can build a debug Android package and an unsigned iOS compile. A phone install of iOS still needs Apple signing.
