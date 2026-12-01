/* Fund Lab — portfolio maths (pure functions, no DOM). Exposed as window.FLMath */
(function () {
  'use strict';
  const DAY = 86400000;

  function parseISO(s) { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); }
  function iso(t) { return new Date(t).toISOString().slice(0, 10); }
  // Key every point by the Friday of its week so funds whose NAV dates differ by a day still align.
  function weekKey(t) { const wd = new Date(t).getUTCDay(); const add = (5 - wd + 7) % 7; const f = t + (add > 3 ? add - 7 : add) * DAY; return iso(f); }

  /** Prepare a raw history {d:[], v:[]} into sorted points with keys; drops bad values. */
  function prepHist(h) {
    const pts = [];
    if (!h || !h.d || !h.v) return { pts, byKey: new Map() };
    for (let i = 0; i < h.d.length; i++) {
      const v = +h.v[i];
      if (!h.d[i] || !isFinite(v) || v <= 0) continue;
      const t = parseISO(h.d[i]);
      pts.push({ t, k: weekKey(t), v });
    }
    pts.sort((a, b) => a.t - b.t);
    const byKey = new Map();
    for (const p of pts) byKey.set(p.k, p); // last point wins per key
    const uniq = Array.from(byKey.values()).sort((a, b) => a.t - b.t);
    return { pts: uniq, byKey, start: uniq.length ? uniq[0].t : null, end: uniq.length ? uniq[uniq.length - 1].t : null };
  }

  /** value at or before time t (within maxGapDays). */
  function valueAt(H, t, maxGapDays = 45) {
    const p = H.pts; if (!p.length || p[0].t > t + 3 * DAY) return null;
    let lo = 0, hi = p.length - 1, best = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (p[m].t <= t + 3 * DAY) { best = m; lo = m + 1; } else hi = m - 1; }
    if (best < 0) return null;
    if (t - p[best].t > maxGapDays * DAY) return null;
    return p[best];
  }

  /** CAGR over last `years` using the history; null if history is too short. */
  function histCAGR(H, years, endT) {
    if (!H.pts.length) return null;
    const end = endT != null ? valueAt(H, endT, 20) : H.pts[H.pts.length - 1];
    if (!end) return null;
    const startT = end.t - years * 365.25 * DAY;
    if (H.start > startT + 21 * DAY) return null;
    const s = valueAt(H, startT, 45); if (!s) return null;
    const yrs = (end.t - s.t) / (365.25 * DAY); if (yrs < years * 0.9) return null;
    return Math.pow(end.v / s.v, 1 / yrs) - 1;
  }

  /** Weekly simple returns over the last `years` for a pair/group of histories aligned on common keys. */
  function alignedReturns(Hs, sinceT, maxGapDays = 10) {
    if (!Hs.length) return { keys: [], R: [] };
    let keys = Hs[0].pts.filter(p => p.t >= sinceT).map(p => p.k);
    for (let i = 1; i < Hs.length; i++) keys = keys.filter(k => Hs[i].byKey.has(k));
    const R = Hs.map(() => []); const outKeys = [];
    for (let j = 1; j < keys.length; j++) {
      const a = Hs[0].byKey.get(keys[j - 1]), b = Hs[0].byKey.get(keys[j]);
      if ((b.t - a.t) > maxGapDays * DAY) continue; // only weekly steps
      outKeys.push(keys[j]);
      for (let i = 0; i < Hs.length; i++) { const x = Hs[i].byKey.get(keys[j - 1]).v, y = Hs[i].byKey.get(keys[j]).v; R[i].push(y / x - 1); }
    }
    return { keys: outKeys, R };
  }
  function mean(a) { let s = 0; for (const x of a) s += x; return a.length ? s / a.length : 0; }
  function cov(a, b) { const ma = mean(a), mb = mean(b); let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - ma) * (b[i] - mb); return a.length > 1 ? s / (a.length - 1) : 0; }

  /** Annualised volatility from weekly returns over the last `years` (own dates). */
  function histVol(H, years, endT) {
    if (!H.pts.length) return null;
    const since = (endT || H.end) - years * 365.25 * DAY;
    const { R } = alignedReturns([H], since);
    if (R[0].length < 26) return null;
    return Math.sqrt(cov(R[0], R[0]) * 52);
  }

  /** Pairwise correlation matrix over last `years`. Returns {C, n:[[obs]], estimated:[[bool]]}. */
  function corrMatrix(Hs, years, endT, fallbackCorr = 0.5) {
    const n = Hs.length; const C = [], N = [], est = [];
    for (let i = 0; i < n; i++) { C.push(new Array(n).fill(0)); N.push(new Array(n).fill(0)); est.push(new Array(n).fill(false)); C[i][i] = 1; }
    const since = endT - years * 365.25 * DAY;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      let c = null, obs = 0;
      if (Hs[i] && Hs[j] && Hs[i].pts.length && Hs[j].pts.length) {
        const { R } = alignedReturns([Hs[i], Hs[j]], since);
        obs = R[0].length;
        if (obs >= 26) { const v1 = cov(R[0], R[0]), v2 = cov(R[1], R[1]); if (v1 > 0 && v2 > 0) c = cov(R[0], R[1]) / Math.sqrt(v1 * v2); }
      }
      if (c == null) { c = fallbackCorr; est[i][j] = est[j][i] = true; }
      C[i][j] = C[j][i] = Math.max(-1, Math.min(1, c)); N[i][j] = N[j][i] = obs;
    }
    return { C, N, est };
  }

  function covFrom(C, vols) { return C.map((row, i) => row.map((c, j) => c * vols[i] * vols[j])); }
  function quad(w, S) { let s = 0; for (let i = 0; i < w.length; i++) for (let j = 0; j < w.length; j++) s += w[i] * S[i][j] * w[j]; return s; }
  function dot(a, b) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }

  /** Blended (rebalanced every period) growth path over the common history of all given funds. */
  function blendedPath(Hs, w) {
    if (!Hs.length) return null;
    let keys = Hs[0].pts.map(p => p.k);
    for (let i = 1; i < Hs.length; i++) keys = keys.filter(k => Hs[i].byKey.has(k));
    if (keys.length < 2) return null;
    const t = [], v = [], each = Hs.map(() => [100]);
    let val = 100; t.push(Hs[0].byKey.get(keys[0]).t); v.push(val);
    for (let j = 1; j < keys.length; j++) {
      let r = 0;
      for (let i = 0; i < Hs.length; i++) {
        const a = Hs[i].byKey.get(keys[j - 1]).v, b = Hs[i].byKey.get(keys[j]).v;
        r += w[i] * (b / a - 1);
        each[i].push(each[i][j - 1] * b / a);
      }
      val *= 1 + r; t.push(Hs[0].byKey.get(keys[j]).t); v.push(val);
    }
    return { t, v, each };
  }
  function maxDrawdown(v, t) {
    let peak = v[0], peakI = 0, mdd = 0, from = 0, to = 0;
    for (let i = 1; i < v.length; i++) {
      if (v[i] > peak) { peak = v[i]; peakI = i; }
      const dd = v[i] / peak - 1; if (dd < mdd) { mdd = dd; from = peakI; to = i; }
    }
    return { mdd, from: t ? t[from] : from, to: t ? t[to] : to };
  }

  /* ---------- optimisation: long-only min variance for target return, optional cap ---------- */
  function projCappedSimplex(v, cap) {
    const n = v.length; cap = Math.max(cap, 1 / n);
    let lo = Math.min(...v) - cap - 1, hi = Math.max(...v);
    for (let it = 0; it < 80; it++) {
      const tau = (lo + hi) / 2; let s = 0;
      for (const x of v) s += Math.min(cap, Math.max(0, x - tau));
      if (s > 1) lo = tau; else hi = tau;
    }
    const tau = (lo + hi) / 2; return v.map(x => Math.min(cap, Math.max(0, x - tau)));
  }
  function maxEig(S) { let x = S.map(() => 1), l = 0; for (let k = 0; k < 40; k++) { const y = S.map(r => dot(r, x)); l = Math.sqrt(dot(y, y)); if (!l) return 0; x = y.map(e => e / l); } return l; }

  /** minimise wᵀΣw s.t. μᵀw ≥ target, Σw = 1, 0 ≤ w ≤ cap. target=null → global min variance. */
  function minVar(S, mu, target, cap = 1, w0) {
    const n = S.length; let w = projCappedSimplex(w0 ? w0.slice() : new Array(n).fill(1 / n), cap);
    const L = maxEig(S) * 2; const mu2 = dot(mu, mu);
    const rhos = target == null ? [0] : [1, 10, 100, 1000, 10000];
    for (const rho of rhos) {
      const step = 1 / (L + 2 * rho * mu2 + 1e-12);
      for (let it = 0; it < 700; it++) {
        const g = S.map(r => 2 * dot(r, w));
        if (target != null) { const gap = target - dot(mu, w); if (gap > 0) for (let i = 0; i < n; i++) g[i] -= 2 * rho * gap * mu[i]; }
        w = projCappedSimplex(w.map((x, i) => x - step * g[i]), cap);
      }
    }
    return w;
  }
  function maxReturnWeights(mu, cap) {
    const n = mu.length; cap = Math.max(cap, 1 / n);
    const order = mu.map((m, i) => [m, i]).sort((a, b) => b[0] - a[0]);
    const w = new Array(n).fill(0); let left = 1;
    for (const [, i] of order) { const x = Math.min(cap, left); w[i] = x; left -= x; if (left <= 1e-9) break; }
    return w;
  }
  function frontier(S, mu, cap = 1, steps = 18) {
    const n = mu.length; if (n < 2) return [];
    const wMin = minVar(S, mu, null, cap); const rMin = dot(mu, wMin);
    const wMax = maxReturnWeights(mu, cap); const rMax = dot(mu, wMax);
    const pts = [{ vol: Math.sqrt(Math.max(0, quad(wMin, S))), ret: rMin, w: wMin }];
    let prev = wMin;
    for (let k = 1; k <= steps; k++) {
      const tgt = rMin + (rMax - rMin) * k / steps;
      const w = k === steps ? wMax : minVar(S, mu, tgt, cap, prev); prev = w;
      pts.push({ vol: Math.sqrt(Math.max(0, quad(w, S))), ret: dot(mu, w), w });
    }
    return pts;
  }

  window.FLMath = { DAY, parseISO, iso, weekKey, prepHist, valueAt, histCAGR, histVol, corrMatrix, covFrom, quad, dot, blendedPath, maxDrawdown, minVar, frontier, projCappedSimplex, alignedReturns };
})();
