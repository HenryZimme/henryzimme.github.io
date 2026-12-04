// Monte Carlo alias rate in the browser: a fused float64 port of alias-mass v1.0.0
// falc.falc_argmin (lib/falc.py) with the draws of falc._falc_magnitudes.
// One trial: uniform rotation phase u and N(0, sigma^2) noise per exposure; centred
// magnitudes y; coarse projected energies ||U_f^T y||^2 on the 200-frequency grid;
// the FALC_N_PEAKS highest peak candidates (coarse_peaks) each open a window of
// w fine-grid frequencies (1000-point grid) one coarse step either side; the
// highest fine energy over the windows wins (first on ties). The trial is correct
// when |24/f - P| / P < TOL_FRAC. Everything runs in one loop per trial with
// preallocated buffers: no per-trial allocation.
// The draws come from a seeded xoshiro128** stream, not NumPy's, so counts agree
// with the reference in distribution, not trial by trial.
import { freqGrid, buildBases, N_PARAMS, TOL_FRAC } from './aliasmass-engine.js';

export const N_FREQ_FINE = 1000, FALC_N_PEAKS = 3, NOISE_SIGMA = 0.04;
const TWO_PI = 2 * Math.PI;
const FC = freqGrid(), FF = freqGrid(N_FREQ_FINE);
const DFC = FC[1] - FC[0], DFF = FF[1] - FF[0];
export const WINDOW = Math.ceil(2 * DFC / DFF) + 2;          // falc.falc_window_width

/** xoshiro128** seeded by splitmix32; next() returns a uint32. */
export function rng(seed) {
  let x = seed >>> 0;
  const sm = () => { x = (x + 0x9E3779B9) >>> 0; let z = x; z = Math.imul(z ^ (z >>> 16), 0x85EBCA6B); z = Math.imul(z ^ (z >>> 13), 0xC2B2AE35); return (z ^ (z >>> 16)) >>> 0; };
  let a = sm(), b = sm(), c = sm(), d = sm();
  const next = () => {
    const r = Math.imul(((Math.imul(b, 5) << 7) | (Math.imul(b, 5) >>> 25)), 9) >>> 0, t = b << 9;
    c ^= a; d ^= b; b ^= c; a ^= d; c ^= t; d = (d << 11) | (d >>> 21);
    return r;
  };
  const uniform = () => (next() + 0.5) / 4294967296;            // (0, 1)
  let spare = NaN;
  const normal = () => {                                         // Box-Muller, both outputs used
    if (spare === spare) { const s = spare; spare = NaN; return s; }
    const r = Math.sqrt(-2 * Math.log(uniform())), th = TWO_PI * uniform();
    spare = r * Math.sin(th); return r * Math.cos(th);
  };
  return { next, uniform, normal };
}

/** per-cadence operators: coarse and fine orthonormal FALC bases, flat [F][5][N]. */
export function mcCadence(timesHr) {
  return { times: Float64Array.from(timesHr), N: timesHr.length, Uc: buildBases(timesHr, FC), Uf: buildBases(timesHr, FF) };
}

/** per-(cadence, asteroid) truth terms: PQ (2K x N) so that the noiseless magnitudes at phase
 *  offset u are sum_k cos(2 pi k u) PQ[k] + sin(2 pi k u) PQ[K+k] (falc._falc_magnitudes), and
 *  the fine-grid correct window. */
export function mcModel(cad, model) {
  const { N, times } = cad, c = model.coeffs, K = (c.length - 1) >> 1, Pd = model.P / 24;
  const PQ = new Float64Array(2 * K * N);
  for (let n = 0; n < N; n++) {
    const jd = times[n] / 24, phi = (jd % Pd) / Pd;
    for (let k = 1; k <= K; k++) {
      const a = c[2 * k - 1], b = c[2 * k], th = TWO_PI * k * phi, co = Math.cos(th), si = Math.sin(th);
      PQ[(k - 1) * N + n] = a * co + b * si;
      PQ[(K + k - 1) * N + n] = b * co - a * si;
    }
  }
  const ok = new Uint8Array(N_FREQ_FINE);
  for (let j = 0; j < N_FREQ_FINE; j++) ok[j] = Math.abs(24 / FF[j] - model.P) / model.P < TOL_FRAC ? 1 : 0;
  return { K, PQ, ok };
}

