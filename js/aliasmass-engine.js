// Alias mass in the browser: a port of alias-mass v1.0.0 posterior_proxies
// (lib/alias_mass.py, lib/falc.py) for one cadence, in float64.
// alias mass = 1 - sum_f p(f) W(f), p(f) ∝ exp(-RSS(f)/T), averaged over N_PHI
// rotation phases (m/N_PHI + u_a) mod 1; RSS from the 2-harmonic FALC fit.

export const P_MIN_HR = 2.2, P_MAX_HR = 20.0, N_FREQ_GRID = 200, N_PARAMS = 5;
export const N_PHI = 16, TOL_FRAC = 0.05, T_STAR = 2 * 0.04 * 0.04, MIN_GAP_HR = 0.25, SPAN_HR = 8.0;
const RCOND = 1e-8, TWO_PI = 2 * Math.PI;

/** linear trial-frequency grid in cycles/day on [24/P_MAX, 24/P_MIN] (falc.freq_grid). */
export function freqGrid(n = N_FREQ_GRID) {
  const lo = 24 / P_MAX_HR, hi = 24 / P_MIN_HR, f = new Float64Array(n);
  for (let i = 0; i < n; i++) f[i] = lo + (hi - lo) * i / (n - 1);
  return f;
}

/** orthonormal basis of the FALC design per frequency (falc.range_operator, CGS2),
 *  flat [F][5][N]; columns whose residual is below RCOND*sqrt(N) are zeroed. */
export function buildBases(timesHr, freqs) {
  const N = timesHr.length, F = freqs.length, Q = new Float64Array(F * N_PARAMS * N);
  const d = new Float64Array(N), v = new Float64Array(N), coef = new Float64Array(N_PARAMS);
  const tol = RCOND * Math.sqrt(N);
  for (let fi = 0; fi < F; fi++) {
    const base = fi * N_PARAMS * N;
    for (let j = 0; j < N_PARAMS; j++) {
      const h = (j + 1) >> 1, isCos = j % 2 === 1;
      for (let n = 0; n < N; n++) {
        const ft = TWO_PI * freqs[fi] * (timesHr[n] / 24);
        d[n] = j === 0 ? 1 : isCos ? Math.cos(h * ft) : Math.sin(h * ft);
        v[n] = d[n];
      }
      for (let pass = 0; pass < (j ? 2 : 0); pass++) {        // classical Gram-Schmidt, applied twice
        for (let k = 0; k < j; k++) {
          let s = 0; for (let n = 0; n < N; n++) s += Q[base + k * N + n] * v[n];
          coef[k] = s;
        }
        for (let k = 0; k < j; k++) for (let n = 0; n < N; n++) v[n] -= Q[base + k * N + n] * coef[k];
      }
      let r = 0; for (let n = 0; n < N; n++) r += v[n] * v[n];
      r = Math.sqrt(r);
      const keep = r > tol;
      for (let n = 0; n < N; n++) Q[base + j * N + n] = keep ? v[n] / r : 0;
    }
  }
  return Q;
}

/** noiseless truth-model magnitudes at the cadence for rotation phase offset ph0. */
function modelMags(timesHr, coeffs, P, ph0, out) {
  const Pd = P / 24, K = (coeffs.length - 1) >> 1;
  for (let n = 0; n < timesHr.length; n++) {
    const jd = timesHr[n] / 24, phi = ((jd % Pd) / Pd + ph0) % 1;
    let m = coeffs[0];
    for (let k = 1; k <= K; k++) m += coeffs[2 * k - 1] * Math.cos(TWO_PI * k * phi) + coeffs[2 * k] * Math.sin(TWO_PI * k * phi);
    out[n] = m;
  }
  return out;
}

/** alias mass for one rotation phase of one asteroid. Fused single pass over
 *  frequencies: projected energy, RSS, online log-sum-exp and windowed sum. */
