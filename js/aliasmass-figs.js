// Interactive versions of paper Figures 4, 6, 7, 11 and 12, mounted on demand (mount(name)).
// Figures 4, 11, 12: alias-mass v1.0.0 checkpoints exported by scripts/export_paperfigs.py.
// Figure 7: computed live with the project page's engine. Figure 6: the project page's held-out data.
import { freqGrid, buildBases, posteriorCurve, MIN_GAP_HR, SPAN_HR } from './aliasmass-engine.js';

const DATA = '/data/aliasmass/', NS = [8, 9, 10, 11, 12], P_SPLIT = 4.4, TOL = 0.05, SIGMA_PAPER = 0.04;
const SVG_NS = 'http://www.w3.org/2000/svg';
const load = f => (globalThis.PAPERFIGS_DATA?.[f] ? Promise.resolve(globalThis.PAPERFIGS_DATA[f]) : fetch(DATA + f).then(r => r.json()));
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const COL = {};
const RGB = { true: [134, 239, 172], half: [196, 162, 88], refl: [252, 165, 165], else: [226, 221, 212] };

function el(tag, attrs = {}, parent) {
  const e = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}
const text = (p, x, y, s, a = {}) => { const t = el('text', { x, y, ...a }, p); t.textContent = s; return t; };
const size = (svg, w, h) => { svg.setAttribute('width', w); svg.setAttribute('height', h); svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.replaceChildren(); };
const widthOf = n => Math.max(260, Math.floor(n.getBoundingClientRect().width || n.parentElement.clientWidth));
function setPressed(btn, on) {
  btn.style.background = on ? 'rgba(196,162,88,0.18)' : 'transparent';
  btn.style.color = on ? '#c4a258' : 'rgba(255,255,255,0.52)';
  btn.style.boxShadow = on ? 'inset 0 0 0 1px rgba(196,162,88,0.45)' : 'none';
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
}
const pills = (sel, attr, val) => document.querySelectorAll(sel).forEach(b => setPressed(b, b.dataset[attr] === String(val)));
const amp = (c, k) => 2 * k < c.length ? Math.hypot(c[2 * k - 1], c[2 * k]) : 0;
const pct = v => (100 * v).toFixed(1) + '%';
const minus = s => String(s).replace('-', '−');
function canvasFor(cv, w, h) {
  const dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.height = h + 'px';
  const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
  return ctx;
}
const NARROW = w => w < 560;                 // legend drops below the title on phones
function legend(svg, w, y, keys) {          // keys right-aligned on one line, series colour
  if (NARROW(w)) y += 14;
  let x = w;
  for (const [s, c] of keys.slice().reverse()) { const t = text(svg, x, y, s, { class: 'lg', fill: c, 'text-anchor': 'end' }); x -= t.getComputedTextLength() + 16; }
}
function stripAxis(svg, w, h, L, R, cy) {
  const W = w - L - R, xs = hr => L + hr / SPAN_HR * W;
  el('line', { x1: L, x2: L + W, y1: cy, y2: cy, stroke: 'rgba(255,255,255,.18)' }, svg);
  for (let k = 0; k <= 8; k++) text(svg, xs(k), h - 4, String(k), { class: 'tk', 'text-anchor': 'middle' });
  return xs;
}

let models, baselines, recommended, designs, folds, heldout = {}, cloud = {}, degr, signal;

// ================================================================ Figure 4: trade-off cloud
const m4 = { N: 8, hover: -1, pin: -1, geom: null, dens: null };

function densityOf(c) {                       // 2-D histogram, box-smoothed, normalised; stands in for the paper's KDE
  const G = 80, lo0 = Math.min(...c.lo), lo1 = Math.max(...c.lo), hi0 = Math.min(...c.hi), hi1 = Math.max(...c.hi);
  const H = new Float64Array(G * G), ix = v => Math.min(G - 1, Math.floor((v - lo0) / (lo1 - lo0) * G)), iy = v => Math.min(G - 1, Math.floor((v - hi0) / (hi1 - hi0) * G));
  c.lo.forEach((x, i) => { H[iy(c.hi[i]) * G + ix(x)]++; });
  const S = new Float64Array(G * G);
  for (let y = 0; y < G; y++) for (let x = 0; x < G; x++) { let s = 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && yy < G && xx >= 0 && xx < G) s += H[yy * G + xx]; } S[y * G + x] = s; }
  const mx = Math.max(...S), d = c.lo.map((x, i) => S[iy(c.hi[i]) * G + ix(x)] / mx);
  const order = d.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]).map(p => p[1]);
  return { d, order };
}

