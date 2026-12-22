// 3D Print Monitor's Settings page (#/settings): printers and their cameras, general options, alerts.
// Saved by the app (main.js: pm-save) in its config.json; API keys, the ntfy token and the mail password are encrypted
// there and never come back to this page (only "saved").
(function () {
  'use strict';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const EVENTS = [['start', 'Print started'], ['paused', 'Paused'], ['error', 'Printer error'], ['cancelled', 'Cancelled'], ['snapshot', 'Final photo taken'],
    ['complete', 'Finished (bed still hot)'], ['ready', 'Done and cooled: ready to remove'], ['toolhead', 'Toolhead health warning']];
  const MILES = [1, 10, 25, 50, 75, 90];
  const CAMS = [['u1', 'Snapmaker U1’s built-in camera'], ['snapshot', 'A picture address (webcam snapshot)'], ['mjpeg', 'A video stream address (MJPEG)'], ['off', 'No camera']];

  window.PMSettings = function mount(el, { toast, refresh }) {
    const api = window.advisor;
    let S = null, dirty = false;
    el.innerHTML = '<div class="empty">Loading settings…</div>';
    const $ = (q) => el.querySelector(q), $$ = (q) => [...el.querySelectorAll(q)];

    function printerRow(p = {}, i = 0) {
      const cam = p.camera || {};
      return `<div class="card pmrow" data-row>
        <div class="pmrow-top">
          <label class="pmf"><span>Name</span><input type="text" data-f="name" value="${esc(p.name || '')}" placeholder="e.g. Office U1" maxlength="60"></label>
          <label class="pmf grow"><span>Address</span><input type="text" data-f="url" value="${esc(p.url || '')}" placeholder="e.g. 192.168.1.50 or voron.local" data-was="${esc(p.url || '')}"></label>
          <label class="pmf"><span>API key ${p.hasKey ? '<small class="muted">· saved</small>' : '<small class="muted">· if needed</small>'}</span><input type="password" data-f="key" autocomplete="off" placeholder="${p.hasKey ? 'leave blank to keep' : 'optional'}"></label>
          <button type="button" class="btn ghost pmx" data-remove title="Remove this printer" aria-label="Remove printer ${i + 1}">✕</button>
        </div>
        <div class="pmrow-cam">
          <label class="check small"><input type="checkbox" data-f="watch" ${p.monitor !== false ? 'checked' : ''}> Watch this printer</label>
          <label class="pmf"><span>Camera</span><select data-f="cam">${CAMS.map(([v, l]) => `<option value="${v}" ${(cam.mode || 'u1') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <label class="pmf grow" data-camurl-wrap><span>Camera address</span><input type="url" data-f="camurl" value="${esc(cam.url || '')}" placeholder="http://192.168.1.50/webcam/?action=snapshot"></label>
          <label class="pmf"><span>Refresh (s)</span><input type="number" data-f="iv" min="0.25" max="10" step="0.25" value="${(cam.intervalMs || 1000) / 1000}" style="width:80px"></label>
        </div>
        <div class="pmrow-act">
          <button type="button" class="btn" data-test>Test connection and find the camera</button>
          <button type="button" class="btn ghost" data-ka>Test the U1 camera wake-up</button>
          <span class="small pmstatus" data-status></span>
        </div>
      </div>`;
    }
    function syncRow(row) {
      const m = row.querySelector('[data-f="cam"]').value;
      row.querySelector('[data-camurl-wrap]').hidden = !(m === 'snapshot' || m === 'mjpeg');
      row.querySelector('[data-ka]').hidden = m !== 'u1';
    }
    function render() {
      const m = S.monitor, n = m.notifications;
      el.innerHTML = `<div class="pmset">
        <h2>Settings</h2>
        <section>
          <h3>Printers</h3>
          <p class="muted small">Any 3D printer running <b>Klipper with Moonraker</b> (the API Mainsail and Fluidd use): Snapmaker U1, Voron, RatRig, Creality K1 / K2 and Sonic Pad, Elegoo Neptune 4, Qidi, Sovol and more. Type its address and click <b>Test connection</b>: it checks the printer, picks its camera and reads its API key from it. If a printer doesn’t give its key, type it in (a Snapmaker U1 needs it for its camera; most other printers don’t need one).</p>
          <div id="pmPrinters">${S.printers.map((p, i) => printerRow(p, i)).join('')}</div>
          <button type="button" class="btn" id="pmAdd">+ Add a printer</button>
        </section>
        <section class="card pmcard">
          <h3>General</h3>
          <div class="pmgrid">
            <label class="pmf"><span>Temperatures in</span><select id="pmUnits"><option value="F" ${m.units !== 'C' ? 'selected' : ''}>°F</option><option value="C" ${m.units === 'C' ? 'selected' : ''}>°C</option></select></label>
            <label class="pmf"><span>Final photo at progress (%)</span><input type="number" id="pmSnap" min="50" max="100" step="0.5" value="${m.snapshot_progress}"></label>
            <label class="pmf"><span>Safe-to-remove bed temperature (°C)</span><input type="number" id="pmSafe" min="20" max="80" step="1" value="${m.safe_bed_c}"></label>
            <label class="pmf"><span>Layer preview every (minutes)</span><input type="number" id="pmPrev" min="1" max="60" step="1" value="${m.preview_minutes}"></label>
          </div>
          <label class="check"><input type="checkbox" id="pmTray" ${m.keepInTray !== false ? 'checked' : ''}> Keep watching from the tray (by the clock) when the window is closed, for alerts and the final photo</label>
          ${S.canStartWithWindows ? `<label class="check"><input type="checkbox" id="pmLogin" ${m.startWithWindows ? 'checked' : ''}> Start with Windows, in the tray</label>` : ''}
        </section>
        <section class="card pmcard">
          <h3>Alerts</h3>
          <table class="pmalerts"><thead><tr><th></th>
            <th><label class="check small"><input type="checkbox" id="pmDesk" ${n.desktop.enabled ? 'checked' : ''}> Windows</label></th>
            <th><label class="check small"><input type="checkbox" id="pmNtfy" ${n.ntfy.enabled ? 'checked' : ''}> Phone (ntfy)</label></th>
            <th><label class="check small"><input type="checkbox" id="pmMail" ${n.email.enabled ? 'checked' : ''}> Email</label></th></tr></thead>
            <tbody>${EVENTS.map(([k, l]) => `<tr><td>${esc(l)}</td>${['desktop', 'ntfy', 'email'].map((ch) => `<td><input type="checkbox" data-ch="${ch}" data-ev="${k}" aria-label="${esc(l)}: ${ch}" ${n[ch].events[k] ? 'checked' : ''}></td>`).join('')}</tr>`).join('')}</tbody></table>
          <div class="pmch" id="pmNtfyBox">
            <b>Phone push with ntfy</b>
            <p class="muted small">Install the free <a href="https://ntfy.sh" target="_blank" rel="noopener">ntfy</a> app on your phone and subscribe to the same topic. On ntfy.sh use a long topic nobody could guess (anyone who knows it can read the alerts), or your own ntfy server.</p>
            <div class="pmgrid">
              <label class="pmf"><span>Server</span><input type="url" id="pmNtfyServer" value="${esc(n.ntfy.server || 'https://ntfy.sh')}"></label>
              <label class="pmf"><span>Topic</span><span class="pminline"><input type="text" id="pmNtfyTopic" value="${esc(n.ntfy.topic || '')}" placeholder="e.g. prints-7fk2q9"><button type="button" class="btn" id="pmNtfyNew">New</button></span></label>
              <label class="pmf"><span>Access token ${n.ntfy.tokenSet ? '<small class="muted">· saved, leave blank to keep</small>' : ''}</span><input type="password" id="pmNtfyToken" autocomplete="off" placeholder="only for protected servers"></label>
            </div>
          </div>
          <div class="pmch" id="pmMailBox">
            <b>Email</b>
            <p class="muted small">A progress email with a camera photo at the steps you tick, and one with the final photo when the print is done and the bed has cooled. For Gmail, Outlook or iCloud use an <b>app password</b> (a normal password won’t work).</p>
            <div class="pmgrid">
              <label class="pmf"><span>Mail server (SMTP)</span><input type="text" id="pmMailHost" value="${esc(n.email.host || '')}" placeholder="smtp.gmail.com"></label>
              <label class="pmf"><span>Port and security</span><span class="pminline"><input type="number" id="pmMailPort" min="1" max="65535" value="${n.email.port || 587}" style="width:90px"><select id="pmMailSec">${[['starttls', 'STARTTLS (587)'], ['tls', 'SSL/TLS (465)'], ['none', 'None']].map(([v, l]) => `<option value="${v}" ${(n.email.security || 'starttls') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></span></label>
              <label class="pmf"><span>User name</span><input type="text" id="pmMailUser" value="${esc(n.email.user || '')}" autocomplete="off"></label>
              <label class="pmf"><span>Password ${n.email.passSet ? '<small class="muted">· saved, leave blank to keep</small>' : ''}</span><input type="password" id="pmMailPass" autocomplete="off" placeholder="app password"></label>
              <label class="pmf"><span>Send to</span><input type="text" id="pmMailTo" value="${esc(n.email.to || '')}" placeholder="several: separate with commas"></label>
              <label class="pmf"><span>From <small class="muted">(if not the user name)</small></span><input type="text" id="pmMailFrom" value="${esc(n.email.from || '')}" placeholder="optional"></label>
            </div>
            <div class="small">Progress emails with a camera photo at ${MILES.map((v) => `<label class="check small pmmile"><input type="checkbox" data-mile="${v}" ${(n.email.milestones || []).includes(v) ? 'checked' : ''}> ${v}%</label>`).join(' ')}</div>
          </div>
          <div class="pmact"><button type="button" class="btn" id="pmTestAlert">Save and send a test alert</button><span class="small muted" id="pmAlertStatus"></span></div>
        </section>
        <div class="pmsave"><button type="button" class="btn primary" id="pmSave">Save settings</button><span class="small muted" id="pmSaveStatus"></span>
          <span class="grow"></span><button type="button" class="btn ghost small" id="pmData">Open the data folder</button><span class="small muted">3D Print Monitor ${esc(S.version)}</span></div>
      </div>`;
      if (!S.printers.length) addRow();
      $$('[data-row]').forEach(syncRow);
      syncAlerts();
    }
    function syncAlerts() {
      $('#pmNtfyBox').hidden = !$('#pmNtfy').checked;
      $('#pmMailBox').hidden = !$('#pmMail').checked;
      $$('[data-ch]').forEach((c) => { c.disabled = !$({ desktop: '#pmDesk', ntfy: '#pmNtfy', email: '#pmMail' }[c.dataset.ch]).checked; });
    }
    function addRow() {
      const box = $('#pmPrinters');
      box.insertAdjacentHTML('beforeend', printerRow({ monitor: true, camera: { mode: 'u1' } }, box.children.length));
      const row = box.lastElementChild; syncRow(row);
      return row;
    }
    function patch() {
      const ev = (ch) => Object.fromEntries($$(`[data-ch="${ch}"]`).map((c) => [c.dataset.ev, c.checked]));
      const printers = $$('[data-row]').map((row) => {
        const v = (f) => row.querySelector(`[data-f="${f}"]`);
        const o = { name: v('name').value.trim(), url: v('url').value.trim(), monitor: v('watch').checked,
          camera: { mode: v('cam').value, url: v('camurl').value.trim(), intervalMs: Math.round(Number(v('iv').value || 1) * 1000), keepalive: true } };
        if (v('key').value.trim()) o.apiKey = v('key').value.trim();
        return o;
      }).filter((p) => p.url);
      const m = {
        units: $('#pmUnits').value, snapshot_progress: Number($('#pmSnap').value), safe_bed_c: Number($('#pmSafe').value), preview_minutes: Number($('#pmPrev').value),
        keepInTray: $('#pmTray').checked, ...($('#pmLogin') ? { startWithWindows: $('#pmLogin').checked } : {}),
        notifications: {
          desktop: { enabled: $('#pmDesk').checked, events: ev('desktop') },
          ntfy: { enabled: $('#pmNtfy').checked, events: ev('ntfy'), server: $('#pmNtfyServer').value.trim(), topic: $('#pmNtfyTopic').value.trim() },
          email: { enabled: $('#pmMail').checked, events: ev('email'), host: $('#pmMailHost').value.trim(), port: Number($('#pmMailPort').value), security: $('#pmMailSec').value,
            user: $('#pmMailUser').value.trim(), to: $('#pmMailTo').value.trim(), from: $('#pmMailFrom').value.trim(), milestones: $$('[data-mile]').filter((c) => c.checked).map((c) => Number(c.dataset.mile)) },
        },
      };
      if ($('#pmNtfyToken').value.trim()) m.notifications.ntfy.token = $('#pmNtfyToken').value.trim();
      if ($('#pmMailPass').value) m.notifications.email.pass = $('#pmMailPass').value;
      return { printers, monitor: m };
    }
    async function save(quiet) {
      const st = $('#pmSaveStatus');
      st.textContent = 'Saving…';
      try {
        await api.saveSettings(patch());
        S = await api.settings(); dirty = false;
        render();
        $('#pmSaveStatus').textContent = 'Saved. Your printers show up on All printers.';
        if (!quiet) toast('Settings saved', '', 'good');
        refresh();
        return true;
      } catch (e) { st.textContent = `Couldn’t save: ${e.message || e}`; return false; }
    }

    el.addEventListener('input', () => { dirty = true; });
    el.addEventListener('change', (e) => {
      dirty = true;
      const row = e.target.closest('[data-row]');
      if (row && e.target.matches('[data-f="cam"]')) syncRow(row);
      if (['pmDesk', 'pmNtfy', 'pmMail'].includes(e.target.id)) syncAlerts();
      if (e.target.id === 'pmMailSec') $('#pmMailPort').value = e.target.value === 'tls' ? 465 : 587;
    });
    el.addEventListener('click', async (e) => {
      const t = e.target;
      if (t.closest('#pmAdd')) { addRow().querySelector('[data-f="url"]').focus(); dirty = true; return; }
      if (t.closest('#pmSave')) return save();
      if (t.closest('#pmData')) return api.openDataFolder();
      if (t.closest('#pmNtfyNew')) {
        const a = new Uint8Array(9); crypto.getRandomValues(a);
        $('#pmNtfyTopic').value = 'prints-' + [...a].map((b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join(''); dirty = true; return;
      }
      if (t.closest('#pmTestAlert')) {
        const st = $('#pmAlertStatus');
        if (!(await save(true))) return;
        $('#pmAlertStatus').textContent = 'Sending…';
        try {
          const r = await api.testAlert();
          const res = Object.entries((r && r.results) || {});
          $('#pmAlertStatus').textContent = res.length ? res.map(([k, v]) => `${k}: ${v}`).join(' · ') : 'No alert type is switched on.';
        } catch (err) { (st.isConnected ? st : $('#pmAlertStatus')).textContent = `Couldn’t send it: ${err.message || err}`; }
        return;
      }
      const row = t.closest('[data-row]');
      if (!row) return;
      const st = row.querySelector('[data-status]'), v = (f) => row.querySelector(`[data-f="${f}"]`);
      if (t.closest('[data-remove]')) {
        if (!row.dataset.armed && v('url').value.trim()) { row.dataset.armed = '1'; t.closest('[data-remove]').textContent = 'Remove?'; return; }
        row.remove(); dirty = true; if (!$$('[data-row]').length) addRow(); return;
      }
      if (t.closest('[data-test]')) {
        st.className = 'small pmstatus'; st.textContent = 'Checking…';
        const url = v('url').value.trim();
        const r = await api.testPrinter({ url, apiKey: v('key').value.trim(), savedKeyFor: v('url').dataset.was || url }).catch((err) => ({ ok: false, error: err.message || String(err) }));
        if (!r.ok) { st.className = 'small pmstatus bad'; st.textContent = r.error; return; }
        v('cam').value = r.camera.mode; v('camurl').value = r.camera.url || ''; syncRow(row);
        if (!v('name').value.trim()) v('name').value = r.hostname || r.kind;
        dirty = true;
        st.className = 'small pmstatus good';
        const keyMsg = r.keyStatus === 'auto' ? ' · API key read from the printer (kept when you click Save settings)' : '';
        st.textContent = `✓ ${r.kind}${r.hostname ? ` “${r.hostname}”` : ''} · Klipper ${r.klippy || '?'} · ${r.camera.mode === 'u1' ? 'its built-in camera' : r.camera.mode === 'off' ? 'no camera found' : `camera: ${r.cameras[0] || 'found'}`}${r.cameras.length > 1 ? ` (+${r.cameras.length - 1} more; a second one shows up as a switchable camera)` : ''}${keyMsg}. Click Save settings.`;
        if (r.keyStatus === 'auto') { const k = v('key'); k.placeholder = 'found automatically'; }
        if (r.keyStatus === 'missing' && r.u1) {
          // the U1's camera needs the key to stay awake: ask for it
          st.className = 'small pmstatus warn';
          st.textContent += ' It didn’t give its API key, so type it in the API key box: it’s shown on the printer’s screen in its network / remote access settings. Without it the camera picture may stop updating.';
          v('key').focus();
        }
        return;
      }
      if (t.closest('[data-ka]')) {
        st.className = 'small pmstatus'; st.textContent = 'Sending…';
        const r = await api.keepalive(v('url').value.trim()).catch((err) => ({ ok: false, status: err.message || String(err) }));
        st.className = `small pmstatus ${r.ok ? 'good' : 'bad'}`; st.textContent = r.ok ? 'The camera accepted it.' : r.status;
      }
    });

    api.settings().then((s) => { S = s; render(); }).catch((e) => { el.innerHTML = `<div class="empty">Couldn’t load the settings: ${esc(e.message || e)}</div>`; });
    return { keep: true, update() {}, unmount() {} };
  };
})();
