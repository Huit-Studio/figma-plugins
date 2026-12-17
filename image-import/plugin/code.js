// Huit Image Import: the installed shell.
// It shows a small loader that fetches the current app (ui.html and main.js) from the
// Huit-Studio/figma-plugins repo, then runs it. If that fails, the copy built into this
// file runs instead, so the plugin always opens.
var SHELL = 1;
var BUILT_IN = '1.5.0';
figma.showUI(__uiFiles__.loader, { width: 400, height: 570 });
var booted = false;
figma.ui.onmessage = function (msg) {
  if (booted || !msg || msg.type !== 'boot') return;
  booted = true;
  var ok = false;
  if (msg.main && msg.ui && (msg.minShell || 1) <= SHELL) {
    try { (new Function('figma', '__ui__', '__version__', msg.main))(figma, msg.ui, msg.label); ok = true; }
    catch (e) { ok = false; }
  }
  if (!ok) {
    var why = msg.main ? ((msg.minShell || 1) > SHELL ? ' · built-in copy. This update needs a new download of the plugin folder.' : ' · built-in copy, the update could not run') : ' · built-in copy, could not reach the update server';
    bundledMain(figma, __uiFiles__.app, 'v' + BUILT_IN + why);
  }
};
figma.ui.postMessage({ type: 'shell', shell: SHELL });
function bundledMain(figma, __ui__, __version__) {
// Huit Image Import
// Puts images from a zip or a set of files into the layers they belong to.
// A file finds its layer in this order:
//   1. frames.json inside the zip: { "file.jpg": { "id": "1:2", "slot": "Layer name" } }
//   2. a layer with the same name as the file (numbers in front, case and punctuation are ignored)
//   3. in "selected layers" mode, the next selected layer in reading order
//   4. otherwise the image is placed on the canvas as a new frame, if that option is on
// A CSV can do two jobs:
//   - columns "file" and "layer" (or "id"): it says which image goes to which layer
// SVG files come in as editable layers (text stays text) inside the layer they match.
// Every imported SVG remembers where its named groups and its text started, so "Save edits file"
// can write what was moved, scaled, hidden or reworded since. The tool that made the SVG reads that file.
//   - any other columns: each column is a layer name and each row fills one selected frame,
//     text into text layers and image file names into image layers
figma.showUI(__ui__.split('__VERSION__').join(__version__), { width: 400, height: 560 });

const FILLABLE = ['FRAME', 'RECTANGLE', 'ELLIPSE', 'POLYGON', 'STAR', 'VECTOR', 'COMPONENT', 'INSTANCE'];
const norm = s => String(s).toLowerCase().replace(/\.(jpe?g|png|gif|svg)$/i, '').replace(/^\s*\d+[\s._-]+/, '').replace(/[^a-z0-9]+/g, '');
let S = null;

function readingOrder(nodes) {
  const b = n => n.absoluteBoundingBox || { x: n.x, y: n.y, height: n.height };
  const a = nodes.slice().sort((p, q) => b(p).y - b(q).y);
  const rows = [];
  for (const n of a) {
    const r = rows[rows.length - 1];
    if (r && Math.abs(b(n).y - r.y) < r.h / 2) r.items.push(n); else rows.push({ y: b(n).y, h: b(n).height || 1, items: [n] });
  }
  return rows.flatMap(r => r.items.sort((p, q) => b(p).x - b(q).x));
}

function start(opts) {
  const sel = figma.currentPage.selection;
  const used = new Set(), byName = new Map();
  let queue = [];
  if (opts.mode === 'order') {
    queue = readingOrder(sel.filter(n => 'fills' in n && n.type !== 'TEXT'));
  } else {
    const roots = sel.length ? sel : [figma.currentPage];
    for (const r of roots) {
      const list = [];
      if (r.type !== 'PAGE' && FILLABLE.includes(r.type)) list.push(r);
      if ('findAllWithCriteria' in r) list.push(...r.findAllWithCriteria({ types: FILLABLE }));
      for (const n of list) { const k = norm(n.name); if (!k) continue; if (!byName.has(k)) byName.set(k, []); byName.get(k).push(n); }
    }
  }
  let right = 0, top = 0;
  for (const c of figma.currentPage.children) { right = Math.max(right, c.x + c.width); top = Math.min(top, c.y); }
  S = { opts, used, byName, queue, qi: 0, placed: [], created: [], grid: { x0: right + 200, x: right + 200, y: top, rowH: 0, col: 0 } };
  return { scope: opts.mode === 'order' ? queue.length + ' selected layers' : (sel.length ? 'the selection' : 'this page'), layers: opts.mode === 'order' ? queue.length : byName.size };
}

// ---- SVG: imported as editable layers. Figma's importer keeps text as text but loses the exact
// weight and the letter spacing, so both are put back from what the SVG says.
const WEIGHTS = { 100: 'Thin', 200: 'ExtraLight', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'SemiBold', 700: 'Bold', 800: 'ExtraBold', 900: 'Black' };
let FONTS = null;
async function fontFor(family, weight, italic) {
  if (!FONTS) { FONTS = new Map(); for (const f of await figma.listAvailableFontsAsync()) { const k = f.fontName.family.toLowerCase(); if (!FONTS.has(k)) FONTS.set(k, []); FONTS.get(k).push(f.fontName); } }
  const list = FONTS.get(String(family).toLowerCase()); if (!list) return null;
  const w = WEIGHTS[Math.min(900, Math.max(100, Math.round((parseInt(weight, 10) || 400) / 100) * 100))];
  const want = (w === 'Regular' && italic ? 'Italic' : w + (italic ? ' Italic' : '')).toLowerCase().replace(/\s+/g, '');
  return list.find(f => f.style.toLowerCase().replace(/\s+/g, '') === want) || null;
}
async function fixSvgText(frame, texts) {
  const nodes = frame.findAllWithCriteria({ types: ['TEXT'] });
  if (!texts || nodes.length !== texts.length) return 0;
  let fixed = 0;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i], t = texts[i];
    try {
      const font = await fontFor(t.family, t.weight, t.italic); if (!font) continue;
      const anchor = n.textAlignHorizontal === 'CENTER' ? n.x + n.width / 2 : n.textAlignHorizontal === 'RIGHT' ? n.x + n.width : n.x;
      if (n.fontName !== figma.mixed) await figma.loadFontAsync(n.fontName);
      await figma.loadFontAsync(font);
      n.fontName = font;
      if (t.ls) n.letterSpacing = { unit: 'PIXELS', value: t.ls };
      n.x = n.textAlignHorizontal === 'CENTER' ? anchor - n.width / 2 : n.textAlignHorizontal === 'RIGHT' ? anchor - n.width : anchor;
      fixed++;
    } catch (e) {}
  }
  return fixed;
}
// ---- edits: what an imported SVG looked like on arrival is kept on its layers
const box = n => n.absoluteBoundingBox || { x: 0, y: 0, width: 0, height: 0 };
const anchorOf = n => { const b = box(n), a = n.textAlignHorizontal; return { x: a === 'CENTER' ? b.x + b.width / 2 : a === 'RIGHT' ? b.x + b.width : b.x, y: b.y }; };
// what an item's fills look like, to notice a color change later
function fillSig(n) {
  const all = [n].concat('findAll' in n ? n.findAll(() => true) : []); let h = 5381;
  for (const x of all) {
    const f = 'fills' in x && Array.isArray(x.fills) ? x.fills.map(p => p.type === 'SOLID' ? [p.color.r, p.color.g, p.color.b, p.opacity == null ? 1 : p.opacity].map(v => Math.round(v * 255)).join(',') : p.type).join(';') : '';
    for (let i = 0; i < f.length; i++) h = ((h << 5) + h + f.charCodeAt(i)) | 0;
  }
  return String(h);
}
function stamp(frame, msg, k) {
  const F = box(frame), groups = new Map();
  for (const id of msg.items || []) {
    const n = frame.findOne(x => x.name === id && x.type !== 'TEXT' && !x.getPluginData('item')); if (!n) continue;
    const b = box(n);
    n.setPluginData('item', JSON.stringify({ key: id, x: b.x - F.x, y: b.y - F.y, w: b.width, h: b.height, rot: n.rotation || 0, fs: fillSig(n) }));
    groups.set(n.id, id);
  }
  for (const t of frame.findAllWithCriteria({ types: ['TEXT'] })) {
    let key = '', p = t.parent; while (p && p.id !== frame.id) { if (groups.has(p.id)) { key = groups.get(p.id); break; } p = p.parent; }
    const a = anchorOf(t);
    t.setPluginData('text', JSON.stringify({ key, t: t.characters, fs: typeof t.fontSize === 'number' ? t.fontSize : 0, ax: a.x - F.x, ay: a.y - F.y }));
  }
  frame.setPluginData('source', JSON.stringify({ file: msg.name, k, studio: msg.studio || null, items: Array.from(groups.values()), n0: frame.findAll(() => true).length }));
}
function editsOf(frame) {
  const src = JSON.parse(frame.getPluginData('source')), k = src.k || 1, F = box(frame), r = v => Math.round(v * 100) / 100;
  const items = {}, seen = new Set(), byKey = new Map(), loose = [], notes = [], warns = [];
  if (src.n0 && frame.findAll(() => true).length > src.n0) warns.push('new layers were added. New layers do not come back');
  const texts = frame.findAllWithCriteria({ types: ['TEXT'] }).filter(t => t.getPluginData('text')).map(t => ({ n: t, d: JSON.parse(t.getPluginData('text')) }));
  for (const n of frame.findAll(x => !!x.getPluginData('item'))) {
    const d = JSON.parse(n.getPluginData('item')); if (seen.has(d.key)) continue; seen.add(d.key);
    let hidden = false; for (let p = n; p && p.id !== frame.id; p = p.parent) if (p.visible === false) hidden = true;
    const out = { cx: r((d.x + d.w / 2) / k), cy: r((d.y + d.h / 2) / k) };
    if (hidden) { out.hidden = true; items[d.key] = out; notes.push(d.key + ' hidden'); continue; }
    if (d.rot != null && Math.abs((n.rotation || 0) - d.rot) > 0.5) warns.push('the ' + d.key + ' is rotated. Rotation does not come back');
    if (d.fs && fillSig(n) !== d.fs) warns.push('the ' + d.key + ' changed color. Colors do not come back');
    const b = box(n), mine = texts.filter(t => t.d.key === d.key), sized = mine.find(t => t.d.fs && typeof t.n.fontSize === 'number');
    const s = sized ? sized.n.fontSize / sized.d.fs : (d.w >= d.h ? (d.w ? b.width / d.w : 1) : (d.h ? b.height / d.h : 1));
    const reworded = mine.find(t => t.n.characters !== t.d.t);
    let dx, dy;
    if (reworded) { const a = anchorOf(reworded.n); dx = a.x - F.x - reworded.d.ax; dy = a.y - F.y - reworded.d.ay; }
    else { dx = b.x - F.x + b.width / 2 - (d.x + d.w / 2); dy = b.y - F.y + b.height / 2 - (d.y + d.h / 2); }
    out.dx = r(dx / k); out.dy = r(dy / k); out.s = Math.round(s * 1000) / 1000;
    items[d.key] = out;
    if (d.key !== 'ground') { const mv = Math.abs(out.dx) >= 0.5 || Math.abs(out.dy) >= 0.5, sc = Math.abs(out.s - 1) >= 0.005; if (mv || sc) notes.push(d.key + (mv && sc ? ' moved and scaled' : sc ? ' scaled' : ' moved')); }
  }
  for (const id of src.items || []) if (!seen.has(id)) { items[id] = { hidden: true }; notes.push(id + ' removed'); }
  // the lines of one item are read together, top to bottom, as one text
  for (const t of texts) { if (!t.d.key) { loose.push(t); continue; } if (!byKey.has(t.d.key)) byKey.set(t.d.key, []); byKey.get(t.d.key).push(t); }
  const lines = [];
  for (const [key, list] of byKey) {
    list.sort((p, q) => box(p.n).y - box(q.n).y || box(p.n).x - box(q.n).x);
    const from = list.slice().sort((p, q) => p.d.ay - q.d.ay || p.d.ax - q.d.ax).map(t => t.d.t).join(' '), to = list.map(t => t.n.characters.replace(/\s+/g, ' ').trim()).filter(Boolean).join(' ');
    if (from !== to) { lines.push({ key, from, to }); notes.push(key + ' reworded'); }
  }
  for (const t of loose) if (t.n.characters !== t.d.t) { lines.push({ key: '', from: t.d.t, to: t.n.characters }); notes.push('a text reworded'); }
  const label = frame.name.replace(/^\s*\d+[\s._-]+/, '');
  return { edit: { file: src.file, frame: frame.name, studio: src.studio, items, texts: lines }, changed: notes.length, notes: notes.map(t => label + ' · ' + t), warns: warns.map(t => label + ' · ' + t) };
}
function exportEdits() {
  const sel = figma.currentPage.selection, roots = sel.length ? sel : [figma.currentPage], frames = [], ids = new Set();
  for (const r of roots) {
    const list = [];
    for (let p = r; p && p.type !== 'PAGE' && p.type !== 'DOCUMENT'; p = p.parent) if (p.getPluginData('source')) list.push(p);
    if ('findAll' in r) list.push(...r.findAll(n => !!n.getPluginData('source')));
    for (const n of list) if (!ids.has(n.id)) { ids.add(n.id); frames.push(n); }
  }
  const edits = [], notes = [], warns = []; let changed = 0, touched = 0, tool = false;
  for (const f of readingOrder(frames)) { try { const e = editsOf(f); edits.push(e.edit); changed += e.changed; if (e.changed) touched++; if (e.edit.studio) tool = true; notes.push(...e.notes); warns.push(...e.warns); } catch (e) {} }
  return { doc: { app: 'huit-image-import', v: 1, file: figma.root.name, edits }, frames: edits.length, touched, changed, notes, warns, tool };
}