function drawTrade() {
  const c = cloud[m4.N]; if (!m4.dens || m4.dens.N !== m4.N) m4.dens = { N: m4.N, ...densityOf(c) };
  const cv = document.getElementById('trade-cloud'), w = widthOf(cv), h = Math.min(420, Math.round(w * 0.55)) + (NARROW(w) ? 14 : 0), L = 44, R = 10, T = 26 + (NARROW(w) ? 14 : 0), B = 34, W = w - L - R, H = h - T - B;
  const ctx = canvasFor(cv, w, h);
  const all = [...c.lo, ...Object.values(c.named).map(p => p[0])], allh = [...c.hi, ...Object.values(c.named).map(p => p[1])];
  const qx = a => { const s = a.slice().sort((p, q) => p - q); return [s[0], s[Math.floor(s.length * 0.998)]]; };
  const [x0, x1] = qx(all), [y0, y1] = qx(allh), px = (x1 - x0) * 0.04, py = (y1 - y0) * 0.06;
  const xs = v => L + (v - x0 + px) / (x1 - x0 + 2 * px) * W, ys = v => T + H - (v - y0 + py) / (y1 - y0 + 2 * py) * H;
  for (const i of m4.dens.order) {
    const d = m4.dens.d[i];
    ctx.fillStyle = `rgba(${Math.round(120 + 76 * d)},${Math.round(110 + 52 * d)},${Math.round(90 - 2 * d)},${(0.25 + 0.65 * d).toFixed(2)})`;
    ctx.fillRect(xs(c.lo[i]) - 1, ys(c.hi[i]) - 1, 2, 2);
  }
  const ax = document.getElementById('trade-axis'); size(ax, w, h);
  const nice = (a, b) => { const st = (b - a) > 0.4 ? 0.1 : (b - a) > 0.15 ? 0.05 : 0.02; const out = []; for (let v = Math.ceil(a / st) * st; v <= b + 1e-9; v += st) out.push(+v.toFixed(2)); return out; };
  el('line', { x1: L, x2: L + W, y1: T + H, y2: T + H, stroke: 'rgba(255,255,255,.18)' }, ax);
  el('line', { x1: L, x2: L, y1: T, y2: T + H, stroke: 'rgba(255,255,255,.18)' }, ax);
  nice(x0 - px, x1 + px).forEach(v => text(ax, xs(v), T + H + 13, v.toFixed(2), { class: 'tk', 'text-anchor': 'middle' }));
  nice(y0 - py, y1 + py).forEach(v => text(ax, L - 5, ys(v) + 3, v.toFixed(2), { class: 'tk', 'text-anchor': 'end' }));
  text(ax, L + W, h - 4, 'Held-out alias rate, P < 4.4 h', { class: 'tk', 'text-anchor': 'end' });
  text(ax, L + 4, T + 10, 'P ≥ 4.4 h', { class: 'tk' });
  text(ax, 0, 11, `N = ${m4.N}, 10,000 random cadences`, { class: 'lg', fill: COL.text });
  legend(ax, w, 11, [['■ Uniform', COL.red], ['◆ Log', COL.blue], ['● Designed', COL.green], ['— Front', 'rgba(226,221,212,.8)']]);
  el('path', { d: c.front.map((i, k) => (k ? 'L' : 'M') + xs(c.lo[i]).toFixed(1) + ',' + ys(c.hi[i]).toFixed(1)).join(''), fill: 'none', stroke: 'rgba(226,221,212,.8)', 'stroke-width': 1 }, ax);
  const [ux, uy] = c.named.uniform, [lx, ly] = c.named.log, [dx, dy] = c.named.design;
  el('rect', { x: xs(ux) - 5, y: ys(uy) - 5, width: 10, height: 10, fill: COL.red }, ax);
  el('path', { d: `M${xs(lx)},${ys(ly) - 7}l6,7l-6,7l-6,-7z`, fill: COL.blue }, ax);
  el('circle', { cx: xs(dx), cy: ys(dy), r: 6, fill: COL.green, stroke: '#07091a', 'stroke-width': 1.5 }, ax);
  const sel = m4.hover >= 0 ? m4.hover : m4.pin;
  if (sel >= 0) el('circle', { cx: xs(c.lo[sel]), cy: ys(c.hi[sel]), r: 6, fill: 'none', stroke: COL.gold, 'stroke-width': 1.5 }, ax);
  if (m4.pin >= 0 && m4.pin !== sel) el('circle', { cx: xs(c.lo[m4.pin]), cy: ys(c.hi[m4.pin]), r: 5, fill: 'none', stroke: COL.gold, 'stroke-opacity': 0.5 }, ax);
  m4.geom = { xs, ys };
  drawTradeReadout(sel);
}

function drawTradeReadout(i) {
  const c = cloud[m4.N], svg = document.getElementById('trade-strip'), w = widthOf(svg), h = 44;
  size(svg, w, h); const xs = stripAxis(svg, w, h, 12, 12, 16);
  const set = (id, v) => { document.getElementById(id).textContent = v; };
  if (i < 0) {
    const t = designs[m4.N];
    t.forEach(d => d.times.forEach(hr => el('circle', { cx: xs(hr), cy: 16, r: 3, fill: COL.green, 'fill-opacity': 0.25 }, svg)));
    set('trade-name', 'Designed (25 winners)'); set('trade-lo', c.named.design[0].toFixed(3)); set('trade-hi', c.named.design[1].toFixed(3)); set('trade-front', 'below');
    return;
  }
  c.times[i].forEach(hr => el('circle', { cx: xs(hr), cy: 16, r: 5, fill: COL.gold }, svg));
  set('trade-name', `Random cadence ${i + 1}`); set('trade-lo', c.lo[i].toFixed(3)); set('trade-hi', c.hi[i].toFixed(3));
  set('trade-front', c.front.includes(i) ? 'on the front' : '–');
}