export function aliasMassPhase(bases, timesHr, model, phaseIndex, nPhi = N_PHI, T = T_STAR, freqs = freqGrid()) {
  const N = timesHr.length, F = freqs.length, y = modelMags(timesHr, model.coeffs, model.P, (phaseIndex / nPhi + model.u) % 1, new Float64Array(N));
  let mean = 0; for (let n = 0; n < N; n++) mean += y[n];
  mean /= N;
  let yy = 0; for (let n = 0; n < N; n++) { y[n] -= mean; yy += y[n] * y[n]; }
  const P = model.P;
  let m = -Infinity, S = 0, Sw = 0;
  for (let fi = 0; fi < F; fi++) {
    const base = fi * N_PARAMS * N;
    let e = 0;
    for (let k = 0; k < N_PARAMS; k++) {
      let z = 0; const o = base + k * N;
      for (let n = 0; n < N; n++) z += y[n] * bases[o + n];
      e += z * z;
    }
    const lp = -(yy - e) / T;
    const w = Math.abs(24 / freqs[fi] - P) / P < TOL_FRAC ? 1 : 0;
    if (lp > m) { const s = Math.exp(m - lp); S *= s; Sw *= s; m = lp; }
    const p = Math.exp(lp - m);
    S += p; Sw += w * p;
  }
  return 1 - Sw / S;
}

/** alias mass averaged over the nPhi-phase quadrature. */
export function aliasMass(bases, timesHr, model, freqs = freqGrid(), nPhi = N_PHI, T = T_STAR) {
  let s = 0;
  for (let k = 0; k < nPhi; k++) s += aliasMassPhase(bases, timesHr, model, k, nPhi, T, freqs);
  return s / nPhi;
}

/** phase-averaged posterior p(f) for plotting (any grid; the readouts use the paper grid). */
export function posteriorCurve(bases, timesHr, model, freqs, nPhi = N_PHI, T = T_STAR) {
  const N = timesHr.length, F = freqs.length, out = new Float64Array(F), lp = new Float64Array(F), y = new Float64Array(N);
  for (let k = 0; k < nPhi; k++) {
    modelMags(timesHr, model.coeffs, model.P, (k / nPhi + model.u) % 1, y);
    let mean = 0; for (let n = 0; n < N; n++) mean += y[n];
    mean /= N;
    let yy = 0; for (let n = 0; n < N; n++) { y[n] -= mean; yy += y[n] * y[n]; }
    let mx = -Infinity;
    for (let fi = 0; fi < F; fi++) {
      const base = fi * N_PARAMS * N; let e = 0;
      for (let j = 0; j < N_PARAMS; j++) { let z = 0; for (let n = 0; n < N; n++) z += y[n] * bases[base + j * N + n]; e += z * z; }
      lp[fi] = -(yy - e) / T; if (lp[fi] > mx) mx = lp[fi];
    }
    let S = 0; for (let fi = 0; fi < F; fi++) { lp[fi] = Math.exp(lp[fi] - mx); S += lp[fi]; }
    for (let fi = 0; fi < F; fi++) out[fi] += lp[fi] / S / nPhi;
  }
  return out;
}

/** anchored cadence, port of alias-mass cadences._project_times: clip to [0, span], sort,
 *  t_1 = 0; forward push to minGap; on overshoot rescale the interior into
 *  [minGap, span - minGap] and repair forward then backward; t_N = span. */
export function projectCadence(timesHr, minGap = MIN_GAP_HR, span = SPAN_HR) {
  const t = timesHr.map(x => Math.min(span, Math.max(0, Number.isFinite(x) ? x : 0))).sort((a, b) => a - b);
  const n = t.length;
  if (n < 2) return t;
  t[0] = 0;
  for (let j = 1; j < n; j++) if (t[j] - t[j - 1] < minGap) t[j] = t[j - 1] + minGap;
  if (t[n - 1] > span + 1e-9) {
    const lo = minGap, hi = span - minGap, raw = t.slice(1, n - 1);
    const rmin = Math.min(...raw), rmax = Math.max(...raw), s = rmax - rmin;
    for (let j = 1; j < n - 1; j++) {
      t[j] = s > 1e-8 ? lo + (raw[j - 1] - rmin) / s * (hi - lo) : (n > 3 ? lo + (hi - lo) * (j - 1) / (n - 3) : lo);
    }
    t[0] = 0; t[n - 1] = span;
    for (let j = 1; j < n - 1; j++) if (t[j] - t[j - 1] < minGap) t[j] = t[j - 1] + minGap;
    for (let j = n - 2; j > 0; j--) if (t[j + 1] - t[j] < minGap) t[j] = t[j + 1] - minGap;
  }
  t[0] = 0; t[n - 1] = span;
  return t;
}