async function placeSvg(msg, node) {
  const frame = figma.createNodeFromSvg(msg.svg);
  frame.name = msg.name.replace(/\.svg$/i, '');
  frame.clipsContent = true;
  await fixSvgText(frame, msg.texts);
  if (!node) {
    const g = S.grid; if (g.col >= 6) { g.col = 0; g.x = g.x0; g.y += g.rowH + 80; g.rowH = 0; }
    frame.x = g.x; frame.y = g.y; g.x += frame.width + 80; g.rowH = Math.max(g.rowH, frame.height); g.col++;
    stamp(frame, msg, 1);
    S.created.push(frame); return { ok: true, made: true };
  }
  if (!('appendChild' in node)) { frame.remove(); return { ok: false, why: 'the layer cannot hold other layers, use a frame' }; }
  const k = S.opts.scale === 'FIT' ? Math.min(node.width / frame.width, node.height / frame.height) : Math.max(node.width / frame.width, node.height / frame.height);
  if (Math.abs(k - 1) > 0.001) frame.rescale(k);
  for (const c of node.children.slice()) if (c.name === frame.name) c.remove();
  node.appendChild(frame);
  if (!('layoutMode' in node) || node.layoutMode === 'NONE') { frame.x = (node.width - frame.width) / 2; frame.y = (node.height - frame.height) / 2; }
  node.fills = (Array.isArray(node.fills) ? node.fills : []).filter(p => p.type !== 'IMAGE');
  stamp(frame, msg, k);
  S.used.add(node.id); S.placed.push(node); return { ok: true, made: false };
}

