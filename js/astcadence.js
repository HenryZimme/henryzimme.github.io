// astcadence.html figures. Numbers come from js/aliasmass-engine.js (port of alias-mass v1.0.0)
// and data/aliasmass/*.json (exported from its checkpoints).
import { freqGrid, buildBases, aliasMass, posteriorCurve, projectCadence, falcBestFit, meanCI,
         MIN_GAP_HR, SPAN_HR, TOL_FRAC, N_PHI } from './aliasmass-engine.js';
import { clockTimes, toCSV } from './aliasmass-plan.js';
import { wilson } from './aliasmass-mc.js';
import { popHalfWidth } from './aliasmass-mc-worker.js';

// every string the figures draw. {name} marks a value filled at draw time.
const TEXT = {
  'name-this': 'This cadence', 'name-uniform': 'Uniform', 'name-log': 'Log', 'name-random': 'Random',
  'name-designed': 'Designed', 'name-recommended': 'Recommended',
  'f1-true': 'True, P = {P} h', 'f1-fit': 'Fit, P = {P} h', 'f1-exposures': 'Exposures', 'f1-x': 'Time (h)', 'f1-y': 'mag',
  'f2-option': '{name} · {P} h', 'f2-unavailable': 'unavailable', 'f2-mc-pm': '{v} ± {h}', 'f2-mc-trials': '{n} · {s} s',
  'post-title': '{name}, P = {P} h', 'post-window': '±5% window', 'post-x': 'Period (h)',
  'f3-title': 'N = {N}, ρ = {rho} [{lo}, {hi}]', 'f3-other': 'Other named', 'f3-x': 'Alias mass', 'f3-y': 'Alias rate', 'f3-random-n': 'Random {n}', 'f3-designs': 'Designed (fold × replicate)', 'f3-design-n': 'Designed, fold {f}, replicate {r}',
  'base-clustered': 'Clustered', 'base-fibonacci': 'Fibonacci', 'base-prime': 'Prime', 'base-geometric': 'Geometric', 'base-geometric_rev': 'Reverse geometric',
  'f4-title': 'Held-out alias rate, N = {N}', 'f4-mean': 'Mean', 'f4-footer': '{n} asteroids, sorted by {sort}',
  'f4-sort-period': 'period', 'f4-sort-gain': 'gain over uniform', 'f4-sort-a2a1': 'A₂/A₁', 'f4-sort-a41': 'A₄² − A₁²', 'f4-a41': '{v} × 10⁻³ mag²',
  'tab1-all': 'All', 'tab1-lo': 'P < 4.4 h', 'tab1-hi': 'P ≥ 4.4 h',
  'f5-title': 'Recommended cadences, 8 h night', 'f5-this': 'N = {N}', 'f5-other': 'Other N',
  'f5-copied': 'Copied', 'f5-blocked': 'Copy is blocked here; use Download CSV.',
};
const tx = (k, v = {}) => TEXT[k].replace(/\{(\w+)\}/g, (_, n) => v[n]);

const F = freqGrid(), F_PLOT = freqGrid(600), F_FIT = freqGrid(1000);
const STEP_HR = 5 / 60, PAGE_HR = 30 / 60;
const NS = [8, 9, 10, 11, 12];
const SVG_NS = 'http://www.w3.org/2000/svg';

const cssVar = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const COL = {};
function readColours() {
  Object.assign(COL, { red: cssVar('--red') || '#fca5a5', green: cssVar('--green') || '#86efac', blue: cssVar('--blue') || '#78a5d2',
    gold: cssVar('--gold') || '#c4a258', text: cssVar('--text') || '#e2ddd4', random: 'rgba(226,221,212,.5)' });
}
const seriesColour = preset => preset === 'uniform' ? COL.red : preset === 'log' ? COL.blue : COL.green;

function el(tag, attrs = {}, parent) {
  const e = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}
function text(parent, x, y, s, attrs = {}) { const t = el('text', { x, y, ...attrs }, parent); t.textContent = s; return t; }
function sizeSvg(svg, w, h) { svg.setAttribute('width', w); svg.setAttribute('height', h); svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.replaceChildren(); }
const widthOf = svg => Math.max(260, Math.floor(svg.getBoundingClientRect().width || svg.parentElement.clientWidth));

/** legend per the cepheid-sim convention: title top-left, keys top-right in series colour.
 *  Keys that do not fit beside the title wrap onto further rows; returns the number of rows. */
// text widths by class and string: measuring forces a layout, and the legends redraw on every drag frame.
// Cleared when web fonts finish loading.
const TW = new Map();
function textW(n) {
  const k = `${n.getAttribute('class')}|${n.textContent}`;
  let v = TW.get(k);
  if (v === undefined) { v = n.getComputedTextLength(); if (v > 0) TW.set(k, v); }
  return v;
}
if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', () => TW.clear());
function legend(svg, w, title, keys) {
  const tt = text(svg, 0, 12, title, { class: 'lg', fill: COL.text });
  const gap = 18, rows = [[]];
  let room = w - textW(tt) - gap, used = 0;
  const nodes = keys.map(k => {
    const t = text(svg, 0, 0, `${k.mark} ${k.label}`, { class: 'lg', fill: k.labelColour || k.colour, 'text-anchor': 'end', ...(k.opacity ? { 'fill-opacity': k.opacity } : {}) });
    if (k.labelColour) { t.textContent = ''; el('tspan', { fill: k.colour }, t).textContent = k.mark; t.append(` ${k.label}`); }   // ramp swatch, readable label
    return t;
  });
  const widths = nodes.map(textW);
  const total = widths.reduce((a, b) => a + b, 0) + gap * (keys.length - 1);
  if (total > room) { rows.push([]); room = w; }
  nodes.forEach((n, i) => {
    const need = widths[i] + (rows.at(-1).length ? gap : 0);
    if (used + need > room && rows.at(-1).length) { rows.push([]); used = 0; }
    rows.at(-1).push(i); used += widths[i] + (rows.at(-1).length > 1 ? gap : 0);
  });
  rows.forEach((r, ri) => {
    let x = w;
    for (const i of [...r].reverse()) { nodes[i].setAttribute('x', x); nodes[i].setAttribute('y', 12 + ri * 14); x -= widths[i] + gap; }
  });
  return rows.length;
}

/** pressed state of .btn-mode, same inline values as js/cepheid-engine.js. */
function setPressed(btn, on) {
  btn.style.background = on ? 'rgba(196,162,88,0.18)' : 'transparent';
  btn.style.color = on ? '#c4a258' : 'rgba(255,255,255,0.52)';
  btn.style.boxShadow = on ? 'inset 0 0 0 1px rgba(196,162,88,0.45)' : 'none';
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
}

/** noiseless truth-model magnitude at hour h for rotation-phase offset ph0. */
function mag(model, h, ph0) {
  const Pd = model.P / 24, c = model.coeffs, K = (c.length - 1) >> 1, phi = (((h / 24) % Pd) / Pd + ph0) % 1;
  let m = c[0];
  for (let k = 1; k <= K; k++) m += c[2 * k - 1] * Math.cos(2 * Math.PI * k * phi) + c[2 * k] * Math.sin(2 * Math.PI * k * phi);
  return m;
}

const fmt = (x, d = 3) => Number.isFinite(x) ? x.toFixed(d) : '–';
const clockHr = h => `${h.toFixed(2)} h`;

// ---------------- data ----------------
const DATA = '/data/aliasmass/';
const load = f => fetch(DATA + f).then(r => { if (!r.ok) throw new Error(`${f}: ${r.status}`); return r.json(); });

let models, baselines, recommended;
const state = { N: 8, preset: 'recommended', times: [], ast: null };