function initTrade() {
  const cv = document.getElementById('trade-cloud');
  const nearest = e => { const c = cloud[m4.N], g = m4.geom; if (!g) return -1; const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    let best = -1, bd = 144; for (let i = 0; i < c.lo.length; i++) { const d = (g.xs(c.lo[i]) - x) ** 2 + (g.ys(c.hi[i]) - y) ** 2; if (d < bd) { bd = d; best = i; } } return best; };
  cv.addEventListener('pointermove', e => { const i = nearest(e); if (i !== m4.hover) { m4.hover = i; drawTrade(); } });
  cv.addEventListener('pointerleave', () => { m4.hover = -1; drawTrade(); });
  cv.addEventListener('click', e => { const i = nearest(e); m4.pin = i === m4.pin ? -1 : i; drawTrade(); });
  document.querySelectorAll('#trade [data-nt]').forEach(b => b.addEventListener('click', () => { m4.N = +b.dataset.nt; m4.pin = m4.hover = -1; pills('#trade [data-nt]', 'nt', m4.N); drawTrade(); }));
  pills('#trade [data-nt]', 'nt', 8); drawTrade();
}

// ================================================================ Figure 6: P/2 against harmonics
const m6 = { cad: 'uniform', N: 0, pts: [], sel: null };

function spearman(a, b) {
  const rank = v => { const o = v.map((x, i) => [x, i]).sort((p, q) => p[0] - q[0]), r = new Array(v.length); o.forEach(([, i], k) => { r[i] = k; }); return r; };
  const ra = rank(a), rb = rank(b), n = a.length; let d = 0; for (let i = 0; i < n; i++) d += (ra[i] - rb[i]) ** 2;
  return 1 - 6 * d / (n * (n * n - 1));
}

function drawHalf() {
  const Ns = m6.N ? [m6.N] : NS, byId = new Map(models.map(m => [m.id, m])), acc = new Map();
  for (const N of Ns) for (const r of heldout[N].rows) {
    const m = byId.get(r.id); if (m.P < P_SPLIT) continue;
    const f = r.fail[m6.cad]; acc.set(r.id, (acc.get(r.id) || 0) + f.halfperiod / f.n_trials / Ns.length);
  }
  m6.pts = [...acc].map(([id, y]) => { const m = byId.get(id); return { m, x: 1e3 * (amp(m.coeffs, 1) ** 2 - amp(m.coeffs, 4) ** 2), y }; });
  const svg = document.getElementById('half-plot'), w = widthOf(svg), h = 300, L = 34, R = 10, T = 24 + (NARROW(w) ? 14 : 0), B = 30, W = w - L - R, H = h - T - B;
  size(svg, w, h);
  const x0 = -22, x1 = 14, xs = x => L + (Math.max(x0, Math.min(x1, x)) - x0) / (x1 - x0) * W, ys = v => T + H - v * H;
  const rho = spearman(m6.pts.map(p => p.x), m6.pts.map(p => p.y));
  text(svg, 0, 11, `P ≥ 4.4 h, n = ${m6.pts.length}, ρ = ${minus(rho.toFixed(2))}`, { class: 'lg', fill: COL.text });
  legend(svg, w, 11, [['● ≥ 0.4 mag', 'rgba(226,221,212,.75)'], ['○ < 0.4 mag', 'rgba(226,221,212,.75)'], ['— Median', COL.blue]]);
  el('line', { x1: L, x2: L + W, y1: T + H, y2: T + H, stroke: 'rgba(255,255,255,.18)' }, svg);
  el('line', { x1: xs(0), x2: xs(0), y1: T, y2: T + H, stroke: 'rgba(255,255,255,.25)', 'stroke-dasharray': '2 3' }, svg);
  for (let x = -20; x <= 10; x += 10) text(svg, xs(x), h - 14, minus(x), { class: 'tk', 'text-anchor': 'middle' });
  text(svg, L + W, h - 2, 'A₁² − A₄² (10⁻³ mag²)', { class: 'tk', 'text-anchor': 'end' });
  [0, 0.5, 1].forEach(v => text(svg, L - 5, ys(v) + 3, String(v), { class: 'tk', 'text-anchor': 'end' }));
  text(svg, L + 4, T + 8, 'Recovered at P/2', { class: 'tk' });
  const s = m6.pts.slice().sort((a, b) => a.x - b.x); let d = '';
  s.forEach((p, i) => { const win = s.slice(Math.max(0, i - 15), i + 16).map(q => q.y).sort((a, b) => a - b); d += (i ? 'L' : 'M') + xs(p.x).toFixed(1) + ',' + ys(win[win.length >> 1]).toFixed(1); });
  el('path', { d, fill: 'none', stroke: COL.blue, 'stroke-width': 1.6 }, svg);
  m6.pts.forEach(p => {
    const big = p.m.amp >= 0.4, on = m6.sel === p.m.id;
    el('circle', { cx: xs(p.x), cy: ys(p.y), r: on ? 5.5 : 3.2, fill: big ? (on ? COL.gold : 'rgba(226,221,212,.75)') : 'none', stroke: on ? COL.gold : 'rgba(226,221,212,.75)', 'stroke-width': 1 }, svg);
  });
  m6.geom = { xs, ys };
  const p = m6.pts.find(q => q.m.id === m6.sel) || m6.pts[0];
  const set = (id, v) => { document.getElementById(id).textContent = v; };
  set('hf-name', p.m.name); set('hf-P', p.m.P.toFixed(3) + ' h'); set('hf-x', minus(p.x.toFixed(2))); set('hf-y', p.y.toFixed(2));
  const lc = document.getElementById('hf-lc'), lw = 230, lh = 70; size(lc, lw, lh);
  const c = p.m.coeffs, K = (c.length - 1) >> 1, yv = [];
  for (let i = 0; i <= 120; i++) { let m = 0; for (let k = 1; k <= K; k++) m += c[2 * k - 1] * Math.cos(2 * Math.PI * k * i / 120) + c[2 * k] * Math.sin(2 * Math.PI * k * i / 120); yv.push(m); }
  const lo = Math.min(...yv), hi = Math.max(...yv);
  el('path', { d: yv.map((v, i) => (i ? 'L' : 'M') + (4 + i / 120 * (lw - 8)).toFixed(1) + ',' + (8 + (v - lo) / (hi - lo || 1) * (lh - 22)).toFixed(1)).join(''), fill: 'none', stroke: COL.gold, 'stroke-width': 1.4 }, lc);
  text(lc, 4, lh - 2, 'One rotation', { class: 'tk' });
}