async function place(msg) {
  let node = null;
  if (msg.id) { const n = await figma.getNodeByIdAsync(msg.id); if (n && 'fills' in n && (!msg.slot || n.name === msg.slot)) node = n; }
  if (!node && S.opts.mode !== 'order') {
    for (const key of [msg.slot, msg.name]) {
      if (!key) continue;
      const hit = (S.byName.get(norm(key)) || []).find(n => !S.used.has(n.id));
      if (hit) { node = hit; break; }
    }
  }
  if (!node && S.opts.mode === 'order') node = S.queue[S.qi++] || null;
  if (!node && !S.opts.placeNew && !(msg.svg && msg.studio)) return { ok: false, why: 'no layer with this name' };
  if (msg.svg) return placeSvg(msg, node);
  const img = figma.createImage(new Uint8Array(msg.bytes));
  if (!node) {
    const { width, height } = await img.getSizeAsync();
    const f = figma.createFrame(); f.name = msg.name.replace(/\.(jpe?g|png|gif|svg)$/i, ''); f.resize(width, height);
    const g = S.grid; if (g.col >= 6) { g.col = 0; g.x = g.x0; g.y += g.rowH + 80; g.rowH = 0; }
    f.x = g.x; f.y = g.y; g.x += width + 80; g.rowH = Math.max(g.rowH, height); g.col++;
    f.fills = [{ type: 'IMAGE', imageHash: img.hash, scaleMode: 'FILL' }];
    S.created.push(f); return { ok: true, made: true };
  }
  S.used.add(node.id);
  node.fills = [{ type: 'IMAGE', imageHash: img.hash, scaleMode: S.opts.scale === 'FIT' ? 'FIT' : 'FILL' }];
  S.placed.push(node); return { ok: true, made: false };
}

