# 3D Print Monitor

Watch all your 3D printers in one window: live cameras, what's printing and when it ends, timelapse videos, a final
photo of every print, toolhead health and alerts on your PC, your phone or by email.

It's the **Print Monitor** of [AI 3D Print Advisor Studio](https://github.com/jtroberts83/AI-Print-Advisor-Studio) on
its own, for people who just want to watch their printers: no AI, no API keys to buy, no slicer.

## Which printers

Any printer running **Klipper with Moonraker** (the API that Mainsail and Fluidd use): Snapmaker U1, Voron, RatRig,
Creality K1 / K2 and Sonic Pad, Elegoo Neptune 4, Qidi, Sovol and others.

- **Snapmaker U1**: its built-in camera (kept awake with the printer's API key), a second USB camera, four toolheads
  with their filament colors, timelapses and toolhead health.
- **Other Klipper printers**: the camera set up in Mainsail / Fluidd (snapshot or MJPEG), with a second camera if
  there is one, every extruder, bed and chamber temperatures, fans, layers and time left. Timelapses show up when the
  printer records them with Moonraker's timelapse plugin.

Bambu Lab, Prusa (PrusaLink / Connect) and OctoPrint printers use other APIs and aren't supported.

## What it shows

- **All printers**: every printer side by side, with its camera, progress, time left and toolheads, and your lifetime
  print hours.
- **One tab per printer**: the live camera (click it to switch to a second camera; rotate between them; flip it
  left-right or upside down; the chamber temperature and fans on the video), the slicer's picture, the model from
  another angle and layer by layer, started / elapsed / time left / end time, every toolhead, bed, chamber, fans,
  speed, and pause / resume / cancel (each one asks first).
- **Timelapses**: each printer's timelapse videos, to play or download.
- **Final photos**: a photo of every print taken at 99 %, while it's still on the bed, kept on your PC.
- **Toolhead health** (Snapmaker U1): every toolchange's retries and failures per toolhead, with a warning when one
  gets worse, so you can clean a dock before a print fails.
- **Settings**: your printers and their cameras, temperatures in °F or °C, and alerts.

Alerts: print started, paused, error, cancelled, final photo, finished, cooled and ready to remove, toolhead warning.
Each can go to **Windows notifications**, your **phone** (the free [ntfy](https://ntfy.sh) app) and **email** (with
progress emails and camera photos at the steps you pick). It keeps watching from the tray when the window is closed,
and can start with Windows.

## Install

1. Download `3D-Print-Monitor-win-x64.zip` and extract it (right-click → **Extract All**).
2. Open **3D Print Monitor.exe** in the extracted folder.
3. In **Settings**, click **+ Add a printer**, type its address (for example `192.168.1.50` or `voron.local`) and
   click **Test connection and find the camera**. It checks the printer, picks its camera and reads the printer's API
   key from it (Moonraker gives it to computers on your home network). If the printer doesn't give it, type it in
   the API key box; a Snapmaker U1 needs it for its camera, most other printers don't need one.
4. Click **Save settings**. Your printers appear on **All printers**.

Windows 10 or 11, 64-bit. Your settings, photos and printer history are kept in `%APPDATA%\3D Print Monitor`. API
keys, the ntfy token and the mail password are encrypted there with Windows' own protection for your user account.
Nothing is sent anywhere except to your printers and to the alert services you switch on.

## For developers

The monitor is the same code as in AI 3D Print Advisor Studio (`src/monitor`, `renderer/monitor`), copied here so
this app can be built and changed on its own. This folder adds `main.js` (window, tray, settings), `preload.js`,
`renderer/settings.js` (the Settings page) and `build.py`.

- Run from source: `npm install` then `npm start` (Electron 45 and ws).
- Tests: `npm test` (Node 20+), or with Electron's Node: `ELECTRON_RUN_AS_NODE=1 electron --test test/`.
- Build the Windows zip: `python build.py --electron <electron-v45-win32-x64, unzipped> --ws <ws .tgz or folder>
  --rcedit <rcedit.exe> --out <folder>`.

License: AGPL-3.0 (see the repository's `LICENSE`). See `THIRD-PARTY-NOTICES.md`.