function initHalf() {
  document.querySelectorAll('#half [data-hc]').forEach(b => b.addEventListener('click', () => { m6.cad = b.dataset.hc; pills('#half [data-hc]', 'hc', m6.cad); drawHalf(); }));
  document.querySelectorAll('#half [data-nh]').forEach(b => b.addEventListener('click', () => { m6.N = +b.dataset.nh; pills('#half [data-nh]', 'nh', m6.N); drawHalf(); }));
  const svg = document.getElementById('half-plot');
  const pickHalf = e => {
    if (!m6.geom) return; const r = svg.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    let best = null, bd = 400; for (const p of m6.pts) { const d = (m6.geom.xs(p.x) - x) ** 2 + (m6.geom.ys(p.y) - y) ** 2; if (d < bd) { bd = d; best = p; } }
    if (best && best.m.id !== m6.sel) { m6.sel = best.m.id; drawHalf(); }
  };
  svg.addEventListener('pointermove', pickHalf);
  svg.addEventListener('pointerdown', pickHalf);   // a tap on touch sends no pointermove
  pills('#half [data-hc]', 'hc', 'uniform'); pills('#half [data-nh]', 'nh', 0); drawHalf();
}

// ================================================================ Figure 7: where the posterior mass goes
const F_HEAT = freqGrid(320), PER = Array.from(F_HEAT, f => 24 / f);
const m7 = { N: 8, preset: 'uniform', times: null, rows: null, raf: 0, order: null };

// lib/paper_figures.reflected_periods: first or second harmonic on |2 f0 - fs|, fs = (N - 1)/T
function classOf(Pt, P, fs) {
  const near = c => Math.abs(Pt - c) / c < TOL;
  if (near(P)) return 'true';
  if (near(P / 2)) return 'half';
  const r = Math.abs(48 / P - fs);
  for (const p of [24 / r, 48 / r]) if (r > 0 && p >= 2.2 && p <= 20 && near(p)) return 'refl';
  return 'else';
}

function computeMech() {
  const fs = 3 * (m7.N - 1), share = { true: 0, half: 0, refl: 0, else: 0 };
  let post;
  if (m7.preset === 'design') {                // each asteroid's own fold winners, posteriors averaged over replicates
    const wins = designs[m7.N], byFold = new Map();
    for (const d of wins) { if (!byFold.has(d.fold)) byFold.set(d.fold, []); byFold.get(d.fold).push({ t: d.times, B: buildBases(d.times, F_HEAT) }); }
    post = m7.order.map(m => {
      const ws = byFold.get(folds[m.id]), acc = new Float64Array(F_HEAT.length);
      for (const w of ws) { const p = posteriorCurve(w.B, w.t, m, F_HEAT); for (let i = 0; i < acc.length; i++) acc[i] += p[i] / ws.length; }
      return acc;
    });
  } else {
    const B = buildBases(m7.times, F_HEAT);
    post = m7.order.map(m => posteriorCurve(B, m7.times, m, F_HEAT));
  }
  m7.rows = m7.order.map((m, k) => {
    const p = post[k], cls = PER.map(Pt => classOf(Pt, m.P, fs));
    let mx = 0; for (const v of p) mx = Math.max(mx, v);
    p.forEach((v, i) => { share[cls[i]] += v; });
    return { m, p, mx, cls };
  });
  for (const k in share) share[k] /= m7.order.length;
  return share;
}