// ---- CSV rows: one row fills one selected frame ("card") ----
function startRows() {
  const cards = readingOrder(figma.currentPage.selection.filter(n => 'findAll' in n));
  S.cards = cards; S.cardCount = cards.length;
  return cards.length;
}
async function setText(node, value) {
  const fonts = node.characters.length ? node.getRangeAllFontNames(0, node.characters.length) : [node.fontName];
  for (const f of fonts) if (f !== figma.mixed) await figma.loadFontAsync(f);
  node.characters = value;
}
async function fillRow(msg) {
  let card = S.cards[msg.n], copied = false;
  if (!card) {
    const src = S.cards[S.cards.length - 1];
    card = src.clone(); copied = true;
    try { const par = src.parent; par.insertChild(par.children.indexOf(src) + 1, card); } catch (e) {}
    if (!(src.parent && 'layoutMode' in src.parent && src.parent.layoutMode !== 'NONE')) { card.x = src.x; card.y = src.y + src.height + 40; }
    S.cards.push(card);
  }
  let text = 0, img = 0; const missing = [], notes = [];
  for (const h of Object.keys(msg.values)) {
    const key = norm(h), value = msg.values[h];
    if (!key) continue;
    const targets = card.findAll(n => norm(n.name) === key);
    if (!targets.length) { missing.push(h); continue; }
    for (const t of targets) {
      if (t.type === 'TEXT') { await setText(t, value); text++; }
      else if ('fills' in t) {
        if (msg.images[h]) { const im = figma.createImage(new Uint8Array(msg.images[h])); t.fills = [{ type: 'IMAGE', imageHash: im.hash, scaleMode: S.opts.scale === 'FIT' ? 'FIT' : 'FILL' }]; img++; }
        else if (value) notes.push('image "' + value + '" was not in the dropped files');
      }
    }
  }
  S.placed.push(card);
  return { ok: true, text, img, missing, notes, copied };
}