function presetTimes(preset, N) {
  if (preset === 'uniform') return baselines[N].uniform.slice();
  if (preset === 'log') return baselines[N].log.slice();
  return recommended[N].slice();
}

// ---------------- Figure 1 ----------------
function drawFig1() {
  const svg = document.getElementById('fig1-svg'); if (!svg) return;
  const m = models.find(x => x.id === '5745'), t = baselines[8].uniform, ph0 = m.u % 1;
  // the fit is drawn at the argmax of the phase-averaged posterior, for the phase-0 lightcurve
  const post = posteriorCurve(buildBases(t, F_FIT), t, m, F_FIT);
  let best = 0; for (let i = 1; i < post.length; i++) if (post[i] > post[best]) best = i;
  const y = t.map(h => mag(m, h, ph0)), fit = falcBestFit(t, y, Float64Array.of(F_FIT[best]));
  const w = widthOf(svg);
  sizeSvg(svg, w, 250);
  const rows = legend(svg, w, m.name, [
    { mark: '—', label: tx('f1-true', { P: m.P.toFixed(2) }), colour: COL.text },
    { mark: '—', label: tx('f1-fit', { P: fit.P.toFixed(2) }), colour: COL.red },
    { mark: '•', label: tx('f1-exposures'), colour: COL.red }]);
  const L = 40, R = 8, T = 18 + rows * 14, B = 34, h = 220 + T, W = w - L - R, H = h - T - B;
  svg.setAttribute('height', h); svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  const xs = hr => L + hr / SPAN_HR * W;
  const curve = [], fitc = [];
  for (let i = 0; i <= 400; i++) { const hr = SPAN_HR * i / 400; curve.push([hr, mag(m, hr, ph0)]); fitc.push([hr, fit.at(hr)]); }
  const all = [...curve, ...fitc].map(p => p[1]), lo = Math.min(...all), hi = Math.max(...all), pad = (hi - lo) * 0.08;
  const ys = v => T + (v - (lo - pad)) / (hi - lo + 2 * pad) * H;      // magnitudes: brighter (smaller) up
  el('path', { class: 'ax', d: `M${L},${T}V${T + H}H${L + W}` }, svg);
  for (let k = 0; k <= 8; k++) { el('line', { class: 'ax', x1: xs(k), x2: xs(k), y1: T + H, y2: T + H + 4 }, svg); text(svg, xs(k), T + H + 16, String(k), { class: 'tk', 'text-anchor': 'middle' }); }
  text(svg, L + W, T + H + 30, tx('f1-x'), { class: 'tk', 'text-anchor': 'end' });
  text(svg, L - 8, T + 4, tx('f1-y'), { class: 'tk', 'text-anchor': 'end' });
  const path = pts => 'M' + pts.map(([a, b]) => `${xs(a).toFixed(1)},${ys(b).toFixed(1)}`).join('L');
  el('path', { d: path(curve), fill: 'none', stroke: COL.text, 'stroke-width': 1.4, 'stroke-opacity': 0.8 }, svg);
  el('path', { d: path(fitc), fill: 'none', stroke: COL.red, 'stroke-width': 1.4, 'stroke-dasharray': '5 4' }, svg);
  t.forEach((hr, i) => el('circle', { cx: xs(hr), cy: ys(y[i]), r: 4.5, fill: COL.red }, svg));
  svg.setAttribute('aria-label', `Lightcurve of ${m.name} (P = ${m.P.toFixed(2)} h) with eight uniform exposures; the best two-harmonic fit has P = ${fit.P.toFixed(2)} h.`);
}

// ---------------- Figure 2 ----------------
const strip = { svg: null, nodes: [], xs: null, xinv: null, held: false };
let worker = null, runId = 0;
const uniformCache = new Map();

function buildStrip() {
  const svg = strip.svg, w = widthOf(svg), h = 58, L = 14, R = 14, W = w - L - R, cy = 26;
  sizeSvg(svg, w, h);
  strip.xs = hr => L + hr / SPAN_HR * W;
  strip.xinv = px => (px - L) / W * SPAN_HR;
  el('line', { class: 'ax', x1: L, x2: L + W, y1: cy, y2: cy }, svg);
  for (let k = 0; k <= 8; k++) text(svg, strip.xs(k), h - 4, `${k}`, { class: 'tk', 'text-anchor': 'middle' });
  strip.nodes = state.times.map((_, i) => {
    const fixed = i === 0 || i === state.times.length - 1;
    const g = el('g', { class: fixed ? 'exp fixed' : 'exp' }, svg);
    el('circle', { r: 15, fill: 'transparent' }, g);
    el('circle', { class: 'ring', r: 8, fill: 'none', stroke: 'transparent' }, g);
    el('circle', { class: 'dot', r: 5.5 }, g);
    if (fixed) {
      g.setAttribute('aria-hidden', 'true');
    } else {
      Object.entries({ tabindex: 0, role: 'slider', 'aria-label': `Exposure ${i + 1}`, 'aria-valuemin': 0, 'aria-valuemax': SPAN_HR }).forEach(([k, v]) => g.setAttribute(k, v));
      g.addEventListener('pointerdown', e => { g.setPointerCapture(e.pointerId); g.style.cursor = 'grabbing'; e.preventDefault(); g.focus(); strip.held = true; });
      g.addEventListener('pointermove', e => {
        if (!g.hasPointerCapture(e.pointerId)) return;
        const r = svg.getBoundingClientRect();
        moveExposure(i, strip.xinv(e.clientX - r.left));
      });
      const end = e => { if (g.hasPointerCapture(e.pointerId)) g.releasePointerCapture(e.pointerId); g.style.cursor = ''; strip.held = false; };
      g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
      g.addEventListener('lostpointercapture', () => { g.style.cursor = ''; strip.held = false; });
      g.addEventListener('keydown', e => {
        const d = { ArrowLeft: -STEP_HR, ArrowDown: -STEP_HR, ArrowRight: STEP_HR, ArrowUp: STEP_HR, PageDown: -PAGE_HR, PageUp: PAGE_HR }[e.key];
        if (d === undefined) return;
        e.preventDefault(); moveExposure(i, state.times[i] + d);
      });
    }
    return g;
  });
  placeStrip();
}

function placeStrip() {
  const c = state.preset === 'custom' ? COL.green : seriesColour(state.preset);
  state.times.forEach((hr, i) => {
    const g = strip.nodes[i]; if (!g) return;
    g.setAttribute('transform', `translate(${strip.xs(hr).toFixed(2)},26)`);
    const dot = g.querySelector('.dot'), fixed = g.classList.contains('fixed');
    dot.setAttribute('fill', fixed ? 'none' : c); dot.setAttribute('stroke', c); dot.setAttribute('stroke-width', fixed ? 1.5 : 0);
    if (!fixed) { g.setAttribute('aria-valuenow', hr.toFixed(3)); g.setAttribute('aria-valuetext', clockHr(hr)); }
  });
}

/** move exposure i, kept between its neighbours with the minimum gap, then projected. */
function moveExposure(i, hr) {
  const t = state.times.slice(), lo = t[i - 1] + MIN_GAP_HR, hi = t[i + 1] - MIN_GAP_HR;
  if (!Number.isFinite(hr) || lo > hi) return;
  t[i] = Math.min(hi, Math.max(lo, hr));
  state.times = projectCadence(t);
  state.preset = 'custom';
  placeStrip(); syncButtons(); update();
}

function syncButtons() {
  document.querySelectorAll('#fig2 [data-preset]').forEach(b => setPressed(b, b.dataset.preset === state.preset));
  document.querySelectorAll('#fig2 [data-n]').forEach(b => setPressed(b, +b.dataset.n === state.N));
}

