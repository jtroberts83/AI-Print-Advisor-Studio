# Cheat sheet

One page. Print it or keep it open next to the app. Printable versions: [1-page PDF](cheat-sheets/AI-3D-Print-Advisor-Cheat-Sheet-1-page.pdf) · [booklet PDF with every word and picture](cheat-sheets/AI-3D-Print-Advisor-Booklet.pdf).

## The 6 steps to a good print

| # | Do this | Where |
|---|---|---|
| 1 | **Open** your `.3mf` (drag it in, or **Open 3MF**) | top right |
| 2 | **✎ Change toolheads**, set T1–T4 to the filament you'll load, **✓ Done** | left: Toolheads and materials |
| 3 | Click **Overhangs**, then pick the **"lowest risk"** orientation | above the model · left: Orientation |
| 4 | Slide **Quality ↔ Speed**, say what it's for | left: What matters more? |
| 5 | **Get recommended settings**, untick what you don't want | left, then right: Recommendations |
| 6 | **Save as 3MF** or **Send to printer…** (checked so it can't leave the bed) | right |

Optional: **Compare slices** (right) to see Fine / Fast / Recommended side by side first.

## Buttons at the top

| Button | Does |
|---|---|
| **AI $…** | What the AI cost this month. Click for details. |
| **Filament** | Your filament library. **Back to model** returns. |
| **Guide** | Step-by-step guide, on or off. |
| **Find models** | The best free and paid model sites (Snapmaker Space first). |
| **Glossary** | Every 3D printing word explained, with a drawing. |
| **Open 3MF** | Open a model. |
| ⚙ | Settings: API key, printers, slicer, experience level, phone access, spool tags, Print Monitor. |

## Mouse

| | |
|---|---|
| **Drag** | Turn the model |
| **Scroll** | Zoom |
| **Right-drag** | Turn while painting (Color remix, troubleshooter) |

## Common problems → what to try

| Problem | Try |
|---|---|
| Lots of **red** in Overhangs | Pick another **orientation**; if still red, keep **supports** on. |
| Print **comes loose** / falls over | Choose an orientation with more **bed contact**; accept the **brim** the app suggests. |
| **Spaghetti** mess | Usually overhangs without supports, or a print that came loose. Use the **troubleshooter**. |
| **Stringing** (hairs between parts) | Dry the filament; the troubleshooter suggests retraction/temperature changes. |
| Takes **too long** | Slide toward **Speed**, or pick **Fast** in Compare slices. |
| Looks **rough** | Slide toward **Quality**, or pick **Fine**. |
| Print **stopped partway** | **Print history** shows the height it stopped at; **✂ Print the rest…** makes a 3MF of the top part. |
| MakerWorld file shows **warnings in Orca** | Open it in this app first; it converts it for the U1 (text labels stay editable). |
| "Snapmaker Orca wasn't found" | Settings → **Browse** to `snapmaker-orca.exe`. |
| AI button does nothing / asks for a key | Settings → paste your **API key**, or choose **Free chatbot**. |
| Windows says **"protected your PC"** | **More info → Run anyway**. Or before extracting: zip → right-click → **Properties** → **Unblock** (see FAQ). |

## Color remix in 5 clicks

**Swap colors:** **Color remix…** → **Shuffle** or **Closest match** (or pick each color) → **Apply to model**.
**By parts:** **Parts** → **Identify parts with AI** → **Confirm parts** → pick styles → **Generate** → **Apply to model**.

## Filament

**+ Add filament** (type it) · **📷 From screenshot** (drop or Ctrl+V an order page) · **your Amazon orders** · tap an **NFC spool tag** · **Find missing photos online**. Also: prices, **Color gaps** (which colors to buy next), labels, and your library on your phone.

## See how it will look

**Compare slices** (real slices side by side) · each toolhead's **finish** (silk, matte, glow…) with **⟳ Spin** · **🌀 Fuzzy skin** · the **🏠** picker at the bottom of the 3D view puts the model at true size on a shelf, a mantel or your own photo, day or night (**📷 Save picture**).

## Your prints

**Print history** (right): rate prints so advice learns · **📊 Stats…** · **📄 Report…** (print or PDF) · **🏅 Certificate…** to give with a print · **Troubleshoot…** a failed one. The **Print Monitor** watches every printer: cameras, time left, timelapses, alerts.

## Words

**Overhang**: printed over air · **Supports**: scaffolding you break off · **Brim**: sticky ring around the base · **Infill**: inside pattern (10–20%) · **Walls**: outer shell lines (2–3) · **Layer height**: 0.08 smooth … 0.28 fast. More in the [glossary](USER-GUIDE.md#glossary).

**Don't know a word?** Hover over any word with a dotted underline in the app, or click **Glossary** at the top.

## Why a print can still fail

The app picks settings; these happen outside it:

- **Damp filament.** Most filament soaks up moisture from the air (PETG, TPU and nylon most). Wet filament strings, pops, looks rough and prints weak. Dry it (a filament dryer, or your printer's drying function), and store it sealed with desiccant.
- **The room.** Cold rooms, drafts (fans, windows, air vents) and temperature swings cause warping, cracks and prints coming loose. ABS and ASA need an enclosure.
- **The filament itself.** Brands and even colors of the same material print differently. Check the temperatures on the spool's label.
- **The printer.** A dirty or uneven bed, a worn or partly clogged nozzle, loose belts or skipped calibration cause failures no setting fixes. Clean the bed (dish soap and water, or isopropyl alcohol) and run the printer's calibration now and then.
- **The model.** Very thin walls, a tiny footprint on the bed or a broken mesh can fail whatever the settings.

**AI can make mistakes**, especially with little to go on. Tell it what the part is for, describe problems in the troubleshooter and add photos. The app's safety checks catch settings that wouldn't work, but read each change before printing, and do a small test print when it matters.
