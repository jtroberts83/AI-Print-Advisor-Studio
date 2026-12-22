# Features

Everything AI 3D Print Advisor Studio can do, in one list. New to 3D printing? Start with the [user guide](USER-GUIDE.md); words like "overhang" are explained in its [glossary](USER-GUIDE.md#glossary).

**Jump to:** [Check a model](#check-a-model-before-printing) · [AI recommendations](#ai-recommendations) · [Compare versions](#compare-versions) · [Save and print](#save-and-print) · [Color remix](#color-remix) · [Filament library](#filament-library) · [Print Monitor](#print-monitor) · [Print history](#print-history-and-troubleshooting) · [Prints Library](#prints-library) · [Costs, privacy and help](#costs-privacy-and-help)

## Check a model before printing

- **3D preview**: turn and zoom the model, see it in its filament colors.
- **Filament finishes**: silk, matte, translucent, glow in the dark, chrome and galaxy looks, with ⟳ Spin and ☾ Lights off.
- **Fuzzy skin preview**: try Orca's fuzzy skin settings on the model in 3D, on a close-up sample made the way Orca makes it, and in a real slice of the model's outer walls; add them to the changes in one click.
- **See it in place**: the model at true size in 10 built settings (garden, shelf, mantel, porch, Thanksgiving, Christmas, desk, kitchen, Halloween, kids' room) with day / evening / night lighting, 8 real photo settings, or your own photo; 📷 save a picture.
- **Overhang view**: red where the model would print over thin air, orange where it's borderline.
- **Measurements**: size in mm and inches, volume, overhang area, how much touches the bed, how stable it is, number of colors, flat tops.
- **Orientation finder**: scores every way to place the model and marks the **lowest risk** one. Click to try each.
  Each option says what it does to the look (the visible top and sides printed smooth, or on supports), and the pick
  keeps a display piece's top off supports instead of flipping it to save support underneath.
- **Safety checks**: catches settings that wouldn't work (temperatures, cooling, supports, flow) and fixes many automatically.
- **Heavy-model fix**: very detailed models that would slice slowly can be simplified with one click (undoable).
- **"These parts fit together"**: keeps sizes exactly as designed for snap-fit and multi-part models.
- **Clean-release supports**: the support interface in the opposite material (PETG under PLA, PLA under PETG), with
  supports set up for it (no gap, solid interlaced roofs, wide normal supports, prime tower) so undersides come out
  almost flawless.


<img src="images/20-see-it-in-place.jpg" alt="The rocket at true size in a Christmas setting" width="640">

## AI recommendations

- **Get recommended settings**: Claude looks at the model, a real slice, your printer, your past prints and what the part is for, then lists what to change, with a plain-English reason for each.
- **Quality ↔ Speed slider** with ready-made "recipes" from fine to fastest.
- Untick any change; **copy a checklist**; **save as Orca presets** to reuse on other models.
- **Free chatbot mode**: no API key needed; copy and paste with ChatGPT, Claude or Gemini.
- **Choice of Claude model**: Sonnet (balanced), Opus (best), Haiku (cheapest), or any model ID.


<img src="images/03-recommendations.jpg" alt="Recommendations, each with a reason" width="640">

## Compare versions

- Real slices of **Original, Recommended, Finest, Fine, Fast, Fastest**, side by side.
- For each: **how it looks**, **how strong**, **print time**, **filament**, layers, tool changes, peak flow.
- Warnings when a version takes much longer, with what causes it.
- **Whole project**: for files with several plates, slice every plate and get the total print time per version (with progress and Cancel).

<img src="images/04-compare-slices.jpg" alt="Compare slices" width="640">

## Save and print

- **Save as 3MF** with the settings built in (opens straight in Snapmaker Orca).
- **Send to printer**: pick a Snapmaker U1 on your network, see what's loaded in each toolhead, map filaments, upload and start.
- **Open in slicer**: opens it in Snapmaker Orca; edits you save there come back to the app.
- **Save G-code** for a USB stick or Fluidd/Mainsail upload.
- **MakerWorld and Bambu Lab files**: converted for the U1 automatically, keeping the designer's settings, and **text labels stay editable** in Snapmaker Orca (converted to Orca's own text format).
- **Export for Bambu Lab**: a Bambu Studio project of your tuned model, ready for MakerWorld.
- **Batch convert**: convert a whole folder of models for your printer.
- **Print names** that voice assistants read out nicely ("White Rocket").

## Color remix

- **Swap colors**: keep the model's painting and give each color another filament you own: by hand, **Closest match**, **Shuffle** (free), or schemes the AI suggests; keeps every color in one material and shows which material (PLA, PETG…) matches best. Live 3D preview; color mixes follow.
- **Recolor by parts**: the AI finds a model's parts (body, eyes, fins…); you check and correct them by clicking or brushing.
- New **color schemes** in styles like Realistic, Fun, Galaxy, Color Shift, Pastel, Monochrome and Holiday, using **only filament you own**.
- Optional **extra colors** with a pause to swap spools mid-print.
- **Apply** paints the colors in and sets the toolheads; **Undo** puts it back.
- **Color mixer**: every color your toolheads (and spools from your library) can make as Snapmaker Orca "Full Spectrum" layer blends of 2–3 filaments; **Find a color** gives the closest blend to any color you want (and which spool would get closer); **Top coat** previews an opaque base glazed with 1–8 layers of a see-through filament using each filament's TD. **Add to this print** writes the blend into the 3MF as a new mixed filament and can set an object or part to print with it.


<img src="images/07-remix-schemes.jpg" alt="AI color schemes using filament you own" width="640">

## Filament library

- Every filament and spool you own, with **product photos**, color swatches, brand, material, finish and price.
- **Spool tracking**: sealed, opened, drying, loaded, empty; grams left; where it's stored; history.
- **Weigh-ins**: enter the scale reading, the app subtracts the empty spool.
- **Scan spool tags (NFC/RFID)**: tap a Bambu Lab, Snapmaker, Creality, QIDI, Anycubic or ELEGOO spool (or OpenSpool, OpenTag3D, SpoolEase, TigerTag) and that spool opens, or is added with its brand, material, color, weight and temperatures filled in from the tag. Works with USB NFC readers (ACR122U, ACR1252U, Cryptnox, HID Omnikey…), an Arduino with a PN532 shield, or a PN532 board.
- **On your phone** (iPhone and Android, home Wi-Fi): pair with a QR code, then look up, update and add filament from the phone's browser (Home Screen app). Changes sync live with the PC. Spool labels get a QR code that opens the spool; stickers the app writes open it with a tap; scans on the PC's reader show up on the phone. Optional secure address for scanning inside the page (camera; NFC on Android).
- **Write your own filament to NFC stickers** (OpenSpool or OpenTag3D on NTAG215/216), linked to the spool so scanning it opens that spool. Other tools that read OpenSpool understand it too. Brand tags are never written.
- **Batch NFC cards, one per filament**: write a card for every filament in stock in rack order (type, then rainbow color), each one checked by reading it back, hands-free: hold a blank card, tap it again, and the next filament comes up. Check marks, progress bars and live stats show how it's going; scanning a card opens its filament.
- **Library PDF catalog**: your filament as a designed catalog (cover with all your colors, contents, a section per type in rack order, color index; click any cover dot or index color to jump to that filament) with the details you pick, 3 layouts and 10 themes, or a theme Claude designs from your logo. Optionally kept in your Google Drive and updated 10 minutes after your last change, in the same file, so its share link always shows your current library.
- **Add from a screenshot** of any order page, receipt or product page (read by Claude), with photos cut out automatically and **missing photos found online** from the brand's store.
- **Add from your Amazon orders**: reads your Amazon order history (22 stores; you sign in yourself in the app's own window, and it only reads) and lists the filament you bought, with each color of a multi-color pack read by Claude. An optional **daily check** finds new filament orders (a Windows notice and a badge; you confirm before anything is added) and marks spools on order as in stock when they're delivered. After an import a summary shows what was added. Spools on order have a **📦 Arrived** button, and a week after the order the app asks whether they came (Yes / Not yet: asked again weekly / Order was cancelled: removed).
- **Manufacturer print settings** and Snapmaker Orca presets for many brands.
- **Prices**: average cost per roll, a graph of what you paid for each roll, and **Check prices now** (Claude web search) for current prices and sales below what you last paid; camelcamelcamel and Keepa links for Amazon price history.
- **When you last added spools**: dashboard tiles for the last spools added from an order and by hand, with the list behind each.
- **Color gaps**: finds the medium and large holes in your on-hand colors (per material, filtered by finish), ranks the colors that would fill the most, and (Claude web search, Amazon first) finds products for the top 10 with checked links, prices and product photos.
- **Dashboard**: totals, value, average per roll, what's running low, what's cheaper now, what's loaded in each printer.
- **Spool labels** with a preview: 10 Avery sheet formats (rectangles, squares, rounds), PLS171 / Spartan R009 and S003, any custom sheet, or label-printer rolls, each filament type on its own sheets in rainbow color order, start on a partly used sheet, line-up nudge, **CSV export**, **backups** (daily automatic copies too).
- **What to buy**: when a model needs colors you don't own, the closest ones you have and shop links.


<img src="images/09-filament-library.jpg" alt="The filament library" width="640">

## Print Monitor

- **Every printer at a glance**: a bar on the main screen with each print's thumbnail, progress, time left and end time.
- **Print Monitor window**: live cameras (a printer's second, USB camera too: click the video to switch, or rotate between them every 10–300 s; flip any camera left–right or upside down; chamber temperature, exhaust fan and part fan shown on the video; its own zoom level, separate from the main window), preview pictures drawn from the G-code (whole model and layer by layer), progress and layers, started / elapsed / time left / estimated duration / end time, toolheads with filament colors, bed, enclosure, fans, lifetime totals; pause / resume / cancel (confirmed); timelapse videos; a final photo of every print taken at 99 %.
- **Toolhead health**: every toolhead's toolchanges, retries, failed toolchanges and fan faults from the printer's own counters, recorded with dates; OK / Watch / Alert per toolhead with the reasons and what to check, a timeline, alerts when one gets worse, and "I cleaned it" to start counting again.
- **Alerts**: Windows notifications, phone push (ntfy) and email (progress emails with a camera photo; a "ready to remove" email with the final photo once the bed has cooled).
- Any Klipper / Moonraker printer; Snapmaker U1 extras (built-in camera keep-alive, four toolheads, timelapses). Keeps watching from the tray; can start with Windows. On paired phones too. Replaces U1 Studio and the Home Assistant dashboard scripts.


<img src="images/18-print-monitor.jpg" alt="The Print Monitor" width="640">

## Print history and troubleshooting

- **Print history** from your printers, as cards grouped by day: the slicer's picture of each print (click it to see it big), a colored status, print time, and the filament colors and weight. Click a card for the full details and to rate it so future advice learns from it. Filter by status and printer, search by name, and see a summary of the prints shown (success rate, hours, filament). Each print's final camera photo and timelapse video (from the Print Monitor and the printer) open from its card, with full screen and save; timelapses are downloaded first so they play smoothly. **🔁 Print again…** reads the exact G-code back from the printer it ran on, checks it, and sends it to that printer or any other (pick the toolheads, then Start print). Cancelled and failed prints show the layer and height they stopped at, and where to cut the model to print just the rest; **✂ Print the rest…** makes that cut for you (a new 3MF with the top part of every object on the plate, ready for Snapmaker Orca).
- **Print stats**: success rate, hours printed and wasted, filament used and wasted with its cost, each printer’s cancel and fail rate, a start-to-finish timeline of every print and each printer’s prints over time (metric or imperial).
- **Print report**: a summary of the prints you pick (status, time, filament, colors, pictures, “≈ a school bus” comparisons) or a detailed report with each print's settings (quality, strength, speed, support, multi-material, temperatures) read from its G-code; print it or save it as a PDF.
- **Print certificates**: a colorful one-page certificate for a single print to give with it (Fancy, Professional, Kids’ toy, Christmas gift, Mistletoe, Winter tree, Gingerbread, Wrapped presents, Reindeer, Snowman, Birthday gift or Rainbow), with a photo from the PC, your phone (QR code) or the printer camera (rotate and straighten it), the filaments used (from your filament library, or matched to a color picked on the photo with an eyedropper), a name, To and From (with the words under From of your choice: Love, XOXO, With love from… or your own), the sentence under the name (your own words, or “were” for two or more things), a message, its start and finish times and its stats. **AI ideas** suggests fun names and sayings for the model; **Touch up photo** adjusts exposure, contrast, colors and sharpness, removes the background with an AI model on your PC (a clean cut-out on the certificate), and has an Auto-fix, all with a live preview.
- **Settings per object**: multi-plate and multi-object files keep different settings for different objects in one 3MF (Orca's per-object settings). "Analyze all objects" gets AI advice for each different object (copies and near-identical ones once), shows the cost first, and merges everything into one file.
- **Troubleshooter**: paint where a print failed, pick the symptoms, add photos; the AI reads the printed G-code at that spot and gives likely causes and fixes. **Save fixed 3MF** saves a copy of the model with the chosen fixes built in, ready to print from Orca.
- **Photos straight from your phone**: scan the troubleshooter's QR code and take the pictures with your phone's camera; they appear in the troubleshooter by themselves over your home Wi-Fi (no cloud storage, no app).


<img src="images/23-print-stats.jpg" alt="Print stats" width="640">

<img src="images/25-certificate.jpg" alt="A print certificate" width="560">

## Prints Library

- **Every print file in your folders in one place**: 3MF, STL, G-code and sliced .gcode.3mf files (also inside zips) from the folders you pick, without the other files. New and changed files show up by themselves.
- **A real picture of each model**, drawn by the app in its filament colors (not just the last plate sliced), plus a **picture of every plate** for multi-plate files, with a plate count badge. Hover a plate to see it big; open **3D** to turn the model around.
- **Groups of related files**: one download folder or zip, similar names ("Dragon v2", "Dragon - head"), an STL and the project that uses it, and the G-code sliced from a project. Generic names (like Meshy's numbered downloads) are never grouped by name. Drag cards together, take files out, or rename a group.
- **AI sort** (optional, your API key): Claude looks at every file's picture and name to group the same design under different names, languages or camera angles, translate file names to English, and sort everything into kinds of things ("Toolhead Service Stations") under categories. Shows the cost first; later runs only look at new files.
- **Sort** by date modified or created, name, size, plates or print time; **search** names, objects, designers and notes; filter by type.
- **Duplicates** without trusting file names: **exact copies** (same bytes, with the space they waste) and the **same model** in different files (same 3D shape, such as an STL and its 3MF). Nothing is deleted unless you choose Move to Recycle Bin.
- **Favorites, notes, collections** (drag cards onto them) and a **✓ Printed** mark from your printers' history.
- **Open in Snapmaker Orca or Bambu Studio, Load into the Advisor** (3MF and STL) or **Show in folder**.

## Costs, privacy and help

- **AI spending**: the cost of every AI request, this month's total in the top bar, details by feature in Settings, and a link to your API keys page in the Claude Console for the key's total cost.
- **Everything stays on your computer**; your API key is encrypted.
- **Step-by-step guide**, "?" tips, and an experience setting (from "brand new" to "expert").
- **3D printing words explained**: for beginners, words like brim, infill or purge are underlined; hover for a plain explanation with a drawing. The **Glossary** button lists about 50 words, searchable.
- **Sessions**: your work is saved as you go and comes back after a restart; export a session to share.