function uniformFor(ast, N) {
  const key = `${ast.id}|${N}`;
  if (!uniformCache.has(key)) {
    const t = baselines[N].uniform;
    uniformCache.set(key, { am: aliasMass(buildBases(t, F), t, ast, F), curve: posteriorCurve(buildBases(t, F_PLOT), t, ast, F_PLOT) });
  }
  return uniformCache.get(key);
}

/** Figure 2's y-axis, fixed per asteroid and N at the tallest of the uniform, log and recommended posteriors,
 *  so dragging rescales nothing; it grows (and stays grown) only if a dragged cadence peaks higher. */
const peak = c => c.reduce((a, b) => Math.max(a, b), 0);
function yPin(ast, N, curve) {
  const key = `${ast.id}|${N}`;
  if (state.pinKey !== key) {
    const fixed = [baselines[N].log, recommended[N]].map(t => peak(posteriorCurve(buildBases(t, F_PLOT), t, ast, F_PLOT)));
    state.pinKey = key; state.pin = Math.max(peak(uniformFor(ast, N).curve), ...fixed);
  }
  state.pin = Math.max(state.pin, peak(curve));
  return state.pin;
}

/** posterior over period on a log axis. series[0] is the primary curve: its mass outside the
 *  gold ±5% window is shaded. Other series are faint dashed lines. */
function plotPosterior(svg, ast, series, plotH = 206, yMax = 0) {
  const w = widthOf(svg);
  sizeSvg(svg, w, 240);
  const keys = series.map(s => ({ mark: '—', label: s.label, colour: s.colour, opacity: s.primary ? 0 : 0.6 }));
  keys.forEach(k => { if (!k.opacity) delete k.opacity; });
  keys.push({ mark: '■', label: tx('post-window'), colour: COL.gold });
  const rows = legend(svg, w, tx('post-title', { name: ast.name, P: ast.P.toFixed(2) }), keys);
  const L = 10, R = 10, T = 22 + rows * 14, B = 34, h = plotH + T, W = w - L - R, H = h - T - B;
  svg.setAttribute('height', h); svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  const lnLo = Math.log(2.2), lnHi = Math.log(20);
  const xs = P => L + (Math.log(P) - lnLo) / (lnHi - lnLo) * W;
  const ymax = yMax || Math.max(...series.flatMap(s => Array.from(s.curve))) || 1;
  const ys = p => T + H - p / ymax * H;
  const pts = arr => Array.from(arr, (p, i) => [xs(24 / F_PLOT[i]), ys(p)]);
  const x0 = xs(ast.P * (1 - TOL_FRAC)), x1 = xs(ast.P * (1 + TOL_FRAC));
  el('path', { class: 'ax', d: `M${L},${T + H}H${L + W}` }, svg);
  for (const P of [2.2, 3, 4, 5, 6, 8, 10, 15, 20]) {
    el('line', { class: 'ax', x1: xs(P), x2: xs(P), y1: T + H, y2: T + H + 4 }, svg);
    text(svg, xs(P), T + H + 16, String(P), { class: 'tk', 'text-anchor': 'middle' });
  }
  text(svg, L + W, T + H + 30, tx('post-x'), { class: 'tk', 'text-anchor': 'end' });
  el('rect', { x: x0, y: T, width: Math.max(1, x1 - x0), height: H, fill: COL.gold, 'fill-opacity': 0.14, stroke: COL.gold, 'stroke-opacity': 0.5 }, svg);
  const id = 'outside-' + Math.random().toString(36).slice(2, 8);
  const cp = el('clipPath', { id }, el('defs', {}, svg));
  el('rect', { x: 0, y: 0, width: x0, height: h }, cp); el('rect', { x: x1, y: 0, width: w - x1, height: h }, cp);
  const line = p => 'M' + p.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join('L');
  const [main, ...rest] = series, cur = pts(main.curve);
  // F_PLOT runs low to high frequency, i.e. long to short period; the area closes on the baseline
  el('path', { d: `${line(cur)}L${cur.at(-1)[0].toFixed(1)},${T + H}L${cur[0][0].toFixed(1)},${T + H}Z`, fill: main.colour, 'fill-opacity': 0.22, 'clip-path': `url(#${id})` }, svg);
  for (const s of rest) el('path', { d: line(pts(s.curve)), fill: 'none', stroke: s.colour, 'stroke-opacity': 0.6, 'stroke-width': 1, 'stroke-dasharray': '4 3' }, svg);
  el('path', { d: line(cur), fill: 'none', stroke: main.colour, 'stroke-width': 1.5 }, svg);
  svg.setAttribute('aria-label', `Posterior over period for ${ast.name}; the gold band is the ±5% window around ${ast.P.toFixed(2)} h.`);
}

function drawPosterior(curve, uni, yMax, ast = state.ast, preset = state.preset) {
  const c = seriesColour(preset), series = [{ curve, colour: c, label: preset === 'uniform' ? tx('name-uniform') : tx('name-this'), primary: true }];
  if (preset !== 'uniform') series.push({ curve: uni, colour: COL.red, label: tx('name-uniform') });
  plotPosterior(document.getElementById('fig2-post'), ast, series, 206, yMax);
}

// Figure 2 never computes on the page while the worker is up: a change sends the cadence and the
// selected asteroid to the worker, which answers with that asteroid's alias mass and posterior (and,
// once per asteroid and N, the reference curves) before it starts the population average. One request
// is in flight at a time; changes made meanwhile are sent together when it returns, so a slow device
// skips intermediate positions instead of queueing them. The plot redraws at most once per frame.
const refCache = new Map();                   // `${id}|${N}` -> {am, curve, peak} of the uniform cadence
const fig2 = { inflight: 0, dirty: false, sent: null, latest: null, drawPending: false, models: null, pop: { key: '', id: 0 } };

function update() {
  if (!worker) return updateSync();
  fig2.dirty = true;
  document.getElementById('hud-ast').dataset.state = 'pending';
  if (!fig2.inflight) sendRun();
}

function sendRun() {
  const ast = state.ast, N = state.N, key = `${ast.id}|${N}`;
  fig2.dirty = false; runId += 1; fig2.inflight = runId;
  fig2.sent = { id: runId, key, ast, preset: state.preset };
  fig2.models ||= models.map(m => ({ coeffs: m.coeffs, P: m.P, u: m.u }));
  const focus = { model: fig2.models[models.indexOf(ast)], nPlot: F_PLOT.length,
                  refs: refCache.has(key) ? null : { uniform: baselines[N].uniform, log: baselines[N].log, recommended: recommended[N] } };
  const tk = state.times.join(','), skipPop = tk === fig2.pop.key;   // same times: the population mean stands
  if (!skipPop) { fig2.pop = { key: tk, id: runId }; document.getElementById('hud-mean').dataset.state = 'running'; }
  worker.postMessage({ type: 'run', id: runId, times: state.times.slice(), models: fig2.models, nPhi: N_PHI, focus, skipPop });
  mcRequest();
}

function drawLatest() {
  fig2.drawPending = false;
  const { d, sent } = fig2.latest, ref = refCache.get(sent.key);
  if (!ref) return;
  if (state.pinKey !== sent.key) { state.pinKey = sent.key; state.pin = ref.peak; }   // y-axis pinned per asteroid and N
  state.pin = Math.max(state.pin, peak(d.curve));
  drawPosterior(d.curve, ref.curve, state.pin, sent.ast, sent.preset);
  const hudAst = document.getElementById('hud-ast');
  hudAst.textContent = fmt(d.am); hudAst.style.color = sent.preset === 'custom' ? COL.green : seriesColour(sent.preset);
  hudAst.dataset.state = fig2.inflight || fig2.dirty ? 'pending' : 'done';
  document.getElementById('hud-uni').textContent = fmt(ref.am);
}