function drawMech() {
  const share = computeMech();
  const cv = document.getElementById('mech-heat'), w = widthOf(cv), L = 46, R = 8, T = 20 + (NARROW(w) ? 14 : 0), rowH = 2;
  const n = m7.rows.length, h = T + n * rowH + 30, W = w - L - R, dpr = window.devicePixelRatio || 1;
  const ctx = canvasFor(cv, w, h);
  const lp0 = Math.log(2.2), lp1 = Math.log(20), xs = P => L + (Math.log(P) - lp0) / (lp1 - lp0) * W;
  const iw = Math.ceil(W * dpr), colIdx = new Int32Array(iw);
  for (let px = 0; px < iw; px++) {
    const f = 24 / Math.exp(lp0 + (px + 0.5) / iw * (lp1 - lp0));
    colIdx[px] = Math.max(0, Math.min(F_HEAT.length - 1, Math.round((f - F_HEAT[0]) / (F_HEAT[1] - F_HEAT[0]))));
  }
  const img = ctx.createImageData(iw, Math.ceil(n * rowH * dpr));
  m7.rows.forEach((r, ri) => {
    const y0 = Math.floor((n - 1 - ri) * rowH * dpr), y1 = Math.floor((n - ri) * rowH * dpr);
    for (let px = 0; px < iw; px++) {
      const i = colIdx[px], a = Math.max(0, 1 + Math.log10(r.p[i] / r.mx) / 3), c = RGB[r.cls[i]], al = r.cls[i] === 'else' ? a * 0.55 : a;
      for (let py = y0; py < y1; py++) { const o = (py * iw + px) * 4; img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = Math.round(255 * al); }
    }
  });
  ctx.putImageData(img, Math.round(L * dpr), Math.round(T * dpr));
  const ax = document.getElementById('mech-axis'); size(ax, w, h);
  [2.2, 3, 4.4, 6, 8, 12, 20].forEach(P => text(ax, xs(P), T + n * rowH + 14, String(P), { class: 'tk', 'text-anchor': 'middle' }));
  text(ax, L + W, h - 2, 'Trial period (h)', { class: 'tk', 'text-anchor': 'end' });
  const yOfP = P => { const k = m7.order.findIndex(m => m.P >= P); return T + (n - (k < 0 ? n : k)) * rowH; };
  [3, 4.4, 6].forEach(P => { const y = yOfP(P); el('line', { x1: L - 4, x2: L, y1: y, y2: y, stroke: 'rgba(255,255,255,.3)' }, ax); text(ax, L - 7, y + 3, String(P), { class: 'tk', 'text-anchor': 'end' }); });
  const ysp = yOfP(P_SPLIT); el('line', { x1: L, x2: L + W, y1: ysp, y2: ysp, stroke: 'rgba(255,255,255,.25)', 'stroke-dasharray': '2 3' }, ax);
  text(ax, 0, 11, 'True P (h)', { class: 'tk' });
  legend(ax, w, 11, [['■ True period', `rgb(${RGB.true})`], ['■ P/2', `rgb(${RGB.half})`], ['■ Reflection', `rgb(${RGB.refl})`], ['■ Elsewhere', 'rgba(226,221,212,.55)']]);
  m7.geom = { L, T, W, rowH, n, lp0, lp1 };
  for (const k of ['true', 'half', 'refl', 'else']) document.getElementById('sh-' + k).textContent = share[k].toFixed(2);
  drawWindow();
  cv.classList.remove('busy');
}

const windowPower = (t, f) => { let c = 0, s = 0; for (const x of t) { const a = 2 * Math.PI * f * x / 24; c += Math.cos(a); s += Math.sin(a); } return (c * c + s * s) / (t.length ** 2); };

function drawWindow() {
  const svg = document.getElementById('mech-win'), w = widthOf(svg), h = 170, L = 30, R = 8, T = 22 + (NARROW(w) ? 14 : 0), B = 24, W = w - L - R, H = h - T - B;
  size(svg, w, h);
  const fmax = 45, xs = f => L + f / fmax * W, ys = v => T + H - v * H;
  text(svg, 0, 11, `Window |W(f)|², N = ${m7.N}`, { class: 'lg', fill: COL.text });
  legend(svg, w, 11, [['- - Uniform', COL.red], ['— This cadence', COL.green]]);
  el('line', { x1: L, x2: L + W, y1: T + H, y2: T + H, stroke: 'rgba(255,255,255,.18)' }, svg);
  for (let f = 0; f <= 40; f += 10) text(svg, xs(f), h - 8, String(f), { class: 'tk', 'text-anchor': 'middle' });
  text(svg, L + W, h - 8, 'c/d', { class: 'tk', 'text-anchor': 'end' });
  [0, 0.5, 1].forEach(v => text(svg, L - 5, ys(v) + 3, String(v), { class: 'tk', 'text-anchor': 'end' }));
  const sets = m7.preset === 'design' ? designs[m7.N].map(d => d.times) : [m7.times];
  const path = ts => { let d = ''; for (let i = 0; i <= 400; i++) { const f = i / 400 * fmax; let v = 0; for (const t of ts) v += windowPower(t, f) / ts.length; d += (i ? 'L' : 'M') + xs(f).toFixed(1) + ',' + ys(v).toFixed(1); } return d; };
  el('path', { d: path([baselines[m7.N].uniform]), fill: 'none', stroke: COL.red, 'stroke-width': 1, 'stroke-dasharray': '3 3', opacity: 0.7 }, svg);
  el('path', { d: path(sets), fill: 'none', stroke: COL.green, 'stroke-width': 1.4 }, svg);
  text(svg, xs(3 * (m7.N - 1)), T - 2, 'fₛ', { class: 'tk', 'text-anchor': 'middle' });
}

