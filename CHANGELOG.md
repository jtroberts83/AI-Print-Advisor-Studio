# Changelog

## 2.91.0
- **Print Monitor: finish day and time.** Under each printer's countdown, on the All Printers page and on each
  printer's camera page, a line says when the print will finish: **Today at 4:35 PM**, **Wednesday at 7:47 AM**, or
  **Mon, Jan 4 at 7:47 AM** when it's a week or more away. The printing bar on the main screen says it the same way
  ("1:20 left · ends Today at 4:35 PM", "next done Wednesday at 7:47 AM"). It uses the same time-left estimate as the
  countdown. **3D Print Monitor** 1.1.0 (`tools/3d-print-monitor`) has the same change.

## 2.90.0
- **Color remix › Swap colors: keep one material.** Under **Material**, a row shows how close your PLA, PETG and
  ABS each get to all the model's colors (the worst color's ΔE), with the best one starred. Click one to give every
  color the closest filament of that material, so a print isn't split across filaments that don't stick to each
  other. **Any** is now labelled "may mix materials", with a warning when it's picked.

## 2.89.0
- **Printers: the API key is read from the printer.** Leave the API key blank in Settings → Printers: when you save,
  the app reads it from the printer (Moonraker's `/access/api_key`, which it gives to computers on your home
  network), and it does the same at start-up for any printer saved without one. Only if a printer doesn't give it
  do you type it in. The key is never shown; it's saved encrypted, like a typed one.