/** the page computes Figure 2 itself only when the worker is unavailable. */
function updateSync() {
  const ast = state.ast, t = state.times;
  const am = aliasMass(buildBases(t, F), t, ast, F);
  const uni = uniformFor(ast, state.N);
  const curve = posteriorCurve(buildBases(t, F_PLOT), t, ast, F_PLOT);
  drawPosterior(curve, uni.curve, yPin(ast, state.N, curve));
  const hudAst = document.getElementById('hud-ast');
  hudAst.textContent = fmt(am); hudAst.style.color = state.preset === 'custom' ? COL.green : seriesColour(state.preset);
  document.getElementById('hud-uni').textContent = fmt(uni.am);
  hudAst.dataset.state = 'done';
  mcRequest();
}

// ---- live Monte Carlo alias rate ----
// The worker refines the estimate continuously; the readout is redrawn on its own clock: first at
// MC_GAP0 ms (about 3 Hz, the rate judged timely for stepping digits; 10 Hz was judged too fast),
// then each gap MC_GROW times longer, so the digits settle instead of flickering. A value is redrawn
// only when its rounded digits change by more than the current Monte Carlo error allows (hysteresis),
// it keeps two decimals once that error is under 0.05, and it is dimmed until the run converges.
// No values are blanked between runs: the previous numbers stay, dimmed, until new ones replace them.
// The simulation never competes with the page: it stops while a cadence is being changed and starts
// MC_IDLE_MS after the last change; it pauses while Figure 2 is off screen or the tab is hidden; and it
// computes for a share of wall time set by the device tier of js/perf.js (MC_DUTY), so it takes longer
// on a weak device instead of slowing it. The trials row shows how long the simulation takes.
const MC_GAP0 = 350, MC_GAP_MAX = 1600, MC_GROW = 1.45, MC_IDLE_MS = 400, MC_DUTY = [0.25, 0.5, 1];
const mc = { worker: null, key: '', n: null, k: null, done: false, timer: 0, gap: MC_GAP0, shown: {}, idle: 0,
             onScreen: false, active: 0, since: 0, runs: 0 };
const mcDuty = () => MC_DUTY[typeof PERF !== 'undefined' ? PERF.tier : 1] ?? 0.5;
const mcLive = () => mc.onScreen && !document.hidden;

function mcRequest() {
  if (!mc.worker) return;
  const key = state.times.join(','), focus = models.indexOf(state.ast);
  if (key === mc.key && focus === mc.focus) return;           // nothing changed
  mc.focus = focus;
  if (key === mc.key) { delete mc.shown['hud-mc-ast']; mc.worker.postMessage({ type: 'focus', id: mc.id, focus }); mcRender(false); mcRestartClock(); return; }
  mc.key = key; mc.id = ++mc.runs; mc.n = mc.k = null; mc.done = false; mc.started = false; mc.since = 0;
  mc.worker.postMessage({ type: 'stop' });                   // nothing runs while the cadence is moving
  mcDim(true); clearTimeout(mc.timer); mc.timer = 0;
  clearTimeout(mc.idle);
  mc.idle = setTimeout(function start() {
    if (strip.held) { mc.idle = setTimeout(start, MC_IDLE_MS); return; }   // a handle is still held: wait for release
    mc.active = 0; mc.since = mcLive() ? performance.now() : 0; mc.started = true;
    mc.worker.postMessage({ type: 'run', id: mc.id, times: state.times.slice(), models: models.map(m => ({ coeffs: m.coeffs, P: m.P })), focus: models.indexOf(state.ast), duty: mcDuty() });
    mcRestartClock();
  }, MC_IDLE_MS);
}
function mcDim(on) { const box = document.getElementById('hud-mc'); box.dataset.state = on ? 'running' : 'done'; box.setAttribute('aria-busy', String(on)); }
/** pause while nobody can see it; elapsed time counts only while it runs. */
function mcVisibility() {
  if (!mc.worker) return;
  const live = mcLive();
  if (live === mc.live) return;
  mc.live = live;
  if (!live && mc.since) { mc.active += performance.now() - mc.since; mc.since = 0; }
  if (live && !mc.done && mc.started) mc.since = performance.now();
  mc.worker.postMessage({ type: live ? 'resume' : 'pause' });
  if (live && !mc.done) mcSchedule();
}
function mcRestartClock() {
  mc.gap = MC_GAP0; clearTimeout(mc.timer); mc.timer = 0;
  mcDim(true);
  mcSchedule();
}
function mcSchedule() { if (!mc.timer && mcLive()) mc.timer = setTimeout(mcTick, mc.gap); }
function mcTick() {
  mc.timer = 0; mcRender(false);
  mc.gap = Math.min(MC_GAP_MAX, mc.gap * MC_GROW);
  if (!mc.done) mcSchedule();
}
function onMc(e) {
  const d = e.data; if (!d || d.id !== mc.id) return;
  const was = mc.done;
  mc.n = d.n; mc.k = d.k; mc.done = d.done;
  if (d.done && !was && mc.since) { mc.active += performance.now() - mc.since; mc.since = 0; }
  if (!d.done && was) mc.since = performance.now();         // focus top-up after a finished run
  if (d.done) { clearTimeout(mc.timer); mc.timer = 0; mcRender(true); }
}
/** draw one value: v the estimate, h its 95% Monte Carlo half-width; withH appends ± h. */
function mcShow(id, v, h, final, withH) {
  const el = document.getElementById(id), d = h > 0.05 ? 1 : 2, step = 10 ** -d, prev = mc.shown[id];
  const r = Math.round(v / step) * step;
  if (!final && prev && prev.d === d && Math.abs(v - prev.r) < step / 2 + h / 4) return;   // within the noise: keep the digits
  mc.shown[id] = { r, d };
  const hs = (Math.ceil(h / step - 1e-9) * step).toFixed(d);
  el.textContent = withH && h >= step / 2 ? tx('f2-mc-pm', { v: r.toFixed(d), h: hs }) : r.toFixed(d);
}
function mcRender(final) {
  if (!mc.n) return;
  const f = models.indexOf(state.ast);
  if (mc.n[f]) { const w = wilson(mc.k[f], mc.n[f]); mcShow('hud-mc-ast', 1 - w.p, w.h, final && mc.n[f] >= 4096, true); }
  if (mc.n.every(x => x > 0)) {
    let s = 0; for (let a = 0; a < mc.n.length; a++) s += 1 - mc.k[a] / mc.n[a];
    mcShow('hud-mc-all', s / mc.n.length, popHalfWidth(mc.n, mc.k), final, false);
  }
  let n = 0; for (let a = 0; a < mc.n.length; a++) n += mc.n[a];
  const secs = (mc.active + (mc.since ? performance.now() - mc.since : 0)) / 1e3;
  document.getElementById('hud-mc-trials').textContent = tx('f2-mc-trials', { n: n.toLocaleString('en-US'), s: secs.toFixed(secs < 10 ? 1 : 0) });
  if (final) mcDim(false);
}

function onWorker(e) {
  const d = e.data; if (!d) return;
  if (d.type === 'focus') {
    if (d.id !== fig2.inflight) return;
    fig2.inflight = 0;
    if (d.ref) refCache.set(fig2.sent.key, d.ref);
    fig2.latest = { d, sent: fig2.sent };
    if (fig2.dirty) sendRun();                               // moved meanwhile: ask for the newest cadence
    if (!fig2.drawPending) { fig2.drawPending = true; requestAnimationFrame(drawLatest); }
    return;
  }
  if (d.id !== fig2.pop.id) return;                          // population results of a replaced cadence
  if (d.type === 'phase' && d.k === N_PHI - 1) {           // fast on CPU: show only the full average
    const ci = meanCI(Array.from(d.perAst));
    document.getElementById('hud-mean').textContent = fmt(ci.mean);
    document.getElementById('hud-ci').textContent = `${fmt(ci.lo)}–${fmt(ci.hi)}`;
    document.getElementById('hud-mean').dataset.state = 'done';
  }
}


