<div align="center">

# AI 3D Print Advisor Studio

**Get great 3D prints on the first try.**<br>
A free Windows app for the **Snapmaker U1** and **Snapmaker Orca** that checks your model, recommends the right settings with AI, and shows you how the print will look before you print it.

[![Latest release](https://img.shields.io/github/v/release/jtroberts83/AI-Print-Advisor-Studio?label=download&color=2bb3c0)](https://github.com/jtroberts83/AI-Print-Advisor-Studio/releases/latest)
[![Windows 10 / 11](https://img.shields.io/badge/Windows-10%20%7C%2011-0078d4)](#-install)
[![License: AGPL-3.0](https://img.shields.io/github/license/jtroberts83/AI-Print-Advisor-Studio?color=6b7280)](LICENSE)
[![CodeQL](https://github.com/jtroberts83/AI-Print-Advisor-Studio/actions/workflows/codeql.yml/badge.svg)](https://github.com/jtroberts83/AI-Print-Advisor-Studio/actions/workflows/codeql.yml)
[![Release scan](https://github.com/jtroberts83/AI-Print-Advisor-Studio/actions/workflows/release-scan.yml/badge.svg)](https://github.com/jtroberts83/AI-Print-Advisor-Studio/actions/workflows/release-scan.yml)

[**⬇ Download**](https://github.com/jtroberts83/AI-Print-Advisor-Studio/releases/latest/download/AI-3D-Print-Advisor-Studio-win-x64.zip) &nbsp;·&nbsp;
[Features](docs/FEATURES.md) &nbsp;·&nbsp;
[User guide](docs/USER-GUIDE.md) &nbsp;·&nbsp;
[Cheat sheet](docs/CHEAT-SHEET.md) &nbsp;·&nbsp;
[FAQ](docs/FAQ.md) &nbsp;·&nbsp;
[Troubleshooting](docs/TROUBLESHOOTING.md)

<br>

<img src="docs/images/03-recommendations.jpg" alt="The app with a toy rocket stood upright and the AI's recommended settings, each with a plain-English reason" width="900">

</div>

---

## Why this app

Slicers have hundreds of settings, and most failed prints come down to a few of them: the wrong orientation, missing supports, a weak shell, a part that comes loose. **AI 3D Print Advisor Studio** looks at *your* model the way an experienced printer would, then tells you what to change and why, in plain words.

- 🔍 **Catches problems before you print**: overhangs, weak spots, risky settings, parts that would leave the bed.
- 🧠 **Recommends settings for this model**: Claude reviews the shape, a real slice, your printer and your past prints.
- 👀 **Shows you the result first**: real slices side by side, filament finishes, fuzzy skin, even the model on a shelf at true size.
- 🎨 **Recolors models with filament you own**, and keeps track of every spool.
- 🖨 **Sends, watches and learns from your prints**: live cameras, stats, reports and a troubleshooter for failures.

It's **completely free**, has **no account or server**, and is **made for beginners**: every recommendation explains itself, and printing words are explained the moment you hover over them.

---

## ✨ Highlights

<table>
<tr>
<td width="50%" valign="top">

### Recommendations that explain themselves
Pick **quality or speed**, say what the part is for, and get a short list of changes, each with a reason. Untick anything you don't want, then save, send or compare.

</td>
<td width="50%" valign="top">

### Compare real slices
**Original, Recommended, Fine, Fast** and more, sliced by Snapmaker Orca: how it looks, how strong it is, print time and filament, side by side. Multi-plate projects get a whole-project total.

</td>
</tr>
<tr>
<td><img src="docs/images/02-stood-upright.jpg" alt="The rocket stood upright, the lowest-risk orientation"></td>
<td><img src="docs/images/04-compare-slices.jpg" alt="Compare slices: Original, Recommended and Fast, with look, strength, time and filament"></td>
</tr>
<tr>
<td width="50%" valign="top">

### See it in place
Your model at **true size** on a mantel, desk, porch or holiday table, in **day, evening or night** light. Use 10 built settings, 8 photo settings or **your own photo**, then 📷 save a picture to share.

</td>
<td width="50%" valign="top">

### Fuzzy skin preview
Try every fuzzy skin setting before you print: on your model, on a **close-up sample** built the way Orca builds it, or as a **real slice** of the outer walls. One click adds the settings to your print.

</td>
</tr>
<tr>
<td><img src="docs/images/20-see-it-in-place.jpg" alt="The rocket at true size on a table in front of a Christmas tree"></td>
<td><img src="docs/images/21-fuzzy-skin.jpg" alt="The fuzzy skin window with a Voronoi close-up sample"></td>
</tr>
<tr>
<td width="50%" valign="top">

### Color remix
Swap a model's colors for **filament you actually own**: closest match, shuffle, or AI color schemes in styles like Realistic, Fun, Galaxy and Holiday. The AI can even find the model's parts so you can recolor by part.

</td>
<td width="50%" valign="top">

### Filament library
Every spool with **photos**, colors, location and grams left. Add filament from an order **screenshot** or your **Amazon orders**, tap **NFC spool tags**, track prices, and see which **colors you're missing**.

</td>
</tr>
<tr>
<td><img src="docs/images/07-remix-schemes.jpg" alt="Color remix: AI color schemes using filament from the library"></td>
<td><img src="docs/images/09-filament-library.jpg" alt="The filament library with product photos"></td>
</tr>
<tr>
<td width="50%" valign="top">

### Print stats and reports
Success rate, hours printed and **wasted**, filament cost, each printer's failure rate, and a timeline of every print. Print a **summary or detailed report** or save it as a PDF.

</td>
<td width="50%" valign="top">

### Print certificates
A one-page certificate to give with a print: 12 templates (Fancy, Kids' toy, Christmas gift, Birthday…), your photo, the filaments used, the print's stats and a message. **AI ideas** suggests names and sayings.

</td>
</tr>
<tr>
<td><img src="docs/images/23-print-stats.jpg" alt="Print stats: success rate, wasted time and filament, each printer, a timeline of prints"></td>
<td><img src="docs/images/25-certificate.jpg" alt="A Christmas gift certificate for a printed rocket"></td>
</tr>
<tr>
<td width="50%" valign="top">

### Fix failed prints
Pick a print from your printer's history, **paint where it failed**, choose the symptoms and add photos (straight from your phone). The AI reads the G-code that was printed at that spot and gives the likely causes and fixes. **Save fixed 3MF** builds them in.

</td>
<td width="50%" valign="top">

### Watch every print
A bar on the main screen shows each printer's progress and end time. The **Print Monitor** adds live cameras, layer-by-layer previews, temperatures, timelapses, a photo of every finished print, and alerts by Windows notification, phone or email.

</td>
</tr>
<tr>
<td><img src="docs/images/13-troubleshooter.jpg" alt="The troubleshooter's diagnosis of a failed print"></td>
<td><img src="docs/images/18-print-monitor.jpg" alt="The Print Monitor with live cameras"></td>
</tr>
</table>

### And much more

| | |
|---|---|
| **Model checks** | Overhang view, measurements, an **orientation finder** that keeps a display piece's visible top off supports, safety checks, a one-click fix for very heavy models, and **"these parts fit together"** for snap-fit models. |
| **Supports** | **Clean-release supports**: the support interface in the opposite material (PETG under PLA) for almost flawless undersides. |
| **Filament finishes** | See silk, matte, translucent, glow-in-the-dark, chrome and galaxy filament in 3D, with ⟳ Spin and ☾ Lights off. |
| **Saving and printing** | Save as 3MF (opens in Snapmaker Orca), **Send to printer** with filament mapping and a preview of the sliced print, Save G-code, batch-convert a folder. Every send is checked so a print can never leave the bed. |
| **MakerWorld and Bambu Lab** | Converts Bambu Lab files for the U1, keeping the creator's tuning **and editable text labels**. Exports Bambu Studio projects of your U1 models to share on MakerWorld. |
| **Multi-object files** | Different settings for different objects in one 3MF; **Analyze all objects** gets advice for each. |
| **Print history** | Every print as a card with its picture, status, time and filament, grouped by day. Rate prints so advice learns from them. Cancelled and failed prints show where they stopped, and **✂ Print the rest…** makes a 3MF of just the unprinted part. |
| **Prints Library** | Every 3MF, STL and G-code in your folders (and zips) as cards with a drawn picture of the whole model, a picture of each plate and a plate count. Related files are grouped, duplicates found by content (not name), with favorites, notes, collections, a printed mark and open in Orca, Bambu Studio or the Advisor. |
| **Spool tags (NFC)** | Tap Bambu Lab, Snapmaker, Creality, QIDI, Anycubic or ELEGOO spools on a USB reader or an Arduino + PN532 to open or add them; write your own filament to blank stickers. |
| **On your phone** | Pair once with a QR code; your filament library and the Print Monitor open in the phone's browser on your home Wi-Fi. |
| **Amazon orders** | Reads your filament orders (you sign in yourself, read-only) and adds the spools; a daily check marks deliveries as in stock. |
| **Learning** | A guided tour on a sample rocket, hover-help with drawings for about 50 printing words, a Glossary, and a printable [cheat sheet](docs/cheat-sheets/AI-3D-Print-Advisor-Cheat-Sheet-1-page.pdf) and [booklet](docs/cheat-sheets/AI-3D-Print-Advisor-Booklet.pdf). |

The full list is in **[Features](docs/FEATURES.md)**.

---

## 📥 Install

**You need:** Windows 10 or 11 (64-bit) and [Snapmaker Orca](https://www.snapmaker.com/) (Snapmaker's free slicer). For AI help, either an Anthropic API key (a few cents a request) or any free chatbot.

1. Download **[AI-3D-Print-Advisor-Studio-win-x64.zip](https://github.com/jtroberts83/AI-Print-Advisor-Studio/releases/latest/download/AI-3D-Print-Advisor-Studio-win-x64.zip)** from the [latest release](https://github.com/jtroberts83/AI-Print-Advisor-Studio/releases/latest).
2. Right-click the zip → **Properties** → tick **Unblock** → **OK**. This avoids the "Windows protected your PC" warning.
3. Right-click → **Extract All…** to a folder you'll find again, such as **Documents**.
4. Double-click **`AI 3D Print Advisor Studio.exe`**. Keep the `app` folder next to it.

<p align="center"><img src="docs/images/26-splash.webp" alt="The splash screen: the app's name and version, a vase printing layer by layer, and what the app is loading" width="600"></p>

The app opens with a splash screen that shows what it's loading. On first start the app asks about your experience, offers an optional **10-minute guided tour**, and helps you connect the AI and Snapmaker Orca. **Updates install themselves** with one click: only releases that passed the virus scan are installed, and every download is checked against its published checksum.

<details>
<summary><b>"Windows protected your PC"?</b></summary>

That's normal for free apps from small developers without a paid code-signing certificate. Click **More info → Run anyway**, or do the **Unblock** step before extracting. To check the files first, see [Security](#-security).
</details>

<details>
<summary><b>Uninstall</b></summary>

Delete the app's folder. Your settings, filament and history are in `%APPDATA%\AI 3D Print Advisor Studio`; delete that too to remove everything.
</details>

---

## 💸 Free, with no middleman

- **The app is free**: no subscription, license, account or ads.
- **AI with your own key** (recommended): pay-as-you-go with Anthropic. A typical analysis costs **about 4–20¢**, so $5 of credit lasts a long time. The app shows an estimate before each request, and the **AI** counter in the top bar shows this month's total.
- **Or pay nothing**: **free chatbot mode** gives you a prompt to paste into ChatGPT, Claude or Gemini, and you paste the answer back.
- **Direct from your PC to Anthropic**: there's no server or developer in between, and nobody else sees your key, models or data.

---

## 🔒 Privacy

- **Everything stays on your computer**: settings, filament, print history and models. No account, no server of ours.
- **Your API key** is encrypted with Windows' own data protection and is only sent to Anthropic.
- **Nothing goes to the AI unless you click an AI button.** Then it sends the model's measurements, a few pictures, the slicer settings and your recent print history.
- **Google Drive (optional, off until you sign in):** only the filament library PDF is uploaded, to your own Drive, and the app can only see the files it made. Its sign-in is kept encrypted like the API key.
- **Printers** are reached directly on your home network. Anything that would change a running print (pause, resume, cancel) asks you first.
- **No tracking, ads or analytics.**

---

## 🛡 Security

The app is open source, and every release is checked before it's published:

| Check | What it does |
|---|---|
| **CodeQL** | GitHub's code scanner looks for security bugs on every change. |
| **Dependency audit** | Checks every library against known vulnerabilities (CVEs). |
| **Secret scan** | Makes sure no passwords or keys are ever committed. |
| **Release scan** | Every release zip is virus-scanned with ClamAV, and its SHA-256 checksums are published with it. |

To check a download, run `Get-FileHash .\AI-3D-Print-Advisor-Studio-win-x64.zip` in PowerShell and compare the result with `SHA256SUMS.txt` on the release page. Found a problem? See [SECURITY.md](SECURITY.md).

---

## 📚 Documentation

| | |
|---|---|
| [**User guide**](docs/USER-GUIDE.md) | Step by step, from your first model to a finished print. |
| [**Features**](docs/FEATURES.md) | Everything the app can do, in one list. |
| [**Cheat sheet**](docs/CHEAT-SHEET.md) | One page, also as a printable [PDF](docs/cheat-sheets/AI-3D-Print-Advisor-Cheat-Sheet-1-page.pdf) and [booklet](docs/cheat-sheets/AI-3D-Print-Advisor-Booklet.pdf). |
| [**FAQ**](docs/FAQ.md) · [**Troubleshooting**](docs/TROUBLESHOOTING.md) | Common questions and fixes. |
| [**Changelog**](CHANGELOG.md) | What's new in every version. |

---

## 🛠 For developers

- Built with **Electron 45**: `main.js` (the app), `preload.js` (the bridge to the window), `renderer/` (the screens), `src/` (slicing, checks, AI, printers, filament).
- **Run from source:** install [Node.js](https://nodejs.org/) 22+, then `npm install` and `npm start`.
- **Tests:** `npm test` (Node's built-in test runner).
- **Build a release** (Windows): `python tools/build_release.py --electron <official Electron build, unzipped> --rcedit <rcedit.exe> --out <folder> …`. See the notes at the top of the script. Releases use Electron's own checksum-verified Windows build.
- The guided tour replays answers recorded from the real app (`preload-demo.js`). The sample rocket is generated by `tools/make_demo_rocket.py` and is public domain (CC0).

---

<div align="center">

**[AGPL-3.0](LICENSE)**: free to use, study, change and share. If you share a changed version, share its source too.

<sub>Not affiliated with Snapmaker, Bambu Lab, Anthropic or MakerWorld. Product names belong to their owners.</sub>

</div>
