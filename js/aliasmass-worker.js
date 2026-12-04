// Web Worker: alias mass for every asteroid, one rotation phase at a time.
// in:  {type:'run', id, times, models:[{coeffs, P, u}], nPhi, focus?, skipPop?}
//      focus = {model, nPlot, refs?}: the selected asteroid, answered first, before any population phase;
//      refs = {uniform, log, recommended} cadences, sent only when the page has no reference curves yet
// out: {type:'focus', id, am, curve, ref?: {am, curve, peak}}  alias mass, posterior on freqGrid(nPlot);
//      ref: the uniform cadence's alias mass and posterior, and the tallest uniform/log/recommended peak
//      {type:'phase', id, k, perAst: Float64Array (running mean over phases 0..k)}, then {type:'done', id}
// A new run cancels the one in flight: its remaining phases are never posted. skipPop (same times,
// another asteroid) answers the focus only and leaves the population run in flight alone.
import { freqGrid, buildBases, aliasMassPhase, aliasMass, posteriorCurve, T_STAR } from './aliasmass-engine.js';

const FREQS = freqGrid(), PLOT = new Map();
const plotGrid = n => PLOT.get(n) || PLOT.set(n, freqGrid(n)).get(n);
const peak = c => c.reduce((a, b) => Math.max(a, b), 0);

/** alias mass and plotted posterior of one model under cadence t (bases on the paper grid optional). */
function focusOf(t, model, nPlot, bases = buildBases(t, FREQS)) {
  const fp = plotGrid(nPlot);
  return { am: aliasMass(bases, t, model, FREQS), curve: posteriorCurve(buildBases(t, fp), t, model, fp) };
}

/** post(msg) sends a message; schedule(fn) runs fn later, so new messages can arrive between phases. */
export function makeRunner(post, schedule) {
  let current = null;
  return function handle(msg) {
    if (!msg || msg.type !== 'run') return;
    const job = { id: msg.id, times: msg.times, models: msg.models, nPhi: msg.nPhi || 16 };
    job.bases = buildBases(job.times, FREQS);
    if (msg.focus) {
      const { model, nPlot, refs } = msg.focus, out = { type: 'focus', id: job.id, ...focusOf(job.times, model, nPlot, job.bases) };
      if (refs) {
        const u = focusOf(refs.uniform, model, nPlot), fp = plotGrid(nPlot);
        const others = [refs.log, refs.recommended].map(t => peak(posteriorCurve(buildBases(t, fp), t, model, fp)));
        out.ref = { am: u.am, curve: u.curve, peak: Math.max(peak(u.curve), ...others) };
      }
      post(out);
    }
    if (msg.skipPop) return;
    job.sum = new Float64Array(job.models.length);
    current = job;
    const step = k => {
      if (current !== job) return;                       // cancelled by a newer run
      job.models.forEach((m, a) => { job.sum[a] += aliasMassPhase(job.bases, job.times, m, k, job.nPhi, T_STAR, FREQS); });
      const perAst = job.sum.map(s => s / (k + 1));
      post({ type: 'phase', id: job.id, k, perAst });
      if (k + 1 < job.nPhi) schedule(() => step(k + 1));
      else { post({ type: 'done', id: job.id }); current = null; }
    };
    schedule(() => step(0));
  };
}

if (typeof self !== 'undefined' && typeof window === 'undefined' && typeof self.postMessage === 'function') {
  const handle = makeRunner(m => self.postMessage(m), fn => setTimeout(fn, 0));
  self.onmessage = e => handle(e.data);
}