/** a small listbox: pill button opens a scrolling list; arrows, Home/End, PageUp/Down, type-ahead, Enter, Escape.
 *  items: [{id, label}]; onPick(id) runs when the value changes. Returns {set(id)}. */
function makePicker(root, items, value, onPick) {
  const btn = root.querySelector('.pick-btn'), val = root.querySelector('.pick-val'), list = root.querySelector('.pick-list');
  let cur = value, act = -1, typed = '', typedAt = 0;
  const lis = items.map((it, i) => {
    const li = document.createElement('li');
    li.id = `${list.id}-${i}`; li.setAttribute('role', 'option'); li.dataset.id = it.id; li.textContent = it.label;
    li.addEventListener('pointermove', () => activate(i, false));
    li.addEventListener('click', () => { choose(i); close(true); });
    list.appendChild(li); return li;
  });
  const idx = id => items.findIndex(it => it.id === id);
  function activate(i, scroll = true) {
    if (act >= 0) lis[act].classList.remove('active');
    act = Math.max(0, Math.min(items.length - 1, i)); lis[act].classList.add('active');
    list.setAttribute('aria-activedescendant', lis[act].id);
    if (scroll) lis[act].scrollIntoView({ block: 'nearest' });
  }
  function show(id) {
    cur = id; val.textContent = items[idx(id)].label;
    lis.forEach(li => li.setAttribute('aria-selected', String(li.dataset.id === id)));
  }
  function choose(i) { const id = items[i].id; if (id !== cur) { show(id); onPick(id); } }
  function open() {
    list.hidden = false; btn.setAttribute('aria-expanded', 'true');
    const i = idx(cur); activate(i, false); list.scrollTop = lis[i].offsetTop - list.clientHeight / 2 + lis[i].offsetHeight / 2;
    list.focus({ preventScroll: true });
  }
  function close(focusBtn) { list.hidden = true; btn.setAttribute('aria-expanded', 'false'); if (focusBtn) btn.focus({ preventScroll: true }); }
  const page = Math.max(1, Math.floor(272 / 26) - 1);
  btn.addEventListener('click', () => (list.hidden ? open() : close(true)));
  btn.addEventListener('keydown', e => { if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); open(); } });
  list.addEventListener('keydown', e => {
    const k = e.key, to = { ArrowDown: act + 1, ArrowUp: act - 1, Home: 0, End: items.length - 1, PageDown: act + page, PageUp: act - page }[k];
    if (to !== undefined) { e.preventDefault(); activate(to); return; }
    if (k === 'Enter' || k === ' ') { e.preventDefault(); choose(act); close(true); return; }
    if (k === 'Escape') { e.preventDefault(); close(true); return; }
    if (k === 'Tab') { close(false); return; }
    if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const now = performance.now(); typed = (now - typedAt > 700 ? '' : typed) + k.toLowerCase(); typedAt = now;
      const n = items.length, start = typed.length === 1 ? act + 1 : act;
      for (let s = 0; s < n; s++) { const i = (start + s) % n; if (items[i].label.toLowerCase().startsWith(typed)) { activate(i); break; } }
    }
  });
  list.addEventListener('focusout', e => { if (!root.contains(e.relatedTarget)) close(false); });
  document.addEventListener('pointerdown', e => { if (!list.hidden && !root.contains(e.target)) close(false); });
  show(value);
  return { set: show };
}

