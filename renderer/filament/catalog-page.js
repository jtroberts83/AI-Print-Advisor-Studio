// Fills catalog.html with the filament library catalog. The app (main.js catalogPdf) calls
// window.renderCatalog(payload) and saves the page as a PDF once it resolves (every photo loaded or given up on).
'use strict';
window.renderCatalog = async function (p) {
  const r = window.CatalogPDF.build(p.items || [], p.settings || {}, { photos: p.photos, swatches: p.swatches, imagesBase: p.imagesBase, now: p.now });
  const st = document.createElement('style');
  st.textContent = r.css;
  document.head.appendChild(st);
  document.body.innerHTML = r.html;
  const imgs = [...document.images];
  await Promise.race([
    Promise.all(imgs.map(im => (im.complete ? null : new Promise(res => { im.onload = im.onerror = res; })))),
    new Promise(res => setTimeout(res, 20000)),
  ]);
  // a photo that didn't load shows nothing rather than a broken-image icon
  for (const im of imgs) if (!im.naturalWidth) im.style.visibility = 'hidden';
  try { await document.fonts.ready; } catch {}
  return { pages: r.pages, count: r.count, w: r.paper.w, h: r.paper.h };
};