/** least-squares 2-harmonic FALC fit over a frequency grid (c/d): returns the best
 *  period in hours, its frequency, RSS, and at(h) to evaluate the fitted curve. */
export function falcBestFit(timesHr, y, freqs = freqGrid()) {
  const N = timesHr.length, Q = buildBases(timesHr, freqs);
  const mean = y.reduce((s, v) => s + v, 0) / N, yc = y.map(v => v - mean);
  const yy = yc.reduce((s, v) => s + v * v, 0);
  let best = 0, bestR = Infinity;
  for (let fi = 0; fi < freqs.length; fi++) {
    let e = 0;
    for (let k = 0; k < N_PARAMS; k++) { let z = 0; const o = (fi * N_PARAMS + k) * N; for (let n = 0; n < N; n++) z += yc[n] * Q[o + n]; e += z * z; }
    if (yy - e < bestR) { bestR = yy - e; best = fi; }
  }
  const f = freqs[best], row = h => { const a = TWO_PI * f * h / 24; return [1, Math.cos(a), Math.sin(a), Math.cos(2 * a), Math.sin(2 * a)]; };
  const A = Array.from({ length: N_PARAMS }, () => new Float64Array(N_PARAMS + 1));   // normal equations [XᵀX | Xᵀy]
  timesHr.forEach((h, n) => { const r = row(h); for (let i = 0; i < N_PARAMS; i++) { for (let j = 0; j < N_PARAMS; j++) A[i][j] += r[i] * r[j]; A[i][N_PARAMS] += r[i] * y[n]; } });
  for (let i = 0; i < N_PARAMS; i++) A[i][i] += 1e-12;
  for (let c = 0; c < N_PARAMS; c++) {                                  // Gauss-Jordan with partial pivoting
    let p = c; for (let r = c + 1; r < N_PARAMS; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < N_PARAMS; r++) if (r !== c) { const k = A[r][c] / A[c][c]; for (let j = c; j <= N_PARAMS; j++) A[r][j] -= k * A[c][j]; }
  }
  const beta = A.map((r, i) => r[N_PARAMS] / r[i]);
  return { P: 24 / f, f, rss: bestR, at: h => row(h).reduce((s, v, i) => s + v * beta[i], 0) };
}

// regularized incomplete beta I_x(a, b) by continued fraction (Numerical Recipes betacf)
function lnGamma(z) {
  const g = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let x = z, t = z + 5.5, s = 1.000000000190015; t -= (z + 0.5) * Math.log(t);
  for (const c of g) s += c / ++x;
  return -t + Math.log(2.5066282746310005 * s / z);
}
function betacf(a, b, x) {
  let c = 1, d = 1 - (a + b) * x / (a + 1); d = 1 / (Math.abs(d) < 1e-300 ? 1e-300 : d); let h = d;
  for (let m = 1; m <= 200; m++) {
    for (const aa of [m * (b - m) * x / ((a + 2 * m - 1) * (a + 2 * m)), -(a + m) * (a + b + m) * x / ((a + 2 * m) * (a + 2 * m + 1))]) {
      d = 1 + aa * d; d = 1 / (Math.abs(d) < 1e-300 ? 1e-300 : d); c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300; h *= d * c;
    }
  }
  return h;
}
function ibeta(x, a, b) {
  if (x <= 0) return 0; if (x >= 1) return 1;
  const bt = Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
}
/** Student t quantile for upper tail probability q (e.g. 0.025), by bisection on the CDF. */
function tQuantile(q, df) {
  let lo = 0, hi = 100;
  for (let i = 0; i < 100; i++) { const t = (lo + hi) / 2, tail = 0.5 * ibeta(df / (df + t * t), df / 2, 0.5); if (tail > q) lo = t; else hi = t; }
  return (lo + hi) / 2;
}

/** mean with a two-sided 95% Student t interval; lo = hi = mean when n < 2. */
export function meanCI(values) {
  const n = values.length, mean = values.reduce((s, v) => s + v, 0) / n;
  if (n < 2) return { mean, lo: mean, hi: mean, n };
  const sd = Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1));
  const h = tQuantile(0.025, n - 1) * sd / Math.sqrt(n);
  return { mean, lo: mean - h, hi: mean + h, n };
}