function initFig2() {
  strip.svg = document.getElementById('fig2-strip');
  state.ast = models.find(m => m.id === '5745');
  makePicker(document.getElementById('fig2-ast'), models.map(m => ({ id: m.id, label: tx('f2-option', { name: m.name, P: m.P.toFixed(2) }) })), '5745',
    id => { state.ast = models.find(m => m.id === id); update(); });
  state.times = presetTimes(state.preset, state.N);
  document.querySelectorAll('#fig2 [data-preset]').forEach(b => b.addEventListener('click', () => {
    state.preset = b.dataset.preset; state.times = presetTimes(state.preset, state.N); buildStrip(); syncButtons(); update();
  }));
  document.querySelectorAll('#fig2 [data-n]').forEach(b => b.addEventListener('click', () => {
    state.N = +b.dataset.n; if (state.preset === 'custom') state.preset = 'recommended';
    state.times = presetTimes(state.preset, state.N); buildStrip(); syncButtons(); update();
  }));
  try {
    worker = new Worker(new URL('./aliasmass-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = onWorker;
    worker.onerror = () => {                                 // e.g. no module workers: compute on the page instead
      worker = null; fig2.inflight = 0;
      document.getElementById('hud-mean').textContent = tx('f2-unavailable'); document.getElementById('hud-ci').textContent = '–';
      updateSync();
    };
  } catch (err) { worker = null; document.getElementById('hud-mean').textContent = tx('f2-unavailable'); }
  try {
    mc.worker = new Worker(new URL('./aliasmass-mc-worker.js', import.meta.url), { type: 'module' });
    mc.worker.onmessage = onMc;
    mc.worker.onerror = () => {                              // e.g. no module workers: no simulation, say so
      mc.worker = null; clearTimeout(mc.timer); clearTimeout(mc.idle); mcDim(false);
      document.getElementById('hud-mc-all').textContent = tx('f2-unavailable');
    };
    new IntersectionObserver(es => { mc.onScreen = es.at(-1).isIntersecting; mcVisibility(); }).observe(document.getElementById('fig2'));
    document.addEventListener('visibilitychange', mcVisibility);
  } catch (err) { mc.worker = null; document.getElementById('hud-mc-all').textContent = tx('f2-unavailable'); }
  buildStrip(); syncButtons(); update();
}

/** load a cadence (hours from first exposure, 8 to 12 exposures) into Figure 2. */
function loadCadence(times) {
  const t = projectCadence(times.map(Number));
  if (t.length < NS[0] || t.length > NS.at(-1)) return false;
  state.N = t.length; state.preset = 'custom'; state.times = t;
  buildStrip(); syncButtons(); update();
  return true;
}

// ---------------- shared ----------------
const dataCache = {};
const loadN = (kind, N) => (dataCache[`${kind}${N}`] ??= load(`${kind}_N${N}.json`));
const ramp = r => `rgba(226,221,212,${(0.06 + 0.8 * Math.min(1, Math.max(0, r))).toFixed(3)})`;

/** small exposure strip, 0 to 8 h. */
function miniStrip(svg, times, colour) {
  const w = widthOf(svg), h = 40, L = 8, R = 8, W = w - L - R, cy = 16, xs = hr => L + hr / SPAN_HR * W;
  sizeSvg(svg, w, h);
  el('line', { class: 'ax', x1: L, x2: L + W, y1: cy, y2: cy }, svg);
  for (let k = 0; k <= 8; k++) text(svg, xs(k), h - 2, String(k), { class: 'tk', 'text-anchor': 'middle' });
  times.forEach(hr => el('circle', { cx: xs(hr), cy, r: 4, fill: colour }, svg));
}

// ---------------- Figure 3 ----------------
const BASE_NAMES = new Proxy({}, { get: (_, k) => TEXT[k === 'uniform' || k === 'log' ? `name-${k}` : `base-${k}`] });
const f3 = { N: 8, data: null, order: [], sel: -1, xs: null, ys: null };
const baseColour = label => label === 'uniform' ? COL.red : label === 'log' ? COL.blue : COL.text;
const pointColour = p => p.kind === 'random' ? COL.random : p.kind === 'design' ? COL.green : baseColour(p.label);
let designs = null;                                          // replicate optimizer winners per N, loaded once

const pointName = p => p.kind === 'random' ? tx('f3-random-n', { n: p.label.split('_')[1] })
  : p.kind === 'design' ? tx('f3-design-n', { f: p.fold + 1, r: p.rep + 1 }) : BASE_NAMES[p.label] || p.label;

async function setFig3N(N) {
  f3.N = N;
  document.querySelectorAll('#fig3 [data-n3]').forEach(b => setPressed(b, +b.dataset.n3 === N));
  const [d, ds] = await Promise.all([loadN('scatter', N), designs || (designs = load('designs.json').catch(() => ({ designs: {} })))]);
  designs = ds;
  if (f3.N !== N) return;                                   // a later click won
  d.points = d.points.filter(p => p.kind !== 'design').concat((ds.designs[N] || []).map(q => ({ ...q, kind: 'design', label: `design_${q.fold}_${q.rep}` })));
  const keep = f3.data?.points[f3.sel]?.label;                // a named cadence stays selected across N
  f3.data = d;
  f3.order = d.points.map((_, i) => i).sort((a, b) => d.points[a].am - d.points[b].am);
  const want = keep && !keep.startsWith('rand_') ? keep : 'uniform';
  f3.sel = d.points.findIndex(p => p.label === want);
  if (f3.sel < 0) f3.sel = d.points.findIndex(p => p.label === 'uniform');
  drawFig3();
}

function drawFig3() {
  const svg = document.getElementById('fig3-plot'), d = f3.data; if (!d) return;
  const w = widthOf(svg);
  sizeSvg(svg, w, 380);
  const rows = legend(svg, w, tx('f3-title', { N: f3.N, rho: d.rho[0].toFixed(3), lo: d.rho[1].toFixed(3), hi: d.rho[2].toFixed(3) }), [
    { mark: '•', label: tx('name-random'), colour: COL.random }, { mark: '•', label: tx('name-uniform'), colour: COL.red },
    { mark: '•', label: tx('name-log'), colour: COL.blue }, { mark: '•', label: tx('f3-other'), colour: COL.text },
    ...(d.points.some(p => p.kind === 'design') ? [{ mark: '◆', label: tx('f3-designs'), colour: COL.green }] : [])]);
  const L = 44, R = 12, T = 30 + rows * 14, B = 36, h = 330 + T, W = w - L - R, H = h - T - B;
  svg.setAttribute('height', h); svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  const am = d.points.map(p => p.am), ar = d.points.map(p => p.ar), pad = 0.018;
  const x0 = Math.min(...am) - pad, x1 = Math.max(...am) + pad, y0 = Math.min(...ar) - pad, y1 = Math.max(...ar) + pad;
  f3.xs = v => L + (v - x0) / (x1 - x0) * W; f3.ys = v => T + H - (v - y0) / (y1 - y0) * H;
  el('path', { class: 'ax', d: `M${L},${T}V${T + H}H${L + W}` }, svg);
  for (let v = Math.ceil(x0 / 0.05) * 0.05; v <= x1; v += 0.05) {
    el('line', { class: 'ax', x1: f3.xs(v), x2: f3.xs(v), y1: T + H, y2: T + H + 4 }, svg);
    text(svg, f3.xs(v), T + H + 16, v.toFixed(2), { class: 'tk', 'text-anchor': 'middle' });
  }
  for (let v = Math.ceil(y0 / 0.05) * 0.05; v <= y1; v += 0.05) {
    el('line', { class: 'ax', x1: L - 4, x2: L, y1: f3.ys(v), y2: f3.ys(v) }, svg);
    text(svg, L - 7, f3.ys(v) + 3, v.toFixed(2), { class: 'tk', 'text-anchor': 'end' });
  }
  text(svg, L + W, T + H + 30, tx('f3-x'), { class: 'tk', 'text-anchor': 'end' });
  text(svg, L, T - 8, tx('f3-y'), { class: 'tk' });
  const g = el('g', {}, svg);
  d.points.forEach((p, i) => { if (p.kind === 'random') el('circle', { class: 'scatter-pt', cx: f3.xs(p.am), cy: f3.ys(p.ar), r: 1.8, fill: COL.random, 'data-i': i }, g); });
  d.points.forEach((p, i) => {                               // designs: small diamonds, so overlaps stay readable
    if (p.kind !== 'design') return;
    const cx = f3.xs(p.am), cy = f3.ys(p.ar), r = 3.6;
    el('path', { class: 'scatter-pt', d: `M${cx},${cy - r}L${cx + r},${cy}L${cx},${cy + r}L${cx - r},${cy}Z`, fill: COL.green, 'fill-opacity': 0.85, stroke: '#07091a', 'stroke-width': 0.8, 'data-i': i }, g);
  });
  const placed = [];
  d.points.map((p, i) => [p, i]).filter(([p]) => p.kind === 'baseline').sort((a, b) => f3.ys(a[0].ar) - f3.ys(b[0].ar)).forEach(([p, i]) => {
    const cx = f3.xs(p.am), cy = f3.ys(p.ar), c = baseColour(p.label);
    el('circle', { class: 'scatter-pt', cx, cy, r: 4.5, fill: c, 'data-i': i }, g);
    const name = BASE_NAMES[p.label] || p.label, right = cx < L + W - 120;
    let ly = cy + 3;
    while (placed.some(q => Math.abs(q.y - ly) < 11 && Math.abs(q.x - cx) < 130)) ly += 11;
    placed.push({ x: cx, y: ly });
    text(svg, right ? cx + 8 : cx - 8, ly, name, { class: 'tk', style: `fill:${c}`, stroke: '#07091a', 'stroke-width': 3, 'paint-order': 'stroke', 'text-anchor': right ? 'start' : 'end' });
  });
  el('circle', { id: 'fig3-hover', r: 7, fill: 'none', stroke: 'rgba(255,255,255,0.45)', 'stroke-width': 1, visibility: 'hidden', 'pointer-events': 'none' }, svg);
  el('circle', { id: 'fig3-ring', r: 8, fill: 'none', stroke: COL.gold, 'stroke-width': 1.5, 'pointer-events': 'none' }, svg);
  svg.setAttribute('aria-label', `Alias mass against simulated alias rate for ${d.points.length} cadences of ${f3.N} exposures; rank correlation ${d.rho[0].toFixed(3)}. Use the arrow keys to step through cadences.`);
  selectFig3(f3.sel);
}

function selectFig3(i) {
  const d = f3.data; if (!d || i < 0) return;
  f3.sel = i;
  const p = d.points[i], ring = document.getElementById('fig3-ring'), svg = document.getElementById('fig3-plot');
  ring.setAttribute('cx', f3.xs(p.am)); ring.setAttribute('cy', f3.ys(p.ar));
  svg.dataset.selected = String(i);
  document.getElementById('fig3-label').textContent = pointName(p);
  document.getElementById('fig3-am').textContent = fmt(p.am);
  document.getElementById('fig3-ar').textContent = fmt(p.ar);
  miniStrip(document.getElementById('fig3-strip'), p.times, pointColour(p));
}

function initFig3() {
  const svg = document.getElementById('fig3-plot');
  const nearest = e => {
    const r = svg.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    let best = -1, bd = 14 * 14;
    f3.data?.points.forEach((p, i) => { const dx = f3.xs(p.am) - x, dy = f3.ys(p.ar) - y, dd = dx * dx + dy * dy; if (dd < bd) { bd = dd; best = i; } });
    return best;
  };
  // hover only marks the nearest point; the selection, its readout and Load change on click or keys
  const showHover = i => { const h = document.getElementById('fig3-hover'); if (!h) return;
    if (i < 0 || i === f3.sel) { h.setAttribute('visibility', 'hidden'); svg.style.cursor = ''; return; }
    const p = f3.data.points[i]; h.setAttribute('cx', f3.xs(p.am)); h.setAttribute('cy', f3.ys(p.ar)); h.setAttribute('visibility', 'visible'); svg.style.cursor = 'pointer'; };
  svg.addEventListener('pointermove', e => showHover(nearest(e)));
  svg.addEventListener('pointerleave', () => showHover(-1));
  svg.addEventListener('click', e => { const i = nearest(e); if (i >= 0) { selectFig3(i); showHover(-1); } });
  svg.addEventListener('keydown', e => {
    const pos = f3.order.indexOf(f3.sel), n = f3.order.length;
    const to = { ArrowRight: pos + 1, ArrowUp: pos + 1, ArrowLeft: pos - 1, ArrowDown: pos - 1, PageUp: pos + 50, PageDown: pos - 50, Home: 0, End: n - 1 }[e.key];
    if (e.key === 'Enter') { e.preventDefault(); document.getElementById('fig3-load').click(); return; }
    if (to === undefined) return;
    e.preventDefault(); selectFig3(f3.order[Math.min(n - 1, Math.max(0, to))]);
  });
  document.getElementById('fig3-load').addEventListener('click', () => {
    const p = f3.data?.points[f3.sel]; if (!p) return;
    if (!loadCadence(p.times)) return;
    document.getElementById('fig2').scrollIntoView({ block: 'center' });
    document.querySelector('#fig2-strip [role="slider"]')?.focus({ preventScroll: true });   // keyboard users land on the loaded cadence
  });
  document.querySelectorAll('#fig3 [data-n3]').forEach(b => b.addEventListener('click', () => setFig3N(+b.dataset.n3)));
  return setFig3N(8);
}

// ---------------- Figure 4 ----------------
const STRATS = () => [['uniform', tx('name-uniform'), COL.red], ['log', tx('name-log'), COL.blue], ['random', tx('name-random'), COL.random], ['design', tx('name-designed'), COL.green]];
const SORTS = new Proxy({}, { get: (_, k) => TEXT[`f4-sort-${k}`] });
const f4 = { N: 8, sort: 'period', data: null, byId: null, order: [], sel: '5745', geom: null };
const curveCache = new Map();

async function setFig4N(N) {
  f4.N = N;
  document.querySelectorAll('#fig4 [data-n4]').forEach(b => setPressed(b, +b.dataset.n4 === N));
  const d = await loadN('heldout', N);
  if (f4.N !== N) return;
  f4.data = d; f4.byId = new Map(d.rows.map(r => [r.id, r]));
  orderFig4(); drawFig4();
}

function orderFig4() {
  const M = new Map(models.map(m => [m.id, m])), rows = f4.data.rows;
  const key = { period: r => M.get(r.id).P, gain: r => -(r.uniform - r.design), a2a1: r => M.get(r.id).a2a1, a41: r => M.get(r.id).a41 }[f4.sort];
  f4.order = rows.map(r => r.id).sort((a, b) => key(f4.byId.get(a)) - key(f4.byId.get(b)));
  document.querySelectorAll('#fig4 [data-sort]').forEach(b => setPressed(b, b.dataset.sort === f4.sort));
}

function drawFig4() {
  const svg = document.getElementById('fig4-matrix'), d = f4.data; if (!d) return;
  const cw = Math.floor(svg.parentElement.clientWidth), LBL = 74, MW = 50, n = f4.order.length;
  const cellW = Math.max(4, (cw - LBL - MW) / n), w = Math.ceil(LBL + n * cellW + MW), rowH = 24;
  sizeSvg(svg, w, 200);
  const rows = legend(svg, Math.min(w, cw), tx('f4-title', { N: f4.N }), [
    { mark: '■', label: '0', colour: ramp(0), labelColour: COL.random }, { mark: '■', label: '0.5', colour: ramp(0.5), labelColour: COL.random }, { mark: '■', label: '1', colour: ramp(1), labelColour: COL.random }]);
  const T = 24 + rows * 14, h = T + 4 * rowH + 26;
  svg.setAttribute('height', h); svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  f4.geom = { LBL, cellW, T, rowH, w };
  text(svg, w, T - 8, tx('f4-mean'), { class: 'tk', 'text-anchor': 'end' });
  STRATS().forEach(([k, label, c], r) => {
    const y = T + r * rowH;
    text(svg, 0, y + rowH / 2 + 2, label, { class: 'lg', fill: c });
    const g = el('g', { class: 'matrix-cell-row' }, svg);
    f4.order.forEach((id, j) => el('rect', { x: (LBL + j * cellW).toFixed(2), y: y + 2, width: (cellW + 0.4).toFixed(2), height: rowH - 4, fill: ramp(f4.byId.get(id)[k]) }, g));
    const mean = d.rows.reduce((s, x) => s + x[k], 0) / d.rows.length;
    const t = text(svg, w, y + rowH / 2 + 3, fmt(mean), { class: 'lg', fill: c, 'text-anchor': 'end' });
    t.setAttribute('data-mean', k);
  });
  text(svg, LBL, T + 4 * rowH + 16, tx('f4-footer', { n, sort: SORTS[f4.sort] }), { class: 'tk' });
  el('rect', { id: 'fig4-hover', y: T, height: 4 * rowH, width: cellW, fill: 'none', stroke: 'rgba(255,255,255,0.45)', 'stroke-width': 1, visibility: 'hidden' }, svg);
  el('rect', { id: 'fig4-sel', y: T - 1, height: 4 * rowH + 2, width: cellW + 2, fill: 'none', stroke: COL.gold, 'stroke-width': 1.5 }, svg);
  selectFig4(f4.sel);
}

function selectFig4(id, reveal = false) {
  if (!f4.byId?.has(id)) return;
  f4.sel = id;
  const svg = document.getElementById('fig4-matrix'), j = f4.order.indexOf(id), { LBL, cellW } = f4.geom;
  const x = LBL + j * cellW;
  document.getElementById('fig4-sel').setAttribute('x', x - 1);
  svg.dataset.selected = id;
  if (reveal) {
    const box = svg.parentElement;
    if (x < box.scrollLeft + LBL || x > box.scrollLeft + box.clientWidth - 60) box.scrollLeft = Math.max(0, x - box.clientWidth / 2);
  }
  const m = models.find(a => a.id === id), r = f4.byId.get(id);
  document.getElementById('fig4-name').textContent = m.name;
  document.getElementById('fig4-P').textContent = `${m.P.toFixed(3)} h`;
  document.getElementById('fig4-amp').textContent = `${m.amp.toFixed(2)} mag`;
  document.getElementById('fig4-a2a1').textContent = m.a2a1.toFixed(2);
  document.getElementById('fig4-a41').textContent = tx('f4-a41', { v: (1e3 * m.a41).toFixed(2).replace('-', '−') });
  document.querySelectorAll('#fig4-panel [data-rate]').forEach(e => { e.textContent = fmt(r[e.dataset.rate]); });
  const tb = document.querySelector('#fig4-fail tbody');
  tb.replaceChildren();
  [['uniform', tx('name-uniform')], ['log', tx('name-log')], ['design', tx('name-designed')]].forEach(([k, label]) => {
    const f = r.fail[k], tr = document.createElement('tr');
    [label, f.oneday, f.halfperiod, f.other, f.n_trials].forEach((v, i) => { const td = document.createElement('td'); td.textContent = v; if (i) td.className = 'v'; tr.appendChild(td); });
    tb.appendChild(tr);
  });
  const rec = recommended[f4.N], uni = baselines[f4.N].uniform;
  const curve = t => {
    const key = `${id}|${t.join(',')}`;
    if (!curveCache.has(key)) curveCache.set(key, posteriorCurve(buildBases(t, F_PLOT), t, m, F_PLOT));
    return curveCache.get(key);
  };
  plotPosterior(document.getElementById('fig4-post'), m, [
    { curve: curve(rec), colour: COL.green, label: tx('name-recommended'), primary: true },
    { curve: curve(uni), colour: COL.red, label: tx('name-uniform') }], 190);
}

function initFig4() {
  const svg = document.getElementById('fig4-matrix');
  const col = e => {
    const r = svg.getBoundingClientRect(), { LBL, cellW } = f4.geom, j = Math.floor((e.clientX - r.left - LBL) / cellW);
    return j >= 0 && j < f4.order.length ? j : -1;
  };
  svg.addEventListener('pointermove', e => {
    const j = col(e), hv = document.getElementById('fig4-hover'); if (!hv) return;
    if (j < 0) { hv.setAttribute('visibility', 'hidden'); return; }
    hv.setAttribute('x', f4.geom.LBL + j * f4.geom.cellW); hv.setAttribute('visibility', 'visible');
  });
  svg.addEventListener('pointerleave', () => document.getElementById('fig4-hover')?.setAttribute('visibility', 'hidden'));
  svg.addEventListener('click', e => { const j = col(e); if (j >= 0) selectFig4(f4.order[j]); });
  svg.addEventListener('keydown', e => {
    const pos = f4.order.indexOf(f4.sel), n = f4.order.length;
    const to = { ArrowRight: pos + 1, ArrowLeft: pos - 1, PageUp: pos + 10, PageDown: pos - 10, Home: 0, End: n - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault(); selectFig4(f4.order[Math.min(n - 1, Math.max(0, to))], true);
  });
  document.querySelectorAll('#fig4 [data-n4]').forEach(b => b.addEventListener('click', () => setFig4N(+b.dataset.n4)));
  document.querySelectorAll('#fig4 [data-sort]').forEach(b => b.addEventListener('click', () => { f4.sort = b.dataset.sort; if (f4.data) { orderFig4(); drawFig4(); } }));
  return setFig4N(8);
}

// ---------------- Table 1 ----------------
async function initTab1() {
  const cv = await load('crossval.json'), tb = document.querySelector('#tab1 tbody');
  const band = { all: tx('tab1-all'), lo: tx('tab1-lo'), hi: tx('tab1-hi') };
  const sgn = x => x.toFixed(3).replace('-', '−'), gain = ([v, lo, hi]) => `${v >= 0 ? '+' : ''}${sgn(v)} [${sgn(lo)}, ${sgn(hi)}]`;
  cv.rows.forEach((r, i) => {
    const tr = document.createElement('tr');
    if (r.band === 'all' && i) tr.className = 'n-start';
    const cells = [[r.band === 'all' ? r.N : ''], [`${band[r.band]} (${cv.bands[r.band]})`, 'l'], [fmt(r.AR_uniform)], [fmt(r.AR_log)], [fmt(r.AR_design), 'v'], [gain(r.vs_uniform), 'v'], [gain(r.vs_log), 'v']];
    cells.forEach(([v, c]) => { const td = document.createElement('td'); td.textContent = v; if (c) td.className = c; tr.appendChild(td); });
    tb.appendChild(tr);
  });
}

// ---------------- Figure 5 ----------------
const f5 = { N: 8 };
const startOf = () => { const v = document.getElementById('fig5-start').value; return /^\d{2}:\d{2}$/.test(v) ? v : '21:30'; };
function planRows() {
  const t = recommended[f5.N], c = clockTimes(startOf(), t);
  return [['exposure', 'clock', 'hours_from_first'], ...t.map((h, i) => [i + 1, c[i], h.toFixed(2)])];
}

function drawFig5() {
  const svg = document.getElementById('fig5-strips'), w = widthOf(svg), start = startOf();
  sizeSvg(svg, w, 200);
  const rows = legend(svg, w, tx('f5-title'), [{ mark: '•', label: tx('f5-this', { N: f5.N }), colour: COL.green }, { mark: '•', label: tx('f5-other'), colour: COL.random }]);
  const L = 28, R = 16, T = 18 + rows * 14, rowH = 24, W = w - L - R, xs = hr => L + hr / SPAN_HR * W, h = T + NS.length * rowH + 26;
  svg.setAttribute('height', h); svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  NS.forEach((N, r) => {
    const y = T + r * rowH + rowH / 2, on = N === f5.N, c = on ? COL.green : COL.random;
    text(svg, 0, y + 3, String(N), { class: 'lg', fill: c });
    el('line', { class: 'ax', x1: L, x2: L + W, y1: y, y2: y }, svg);
    recommended[N].forEach(hr => el('circle', { cx: xs(hr), cy: y, r: on ? 4.5 : 3, fill: c }, svg));
  });
  const step = W < 420 ? 2 : 1, yb = T + NS.length * rowH;
  for (let k = 0; k <= 8; k += step) {
    el('line', { class: 'ax', x1: xs(k), x2: xs(k), y1: yb, y2: yb + 4 }, svg);
    text(svg, xs(k), yb + 16, clockTimes(start, [k])[0], { class: 'tk', 'text-anchor': 'middle' });
  }
  const tb = document.querySelector('#fig5-list tbody'); tb.replaceChildren();
  planRows().slice(1).forEach(r => {
    const tr = document.createElement('tr');
    r.forEach((v, i) => { const td = document.createElement('td'); td.textContent = v; if (i === 1) td.className = 'v'; tr.appendChild(td); });
    tb.appendChild(tr);
  });
  document.getElementById('fig5-status').textContent = '';
}

function initFig5() {
  const setN = N => { f5.N = N; document.querySelectorAll('#fig5 [data-n5]').forEach(b => setPressed(b, +b.dataset.n5 === N)); drawFig5(); };
  document.querySelectorAll('#fig5 [data-n5]').forEach(b => b.addEventListener('click', () => setN(+b.dataset.n5)));
  document.getElementById('fig5-start').addEventListener('input', drawFig5);
  const status = document.getElementById('fig5-status');
  document.getElementById('fig5-copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(toCSV(planRows())); status.textContent = tx('f5-copied'); }
    catch { status.textContent = tx('f5-blocked'); }
  });
  document.getElementById('fig5-csv').addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([toCSV(planRows())], { type: 'text/csv' }));
    a.download = `aliasmass-cadence-N${f5.N}-${startOf().replace(':', '')}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  setN(8);
}

// ---------------- boot ----------------
async function boot() {
  readColours();
  await document.fonts.ready;
  [{ models }, { baselines }, { recommended }] = await Promise.all(['models.json', 'baselines.json', 'recommended.json'].map(load));
  // A_k = hypot(a_k, b_k) of the truth model's coefficients [c0, a1, b1, a2, b2, ...] (mag)
  const amp = (c, k) => 2 * k < c.length ? Math.hypot(c[2 * k - 1], c[2 * k]) : 0;
  models.forEach(m => { m.a41 = amp(m.coeffs, 4) ** 2 - amp(m.coeffs, 1) ** 2; });
  drawFig1();
  initFig2();
  initFig5();
  await Promise.all([initFig3(), initFig4(), initTab1()]);
  let last = 0;
  new ResizeObserver(() => {
    const w = document.getElementById('fig2').clientWidth; if (w === last) return; last = w;
    drawFig1(); buildStrip(); if (worker && fig2.latest) drawLatest(); else update(); drawFig3(); drawFig4(); drawFig5();
  }).observe(document.getElementById('fig2'));
  if (new URLSearchParams(location.search).has('debug'))         // test handle: astcadence.html?debug
  window.astcadence = { loadCadence, state, models, baselines, recommended, fig3Selected: () => f3.data?.points[f3.sel], fig3Points: () => f3.data?.points || [] };
  document.dispatchEvent(new CustomEvent('astcadence:ready'));
}

boot().catch(err => { console.error('astcadence:', err); });