/** a trial runner for one cadence; run(m, r, n) returns the correct recoveries in n trials of model m drawn from stream r. */
export function mcRunner(cad, sigma = NOISE_SIGMA) {
  const { N, Uc, Uf } = cad, Fc = FC.length, Ff = FF.length, P5 = N_PARAMS * N;
  const y = new Float64Array(N), e = new Float64Array(Fc), rot = new Float64Array(16);
  const pk = new Int32Array(FALC_N_PEAKS), pv = new Float64Array(FALC_N_PEAKS);
  // five dot products in one pass over the exposures (independent accumulators)
  const energy = (U, o) => {
    let z0 = 0, z1 = 0, z2 = 0, z3 = 0, z4 = 0;
    for (let n = 0; n < N; n++) { const v = y[n]; z0 += U[o + n] * v; z1 += U[o + N + n] * v; z2 += U[o + 2 * N + n] * v; z3 += U[o + 3 * N + n] * v; z4 += U[o + 4 * N + n] * v; }
    return z0 * z0 + z1 * z1 + z2 * z2 + z3 * z3 + z4 * z4;
  };
  /** fine-grid index FALC recovers for the magnitudes in y (centred here). */
  const argmin = () => {
    let mean = 0; for (let n = 0; n < N; n++) mean += y[n];
    mean /= N; for (let n = 0; n < N; n++) y[n] -= mean;
    for (let f = 0, o = 0; f < Fc; f++, o += P5) e[f] = energy(Uc, o);
    // coarse_peaks: e_i > e_{i-1} and e_i >= e_{i+1} (-inf beyond the ends); top 3, ties to the lower index
    let np = 0;
    for (let i = 0; i < Fc; i++) {
      const v = e[i];
      if (!((i === 0 || v > e[i - 1]) && (i === Fc - 1 || v >= e[i + 1]))) continue;
      let at = np < FALC_N_PEAKS ? np : FALC_N_PEAKS;
      while (at > 0 && v > pv[at - 1]) at--;                     // strict: an equal earlier peak stays ahead
      if (at >= FALC_N_PEAKS) continue;
      for (let s = Math.min(np, FALC_N_PEAKS - 1); s > at; s--) { pv[s] = pv[s - 1]; pk[s] = pk[s - 1]; }
      pv[at] = v; pk[at] = i; if (np < FALC_N_PEAKS) np++;
    }
    for (let s = np; s < FALC_N_PEAKS; s++) pk[s] = pk[0];
    // refinement: max fine energy over the windows, in peak then frequency order, first wins
    let best = 0, bestE = -Infinity;
    for (let s = 0; s < FALC_N_PEAKS; s++) {
      const j0 = Math.ceil((FC[0] + (pk[s] - 1) * DFC - FF[0]) / DFF - 1e-9);
      for (let w = 0; w < WINDOW; w++) {
        const j = Math.min(Ff - 1, Math.max(0, j0 + w)), v = energy(Uf, j * P5);
        if (v > bestE) { bestE = v; best = j; }
      }
    }
    return best;
  };
  const run = (m, r, n) => {
    const { K, PQ, ok } = m;
    let hits = 0;
    for (let t = 0; t < n; t++) {
      const u = r.uniform();
      for (let k = 1; k <= K; k++) { rot[k - 1] = Math.cos(TWO_PI * k * u); rot[K + k - 1] = Math.sin(TWO_PI * k * u); }
      for (let i = 0; i < N; i++) y[i] = sigma * r.normal();
      for (let j = 0; j < 2 * K; j++) { const c = rot[j], o = j * N; for (let i = 0; i < N; i++) y[i] += c * PQ[o + i]; }
      hits += ok[argmin()];
    }
    return hits;
  };
  run.argmin = (yIn) => { y.set(yIn); return argmin(); };        // for tests
  return run;
}

/** 95% Wilson half-width and centre for k successes in n trials. */
export function wilson(k, n, z = 1.96) {
  if (!n) return { p: NaN, lo: 0, hi: 1, h: 0.5 };
  const p = k / n, z2 = z * z, d = 1 + z2 / n, c = (p + z2 / (2 * n)) / d, h = z * Math.sqrt(p * (1 - p) / n + z2 / (4 * n * n)) / d;
  return { p, lo: c - h, hi: c + h, h };
}

export { FC, FF };
