# Third-party notices

3D Print Monitor is licensed under the GNU Affero General Public License v3.0 (see `LICENSE`). It is the Print Monitor
of [AI 3D Print Advisor Studio](https://github.com/jtroberts83/AI-Print-Advisor-Studio), by the same author, and it
includes or is built with the following third-party software.

| Component | Used for | License |
|---|---|---|
| [Electron](https://www.electronjs.org/) 45 (with Chromium and Node.js; their notices are in `LICENSE` and `LICENSES.chromium.html` next to the program) | Desktop app runtime | MIT |
| [ws](https://github.com/websockets/ws) 8.23.1 | Talking to printers over Moonraker's websocket | MIT |

## Print Monitor

`src/monitor/` and `renderer/` are a port of **U1 Studio** and of the scripts and automations in the
**Snapmaker U1 Home Assistant dashboard** (camera keep-alive, G-code preview, final snapshot, print-finished and
progress emails), by the same author. `renderer/derive.js`, `icons.js`, `comparisons.json` and `monitor.css` are
copied from U1 Studio's web app.

## Trademarks

Snapmaker and Snapmaker U1 are trademarks of Snapmaker. Klipper, Moonraker, Mainsail, Fluidd, Voron, RatRig, Creality,
Elegoo, Qidi and Sovol are names or trademarks of their owners. This project is not affiliated with or endorsed by any
of them.