function drawMechStrip() {
  const svg = document.getElementById('mech-strip'), w = widthOf(svg), h = 44, L = 12, R = 12, W = w - L - R, cy = 16;
  size(svg, w, h); const xs = stripAxis(svg, w, h, L, R, cy);
  if (m7.preset === 'design') { designs[m7.N].forEach(d => d.times.forEach(hr => el('circle', { cx: xs(hr), cy, r: 3.5, fill: COL.green, 'fill-opacity': 0.3 }, svg))); return; }
  const t = m7.times;
  t.forEach((hr, i) => {
    const fixed = i === 0 || i === t.length - 1;
    const g = el('g', { class: 'exp' + (fixed ? ' fixed' : ''), tabindex: fixed ? -1 : 0, role: fixed ? 'presentation' : 'slider' }, svg);
    if (!fixed) { g.setAttribute('aria-label', `Exposure ${i + 1}`); g.setAttribute('aria-valuetext', `${hr.toFixed(2)} h`); }
    el('circle', { cx: xs(hr), cy, r: 12, fill: 'transparent' }, g);
    el('circle', { cx: xs(hr), cy, r: 5.5, fill: fixed ? 'none' : COL.green, stroke: COL.green, 'stroke-width': 1.5 }, g);
    if (fixed) return;
    const move = v => { t[i] = Math.min(t[i + 1] - MIN_GAP_HR, Math.max(t[i - 1] + MIN_GAP_HR, v)); g.querySelectorAll('circle').forEach(c => c.setAttribute('cx', xs(t[i]))); g.setAttribute('aria-valuetext', `${t[i].toFixed(2)} h`); edited(); };
    g.addEventListener('pointerdown', e => { g.setPointerCapture(e.pointerId); e.preventDefault(); g.focus(); });
    g.addEventListener('pointermove', e => { if (g.hasPointerCapture(e.pointerId)) { const r = svg.getBoundingClientRect(); move((e.clientX - r.left - L) / W * SPAN_HR); } });
    g.addEventListener('keydown', e => { const d = { ArrowLeft: -1 / 12, ArrowRight: 1 / 12, ArrowDown: -1 / 12, ArrowUp: 1 / 12 }[e.key]; if (d) { e.preventDefault(); move(t[i] + d); } });
  });
}
function edited() {
  if (m7.preset !== 'custom') { m7.preset = 'custom'; pills('#mech [data-preset]', 'preset', ''); }
  cancelAnimationFrame(m7.raf); m7.raf = requestAnimationFrame(drawMech);
}

function setMech(preset, N) {
  m7.preset = preset; m7.N = N;
  m7.times = preset === 'design' ? null : (preset === 'recommended' ? recommended[N] : baselines[N][preset]).slice();
  pills('#mech [data-preset]', 'preset', preset); pills('#mech [data-n]', 'n', N);
  drawMechStrip();
  document.getElementById('mech-heat').classList.add('busy');
  setTimeout(drawMech, 20);                    // let the pressed state paint before the recompute
}

function initMech() {
  m7.order = models.slice().sort((a, b) => a.P - b.P);
  document.querySelectorAll('#mech [data-preset]').forEach(b => b.addEventListener('click', () => setMech(b.dataset.preset, m7.N)));
  document.querySelectorAll('#mech [data-n]').forEach(b => b.addEventListener('click', () => setMech(m7.preset === 'custom' ? 'uniform' : m7.preset, +b.dataset.n)));
  const cv = document.getElementById('mech-heat'), tip = document.getElementById('mech-tip');
  cv.addEventListener('pointermove', e => {
    const g = m7.geom; if (!g) return;
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, ri = g.n - 1 - Math.floor((y - g.T) / g.rowH);
    if (x < g.L || x > g.L + g.W || ri < 0 || ri >= g.n) { tip.hidden = true; return; }
    const m = m7.rows[ri].m, Pt = Math.exp(g.lp0 + (x - g.L) / g.W * (g.lp1 - g.lp0));
    tip.textContent = `${m.name} · P = ${m.P.toFixed(2)} h · trial ${Pt.toFixed(2)} h`;
    tip.hidden = false; tip.style.left = Math.max(0, Math.min(x + 12, r.width - 270)) + 'px'; tip.style.top = (y + 14) + 'px';
  });
  cv.addEventListener('pointerleave', () => { tip.hidden = true; });
  setMech('uniform', 8);
}

// ================================================================ Figure 11: one lost exposure
const m11 = { N: 8, pick: null };