- **3D Print Monitor** (in the repository's `tools/3d-print-monitor`): the Print Monitor as a separate app, for people
  who only want to watch their printers. This app doesn't change.

## 2.88.1
- **Labels:** right after the print window closes, a pop-up asks **“Did the N labels print correctly?”** with **Yes, mark
  them as labeled** / **No, they didn’t print**. Before, the question was only a line at the top of the Labels window,
  easy to miss, so printed labels could stay under “Not labeled yet”. Closing the pop-up without answering leaves the
  question in the Labels window as before.

## 2.88.0
- **Print Monitor: readings on the video.** Each camera shows the chamber temperature, the exhaust fan speed and the
  part cooling fan speed (of the toolhead printing) in its top-left corner, on All printers and each printer's page.
  **ℹ** next to the flip buttons hides or shows them.
- Carrying the monitor's settings over to its new address (2.87.0) now copies only the monitor's own settings, as
  safely escaped data (a code scanning alert).

## 2.87.0
- **Print Monitor: its own zoom.** Ctrl + / − / 0 and Ctrl + mouse wheel in the Print Monitor change only the monitor,
  and in the main window only the rest of the app; each keeps its size. (The monitor is now served from its own
  address inside the app, which is what keeps the sizes apart; its settings on this PC, like camera rotation, are
  carried over.)
- **Print Monitor: flip a camera.** **⇆** and **⇅** in the corner of each video flip that camera's picture left to
  right and upside down, on All printers and on each printer's page; each printer's main and USB camera remember
  their own flip.

## 2.86.1
- **Print Monitor cameras:** a video you switched to the USB camera stayed there only until the monitor's 30-second
  refresh, which rebuilt the page and went back to the main camera. The refresh now updates the page in place, and each
  printer keeps the camera you picked (also when you move between All printers and its own page) until you click again.
- **All printers:** the rotation setting is now a clearly labeled **Cameras** bar above the printers.

## 2.86.0
- **Print Monitor: the printer's USB camera.** The monitor finds a second camera on each printer (from Moonraker's webcam
  list; on the U1 that's a USB camera plugged into the printer).
  - Click the video to switch to the USB camera; click again to go back to the main camera. The badge says which one is
    showing.
  - **Rotate between cameras**: a checkbox under the video (and above the printers on All printers), with how many
    seconds each camera stays up (10–300 s, shown when ticked). It keeps switching until you untick it; remembered on
    this PC.
  - The USB camera is only read while it's on screen; the final 99 % photo still comes from the main camera.

## 2.85.1
- **Library PDF:** the PDF now says its colors are clickable: “Click a color to jump to it” under the cover dots, a
  note on the contents page, and a hint beside the Color index heading.

## 2.85.0
- **Library PDF: click a color to jump to it.** In the PDF, each color dot on the cover links to that filament’s card;
  the color index entries and the contents rows link too (to the filament and to the section). Hover a cover dot to see
  which filament it is.

## 2.84.1
- **Library PDF → Google Drive:** after **⬆ Upload now** finished, the window kept showing “Making the PDF and uploading…”
  (and the button stayed greyed out) until you closed it. It now clears as soon as the upload is done.

## 2.84.0
- **Export your filament library as a PDF catalog.** On the Filament screen, **📄 Library PDF** makes a catalog of your
  filament, with a live preview as you set it up:
  - A cover with a rainbow of all your colors and your totals (filaments, spools, kg, brands), a contents page with page
    numbers, a section per type (or brand, or color family) in rack order with catalog numbers (PLA-001…), and a color
    index with the page each color is on.
  - Pick what each filament shows: product photo, color swatch, brand, product line, material, finish, quantity, filament
    left, spool size, price, nozzle and bed temperature, drying, max speed, color code, notes.
  - 3 layouts (Grid, Showcase, List), Letter or A4, and which filaments (in stock, also on order, or all).
  - 10 themes: 5 professional (Studio, Midnight Executive, Nordic, Carbon, Editorial) and 5 fun (Neon Arcade, Candy Pop,
    Retro Sunset, Comic Burst, Galaxy).
  - Add your logo: it goes on the cover and every page, and **✨ Match the theme to my logo** has Claude design the
    colors, fonts and style from it (without an Anthropic key, the colors are taken from the logo).
- **Keep it in Google Drive, always current, same link.** Sign in with Google (your own Google Cloud client: the
  window and the user guide walk you through it) and the app keeps the PDF in your Drive, updated 10 minutes after your
  last filament change. It replaces the same file, so a share link keeps working; Drive keeps the old copies as
  versions. The app can only see the files it makes itself (Google's drive.file access).

## 2.83.0
- **Write NFC cards for all your filaments in one go.** On the Filament screen, **📶 Write NFC cards** writes one NFC card
  (NTAG215/216) for each filament in stock, not each spool. The filaments come up in rack order: by type (PLA, PETG,
  PCTG, TPU, ABS…), then by color around the rainbow.
  - No clicks needed. Hold a blank card on the reader and it's written. Lift it and tap it again, and it's read back and
    checked. Then the next filament comes up by itself.
  - Each filament shows its photo and name, two check marks (written, checked) that turn green, and its own progress bar.
    Live stats along the top: verified, written, to go, % done, time per card, time left, cards per hour, first-try
    rate and cards used. Animations show each step.
  - A card that already has data is never written over: the app says what's on it and waits for a blank card. A write
    that didn't finish, or a card that reads back wrong, is written again.
  - Pause, skip, or close and carry on later.
- Scanning one of these cards, on the PC's reader or with your phone, opens its filament. The filament's window shows
  the card, with a button to unlink it.

## 2.82.3
- **Multi-plate Bambu Lab files open with their plates intact.** Newer Bambu files (H2S, H2C, H3C, P2S and others)
  are converted without their own settings, so the slicer no longer knew their plate size. Their parts kept the
  Bambu plate positions, which on the U1's smaller plates left parts across two plates or off every plate.
  - Each plate's parts now move together onto the matching U1 plate first, not turned or rearranged. Older Bambu
    files (X1, P1, A1) were already moved this way by the slicer.
  - A multi-plate file is never auto-arranged during conversion.
  - A plate whose layout is bigger than the U1's plate is centred on its plate, and a note names it.

## 2.82.2
- **Export for Bambu Lab printers is now 1-for-1.** A multi-plate U1 project could come out with fewer plates, with
  parts packed together, overlapping and turned. Bambu Studio's converter rearranged everything because the Bambu
  printer's plates are a different size from the U1's.
  - Every plate is kept, with the same parts on it, in the same places and turned the same way. Each plate's layout
    moves as a whole onto the matching plate of the Bambu printer, and Bambu Studio is told not to arrange anything.
  - The saved file is checked against the U1 layout: same number of plates, every part on its plate, not turned, and
    the same distances between parts. If anything differs, nothing is saved and a message says what changed.
  - The export never turns the model to make room for a purge tower any more. If there's no room, the plate's whole
    layout may slide, or you can export without a purge tower. A plate too big for the chosen printer stops the
    export with a message naming the plate.

## 2.82.1
- Prints Library, **AI sort fixes**:
  - With a big library, the grouping step could fail, so nothing was grouped and the app didn't say so clearly. On
    1,400 files Claude's answer was too long and was cut off. Grouping now goes by category in parts of about 200
    files, and a part whose answer is cut off is split in two and asked again.
  - Each part's groups are kept. A later run regroups only the parts with new or changed files. If a part fails, the
    other parts are still sorted, and **Try again** asks only for the unfinished part.
  - When Claude has already looked at every file, AI sort says so and offers only the grouping step, at its own
    (lower) cost. Before, it showed the Quick/Thorough choice again, which looked like it would start over.
  - A failed run now shows a message that stays until you close it, instead of a short toast. The AI sort panel also
    shows when grouping didn't finish (**Finish grouping…**).
  - **Stop** stops the request that is running. Before, it waited until the request and its retries finished.
  - More accurate cost estimate for the grouping step.

## 2.82.0
- Prints Library: **AI sort** (left side; uses your Anthropic API key, only when you click it).
  - Claude looks at each file's **picture** and **name** and **groups the same design** even when the names are
    unrelated, in another language, or the pictures show it from another angle or zoom.
  - **File names are translated to English**. The card shows the English name with the file's own name under it
    (switch off with **English names**).
  - **Every file is sorted into a kind of thing** ("Toolhead Service Stations", "Reindeer Figures") under broad
    categories in the sidebar. Search also finds kinds and what Claude saw.
  - The app compares the pictures first, without AI, and tells Claude which ones look almost the same.
  - Choose **Quick** (Claude Haiku) or **Thorough** (Claude Sonnet) with the **estimated cost shown first**. Results are
    kept, so later runs only look at new or changed files.
  - A new **AI groups** mode. Your own group changes still apply, and **Forget the AI results** removes them.

## 2.81.2
- Prints Library: **smarter groups**.
  - A project that borrows objects from two or more other projects (a remix, or one plate of several models) is no
    longer joined to them. Before, a reindeer project with a gingerbread object copied in pulled the gingerbread files
    into the Reindeer group.
  - The same goes for an assembly made from STLs of unrelated groups.
  - Sub-folders that only sort a project ("STL pieces", "Case STL", "v3 fixed", "V1.2 thicker lid", "old", "asm") are
    now part of the project folder's group instead of many small groups with the same name.
  - Folders inside a zip are grouped like normal folders, so a big zip of unrelated models isn't one huge group.
  - Shop prefixes like "01. NoAMS - " are skipped when comparing names.
  - A group is named after the folder or name most of its files share.

## 2.81.1
- Prints Library fixes from the code scan:
  - A file extracted from a zip is written aside and then moved into place.
  - A zip entry whose path points outside its folder is refused.
  - The designer and title read from a 3MF are decoded correctly when they contain "&".

## 2.81.0
- **Prints Library** (**Library**, top of the app): every **3MF**, **STL**, **G-code** and sliced **.gcode.3mf** in the
  folders you choose (subfolders and **zip files** too) as cards, without the other files in those folders.
  - Each card has a **picture of the whole model** drawn in its filament colors, and for multi-plate files a
    **"4 plates" badge** and a **picture of every plate** (hover to see it big).
  - Cards also show the type, size, date, filament colors, print time and a **✓ Printed** mark from your printers'
    history.
  - **Related files are grouped**: one download folder or zip, similar names, an STL and the project that uses it, a
    G-code and its project. Generic names like Meshy's numbered downloads are never grouped by name. Drag cards
    together, take one out, or rename a group; or group by folder, by name, or not at all.
  - **Sort** by date modified or created, name, size, plates or print time, and **search** names, objects, designers
    and notes.
  - **Details** on click: plate pictures, a **3D view**, objects, filaments, size, the printer it was set up for,
    designer, how often it was printed, **notes**, **collections**, and **Open in Snapmaker Orca / Bambu Studio**,
    **Load into the Advisor** and **Show in folder**. A file inside a zip is extracted next to the zip, after you
    confirm.
  - **Duplicates** are found by content, never by name: **exact copies** (same bytes, with the space you'd free) and
    the **same model** in different files (same 3D shape, such as an STL and the 3MF made from it). Nothing is removed
    unless you click Move to Recycle Bin and confirm.
  - New, changed and deleted files are picked up by themselves.
- **STL files open in the Advisor** (Open, drag and drop, or from the library) as a one-object project.
- Large 3MF files open faster.

## 2.80.0
- **Print again** (Print history): every finished, cancelled or failed print has **🔁 Print again…**. It reads the
  exact G-code from the printer the print ran on, checks it like a new print (fits the bed, heats the bed, no slicer
  errors) and opens the Send dialog with a 3D preview of it. Pick that printer or **any other printer**, map the
  filaments to toolheads, and click **Start print**. Nothing prints before that. On the same printer the file already
  there is started again (no upload); on another printer it's uploaded first. If the G-code was deleted from the
  printer, or replaced by a different file with the same name, you're told.
- **Timelapses download before they play**: the whole video is copied from the printer first, with a progress bar, so
  it plays smoothly (streaming it from the printer stuttered and froze). It's kept in a temp folder for the session
  (watching it again is instant) and deleted when the app quits; **⬇ Save…** keeps a copy.
- Timelapses now show in Print history even when the Print Monitor is off (the list is read from each printer).

## 2.79.0
- **Each print's camera photo and timelapse in Print history**: prints the Print Monitor photographed show a
  **📷 Photo** tag, and prints the printer recorded a timelapse of show **🎬 Timelapse**. Open the print (or its big
  picture) to see the final photo and play the timelapse, each with **⛶ Full screen** and **⬇ Save…**. Photos are the
  ones the Print Monitor keeps on your PC; timelapses play straight from the printer (the Print Monitor must be on).
  A print of the same file again gets its own photo and video, matched by the printer and the time it ran.

## 2.78.0
- **A cleaner Print history**: each print is now a card with the slicer's picture of the model, a bold name, a colored
  status bar and badge, its print time and the filament colors and weight it used. Prints are grouped under **Today**,
  **Yesterday** and the date, with headers that stay at the top as you scroll.
- **Click a print to open it**: the full details (start and finish, print time against the slicer's estimate, each
  filament and its weight, layers, height, slicer, file) and the rating, note, Troubleshoot, Certificate and
  stop-layer tools. Closed cards stay short, so the list is easy to scan.
- **Click the picture to see it big**, with the same details.
- **Filter by printer**, next to the status filter, and a **summary strip** for the prints shown: how many, the share
  that succeeded (with a bar of completed, cancelled and failed), hours of printing and filament used.
- Tags on each card show your rating, where a cancelled print stopped, a saved diagnosis, and prints made with the
  app's settings.

## 2.77.2
- **Export for Bambu Lab printers shows its progress and its problems**: a progress bar with each step (converting,
  fitting on the plate, saving, a test slice), and errors in red. Before, a model with no room for its purge tower
  (e.g. a 135 × 162 mm 3-color tree on the A1 mini) only got a gray line of text, so Export seemed to do nothing.
- **The model is moved and turned to fit**: when the purge tower doesn't fit beside the model, the app slides the model
  and turns it (by its real outline, not its box) until the model and the tower both fit. A model too big for the
  plate at any angle, or too tall, gets a clear red message. If only the tower doesn't fit: **Export without a purge
  tower**.
- **Every Bambu export is sliced once with Bambu Studio** before it's saved, so a file Bambu Studio would refuse never
  reaches you or MakerWorld.
- Fixed: exporting a project with Snapmaker Orca's percentage line widths ("100%") failed in Bambu Studio with
  "Invalid parameter value(s)". They're now converted to millimeters for the Bambu nozzle.

## 2.77.1
- Updated the app's built-in parts: Electron 45.6.1 (Chromium 156.0.8078.129 with the latest security fixes, Node.js
  24.23.0), ws 8.23.1 (printer connection fixes) and koffi 3.4.1 (used by the NFC spool tag reader). No changes to
  how the app works.

## 2.77.0
- **Filament tracking by print is now off unless you turn it on**: the app no longer watches your printers' job history
  or asks which spools a print used until you tick **Track the filament my prints use** in Filament library ›
  Settings. Turning it on starts from then (prints that ended while it was off aren't asked about). While it's off,
  "Filament used by prints…" isn't shown under Toolheads.

## 2.76.0
- **Every color in the file is kept**: a model with more colors than the printer has toolheads (e.g. 5 colors on a
  4-toolhead U1) keeps each color on its own filament. Before, the extra ones were folded into T1, so a red hat came out
  brown. When you send the print you pick the toolhead each filament goes on (and swap in that spool), or print those
  parts on a plate of their own. Snapmaker Orca also no longer crashes slicing such a project (its purge table is now
  sized to all the filaments).
- **The closest filaments in your library for each color**: "Find these colors in my library…" under Toolheads and
  materials (or Color remix › Swap colors) lists, for every color in the model, the 4 filaments you own that look most
  like it, closest first, with how close they are and the brand. Click one to use it; the 3D view shows it right away.
- **Realistic remix matches a real photo**: with Realistic picked, "Match a real photo" has Claude search the web for
  photos of the real thing (a brown bear, a sea turtle, a fire truck…), read the color of each part (or each of the
  model's colors) in them, and pick the filaments of yours closest to those colors. The photos are shown with links to
  where they're from. Adds a few cents; untick it to use the parts' natural colors as before.

## 2.75.0
- **Your printer's nozzles**: pick the printer under Toolheads and materials. The app reads each toolhead's nozzle
  (size, Standard or High Flow) and the filament loaded on it, and sets the project up for those nozzles: Snapmaker's U1
  profile for 0.2, 0.4, 0.6 or 0.8 mm nozzles, the matching filament presets, High Flow toolheads as High Flow. Read-only.
  Hardened steel: by size as Snapmaker ships them (0.2/0.6/0.8 mm), or set per printer in Settings.
- **Quality–Speed slider follows the nozzle**: only the layer heights Snapmaker Orca offers for it (on 0.6 mm: 0.18,
  0.24 and 0.30 mm; never 0.08 mm). The layer-height check and the AI's printer facts use the real nozzles too.
- **Warnings that know the nozzle**: no abrasive-filament warning on a hardened nozzle, no wood-clogging warning on
  0.6 mm or bigger. Sending warns when the printer's nozzles differ from the ones the print is set up for.
- **Filament from your library**: "Library…" under each toolhead: search by color, color name, type and brand, filter by
  color family, or sort by closest color; picks the spool and puts it on that printer's toolhead in the library.
  "Use the filament loaded on …" fills T1–T4 from the printer.
- **Filament used by prints**: when a print ends on one of your printers (also ones started from Orca or the printer),
  the app asks which spools it used, with the grams per filament (a stopped print counts its share), and takes them off
  your spools. Change it later, or turn the question off. Nothing is sent to the printer.

## 2.74.1
- Fixed: on turned labels, the bottom row of every sheet printed without its details and QR code (the label was
  split across the page break when printing several sheets).

## 2.74.0
- **No more half-empty label sheets**: printing labels for all your filament types no longer starts a new sheet for
  each type. The types follow each other on the same sheets, and one label at the start of each type shows its name in
  big letters ("PCTG", "labels · 1") to mark where it begins. A full library on 2 × 2 in labels now takes 14 sheets instead of 17.

## 2.73.1
- **Turned labels use their space**: a full-width swatch on top, the color name large under it (the same size on every
  label; only a long name shrinks to fit), then the details beside a big QR code in the bottom-right corner (no empty band between them).
- Label details are never cut off at the edge: each line is checked, so a long line shrinks the text instead of being
  clipped.

## 2.73.0
- **Turn rectangular labels**: a "Turn" tick box in the Print labels window stands the labels on end, so 2⅝ × 2 in
  labels become 2 in wide × 2⅝ in tall, with the swatch, the name and a QR code laid out for the tall shape. Remembered for each label sheet. Turned labels can have a QR code on shelf labels too.
- New sheet: **Premium Label Supply PLS289**, 2 × 2 in squares, 20 per sheet (4 across with no gap, 5 down), with the
  corner QR code layout.

## 2.72.0
- **No repeated finish on labels**: the brand and product line leave out the finish already shown after the color name
  ("Charcoal Black - MATTE" over "PM Panchroma", not "PM Panchroma Matte"; "SUNLU Silk PLA 2.0" becomes "SUNLU PLA 2.0").
- **QR code in the corner of 2 × 2 in labels** too, like the 2½ × 2½ in ones (a tick box in the Print labels window).
- Label text never runs off the edge: a long finish (TRANSLUCENT, COLOR CHANGE, CARBON FIBER) moves to its own line
  under the name, and every line is sized to fit across, not only the name.

## 2.71.1
- A shelf label's phone link opens the filament by the library's own id (code-scanning clean-up; no visible change).

## 2.71.0
- **QR code in the corner of 2½ × 2½ in labels**: the color swatch runs across the top, the name and facts sit
  bottom-left and the QR code is in the bottom-right corner. A tick box in the Print labels window turns it on or off.
  On a shelf label the QR code opens that filament on your phone (its spools and temperatures); on a spool label it
  opens the spool.
- Labels shorten **Polymaker** to **PM** ("PM Panchroma Matte").
- **Silk and metallic swatches shine**: a glossy highlight in the top-left and bottom-right corners, on labels and
  everywhere in the Filament screen.

## 2.70.1
- **Shelf labels or spool labels**: the Print labels window asks which. **Shelf labels** are one per filament, for the
  front of the spot where it's kept: several spools of one filament, and the 250 g and 1 kg spools of one color, get a
  single label (no spool number or QR code). **Spool labels** are one per spool, as before. The last choice is remembered.
- "No shelf label yet" counts filaments, not spools: a new spool of a filament that already has a shelf label doesn't
  need another one.

## 2.70.0
- **Spool labels show the finish** after the color name, smaller and in capitals: "Rosewood - WOOD", "Emerald Gold - GALAXY".
  A finish word already in the name moves to the end ("Silk Red Blue Green" → "Red Blue Green - SILK"); Standard shows nothing.
  The finish is no longer repeated in the line under the name.
- **Photo swatches** for marble, galaxy, glitter and sparkle filament: open a filament → **Swatch on labels and lists** →
  **Use a photo…**. The photo shows on labels and in the library instead of a flat color. Without a photo these
  filaments get drawn specks over their color.
- **Swatch color for any filament**, including ones from your orders, from the same place.
- **One color, one swatch**: the same color in another spool size (250 g and 1 kg) shares its swatch color and photo,
  so the same color never shows two different swatches.

## 2.69.1
- **🏷 Print labels** at the top of the Filament screen, next to + Add filament, with the number of spools that don't
  have a label yet (it was only in Settings).

## 2.69.0
Spool labels remember which spools have been labeled, so new filament doesn't mean reprinting every sheet.
- **Print labels → Spools: Not labeled yet / All on the shelf / Choose…** "Not labeled yet" prints only the spools
  whose label hasn't been printed (it's the starting choice from Settings when there are any). "Choose…" lists the
  spools with a search box (color, brand, type, #spool, location), tick boxes and each spool's label state.
- After printing, the app asks whether the labels came out; only a "yes" marks those spools as labeled (cancelled or
  failed prints change nothing). The spool's history shows when its label was printed.
- Labels printed before this version: the window offers to mark every spool on the shelf as labeled once, and
  "Choose…" can mark ticked spools as labeled or not labeled without printing.
- Settings → Print labels… shows how many spools don't have a label yet.
- "Choose…" lists the newest spools first (or by spool number or color), with color chips and a type filter.
- **Newest added first in the filament library**: Inventory → Sort: Newest added (when the filament's newest spool was
  added to the library, unlike Newest order, which uses the order date), and an **Added** column in Spools (newest
  first on the first click).

## 2.68.3
- Fixed a loop where a model whose filaments had to be renumbered for the toolheads (e.g. a 5-color Bambu file using
  filaments 1, 3, 4 and 5 shown as T1–T4) kept showing “Preparing the project…” over and over after a restored
  session or a toolhead change, and lost its colors on the way. The toolhead choices were renumbered a second time on
  every preparation, which dropped one toolhead; the app then added it back in a default grey and prepared again.
- A toolhead the app adds because the model uses it now gets the project's own color and material, not a stand-in.

## 2.68.2
- The converted project is written once from the converter's own file instead of being read and rewritten in place
  (clears a code-scanning warning).

## 2.68.1
- Converted projects also keep the file's own colors when no toolhead colors are set (for example in a batch save).
- A safer way of reading the converted file back (fixes a code-scanning warning).

## 2.68.0
Saved projects now stay as close to the original file as the U1 allows, so opening a model through the app is never
worse than opening the original in Snapmaker Orca.
- **The quality slider applies everywhere.** Convert & save as 3MF (no AI) and Open in Snapmaker Orca used to ignore it
  unless recommendations were on screen. The saved project also names the U1 profile for its layer height (e.g.
  “0.28mm Standard @Snapmaker U1 (0.4 nozzle)”) instead of always “0.20mm Standard”.
- **Every changed setting is listed for Snapmaker Orca.** Orca only uses a project's own value for the settings the
  project lists as changed from its profile; the lists are now worked out again on every save (process, each
  filament, printer), including files with more or fewer filaments than they started with, where the lists had
  ended up one entry short.
- **The creator's settings survive conversion** from Bambu Studio and other printers: all of them (walls, infill,
  top and bottom, seams, ironing, supports, brim, fuzzy skin, bridges…) instead of a short list. Bambu Studio's
  option names are translated to Snapmaker Orca's, and settings naming a filament follow it to its new toolhead.
  Speeds, accelerations, temperatures, fans, retraction and the prime tower still come from the U1's own profile,
  and line widths only when the nozzle is the same size.
- **Settings on single objects and parts survive conversion** (e.g. supports off on one object, its own infill,
  per-object ironing or fuzzy skin). Snapmaker Orca's converter drops them; they're copied back onto the same objects.
- **Colors are kept** when Snapmaker Orca's converter can't read a file and the app converts it itself (they became
  the generic filament colors).
- **Fewer files the converter can't read.** It crashed on objects sitting even slightly below the bed (Bambu's
  “sinking”, used to flatten a bottom) and on the empty “cut” records Bambu Studio writes. Sunk objects are now lifted
  for the conversion and put back at their depth afterwards, and empty cut records are left out, so these files
  convert normally (keeping support and seam painting, modifiers, text, part names and settings) instead of being
  rebuilt from the bare shapes. In tests, all 10 files that crashed or lost settings before now convert fully.

## 2.67.2
- **Fixed: saved 3MFs could open in Snapmaker Orca with the prime tower turned off.** Converting a project for the
  U1 (or loading other filaments on its toolheads) goes through Snapmaker Orca's command line, which switched the prime
  tower off on its own in most projects, even when the file and the U1 profile both had it on. The app now checks
  everything the converter writes against what it was given (the file's own settings, or the U1's process preset) and
  puts back any process setting it changed by itself. In tests on real past conversions, the prime tower was the only
  one.
- **Prime tower warning when saving:** if a plate prints two or more colors (painted colors and color mixes count) and
  the file has the prime tower off, the app asks before saving: turn it on, or keep it off. Plates that print one color
  each don't need it, and Snapmaker Orca only builds the tower on plates that print more than one color, so turning it
  on never affects them. Batch saves note it instead of asking.

## 2.67.1
- **Fixed: the app could sit on the splash screen for up to a minute after an update.** A few of your own Snapmaker
  Orca filament presets can be based on a preset that newer Snapmaker Orca no longer has, or on another brand's
  filament. To look for it, the app read every printer brand's profiles (about 8,700 files) on every start, which is
  quick once Windows has the files cached, but with a cold disk and antivirus checking each file it took 30–60 s. It
  now looks the preset up in the brands' own lists and reads only the one file it needs (about 240 files read at
  start instead of 7,500). The list of filament presets is exactly the same as before.
- If a start is still slow, the splash screen says it's still working, and the log names what took the time (a short
  summary, plus a profile file in the logs folder for a closer look). Nothing leaves your computer.