figma.ui.onmessage = async (msg) => {
  if (msg.type === 'startRows') {
    try { start(msg.opts); figma.ui.postMessage({ type: 'started', cards: startRows() }); }
    catch (e) { figma.ui.postMessage({ type: 'started', error: String(e && e.message || e) }); }
  } else if (msg.type === 'row') {
    let r; try { r = await fillRow(msg); } catch (e) { r = { ok: false, why: String(e && e.message || e) }; }
    figma.ui.postMessage(Object.assign({ type: 'ack', n: msg.n }, r));
  } else if (msg.type === 'start') {
    try { figma.ui.postMessage(Object.assign({ type: 'started' }, start(msg.opts))); }
    catch (e) { figma.ui.postMessage({ type: 'started', error: String(e && e.message || e) }); }
  } else if (msg.type === 'file') {
    let r; try { r = await place(msg); } catch (e) { r = { ok: false, why: String(e && e.message || e) }; }
    figma.ui.postMessage(Object.assign({ type: 'ack', n: msg.n }, r));
  } else if (msg.type === 'done') {
    const all = S ? S.placed.concat(S.created) : [];
    if (all.length) { figma.currentPage.selection = all; figma.viewport.scrollAndZoomIntoView(all); }
    S = null;
  } else if (msg.type === 'exportEdits') {
    let r; try { r = exportEdits(); } catch (e) { r = { error: String(e && e.message || e) }; }
    figma.ui.postMessage(Object.assign({ type: 'edits', why: msg.why || 'file' }, r));
  } else if (msg.type === 'close') figma.closePlugin();
};

}
