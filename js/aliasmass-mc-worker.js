// Web Worker: Monte Carlo alias rate for one cadence on every asteroid, refined until it converges.
// in:  {type:'run', id, times, models:[{coeffs, P}], focus, duty}   a new run cancels the one in flight
//      {type:'focus', id, focus}                              move the extra trials to another asteroid
//      {type:'stop'}                                          cancel the run in flight
//      {type:'pause'} / {type:'resume'}                       hold and continue (page hidden, figure off screen)
// out: {type:'mc', id, n: Int32Array, k: Int32Array, done}     trials and correct recoveries per asteroid
// Each asteroid has its own seeded stream, the same for every cadence (common random numbers), so two
// cadences are compared on the same draws. Work runs in slices of about SLICE_MS between messages;
// duty in (0, 1] is the fraction of wall time spent computing: after each slice the worker idles
// SLICE_MS * (1 / duty - 1) ms, so on a weak device it leaves the CPU to the page.
// Every asteroid gets ROUND trials per round until the population estimate's 95% Monte Carlo
// half-width is below POP_TOL (or CAP trials each); the focus asteroid runs on to CAP.
import { mcCadence, mcModel, mcRunner, rng } from './aliasmass-mc.js';

export const CAP = 4096, ROUND = 16, POP_TOL = 0.002, SLICE_MS = 24, POST_MS = 90;

export function popHalfWidth(n, k) {
  let v = 0, A = n.length;
  for (let a = 0; a < A; a++) { if (!n[a]) return Infinity; const q = k[a] / n[a]; v += q * (1 - q) / n[a]; }
  return 1.96 * Math.sqrt(v) / A;
}

/** post(msg) sends; schedule(fn, ms) runs fn later; now() is a millisecond clock. */
export function makeMcRunner(post, schedule, now = () => performance.now()) {
  let job = null, paused = false;
  const seedOf = a => 0x5DEECE66 + 7919 * a;
  function step(j) {
    if (job !== j) return;
    if (paused) { j.waiting = true; return; }
    const t0 = now(), A = j.models.length;
    while (now() - t0 < SLICE_MS) {
      if (!j.popDone) {                                        // one asteroid of the current round
        const a = j.next;
        j.k[a] += j.run(j.m[a], j.r[a], ROUND); j.n[a] += ROUND;
        if (++j.next === A) {
          j.next = 0;
          j.popDone = popHalfWidth(j.n, j.k) < POP_TOL || j.n.every(x => x >= CAP);
        }
      }
      const f = j.focus;                                       // the focus asteroid, alternating
      if (f >= 0 && j.n[f] < CAP) { const b = Math.min(64, CAP - j.n[f]); j.k[f] += j.run(j.m[f], j.r[f], b); j.n[f] += b; }
      if (j.popDone && (f < 0 || j.n[f] >= CAP)) break;
    }
    const done = j.popDone && (j.focus < 0 || j.n[j.focus] >= CAP);
    if (done || now() - j.posted >= POST_MS) { j.posted = now(); post({ type: 'mc', id: j.id, n: j.n.slice(), k: j.k.slice(), done }); }
    j.running = !done;
    if (!done) schedule(() => step(j), SLICE_MS * (1 / j.duty - 1));
  }
  return function handle(msg) {
    if (!msg) return;
    if (msg.type === 'stop') { job = null; return; }
    if (msg.type === 'pause') { paused = true; return; }
    if (msg.type === 'resume') {
      paused = false;
      if (job && job.waiting) { job.waiting = false; schedule(() => step(job), 0); }
      return;
    }
    if (msg.type === 'focus') {
      if (!job || job.id !== msg.id) return;
      job.focus = msg.focus;
      if (!job.running) { job.running = true; job.posted = -Infinity; schedule(() => step(job), 0); }   // finished run: top up the new focus
      return;
    }
    if (msg.type !== 'run') return;
    const cad = mcCadence(msg.times), A = msg.models.length;
    const j = { id: msg.id, focus: msg.focus ?? -1, models: msg.models, run: mcRunner(cad), next: 0, popDone: false, posted: -Infinity, running: true, waiting: false,
                duty: Math.min(1, Math.max(0.05, msg.duty || 1)),
                m: msg.models.map(m => mcModel(cad, m)), r: msg.models.map((_, a) => rng(seedOf(a))),
                n: new Int32Array(A), k: new Int32Array(A) };
    job = j;
    schedule(() => step(j), 0);
  };
}

if (typeof self !== 'undefined' && typeof window === 'undefined' && typeof self.postMessage === 'function') {
  const handle = makeMcRunner(m => self.postMessage(m), (fn, ms) => setTimeout(fn, ms));
  self.onmessage = e => handle(e.data);
}