function drawDrop() {
  const d = degr[m11.N], n = m11.N;
  // strip: every winner faint, mean times bold
  const svg = document.getElementById('drop-strip'), w = widthOf(svg), h = 44, cy = 16;
  size(svg, w, h); const xs = stripAxis(svg, w, h, 12, 12, cy);
  d.winners.forEach(wn => wn.times.forEach(hr => el('circle', { cx: xs(hr), cy, r: 3, fill: COL.green, 'fill-opacity': 0.18 }, svg)));
  d.pos_time.forEach((hr, k) => {
    const lost = k === m11.pick, g = el('g', { class: 'exp', tabindex: 0, role: 'button', 'aria-label': `Lose exposure ${k + 1}, mean time ${hr.toFixed(2)} h` }, svg);
    el('circle', { cx: xs(hr), cy, r: 12, fill: 'transparent' }, g);
    el('circle', { cx: xs(hr), cy, r: 5.5, fill: lost ? 'none' : COL.green, stroke: lost ? COL.red : COL.green, 'stroke-width': 1.5, 'stroke-dasharray': lost ? '2 2' : '' }, g);
    const pick = () => { m11.pick = m11.pick === k ? null : k; drawDrop(); };
    g.addEventListener('click', pick); g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
  });
  // bars: mean paired increase +- 1 SE, faint ticks per winner
  const bs = document.getElementById('drop-bars'), bw = widthOf(bs), bh = 200, L = 44, R = 12, T = 22, B = 24, W = bw - L - R, H = bh - T - B;
  size(bs, bw, bh);
  const bx = hr => L + hr / SPAN_HR * W, all = d.winners.flatMap(x => x.delta), dmax = Math.max(...all, ...d.delta.map((v, k) => v + d.se[k])) * 1.08, by = v => T + H - Math.max(0, v) / dmax * H;
  text(bs, 0, 11, `Held-out increase when one exposure is lost, N = ${n}`, { class: 'lg', fill: COL.text });
  el('line', { x1: L, x2: L + W, y1: T + H, y2: T + H, stroke: 'rgba(255,255,255,.18)' }, bs);
  for (let k = 0; k <= 8; k++) text(bs, bx(k), bh - 8, String(k), { class: 'tk', 'text-anchor': 'middle' });
  const step = dmax > 0.12 ? 0.05 : 0.02;
  for (let v = 0; v <= dmax; v += step) text(bs, L - 5, by(v) + 3, '+' + Math.round(100 * v), { class: 'tk', 'text-anchor': 'end' });
  text(bs, L + 4, T + 2, 'Points', { class: 'tk' });
  d.pos_time.forEach((hr, k) => {
    const on = k === m11.pick, g = el('g', { class: 'bar' }, bs);
    d.winners.forEach(wn => el('line', { x1: bx(hr) - 9, x2: bx(hr) + 9, y1: by(wn.delta[k]), y2: by(wn.delta[k]), stroke: 'rgba(226,221,212,.22)' }, g));
    el('rect', { x: bx(hr) - 5, y: by(d.delta[k]), width: 10, height: T + H - by(d.delta[k]), fill: on ? COL.red : 'rgba(226,221,212,.55)' }, g);
    el('line', { x1: bx(hr), x2: bx(hr), y1: by(d.delta[k] - d.se[k]), y2: by(d.delta[k] + d.se[k]), stroke: on ? COL.red : COL.text, 'stroke-width': 1.2 }, g);
    el('rect', { x: bx(hr) - 11, y: T, width: 22, height: H, fill: 'transparent' }, g);
    g.addEventListener('click', () => { m11.pick = m11.pick === k ? null : k; drawDrop(); });
  });
  const set = (id, v) => { document.getElementById(id).textContent = v; };
  set('dr-full', pct(d.baseline));
  const k = m11.pick;
  set('dr-lost-label', k == null ? 'Exposure lost' : `Without #${k + 1} (${d.pos_time[k].toFixed(2)} h)`);
  set('dr-lost', k == null ? '–' : pct(d.baseline + d.delta[k]));
  set('dr-delta', k == null ? '–' : `+${(100 * d.delta[k]).toFixed(1)} ± ${(100 * d.se[k]).toFixed(1)} pts`);
  set('dr-worst', k == null ? '–' : `+${(100 * Math.max(...d.winners.map(x => x.delta[k]))).toFixed(1)} pts`);
}

function initDrop() {
  document.querySelectorAll('#drop [data-nd]').forEach(b => b.addEventListener('click', () => { m11.N = +b.dataset.nd; m11.pick = null; pills('#drop [data-nd]', 'nd', m11.N); drawDrop(); }));
  pills('#drop [data-nd]', 'nd', 8); drawDrop();
}

// ================================================================ Figure 12: alias rate against noise
const m12 = { N: 8, band: 'P<4.4', si: 0 };
const logistic = (f, s) => f.floor + (f.ceiling - f.floor) / (1 + Math.exp(-(s - f.log2_sigma_mid) / f.width));
const CADS = () => [['uniform', COL.red, 'Uniform'], ['log', COL.blue, 'Log'], ['design', COL.green, 'Designed']];

function drawNoise() {
  const e = signal[m12.N][m12.band], sig = e.sigma, S = sig.map(Math.log2);
  const svg = document.getElementById('noise-plot'), w = widthOf(svg), h = 300, L = 34, R = 10, T = 26 + (NARROW(w) ? 14 : 0), B = 30, W = w - L - R, H = h - T - B;
  size(svg, w, h);
  const s0 = S[0] - 0.2, s1 = S[S.length - 1] + 0.2, xs = s => L + (s - s0) / (s1 - s0) * W, ys = v => T + H - v * H;
  text(svg, 0, 11, `N = ${m12.N}, ${m12.band.replace('>=', ' ≥ ').replace('<', ' < ')} h`, { class: 'lg', fill: COL.text });
  legend(svg, w, 11, [...CADS().map(([, c, n]) => ['● ' + n, c]), ['▮ Random', 'rgba(226,221,212,.5)']]);
  el('line', { x1: L, x2: L + W, y1: T + H, y2: T + H, stroke: 'rgba(255,255,255,.18)' }, svg);
  [0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5].forEach(v => text(svg, xs(Math.log2(v)), T + H + 13, String(v), { class: 'tk', 'text-anchor': 'middle' }));
  text(svg, L + W, h - 2, 'σ (mag)', { class: 'tk', 'text-anchor': 'end' });
  [0, 0.25, 0.5, 0.75, 1].forEach(v => text(svg, L - 5, ys(v) + 3, String(v), { class: 'tk', 'text-anchor': 'end' }));
  text(svg, L + 4, T + 8, 'Held-out alias rate', { class: 'tk' });
  // random band
  const band = S.map((s, i) => `${xs(s).toFixed(1)},${ys(e.random.q90[i]).toFixed(1)}`).concat(S.slice().reverse().map((s, j) => `${xs(s).toFixed(1)},${ys(e.random.q10[S.length - 1 - j]).toFixed(1)}`));
  el('polygon', { points: band.join(' '), fill: 'rgba(226,221,212,.12)' }, svg);
  el('line', { x1: xs(Math.log2(SIGMA_PAPER)), x2: xs(Math.log2(SIGMA_PAPER)), y1: T, y2: T + H, stroke: 'rgba(255,255,255,.3)', 'stroke-dasharray': '2 3' }, svg);
  for (const [k, c] of CADS()) {
    const q = e[k]; let d = '';
    for (let i = 0; i <= 200; i++) { const s = s0 + (s1 - s0) * i / 200; d += (i ? 'L' : 'M') + xs(s).toFixed(1) + ',' + ys(logistic(q.fit, s)).toFixed(1); }
    el('path', { d, fill: 'none', stroke: c, 'stroke-width': 1.4, opacity: 0.85 }, svg);
    S.forEach((s, i) => {
      el('line', { x1: xs(s), x2: xs(s), y1: ys(q.lo[i]), y2: ys(q.hi[i]), stroke: c, 'stroke-opacity': 0.5 }, svg);
      el('circle', { cx: xs(s), cy: ys(q.ar[i]), r: 2.4, fill: c }, svg);
    });
  }
  const si = m12.si, x = xs(S[si]);
  el('line', { x1: x, x2: x, y1: T, y2: T + H, stroke: COL.gold, 'stroke-width': 1 }, svg);
  for (const [k, c] of CADS()) el('circle', { cx: x, cy: ys(e[k].ar[si]), r: 5, fill: 'none', stroke: c, 'stroke-width': 1.5 }, svg);
  const set = (id, v) => { document.getElementById(id).textContent = v; };
  document.getElementById('noise-sigma-val').textContent = `${sig[si] < 0.01 ? sig[si].toFixed(4) : sig[si].toFixed(3)} mag`;
  set('noise-head', `Alias rate at σ = ${sig[si].toFixed(3)}`);
  for (const [k] of CADS()) set('nz-' + k, `${pct(e[k].ar[si])}`);
  set('nz-random', `${pct(e.random.q10[si])}–${pct(e.random.q90[si])}`);
  set('nz-floor', pct(e.design.fit.floor));
}