## 2.67.0
- **Color mixer** (under the toolheads): the colors you can make from the filaments you have.
  - **Layer blends**: every pair of your toolheads' filaments in 10 % steps (and 3-filament blends), shown as they'll
    look printed, as Snapmaker Orca "Full Spectrum" mixes (thin layers of each in turn).
  - **Find a color**: pick any color and get the closest blends you can make, with how close each is; if nothing is
    close, it names the spools in your library that would get you there.
  - **Top coat**: an opaque base under 1–8 thin layers of a see-through filament, worked out from each filament's
    TD (transmission distance, as HueForge measures it). The app guesses TD from the finish and color; set the real
    one and it's remembered.
  - Spools from your library can join in (multicolor ones are left out), and PLA isn't mixed with PETG unless you ask.
  - **Add to this print** adds a blend to the file as a new mixed filament, can set an object or part to print with
    it, and loads a library spool on the toolhead you pick. **Undo blend** takes it out again.

## 2.66.0
- **Toolhead health** in the Print Monitor: early warnings before a toolhead fails. For every printer and toolhead
  (T0–T3) it shows the printer's own counts of toolchanges, retries (a pick-up or dock tried again) and failed
  toolchanges, and watches the toolhead fans (set speed against measured RPM). Every new retry, failure, fan fault and
  printer error is recorded with the time and the print, with a 30-day chart and a timeline. Each toolhead is rated
  **OK**, **Watch** or **Alert** with the reasons in plain words (for example "7.2% of toolchanges needed a retry")
  and what to check. **I cleaned it** starts the warnings again after you service it. A toolhead that gets worse
  sends an alert (Windows, phone, email; Settings → Print monitor → Toolhead health warning). Read-only: nothing is
  sent to the printer.
- **Semi-Translucent** finish in the filament library (and recognised in product names).

## 2.65.1
- The splash screen's small status file now lives in a private folder of its own in the temp folder (flagged by
  GitHub's code scanning).

## 2.65.0
- **A splash screen while the app starts.** It shows the app's name, version and credits, a small animation of a vase
  printing layer by layer, and what the app is doing ("Loading Snapmaker U1 profiles…"). It runs on its own, so it
  keeps moving even when Windows holds the app up (the first start after an update could sit on a black window for
  half a minute). The app window appears when it's ready and the splash screen closes, after at least 2½ seconds.
- **The app window no longer shows before it's ready**, so there's no blank or black window while it starts.
- The log notes any startup step that takes more than 3 seconds, to find what slows a start.

## 2.64.5
- **Bigger color swatch on labels:** the swatch is now larger than the QR code on every label size, so the color is
  easier to judge (the QR code stays big enough to scan).
- **Small labels (Avery 5160 and 22805) skip the brand line**, so the name, spool number and temperatures print larger.

## 2.64.4
- **Cleaner spool labels.** Nothing is printed on the color swatch any more: it's a plain, good-sized block so you can
  see the real color. The QR code is as big as the swatch (side by side on square labels), and the color name is a
  bold line in the text, about 1½ times the size of the other facts, instead of the biggest thing on the label.

## 2.64.3
- **Spartan Industrial S003** (2½ × 2½ in squares, 12 per sheet) added to Print labels, measured from Spartan's
  template.

## 2.64.2
- **Labels use their space.** On every label size the three things you look for are now the biggest: a large color
  block (the swatch) with the **color name printed in it** (black or white text, whichever reads better), and the
  **QR code** as large as the label allows. The name grows to fit its block, wrapping onto two lines when that makes
  it bigger, and the other facts (spool number, type, finish, weight, brand, temperatures) grow to fill what's left.
  Wide labels put the QR code on the right, square ones put it under the color block, and round ones use a thick
  color ring.

## 2.64.1
- **More label sheets in Print labels:** Premium Label Supply **PLS171** and Spartan Industrial **R009** (both 2⅝ × 2 in,
  15 per sheet), measured from their own templates.
- **Custom sheet**: for any other label sheet, enter its shape (rectangle, square or round), label size, labels across
  and down, margins and gaps (all on the maker's template, or measure a sheet). The label layout, text size and QR code
  follow the size, and the app warns if the numbers run off the page.

## 2.64.0
- **Spool labels you can actually read.** Labels used to overflow into each other on the Avery 5160 sheet. They are
  rebuilt: each label sits exactly on its Avery position, every fact gets its own line, and text that's too long
  shrinks to fit instead of spilling over.
- **A Print labels window with a preview** of every sheet before printing:
  - **Pick your label sheet**: Avery 5160, 5161, 5162, 5163, 5164, 5167, 22805 and 22806 (square), 22807 and 5294
    (round), or a label-printer roll (DYMO 30334, 30336, 30252 sizes). Bigger labels show more; tiny ones show the
    color, type and spool number.
  - **One set of sheets per filament type** (PLA, PETG, PCTG, TPU, ABS…), labelled in the top margin. Untick types
    you don't need.
  - **Colors in rainbow order**: white, natural, grey and black first, then red through pink, then wood, tan and
    brown. Two-color spools sort by their brightest color.
  - **Start at label #** to use up a partly used sheet, and **Line up** (move by millimetres, with a test print
    showing the label edges) for printers that print slightly off.

## 2.63.3
- **Updated cheat sheet and booklet** (Glossary → cheat sheets, or `docs/cheat-sheets`). Both now cover what the
  app has gained since 2.27: See it in place, filament finishes, fuzzy skin, Color gaps, Amazon orders, spool tags,
  the phone, print stats, reports and certificates, the Print Monitor, and editable text in MakerWorld files. There
  are new rows for **✎ Change toolheads**, **Find models** and **✂ Print the rest…**, and the AI cost range is
  updated. The cheat sheet still fits on one page.

## 2.63.2
- **Fixed: the guided tour couldn't open its sample rocket** (since 2.58.0). It said "Could not open the file" and
  the 3D view stayed empty. The tour works again, and a new test makes sure a new feature can't break it the same way.
- **The tour no longer asks whether the sample library's spools on order have arrived.**
- **New screenshots and an updated user guide, features list and README.** New pictures show See it in place,
  filament finishes, fuzzy skin, Color gaps, the filament Dashboard, Print stats, print reports and certificates.
  The guide has a new section, **Your print history: stats, reports and certificates**.

## 2.63.1
- **Text stays editable as text in Snapmaker Orca.** Labels and other text made with Bambu Studio's text tool
  (common in MakerWorld files) used to arrive in the U1 file as plain parts. Snapmaker Orca's command line drops
  the text settings when it converts a project, and Snapmaker Orca can't read Bambu's text format anyway. The app
  now writes each text part in Snapmaker Orca's own text format (the words, font, size, boldness, depth and "on
  surface"), so you can right-click it and edit the text. The part looks the same until you change it. When
  exporting for Bambu printers, Bambu's own text settings are kept.
- **No more "Not responding" while the app re-reads Snapmaker Orca's profiles.** When Snapmaker Orca's profiles
  change, the app re-reads several hundred profile files. This now happens in the background, with a message on
  the start-up screen, instead of freezing the window. The app's log (Help → Open Log Folder) also notes any
  start-up that takes more than 5 seconds, and any time the app is busy for more than 4 seconds, to help track down
  slowdowns.

## 2.63.0
- **🌀 Fuzzy skin preview.** A new button above the 3D view opens a window for trying Snapmaker Orca's fuzzy skin before
  you print. You can change all of its settings: where it goes, noise type, thickness, point distance, feature size,
  octaves, persistence, mode and first layer. There are three ways to see the result:
  - **On your model**: the texture is shaded onto the walls. Top and bottom surfaces stay smooth, and with "Contour"
    the walls of holes do too.
  - **Close-up sample**: a 20 mm block built layer by layer the way Orca makes fuzzy skin.
  - **Real slice**: Orca slices the model and you see its actual outer walls, line by line, at any height.
- **Use these settings** puts the fuzzy skin settings into the changes, so saving, sending and Compare slices all use
  them. Arachne is switched on when the mode needs it. The main 3D view shows the fuzzy skin the model will print with.

## 2.62.1
- **Mark all filament on order as arrived, from one button.** The top of the Filament screen now shows **📦 N on
  order · Mark arrived…** whenever something is on order (also on the Dashboard's On order list). It lists every
  spool on order, all ticked (with **Tick all**); untick any that haven't come and click **📦 Mark N spools arrived**
  to make them Sealed (in stock). **Order was cancelled** is there too.

## 2.62.0
- **Filament from Amazon: a summary of what was added.** After **Add checked filament**, a window lists each filament
  added, how many spools, whether they're Sealed or On order, and which are new to your library. It stays open until
  you click **OK** (screenshot imports get it too).
- **📦 Arrived**: a spool that's On order has an **Arrived** button in its filament's spool list (and **All N
  arrived** when there are several); it becomes Sealed (in stock).
- **On order for a week: has it arrived?** When a spool has been On order for 7 days, the app asks (at start-up, or
  when you open Filament): **Yes, it arrived** marks it Sealed, **Not yet** asks again a week later (and every week
  until it arrives), **Order was cancelled** removes those spools (click twice), and a later Amazon import leaves that
  order unticked. Tick the ones each answer is for; the question stays open until every spool is answered.

## 2.61.2
- **Fixed: H3C exports failed MakerWorld's check** ("[Plate 1]: Failed slicing the model…"), and Bambu Studio
  complained about the file until its settings were reset by hand. Two causes, both fixed:
  - The H3C carries a rack of 9 nozzles. Bambu Studio's command line, which does the final save, wrote it down as a
    single nozzle, and a project like that can't be sliced. The export now writes the full rack the way Bambu Studio
    itself does (the H2C's 1 + 6 too).
  - Bambu's newest printers keep their start, end and filament-change G-code in separate template files. The app
    didn't read those, so the H3C got the older shared Bambu G-code. It reads them now.
- **Export for Bambu Lab printers: the purge tower.** When there's no room for it beside the model, the model can now
  also be slid left or right (not only forward or back). If it still won't fit, the app says so and suggests a bigger
  printer or a slightly smaller model, instead of saving a file that MakerWorld rejects ("Found G-code outside of the
  printable area").
- **Bambu printer profiles: the newer ones Bambu Studio downloads are used.** Bambu Studio keeps updated printer
  profiles in its own data folder and prefers them over the ones it was installed with; the app now does the same,
  so exports match what Bambu Studio would write today.

## 2.61.1
- **Export for Bambu Lab printers: a model too big for the chosen printer is caught.** It used to export anyway, and
  Bambu Studio and MakerWorld's upload check then rejected the file ("One of the plate is empty or has no object fully
  inside it", or "Failed slicing the model"). Now the app says the model's size and what that printer can print, so
  you can pick a bigger printer or scale it down.

## 2.61.0
- **Amazon import: "Only show filament not already in my library".** A checkbox above the list of filament found in
  your Amazon orders hides the rows already in your library (added from that order before, or probably added by
  hand), so filament missed by earlier imports is easy to find. It says how many are hidden, and the app remembers
  whether it's on. Hidden rows are never added. Also on the list from the daily Amazon check.

## 2.60.1
- **Fixed: very detailed models looked see-through in the 3D view** (speckled, like scattered dots, such as the
  Japandi Rentier with 3 million triangles). For models over 1.5 million triangles the view showed only every 2nd or
  3rd triangle, leaving holes. It now shows a smaller copy that merges points closer together than a tiny grid, so
  the surface stays solid and keeps its shape. Measurements, slicing and saving still use the full model.

## 2.60.0
- **Certificate: change the sentence under the name.** A new **Line** box in **Words** holds the words between the
  name and the date ("was crafted with holiday cheer and finished on"). Type your own, or leave it empty for the
  template's. Tick **Two or more** when the print is several things (two geckos, a set of ornaments): "was" becomes
  "were", "Its filament" becomes "Their filament", and the Kids' toy heading says "New friends have arrived!".
  Saved with the certificate.

## 2.59.2
- **Fixed: Snapmaker Orca could refuse to send a print** with "Processing of the filename_format template failed …
  Non-integer index is not allowed to address a vector variable". The app names the G-code after the saved file,
  but Snapmaker Orca only keeps the settings a project marks as changed and took its own name template instead
  (`{input_filename_base}_{filament_type[initial_tool]}_{print_time}.gcode`), which can fail. The name is now marked
  as changed, so Orca uses it (and keeps it when you save the project in Orca). Save or open the file from the app
  again to get the fix.

## 2.59.1
- The certificate page remembers its open sections in a simpler way (only their names). Nothing else changed.

## 2.59.0
- **Certificate: pick the words under the From name.** Next to From, choose the template's own words (such as
  *Created by*) or **Love**, **With love from**, **Love always**, **XOXO**, **Hugs and kisses**, **Your friend**,
  **Merry Christmas from**, **Your Secret Santa**, **Sincerely** and more, or **Your own words…** to type anything.
  Saved with the certificate.
- **The certificate page is tidier.** The options sit in a panel beside the certificate (above it in a narrow
  window), and the certificate grows to fill the rest of the window. The panel has sections: **Template**, **Words**
  (name, To, From, message, weight and AI ideas) and **Photo** are open. **Colors**, **Filaments used**, **Fonts and
  sizes** and **Multi-plate print** fold to one line with a summary (their colors, "7 listed", "Combined with 1
  other print") and open with a click. Which sections are open is remembered. Print and Save as PDF stay at the top.

## 2.58.0
- **Compare slices: the whole project's print time** for models with several plates. Optional: under the versions,
  pick **All N plates** instead of **Only this plate** (the default). Every version is sliced once per plate, so the
  app first says how many slices that is and roughly how long it will take (slices made before are instant), with
  **Start slicing**, **Only this plate** or **Cancel**. While it slices, a progress panel shows the overall bar, how
  far along it is, the time so far and about how long is left, what is slicing now, and a grid of every version and
  plate (each plate's print time as it finishes). **Cancel** stops right away (the running Snapmaker Orca processes
  are stopped too); versions with every plate sliced are kept. The results show each plate's print time and the whole
  project's, for every version, compared with the original; **Plate by plate** adds filament and layers, and
  **Send…** sends one plate (a printer prints one plate at a time). Save as 3MF saves every plate.

## 2.57.0
- **Picture for the saved file**: Save as 3MF and Export for Bambu Lab now ask which picture the file gets (the one
  Windows Explorer, the slicer's project list and MakerWorld show). The file's own thumbnail is picked by default,
  so it is kept; you can also choose its plate picture or photos, a picture of the app's 3D view, or **your own
  photo** (choose it or drop it on the window), shown whole or cropped to fill the square. The app makes the 512,
  256 and 128 px pictures and the plate picture a 3MF needs. The choice is kept for every save of that model (change
  it under **Pictures in this file**); Open in Snapmaker Orca uses it without asking.

## 2.56.0
- Filament, **🛒 From Amazon** and the daily check: an order you already added from a screenshot or by hand is now
  spotted too. When you have that filament (same brand, type and color) with spools bought from 3 days before the
  order to 3 weeks after it, the row comes in unticked as **Probably added already**, with how many spools you have
  from around then. Tick it to add it anyway. (Orders added with 🛒 From Amazon were already recognized exactly.)

## 2.55.0
- Filament, **🛒 From Amazon**: choose the exact dates the orders were placed (day, month and year, from … to)
  instead of whole years. Orders outside the dates are skipped without opening them, so a busy Amazon account with
  many non-filament orders reads much faster.

## 2.54.0
- Filament: new **🛒 From Amazon** adds the filament you bought on Amazon, from your order history. The app opens
  Amazon in its own window and you sign in there yourself: the app never sees or keeps your password, and it only
  reads your orders (it never buys, cancels or changes anything). Pick your Amazon store (22 countries) and the years
  to read, or only the orders since your last import. It finds the filament orders (skipping everything else), and
  Claude reads each product's title and picture for brand, line, color, spool size and how many spools (each color of
  a multi-color pack; a few cents, with your API key). You check the list before anything is added, as with
  screenshots. Orders not delivered yet are added as **On order**; ones already in your inventory are marked.
- New **daily Amazon check** (Settings → Filament → Amazon filament orders, off until you turn it on): once a day at
  the time you pick (and right after the app starts, if it missed that time) it reads only the orders newer than the
  last one it checked. A new filament order gets a Windows notice and a badge on **Filament**; Claude has already read
  it, and you add it or dismiss it. Spools on order from Amazon are switched to in stock (sealed) when Amazon says
  they were delivered. If Amazon wants you to sign in again, it tells you instead of opening a window.
- Built into the app; the approach follows the MIT-licensed amazon-order-history-csv-download-mcp project (credited in
  THIRD-PARTY-NOTICES.md), with no dependency on it.

## 2.53.0
- Certificates, **🧵 Filaments used**: **Find** in your filament library works. Its results were there but squeezed
  out of sight under the suggestions. It also finds by several words in any order (“matte beige”) and by color family.
- The suggested matches go by color first (compared the way eyes see color), and use the slicer's filament name
  (finish such as Silk or Wood, the same profile) and type to help. A “Generic PLA” filament no longer pulls the
  same few filaments to the top for every color, so a rope sliced in light beige now suggests your beige filaments.
- New **💧 Pick a color on the photo**: click a part of the certificate's photo (a magnifier shows the spot) to list
  the filaments in your library closest to it, for a part sliced in one color but printed in another.
- **Colors**: new **💧 From the photo** adds a color picked from the photo, the color as it really printed.

## 2.52.0
- Certificates, **Remove the background**: a model in several pieces (a plaque or base, a rope, separate parts) no
  longer loses pieces. The closer second look could drop whole pieces the first look found; now it only tidies the
  edges. When the certificate combines several prints, the AI keeps every piece it finds, and Claude's check is told
  the model is in several pieces.
- New **➕ Add a missed piece**: drag a box around a piece the cut-out left out; the AI looks inside the box and adds
  it, keeping everything else.
- **Rotate** (⟲ ⟳, a quarter turn) and **Straighten** (±15°) in Touch up (now **🎨 Touch up / rotate photo**).
- **🧵 Filaments used**: pick the filaments the print(s) were made with from your filament library (best matches for
  the print's own filaments are suggested; search the library, or type one that isn't in it). They are listed under
  the photo with their colors.

## 2.51.0
- Certificates: six new holiday templates, each with its own drawings, colors, wording and seal: **Mistletoe**,
  **Winter tree** (snowy Christmas trees), **Gingerbread** (gingerbread people), **Wrapped presents**, **Reindeer**
  and **Snowman**. ✨ AI ideas match the theme too.
- Certificates, **🔤 Fonts and sizes**: sizes are now in points (pt), as they print, with a slider and a box to type
  the size. Dragging a slider up never makes the text smaller any more (before, it could jump smaller, bigger and
  smaller again). When there isn't room for the size you pick, the text stops at the largest size that fits and the
  row says so ("fits at 54.5 pt").
- Certificates: To / From in a handwriting font were made smaller than needed (the font draws a little above its
  line, which was taken for text not fitting).

## 2.50.0
- Certificates, **✨ AI ideas**: choose how long the sayings are: **Short** (one line), **Medium** (two sentences)
  or **Long** (a card message of three or four sentences, which can greet the person by name: “Every dragon needs a
  best friend. Merry Christmas Harper, this one chose you. May it guard your shelf…”). The choice is remembered.

## 2.49.0
- Certificates, **🔤 Fonts and sizes**: **To** and **From** now have their own font and size (they shared one before;
  a setting made in 2.48 applies to both until you change one). The panel names them as the template does
  (“Presented to”, “Created by”…). The “(changed)” label and **Use the template's fonts** appear as soon as you
  change something.

## 2.48.0
- Certificates: **🔤 Fonts and sizes**. Pick the font and the size (50–200 % of the template's) for the title, the
  name, the message, the details and To / From, each on its own. Only fonts this PC has are listed. Kept with the
  certificate; **Use the template's fonts** goes back. If what you pick doesn't fit, it's made just small enough to
  fit (and says so), so nothing is cut off.
- Certificates: To and From (and other text) no longer come out too small when the window is small. The preview is
  scaled to the window, and the sizes were measured at that scale.

## 2.47.0
- Print history: **✂ Print the rest…** on a cancelled or failed print. Choose the project (.3mf) it was printed from
  (and the plate, if it has several): every object on that plate is cut at the height it stopped at (you can change
  it), closed flat at the cut and lowered onto the bed, in a new 3MF next to your project (the project itself isn't
  changed). Objects that had already finished are kept but turned off, and parts entirely below the cut are taken
  out. Your settings, per-object settings, filament per part and painted colors stay. Then open it in Snapmaker Orca,
  slice and print, and glue the top on. Variable layer heights and old sliced G-code in the project are taken out.
- **Exact stop point**: when the Print Monitor sees a print stop, it now also keeps where in the file the printer was
  and the nozzle's height, so the layer and the cut height are exact (not worked out from the filament). If the
  G-code is later deleted from the printer, the nozzle's height is still known.

## 2.46.0
- **Print history: where a cancelled or failed print stopped.** Each cancelled or failed print shows the layer it
  stopped on (“Stopped on layer 788 of 1124, 126.24 mm high”) and the height to cut the model at to print just the
  rest: the top of the last whole layer, with **📋 Copy** to paste it into Snapmaker Orca's Cut tool. When the Print
  Monitor was watching, the layer is the one the printer reported. Otherwise it's worked out from the filament the
  print used and its G-code on the printer (checked against running prints: within a few layers), read once and kept.
  A G-code since deleted or replaced under the same name is said so, instead of giving a wrong layer.
- Certificates: **change the colors** shown. Click a color to pick another, **×** to remove one the print didn't
  really use, **+ Add** for a missing one; **Use the print's colors** goes back. Kept with the certificate.
- Certificates: **nothing is cut off any more.** A long message wraps onto as many lines as it needs (it used to end
  with “…”), and so do long names and To / From. If the page gets full, the type gets smaller and the photo narrower
  until everything fits. The message box in the editor is several lines tall too.

## 2.45.1
- Certificates, **Combine prints**: for a long project printed over weeks, the list now shows prints finished within a
  week of **any** print you've ticked (it grows as you tick pieces), and **Find a print by name** searches all the
  completed prints read. Ticked prints always stay in the list so they can be unticked.

## 2.45.0
- Certificates for a model printed in **several prints (plates)**: **🧩 Multi-plate print? Combine prints…** lists the
  completed prints with a similar name first, then every other completed print finished within a week; tick the ones
  that belong to the model. The certificate then shows the earliest start and latest finish, the printing time and
  filament of all of them added up (“43 h 59 min across 4 prints”), every color, material and printer used, the
  layers printed, the layer height (or its range), “Made from: 4 prints”, and the **tallest piece** (heights aren't
  added: the pieces don't all stack). Strength is shown only when every print used the same walls and infill. When
  other prints have a similar name (or the file is named “…_plate_2”), the certificate page points it out. The choice
  is kept with the certificate.

## 2.44.0
- Certificates: **Touch up photo** opens again where you left off: the cut-out (with your box, Erase/Restore and
  Claude fixes) is kept with the photo, so changing a slider later doesn't run the background remover again. **Start
  over** still asks the AI fresh; **Undo touch up** brings back the original photo.
- **🖨 Print…** (certificate and print report) now opens the page as a PDF in your PDF viewer (usually Edge), which
  shows a real print preview: print from there with Ctrl+P. (The app's own printing could only show Windows' print
  dialog, with no preview.)

## 2.43.1
- Certificates: a cut-out is **trimmed to the model**, so it fills the photo frame instead of sitting in a sea of
  empty space. On by default (**Trim the empty space around the model**), with **Space around it** to leave more or
  less room; the preview shows what's kept with a dashed outline.

## 2.43.0
- Certificates, **Remove the background**: a better automatic cut-out. The AI looks twice (the whole photo, then
  closer at your model for sharper edges), each time also at a mirror image of the photo, and loose specks and faint
  haze of background are cleaned up. It takes a little longer (about half a minute the first time).
- **✨ Let Claude fix it** (with your API key, a few cents): Claude looks at the photo and the cut-out, marks the real
  object (not reflections, shadows or the table it stands on), the cut-out is trimmed to that, and Claude checks the
  result. It says when it looks clean, or shows red boxes where background is still left. Counted as “Certificates:
  Claude photo check” in AI spending.
- Fix it yourself: **✂ Box around the model** (drag a box: everything outside goes, and the AI looks closer inside),
  **🧽 Erase** and **🖌 Restore** brushes with a size slider, **↶ Undo** (Ctrl+Z) and **Start over**.
- Reflections in a glass or glossy table were kept as part of the model (they touch it): a box, Claude or the Erase
  brush now take them away.

## 2.42.1
- Certificates: **Remove the background** could not be turned on the first time: the box unticked itself and the
  button to download the background remover couldn't be clicked. Now the box stays ticked, a blue **⬇ Download the
  background remover** button appears, and your model is cut out as soon as the download finishes.

## 2.42.0
- Certificates: **Remove the background** is now done by an AI model on your PC (BiRefNet), so it cuts the model out
  cleanly, even fine leaves and lashes, where the old way left smudges and holes. The model downloads once (224 MB,
  checked before it's used, then it works offline) and takes a few seconds per photo. Your photo never leaves your
  PC. The cut-out sits right on the certificate, so the background always matches the template, even if you switch
  templates later.
- Certificates: the AI names and sayings can be folded away (**▾ Hide ideas** / **▸ Show ideas**) so they don't take
  up the page.
- Print history: **📊 Stats…**, **📄 Report…** and **↻ Refresh** sit in one row under the note, as clear teal
  buttons (they were squeezed beside the note, with their names broken over two lines).

## 2.41.0
- **📊 Print stats…** on the Print history tab: a window with how your prints went, across all your printers.
  - The share of finished prints that **completed**, were **cancelled** or **failed**.
  - **Hours of successful printing** and **hours wasted** on cancelled and failed prints, in hours and minutes.
  - **Filament used** on all printers, the filament **wasted** on cancelled and failed prints, and **what it cost**
    (at $15 per 1 kg spool; change the price to yours).
  - **Each printer**: its completed, cancelled and failed rates, times, filament and cost. A printer with clearly
    more problems than the others is flagged.
  - **Every print, start to finish**: a timeline per printer, colored by how each print ended (green completed,
    yellow cancelled, red failed, blue printing now). Hover a print for its details.
  - **Prints over time, by printer**: completed, cancelled and failed prints per day, week or month.
  - Pick the period (7 days to all prints), how much history to read, and **metric or imperial** units.
- Certificates: **✨ AI ideas** works with every model again (it was turned down with “tool_choice … not supported for
  this model”, e.g. on Opus 5.5).
- Print history: a **status filter** (All prints, Completed, Cancelled, Failed, Printing now) and a **search box**
  for the print's name, with a count of the matching prints.
- Print report: **🏅 Certificate…** shows only on completed prints (as in Print history), not on cancelled, failed
  or still printing ones.

## 2.40.1
- Certificates: **AI ideas** now go through the app's single Anthropic request (the same one the rest of the app
  uses), so errors read the same everywhere and spending is always counted.
- Certificates: saved AI ideas keep only the names and sayings. Ideas saved with 2.40.0 aren't shown again; click
  **AI ideas** to get new ones.
- Security: code scanning alerts closed.

## 2.40.0
- Certificates: **✨ AI ideas**. Claude looks at the model (the slicer's picture and your photo) and suggests 8 fun
  names (a grand title like “Sir Toothless the Very Brave”, cute, punny, epic, funny and simple ones) and 6 short
  sayings that suit the template (Christmas, birthday, kids…). Click one to use it; **More ideas** asks for new
  ones. The cost is shown first (a few cents each time, with your API key) and is counted under “Certificates: AI
  ideas” in the AI spending list. The ideas are kept with the print.
- Certificates: **🎨 Touch up photo**, with a live preview and sliders for exposure, contrast, saturation, warmth,
  hue and sharpening. **✨ Auto-fix** sets the sliders from the photo's own brightness and colors; **Hold to
  compare** shows the original. **Remove the background** finds the background from the photo's edges (it picks
  its own strength, which you can change) and puts white, the certificate's paper color or a soft studio backdrop
  behind the model. Your original photo is kept: touch it up again or **Undo touch up** any time. All done on this
  PC.
- Security: certificate templates are checked by exact name (code scanning).

## 2.39.1
- **🏅 Certificate…** on each completed print in the **Print history** tab: opens the certificate for that print straight away.
- Certificates: a long name or message gets smaller type to fit, instead of pushing other lines off the page.
- Certificates: when the message is still too long, it ends with “…” on the last line that fits and the editor says so.
- Certificates: the photo frame takes the photo’s shape (wide or tall), so there are no white bars above, below or beside it. The Show and Up / down controls are gone, as they’re no longer needed.
- Fix: print times could read “5 h 60 min” (now 6 h 00 min); pattern names read as words (“adaptive cubic”, not “adaptivecubic”).
- Certificates: an optional **Weight** field for the finished model (grams if you type just a number, shown with ounces; or type it your way, like “1.2 lb”). Left empty, it isn’t on the certificate.
- Security hardening (code scanning alert): the print report and certificates only show pictures that are image data made by the app, escaped, never other text put into the page.

## 2.39.0
- **Print report** (Print history → 📄 Print report…): a window with a report of your prints, to print or save as a
  PDF. Pick the prints by date, printer, status and name (e.g. “ornament”), untick any to leave out, and give it a
  title (“Christmas gifts 2026”).
  - **Summary**: totals (prints, completed/cancelled/failed, printing time, filament in metres and kg, filament cost
    once settings are read), how far all that filament would stretch, and one row per print with its picture,
    status, print time (and planned), filament used, material colors, and the Print Monitor's comparison (“≈ the
    height of the Statue of Liberty!”). Prints still running show their planned amounts.
  - **Detailed (with settings)**: also a page or two per print with the settings it really used, read from its
    G-code on the printer: profiles, filament per toolhead (weight, length, cost), then Quality (layer heights,
    line widths, seam, ironing…), Strength (walls, shells, infill), Speed (each feature, accelerations), Support and
    adhesion (type, style, distances, interfaces, brim, raft), Multi-material (toolhead changes, prime tower,
    purging) and Temperatures and cooling. Settings AI 3D Print Advisor changed are marked. Only the end of each
    G-code is read (about 0.2 MB, read-only), and each print is read once.
  - The history behind it reaches further back (100, 300 or 1000 prints per printer).
  - **🏅 Certificate…** on each print: a colorful one-page “birth certificate” for the model, to give with it
    (landscape, print or save as PDF). A large photo, the name you give it, To and From, an optional message, when
    it was started and finished (date and time), time in the making, where it was printed, height, layers, layer
    height, filament, material colors, walls and infill, and how far its filament would stretch. Six templates, each
    with its own wording, colors, fonts and decorations: Fancy, Professional, Kids’ toy, Christmas gift, Birthday
    gift and Rainbow. The photo: one from this PC, one taken with a phone (scan the QR code, as in the
    troubleshooter: take a photo or pick one already taken, and it appears on the certificate), or the Print
    Monitor’s 99 % camera photo of that print; without one, the slicer’s picture. Fill the frame or show the whole
    photo, and move it up or down. Each print’s certificate is kept. Photos taken for a certificate never go to the
    troubleshooter.
- **Filament → Dashboard: when you last added spools.** Two new tiles: **Last added from an order** (with the newest
  order date) and **Last spool added by hand**. Click either to see the spools added, newest first, grouped by day,
  with how each was added. Compare with your Amazon orders to spot ones you haven't added yet. Works for spools
  added before this version too; new spools record how they were added.
- Fix: the troubleshooter could keep a G-code download that stopped part way and treat it as the whole file. The
  size is now checked, and a cut-off copy kept from before is downloaded again.

## 2.38.0
- **Color gaps** (new tab on the Filament screen): finds where the colors you have on hand leave medium or large
  holes, per material, with checkboxes for the finishes to include (Matte, Silk, Galaxy, Gradient, Color Change…).
  The colors that would fill the most are ranked by how much of the missing color range each fills, with the
  closest color you already have. Free and offline. **Find products for the top 10** has Claude search Amazon
  first, then the makers' own stores (cost shown first, your API key); the app opens every link to check it, leaves
  out broken ones, and shows each product's price, store, color match and photo (click to enlarge). The last
  report is kept.

## 2.37.7
- **Toolheads lock while you're not changing them.** Every change to a toolhead's material or color used to set
  the whole project up again straight away, which slowed the computer and made it hard to keep picking colors.
  Now you click **✎ Change toolheads**, make all your changes (the 3D view recolors as you go), and click **✓ Done**:
  the project is set up once. **Cancel** puts them back as they were. Recommendations, Save, Slice and Send apply
  any unfinished changes first, so nothing runs with the old toolheads.
- **Print Monitor: Pause, Resume and Cancel can only happen after you confirm.** Fixed a flaw in the confirmation
  box: closing it with Esc (or the window) could count as the "yes" from an earlier box. Now only a real click on
  the box's own Pause / Resume / Cancel button sends anything, "Keep going" is the default, and the controls ignore
  anything but a real click. (The app's log showed the pause reported on 25 November wasn't sent by this app.)
- **When a print pauses, the monitor says whether this app did it.** The alert and the log say "not by this app"
  when the pause came from somewhere else (the printer's screen, another program or Home Assistant, a sensor).

## 2.37.6
- **Clean-release supports** (new option under "What is this part for?"): prints the support interface in the
  opposite material (PETG under a PLA model, PLA under a PETG model), which doesn't stick to the model, so supports
  lift off and leave an almost flawless underside. The app sets the supports up for it whatever the AI suggests:
  no gap between roof and model (top and bottom Z distance 0), a solid interlaced roof of 3 layers (and 2 where
  supports stand on the model), normal grid supports instead of trees (the model would slide off small tips), roofs
  reaching 1.5 mm past each overhang, a denser support body so roofs don't sag, support for overhangs up to 40°, the
  support body in the model's own material, and the prime tower on. It's offered for PLA and PETG models and needs
  the other material loaded in a toolhead (it says so until then). Checked with a real Snapmaker Orca slice.
- **Orientation keeps the visible top looking good.** Each orientation now has a **Look** line: whether the top and
  sides people see print smooth, as designed, or how much of them would be printed on supports (rough, support
  marks). Supports on the visible top or sides count much more than supports on the hidden underside, so the app no
  longer suggests flipping a figure, statue or bust upside down (or onto its side) just to save some support
  underneath. The AI is told the same: how the print looks comes first.
- **Opening a model clears "What is this part for?"**, so text written for the last model isn't used for the new one
  (a restored session still brings its own text back).

## 2.37.5
- **Updates go straight to the newest version.** Check for updates / Install and restart now always installs the
  newest release, however many versions behind you are, instead of a version found earlier (at launch or the day
  before) that a newer release has since replaced. The update window shows which version it's installing.

## 2.37.4
- **Accent lights in the photo settings** too (under **⇲ Adjust**): the lights in the photo (Christmas tree lights,
  candle flames, the fire, lamps) are picked out and keep shining when you switch to **Evening** or **Night**, while
  the room around them goes dark; the slider dims them, turns them off (0) or makes them brighter (2).

## 2.37.3
- **⇲ Adjust in the built settings** (garden, shelf, mantel, porch, Thanksgiving, Christmas, desk, kitchen, Halloween,
  kids' room), with:
  - **Accent lights**: dims, brightens or turns off the setting's own lights: the kitchen's under-cabinet lights, lamps,
    candles, the fire, Christmas tree lights, jack-o'-lanterns, the desk monitor and lamp (0 = off). Handy at Night or
    with Lights off so only the glow-in-the-dark print lights the room.
  - **Glow intensity** (when a filament is glow in the dark), as in the photo settings.

## 2.37.2
- **Night in the photo settings glows like Lights off**: glow-in-the-dark filament gets its halo, and its light pools on
  the table or shelf under the model.
- **Glow intensity** slider under **⇲ Adjust** (shown when a toolhead is set to glow in the dark): how brightly it
  glows, its halo and the light it throws.
- Fixed: glow-in-the-dark **painted** on part of a model (a figure's antlers, say) didn't light up its surroundings or
  get a halo, on the plate with Lights off or in a setting at night; only whole glow parts did.

## 2.37.1
- Photo settings, **⇲ Adjust**: **Left / right** and **Back / front** now move the model across the photo (back = further
  away: higher up and smaller; front = nearer, lower and bigger); before, they did nothing visible, and Back / front at
  the far end lost the model's shadow. The shadow now follows the model at any size.
- New **Photo brightness** and **Model brightness** sliders (and **Reset**) under Adjust.
- **Evening and Night are much darker** in the photo settings, for both the photo and the model (the shine of silk,
  chrome and galaxy finishes dims with it; glow-in-the-dark filament still glows at night).

## 2.37.0
- **See it in place**: the 🏠 picker under the 3D view puts the model in a setting, at its true size, with real shadows
  and the setting's own light: **Garden table, Bedroom wall shelf, Fireplace mantel, Front porch by the door,
  Thanksgiving table, Christmas, Desk / home office, Kitchen counter, Halloween, Kids' room toy shelf**. The setting stays
  put; drag to turn the model (up/down tilts the view a little), scroll to zoom, ⟳ Spin turns it on its spot.
  **Day / Evening / Night**: lamps, candles, the fire, the Christmas tree and jack-o'-lanterns light up, and
  glow-in-the-dark filament glows. **True size / Fill the view.** Every filament finish shows in the setting.
- **Photo settings**: 8 sharp photos to stand the model in: **Christmas table, Christmas by the fireplace, Dining
  table, Dining table by the window, Sunny wall shelf, Wall shelf with plant, Winter snow, Kitchen counter (marble)**.
  The photo stays put and the model stands on its table or shelf with a soft shadow, lit to match the photo; drag to
  turn it, scroll to zoom, ⇲ Adjust to change its size and place. Built into the app (no download).
- **My photo**: use your own photo (your real shelf, desk or room) as the backdrop: the model stands in front of it with
  a soft shadow, lit to match the photo; sliders set its size and position. Your last six photos are kept in the list.
- **📷 Save picture**: saves what you see as a PNG.

## 2.36.1
- Fixed: setting one painted colour of a model to **Translucent** broke the other colours on the same object (the solid
  colours showed through each other). Only the translucent parts are see-through now.

## 2.36.0
- **Filament finishes in the 3D view**: the button next to each toolhead's color (the old ✦ galaxy button) now picks
  the finish: **Normal, Galaxy / glitter, Silk** (glossy, pearly sheen and fine layer lines), **Matte** (flat, no shine),
  **Translucent** (see-through, light at the edges), **Glow in the dark** or **Chrome** (mirror). It's guessed from the filament's name
  ("PLA Silk", "Matte PLA", "Glow…", "Chrome") and can be changed. Silk is very shiny and reflects a studio around it;
  **Chrome** is a mirror finish, the most reflective of all (tinted by the filament colour); matte has no reflection.
- **Warnings for filaments that are hard on nozzles** (carbon fiber, glass fiber, glow in the dark, metal-, stone- or
  ceramic-filled): under the toolheads and in Send to printer, so you fit a hardened steel nozzle first (a standard brass
  or stainless nozzle wears out quickly). Shorter notes for wood-filled, flexible (TPU), nylon/PC and ABS/ASA filament.
- **⟳ Spin** above the 3D view: the model turns slowly under the lights while the view rises and dips, so you see how
  each finish catches the light from different angles (drag the view to stop).
- **☾ Lights off** (with a glow-in-the-dark toolhead): the room goes dark and the filament glows like a real
  glow-in-the-dark print: its glow colour (white/pale filament the classic aqua-green, coloured filament its own colour),
  brightest where it faces you, with glowing thin edges and its layer lines and shape still readable, lighting the bed
  and the parts around it, with a soft halo.

## 2.35.1
- Send to printer: the bed check now reads “the print uses X 57–200, Y 2–197 mm of the 270 × 270 mm bed”, so it’s
  clear which numbers are the print and which are the bed.

## 2.35.0
- **Safety: a print that would leave the bed is never sent.** A wider brim or skirt next to the bed edge pushed a
  print's first layer past the front of the U1's bed (the printer stopped with "Axis movement anomaly … Y-axis movement
  exceeded travel limit"). Every move of the sliced print is now checked against the printable area before sending;
  when it doesn't fit, the app moves the print back on by the measured amount, slices again and checks again, and if
  it still doesn't fit, **Print is blocked** (the upload itself refuses it too).
- **Checked before every print** (like Snapmaker Orca does before it lets you print): outside the bed, too tall, no
  layers, no extrusion, a layer too thick for the nozzle, broken numbers, temperatures out of range, a cut-short file,
  and errors Snapmaker Orca reported while slicing. Real problems block Print; the rest are shown as warnings.
- **Preview of the sliced print** in Send to printer: the exact file that will be sent, in 3D, in Orca's colours, with
  each feature (walls, infill, supports, skirt, brim…) shown or hidden and a layer slider.

## 2.34.2
- **The troubleshooter opens the plate that was printed.** For prints whose file name doesn't say the plate, it matches
  the objects in the printed G-code to the model's plates (e.g. "Wings Redo" → the plate with the two wings). A
  **Plate** chooser shows every plate and how many printed objects it matches; your choice is remembered for that print.
  Print fixed version, Save fixed 3MF and Use these settings use that plate.
- Fixed: **Settings in this print** reported per-object settings as missing. Orca renumbers objects in the sliced
  project it exports, so they're now matched by name (they were in the print; the check looked in the wrong place).

## 2.34.1
- **Send to printer shows the settings the print will really use**, read back from the sliced file that is about to be
  sent (not from what the app meant to change): every changed setting with ✓, or ⚠ when it isn't in the print, the layer
  height measured from the toolpaths themselves, settings on single objects checked in the sliced project, and the
  print's main settings (layer height, walls, infill, supports, temperatures).
- Send to printer always slices the version exactly as it's ticked now (it could reuse an earlier slice of it).
- Fixed: after **Use these settings** in the troubleshooter, the fixes and the Send to printer / Save buttons stayed
  hidden behind the empty Recommendations page.
- **🖨 Print fixed version…** in the troubleshooter: prints the model with every fix you ticked (the layer height
  included), straight from the app: it opens the printer dialog with the fixed version sliced and ready.
- **The troubleshooter keeps its diagnosis.** Reopening a print shows its last diagnosis right away, with no new AI
  request (before, a print just diagnosed still looked undiagnosed until the history was reloaded, which invited
  paying for the same diagnosis again). Earlier diagnoses of that print are in a list (the ones that change the layer
  height are marked); **Run a new diagnosis with Claude** asks again only when you want. Your ticks and edited values
  are kept, and the model you picked for that print is remembered.
- **Troubleshooter fixes stay** when you then click Get new recommendations: the new advice is added, the fixes are
  kept (marked “From the troubleshooter”), and Send to printer / Save as 3MF use all of them.

## 2.34.0
- **Settings per object, in one file.** Files with several plates, or several different objects on a plate, can now
  get different settings for different objects, saved on the objects themselves (the same as right-click → Add settings
  in Orca). Checked with Snapmaker Orca's own slicer: each object prints with its own walls, infill, layer height…
  - **Saving recommendations for one plate** of a multi-plate file now changes only that plate's objects; the other
    plates keep their settings. Settings Orca can't set per object (filament temperatures, first-layer height, prime
    tower…) still apply to the whole file, and the app says which.
  - **Troubleshooter → Save fixed 3MF** puts the fixes only on the plate that was printed.
  - **Analyze all objects (N)**, next to Get recommended settings: one AI request per *different* object (copies and
    near-identical objects, like a set of similar pegs, are analyzed once and share the settings). Shows the number of
    requests and the expected cost first. Then pick an object to see and edit its settings; settings that must be the
    same for a whole plate are listed once, and when objects disagree you choose the value. Save, Compare, Send and
    Open in Orca use every object's settings.
- **Fixed: a new layer height could be ignored in Orca.** Some models set their own layer height on the object, or use
  a variable layer height; Orca uses those instead of the project's layer height, so the file still printed (and showed)
  the old one. Changing the layer height now removes them where they'd override it, and says so. Height ranges the
  designer set (e.g. a finer section) are kept.

## 2.33.0
- **Take the troubleshooter's photos with your phone**: in the print troubleshooter click **📱 Take photos with your
  phone** and scan the QR code. Your phone opens a page with a big **📷 Take a photo** button. Already took them? **🖼 Choose
  from your photos** or **📁 Browse the phone's files** (Downloads, other folders), several at once. Each photo appears in
  the troubleshooter a moment later, over your home Wi-Fi. No cloud storage, no downloading, no app
  to install. A phone that isn't paired yet pairs right there with the same QR code.
- Snapped photos at the printer before opening the troubleshooter? Paired phones also have a **📷** button on their
  Filament page. The photos wait on the PC: ones from the last 2 hours go into the next troubleshooter by themselves,
  older ones are one click away. Delete any photo on the phone or the PC (✕); they're kept for 14 days.
- **💾 Save fixed 3MF…** in the troubleshooter's results: saves a copy of the model with the ticked fixes built in, in one
  step, without leaving the troubleshooter. It uses the model the app knows for that print, or asks once for the project
  file (.3mf) you sliced in Orca. The new file is named after what it fixes ("Rocket (advisor - Fixed stringing - …).3mf"),
  next to the original, which stays as it was. Double-click it to open it in Snapmaker Orca and print.
- Fixed: turning on phone access's **secure address** for the first time (or after the PC's address changed) could fail
  with "BAD_DECRYPT", so the secure address didn't start.

## 2.32.3
- **Zoom**: make everything bigger (or smaller) for easier reading: **Settings → General → Text and screen size**, the
  **View** menu, **Ctrl +**, **Ctrl −**, **Ctrl 0**, or **Ctrl + mouse wheel**. It applies to every window (the main window,
  the Print Monitor, the Filament screen) and is remembered.
- **The printer bar's height can be changed**: drag its bottom edge. The printer cards, pictures and text grow and shrink
  with it, keeping their proportions (double-click the edge for the normal size). Remembered too.
- The main window keeps opening on the monitor you last used it on (since 2.32.2), like the Print Monitor.

## 2.32.2
- The Print Monitor window opens where you left it: the same monitor, place and size (and maximized if it was).
  The main window does too. If that monitor isn't connected any more, it opens on the main screen.

## 2.32.1
- Print Monitor hardening (found by the code scanner): pictures from a printer are only saved when they really are a
  PNG or JPEG of a sane size, never written over an existing file, and a printer's status messages can only fill in
  printer values.

## 2.32.0
- **Print Monitor**: watch every printer from the app. A bar on the main screen shows what each printer is doing
  (thumbnail, progress, time left, when it ends); **Print Monitor** opens a window with every printer side by side and
  a full page per printer: live camera, the print's preview pictures, progress and layers, **elapsed time, time left,
  estimated duration and end time**, toolhead temperatures with each filament's color, bed and enclosure, fans and
  speed, lifetime totals, pause / resume / cancel (each confirmed), **timelapse videos** and **final photos**.
- **Lifetime print time** from each printer's history: all printers together in the bar on the main screen (hover it
  for each printer), each printer's in its hover card, and a strip on the Print Monitor's All printers page.
- Hover over a printer in the bar for a bigger card: a larger picture of the print, time left, end time, elapsed,
  estimated duration, layer, filament used and the toolheads.
- Built in from U1 Studio and the Home Assistant dashboard's scripts, so nothing else has to run: the Snapmaker U1
  camera keep-alive, a photo at 99 % while the part is still on the bed, layer-by-layer preview pictures drawn from the
  G-code, and the print stages (preparing, printing, cooling, ready to remove). Time left is worked out like Home
  Assistant's and Mainsail's "Print ETA" (the slicer's plan scaled to the print's real pace).
- **Alerts** (Settings → Print monitor): Windows notifications, phone push with **ntfy**, and **email** like the Home
  Assistant automations (a camera photo and the printer's numbers at 1 / 25 / 50 / 75 %, and the final photo when it's
  done and the bed has cooled). Choose per alert which ones you get.
- Works with any Klipper / Moonraker printer, using the printers and API keys already in Settings; a Snapmaker U1 also
  gets its built-in camera, four toolheads with filament colors and timelapses. Other cameras: a snapshot or MJPEG address.
- Keeps watching from the **tray** when the window is closed (so alerts and the 99 % photo aren't missed), and can
  **start with Windows**. Paired phones get the Print Monitor too (**🖨 Printers** on the phone page).
- **Settings is now in tabs**: General, AI, Printers, Print monitor, Filament, Phone.
- The progress bar (starting up, slicing, reading…) now sits at the bottom of the window, so it never covers the menus.
- U1 Studio users: **Settings → Print monitor → Bring over settings and photos from U1 Studio**, then stop U1 Studio
  from starting with Windows so alerts don't come twice.

## 2.31.0
- **Filament prices.** Each filament's details now have a **Prices** section: the **average cost per roll** (total
  spent ÷ rolls), last and lowest price paid, and a **graph** of what you paid for each roll over time. **Check prices
  now** has Claude search the web (your API key, usually a few cents) for that exact product at Amazon, the brand's
  store and other filament shops, flags sales, and shows how much less (or more) than you last paid; found prices are
  kept, so the graph builds a history. **camelcamelcamel** and **Keepa** buttons open Amazon's price history for it.
- The Dashboard shows the **average per roll** for your whole library, filaments that are **cheaper now than you last
  paid**, and a button to check prices for everything running low.
- **Phones: easier secure scanning.** With the secure address on, pairing walks the phone through installing the
  app's certificate (it checks by itself when it's trusted), then pairs on the secure address. The certificate is also
  a QR code in **Settings → Phone access** and under **⚙** on the phone page. Links on labels and stickers move to
  the secure address on phones that trust it.
- **Android: tapping a sticker no longer pops up Android's “New tag scanned” screen** while the filament page is open
  on the secure address: the page keeps listening for stickers (allow it once).

## 2.30.0
- **Your filament library on your phone** (iPhone and Android), on your home Wi-Fi: turn on **Settings → Phone access**,
  click **Pair a phone** and scan the QR code. Look things up, update spools (open, empty, move, weigh, log grams),
  and add filament, including from a photo of an order (read by Claude with the API key on your PC). Changes show up
  on the PC and other phones at once. Add it to the Home Screen to use it like an app. Works while the app is open on
  the PC; only paired phones get in.
- **Scan spools with the phone**: printed labels now have a QR code that opens the spool (the phone's camera app is
  enough), stickers the app writes link to their spool (tap with the phone), and a scan on the PC's NFC reader opens
  the spool on the phone too. An optional **secure address** adds a Scan button inside the page (camera, and NFC on
  Android), after the phone trusts the app's own certificate once.
- Phones that can’t find the PC by name (some Android phones) use its address, and labels and stickers link to that
  address too; Settings says so (reserve the address in your router).
- **Linking a tag to a spool** narrows it down step by step (type → brand → color → filament → spool) instead of one
  long list; a step with one choice picks itself, and the spool is shown to confirm.
- NTAG203/213 stickers, too small for the filament's details, now get the spool link instead.
- The Filament screen saves safely when several screens edit at once (a save based on old data is refused and reloads).

## 2.29.0
- **Spool tags (NFC/RFID).** Turn it on in **Settings → Spool tags** and tap a spool on an NFC reader: a spool
  you've scanned before opens, highlighted; a new one can be added with its brand, material, color, weight and
  temperatures filled in from the tag, or linked to a spool already in your library. Reads Bambu Lab, Snapmaker
  (signature checked), Creality, QIDI, Anycubic and ELEGOO tags and the OpenSpool, OpenTag3D, SpoolEase and TigerTag
  formats. Contributed by BSDGuyShawn (PR #10), with the tag decoders from OpenRFID.
- **Write your own filament to NFC stickers.** On a filament's card, **🏷 Write NFC tag** (or 🏷 on a spool) writes
  it to a blank NTAG215/216 sticker as OpenSpool (or OpenTag3D, with the color name), reads it back to check, and
  links the sticker to that spool. Stickers that are too small (NTAG203/213) can be linked by their ID instead. Only
  blank-style stickers are written: brand tags, locked stickers and the sticker's system pages are never touched,
  and a sticker that already has data asks first.
- **Readers**: USB NFC readers (ACR122U, ACR1252U, Cryptnox, HID Omnikey, Identiv… any PC/SC reader), an
  **Arduino with a PN532 shield** (sketch in `tools/arduino/SpoolTagBridge`), or a **PN532 board** on a USB-serial
  adapter. Pick and test them in Settings; only Arduino boards are ever tried automatically.
- All built in: the tag reading, decoding and writing run inside the app (no Python, no extra program), in a
  background process so the window never waits on the reader. `npm test` runs the tests (`test/`), including every
  tag format against real tag dumps.

## 2.28.1
- **Color remix schemes show the full filament for each color**: color, brand and line, material, finish, spools on
  hand and how much is left, in both Swap colors and recoloring by parts. Swap colors also shows it under each color
  you pick, and each scheme lists what every toolhead changes from and to.
- **Apply to model** on every Swap colors scheme and at the bottom of the list, so there's no scrolling back up.

## 2.28.0
- **Color remix: Swap colors**, a simpler way to recolor that opens first. The model keeps its painting exactly as
  it is; each of its colors gets another filament from your library. Pick them by hand, click **Closest match** (the
  filament you own that looks most like each color) or **Shuffle** (a random scheme that keeps light colors light
  and dark ones dark, so eyes and details still stand out), or let the AI suggest schemes in the styles you pick
  (a few cents). The 3D view shows each change, color mixes follow the new colors, and **Apply to model** sets the
  toolheads to those filaments with their Snapmaker Orca presets. **Undo remix** undoes it. Recoloring by parts is
  still there (Parts and Colors at the top of the window).

## 2.27.0
- **The guided tour is optional.** The app no longer starts in the tour. New users who say they're new to 3D printing
  are offered it once; everyone else never sees the offer. Anyone can take it from Settings, and **Exit the tour**
  (bottom right) leaves it anytime. Finishing it no longer requires setting up the AI first.
- **A short setup window** on first launch for whatever isn't set up yet: the AI (your own API key or the free
  chatbot) and Snapmaker Orca. "Later" is fine: Settings has both.
- **Sample filament library**: the first time you open Filament (with an empty library), choose to explore the
  sample library or start empty. Settings has a new **Filament library** section to remove the samples when you're
  done (anything you added yourself stays, and a backup is kept), or to load them later. Before, the library was
  only in the tour and came up empty afterwards.
- The cheat-sheet booklet offer waits until no other window is open.
- Security (code scanning): the updater starts its hand-over script by a fixed name instead of a full path, and the
  cheat-sheet tool strips HTML tags completely.

## 2.26.1
- **Every filament in the file is kept**: a project with more solid filaments than the printer has toolheads (for
  example 5 colors plus 2 color mixes on the 4-toolhead U1) now shows all of them. Before, the 5th and later were
  dropped from the list. A note under the toolheads says when there are more filaments than toolheads; that's
  fine for files shared for Bambu printers with an AMS, which load 16 or more colors. You can also add filaments
  past the toolhead count.

## 2.26.0
- **Share on MakerWorld, easier to find**: "For MakerWorld (Bambu)…" buttons next to Save as 3MF (for the
  recommendations and for any version in Compare slices), and a "Share on MakerWorld" link under Open in Snapmaker
  Orca. They save a Bambu Studio project made by Bambu Studio itself (needs Bambu Studio, free from bambulab.com).
  The printer you pick is remembered.
- **Color mixes come along**: Snapmaker Orca color mixes become filaments of their own in the blended color, so the
  model looks the same in Bambu Studio and on MakerWorld. (Before, those areas pointed at filaments the Bambu file
  didn't have.)
- **The purge tower fits**: it now goes where it has room to grow, and if the model leaves no room, the model slides
  forward or back to make space. Before, a busy multi-color model could grow the tower off the bed and Bambu Studio
  refused to slice it.
- Fixed Bambu Studio crashing while saving a file with more than the usual number of filaments.

## 2.25.0
- **Find models**: a new button at the top (and a "Find free models" link where you open a file) lists where to
  download models to print. **Snapmaker Space**, Snapmaker's own site with ready-to-print U1 files, comes first.
  Free: MakerWorld, Printables, Thingiverse, Thangs and Yeggi. Paid: Cults, MyMiniFactory, CGTrader, Gambody,
  Patreon creators and Etsy. Tips cover 3MF vs STL files, licenses, and checking other people's prints.
  The guided tour shows it too.

## 2.24.0
- **Everyone takes the guided tour once**, including people who set the app up before the tour existed. It runs on
  the sample rocket with recorded results, so the first experience is quick and the same for everyone (no waiting
  on a big model of your own). It covers every feature: recommendations, Compare slices, Color remix, the filament
  library, print history and the troubleshooter, before your filament library is emptied for real use.
- **The tour now sets up the real app**: creating an Anthropic account and adding credit, creating an API key just
  for this app (so the Console shows exactly what it costs, and you can switch it off on its own), or choosing the
  free chatbot instead, and finding Snapmaker Orca (with a download link and Browse if it isn't installed).
  **Finish the tour** unlocks once the AI is set up; then the app restarts in normal mode where everything is real.
- After the tour, the app offers the **printable booklet** once: open it to print, save a copy, or get the 1-page
  quick sheet.
- **Saved 3MF files say when they were made**: "Rocket (advisor - 2026-11-19 3.42 PM).3mf", and
  "(advisor - Fast - …)" for a version from Compare. Converting many files and the Bambu export do the same.

## 2.23.1
- **The guide stands out more**: a bright orange window, and the "Click here" highlight and the "Click …" line are
  now bright cyan, so the next thing to click still pops against it.
- **Meet the wizard**: the first guide screen shows an animated wizard waving his wand at a Snapmaker U1, turning a
  spaghetti mess into a dragon. His face is the guide's icon on every step.

## 2.23.0
- **Updates built in.** The app checks GitHub for a new version when it starts and once a day while it's open.
  When there is one, it shows **what's new** since your version, and **Install and restart** updates it **in place**
  (same folder, no new download warnings). Only releases that passed GitHub's virus scan are installed, and the
  download is checked against the published SHA-256 checksum. Settings, API key, filament and history are kept.
  Settings → **Check for updates** (and an option to turn the automatic check off). The download is now called
  `AI-3D-Print-Advisor-Studio-win-x64.zip`, without the version, so the folder stays the same.
- **Snapmaker Orca color mixes** ("Full Spectrum" mixed filaments, where thin layers of 2–4 filaments blend into a
  new color) now show: under the toolheads with their recipe (e.g. T1 60% + T2 40%) and blended color, and in the
  3D view, so the model looks like it does in Snapmaker Orca. Changing a toolhead's color updates its mixes.
- Fixed: a file using color mixes was prepared as if each mix were another real filament (e.g. 7 filaments on a
  4-toolhead U1). Mixes now count as the real filaments they're printed with.
- **Sparkly filament in the 3D view**: galaxy, glitter and sparkle filaments (detected from the filament name, or
  switched with the new ✦ button next to each toolhead) get tiny glinting flakes, like the real thing. Mixes that
  use them sparkle too.
- Guide fixes: it moves on as soon as a model opens (it used to wait until the app finished preparing it), reacts
  to clicks straight away, and says when the app is busy (e.g. slicing for Compare slices) instead of looking stuck.

## 2.22.0
- **Printable cheat sheets** (PDF, US Letter): a **1-page quick sheet** and a **booklet** with setup, why prints
  fail, a troubleshooting table and every 3D printing word with its picture. Open them from the Glossary window or
  Settings; they're also in a "Printable cheat sheets" folder next to the program, and on GitHub.
- **Good to know**, under every set of recommendations and every troubleshooter result: what settings can't fix
  (damp filament, the room and temperature swings, the filament itself, the printer's condition and calibration,
  the model) and that AI can make mistakes, especially with little to go on.
- The guided tour has a new step about this, and points to the cheat sheets.

## 2.21.0
- **The demo is now built into the app** as a one-time **guided tour**: the first time you open the app it walks
  you through every feature on the sample rocket with recorded results (nothing is sliced, printed or sent to AI,
  and your settings and filament aren't touched). **Finish the tour** to unlock the app for your own models: it
  restarts once, fresh, with an empty filament library. It never runs again (Settings → "Take the guided tour
  again" replays it). People who already used the app aren't sent through it. There's no separate DEMO download
  any more.
- New tour steps: the **Glossary** (a great way to learn the terms), **Settings** (the gear) and the **API key**:
  where to paste it, why the app needs one (it works with Claude on its own; a chatbot needs copy and paste every
  time) and what it costs (a few cents per analysis). A key saved during the tour is kept.
- The experience level picked in the tour carries over.

## 2.20.1
- Removed the optional Anthropic **Admin API key** and the "Check this month on Anthropic" button from
  Settings → AI spending: they only worked for Anthropic organizations. Any admin key saved earlier is deleted
  the next time Settings is saved. Settings now links to your **API keys page** in the Claude Console, which
  shows what your key has cost in total. The app's own record of what it spent stays.

## 2.20.0
- **Guide you can't miss**: the step-by-step guide (beginners and the demo) is bigger and brighter, and at every
  step a pulsing orange **Click here** ring sits on the exact button to press next, with "Click ..." spelled out in
  the guide. It follows you through windows step by step (Color remix: Identify parts, Confirm parts, Generate,
  Apply to model; the troubleshooter; the demo's model picker; the Filament screen).
- The guide moves itself to whichever corner doesn't cover the button to click or the window's other buttons, so
  it no longer sits on top of what you need (it used to cover "Generate" in Color remix).

## 2.19.2
- Word explanations: **STL file** has its own picture (it showed the 3MF one), and the **3MF file** picture
  labels all three parts: model, colors and settings.

## 2.19.1
- **Tidier download**: the unzipped folder now holds just one program to open (`AI 3D Print Advisor Studio.exe`,
  or `... DEMO.exe`) and an `app` folder with everything else. The zip no longer has a folder inside it, so
  "Extract All" no longer makes a folder within a folder of the same name.

## 2.19.0
- **3D printing words explained** (for "Brand new" and "A little"): words like brim, infill, nozzle, prime tower,
  purge, "Generic PLA", toolhead and about 45 others get a dotted underline. Hover over one to see a plain-language
  explanation with a drawing; click it to keep the explanation open. Works everywhere in the app, including open
  windows (Color remix, Settings) and the Filament screen, in the full app and the demo.
- **Glossary** button at the top: every word with its drawing, searchable.
- Settings: "Explain 3D printing words" switch, so anyone can turn the underlines on or off.

## 2.18.0
- **Runs on Electron 45.4.1** (was 33.2.1), the official build from the Electron project. Clears the published
  Chromium/Electron security advisories and the antivirus "packed program" flag some scanners raised on the
  old launcher. Saved API keys keep working.
- New app icon; the program shows its own name and version in Windows.
- **Very large models open**: model files bigger than JavaScript can hold as text (a 619 MB MakerWorld model) are
  read in chunks, and **Fix model** lightens them (6.9 million → 1 million triangles in about a minute).
- meshoptimizer 1.3.0 for Fix model.
- Product photos: honours a store's "try again in N seconds", and falls back to the product's .json data or the
  page's preview picture when a store doesn't offer the usual product data.
- AI spending shows tiny costs (under a hundredth of a cent) instead of rounding them to zero.

## 2.17.1
- Security: updated the `ws` library (used to talk to printers) from 8.18.0 to 8.23.0 to fix two published
  high-severity advisories (GHSA-58qx-3vcg-4xpx, GHSA-96hv-2xvq-fx4p), and `jszip` from 3.10.1 to 3.10.2.
  Found by the repository's new dependency audit.

## 2.17.0
- **Filament screen** (Filament button, top right): the Filament Inventory web page is now part of the app. You can track
  spools, statuses, weigh-ins, locations, labels, a dashboard, manufacturer print settings and U1 Orca presets.
  - Data lives in the app's data folder (`filament\`), with a daily backup for two weeks.
  - Color remix and the what-to-buy check use what's on hand on this screen. The old "Filament Inventory folder"
    setting is only a fallback until you import.
  - **Import from Filament Inventory…** brings in the old page's orders, product photos and (from its downloaded
    backup) every spool.
  - **📷 From screenshot** and **Find missing photos online** use the API key from Settings. The key stays in the
    app; store pages and photos are fetched by the app, so browser restrictions no longer apply.
- No separate Filament Inventory web page any more: the "inventory folder" setting and its import are gone
  (tools/import_filament_inventory.js remains for a one-time move of old data).
- **Demo app** (built by tools/build_release.py --demo): a guided tour with a sample 4-color rocket
  (tools/make_demo_rocket.py, CC0) and a MakerWorld/Bambu version of it, replaying results recorded from the real
  app (preload-demo.js). Nothing is sliced, saved, sent or asked of the AI; a banner says so.
- Orientation options are named by what happens to the model ("Stood upright", "Laid down") instead of "On its
  side" for a model saved lying down.
- Compare slices: "Finest/Fine/Fast/Fastest + recommendations" keep the recipe's own layer height and speeds; the
  AI's layer height no longer overrides them (Finest could come out the same as Recommended).
- Times round correctly (2h 0m, not 1h 60m).
- **AI spending**: every Claude answer is priced from its token counts (list prices, web searches included) and
  kept in ai-spend.json. An "AI" counter in the top bar flashes each request's cost and shows the month's total;
  Settings → AI spending lists this month, the last 30 days and all time, by feature, with the latest requests.
  Optional Admin API key (organizations only): "Check this month on Anthropic" reads Anthropic's own figure for
  the whole account and for this app's key (Usage and Cost Analytics API).
- The guide stays visible and clickable over windows like Color remix and the troubleshooter.
- **Get recommended settings** slices only the original model (the AI needs it). It no longer also slices the
  recommended version for Compare slices; do that in Compare slices when you want it. Sending a print still
  slices on demand.

## 2.16.1
- Source as received (baseline).