function initNoise() {
  const sig = signal[8]['P<4.4'].sigma, inp = document.getElementById('noise-sigma');
  inp.max = sig.length - 1;
  m12.si = sig.reduce((b, s, i) => Math.abs(Math.log2(s / SIGMA_PAPER)) < Math.abs(Math.log2(sig[b] / SIGMA_PAPER)) ? i : b, 0);
  inp.value = m12.si;
  inp.addEventListener('input', () => { m12.si = +inp.value; drawNoise(); });
  document.querySelectorAll('#noise [data-nn]').forEach(b => b.addEventListener('click', () => { m12.N = +b.dataset.nn; pills('#noise [data-nn]', 'nn', m12.N); drawNoise(); }));
  document.querySelectorAll('#noise [data-band]').forEach(b => b.addEventListener('click', () => { m12.band = b.dataset.band; pills('#noise [data-band]', 'band', m12.band); drawNoise(); }));
  pills('#noise [data-nn]', 'nn', 8); pills('#noise [data-band]', 'band', 'P<4.4'); drawNoise();
}

// ================================================================ loading and mounting
// Each figure loads only the files it needs, the first time it is opened.
const NEEDS = {
  trade: ['cloud_N8.json', 'cloud_N12.json', 'designs.json'],
  half: ['models.json', ...NS.map(N => `heldout_N${N}.json`)],
  mech: ['models.json', 'baselines.json', 'recommended.json', 'designs.json', 'folds.json'],
  drop: ['degradation.json'],
  noise: ['signal.json'],
};
const INIT = { trade: initTrade, half: initHalf, mech: initMech, drop: initDrop, noise: initNoise };
const DRAW = { trade: () => drawTrade(), half: () => drawHalf(), mech: () => drawMech(), drop: () => drawDrop(), noise: () => drawNoise() };
const got = {}, mounted = new Set();

async function need(files) {
  await Promise.all(files.filter(f => !(f in got)).map(async f => { got[f] = await load(f); }));
  if (got['models.json'] && !models) {
    models = got['models.json'].models;
  }
  if (got['baselines.json']) baselines = got['baselines.json'].baselines;
  if (got['recommended.json']) recommended = got['recommended.json'].recommended;
  if (got['designs.json']) designs = got['designs.json'].designs;
  if (got['folds.json']) folds = got['folds.json'].assignment;
  if (got['degradation.json']) degr = got['degradation.json'].N;
  if (got['signal.json']) signal = got['signal.json'].N;
  if (got['cloud_N8.json']) cloud = { 8: got['cloud_N8.json'], 12: got['cloud_N12.json'] };
  NS.forEach(N => { if (got[`heldout_N${N}.json`]) heldout[N] = got[`heldout_N${N}.json`]; });
}

let resizeHooked = false;
/** load what figure `name` needs and draw it into the markup already on the page (ids as in the templates). */
export async function mount(name) {
  if (!COL.text) Object.assign(COL, { red: css('--red') || '#fca5a5', green: css('--green') || '#86efac', blue: css('--blue') || '#78a5d2', gold: css('--gold') || '#c4a258', text: css('--text') || '#e2ddd4' });
  await need(NEEDS[name]);
  if (mounted.has(name)) { DRAW[name](); return; }
  mounted.add(name); INIT[name]();
  if (!resizeHooked) {
    resizeHooked = true;
    let rw = 0; addEventListener('resize', () => { clearTimeout(rw); rw = setTimeout(() => mounted.forEach(n => { if (document.getElementById(ROOT[n])?.offsetParent) DRAW[n](); }), 150); });
  }
}
const ROOT = { trade: 'trade-cloud', half: 'half-plot', mech: 'mech-heat', drop: 'drop-bars', noise: 'noise-plot' };
