/* Pairs Lab engine: all maths runs in the browser.
 * OLS, rolling mean/std, z-score, backtest and an Engle-Granger cointegration
 * test (ADF with AIC lag search, no constant, MacKinnon 1994/2010 p-values and
 * critical values for N = 2, trend = "c") ported to match
 * statsmodels.tsa.stattools.coint(y, x) with its defaults.
 */
(function (root) {
  'use strict';

  var PAIRS = ['KO/PEP', 'XOM/CVX', 'V/MA'];
  var FORMATION_START = '2015-01-01';

  function data() { return root.MARKET_DATA; }

  // ---------------------------------------------------------------- basics
  function mean(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s / a.length; }

  function variance(a, ddof) {
    var m = mean(a), s = 0;
    for (var i = 0; i < a.length; i++) { var d = a[i] - m; s += d * d; }
    return s / (a.length - (ddof || 0));
  }

  function corr(a, b) {
    var n = a.length, ma = mean(a), mb = mean(b), sab = 0, saa = 0, sbb = 0;
    for (var i = 0; i < n; i++) {
      var da = a[i] - ma, db = b[i] - mb;
      sab += da * db; saa += da * da; sbb += db * db;
    }
    return sab / Math.sqrt(saa * sbb);
  }

  // Simple OLS with intercept: y = alpha + beta * x
  function ols(y, x) {
    var n = y.length, mx = mean(x), my = mean(y), sxy = 0, sxx = 0, syy = 0;
    for (var i = 0; i < n; i++) {
      var dx = x[i] - mx, dy = y[i] - my;
      sxy += dx * dy; sxx += dx * dx; syy += dy * dy;
    }
    var beta = sxy / sxx, alpha = my - beta * mx, ssr = 0;
    for (var j = 0; j < n; j++) { var e = y[j] - alpha - beta * x[j]; ssr += e * e; }
    return { alpha: alpha, beta: beta, r2: syy > 0 ? 1 - ssr / syy : 0, ssr: ssr, n: n };
  }

  // Linear solve with partial pivoting: A x = b (A is n x n, b length n)
  function solve(A, b) {
    var n = b.length, M = [], i, j, k;
    for (i = 0; i < n; i++) M.push(A[i].slice().concat([b[i]]));
    for (k = 0; k < n; k++) {
      var p = k;
      for (i = k + 1; i < n; i++) if (Math.abs(M[i][k]) > Math.abs(M[p][k])) p = i;
      var tmp = M[k]; M[k] = M[p]; M[p] = tmp;
      var piv = M[k][k];
      if (Math.abs(piv) < 1e-14) return null;
      for (j = k; j <= n; j++) M[k][j] /= piv;
      for (i = 0; i < n; i++) {
        if (i === k) continue;
        var f = M[i][k];
        if (f === 0) continue;
        for (j = k; j <= n; j++) M[i][j] -= f * M[k][j];
      }
    }
    var x = new Array(n);
    for (i = 0; i < n; i++) x[i] = M[i][n];
    return x;
  }

  // Invert a small symmetric matrix by Gauss-Jordan
  function invert(A) {
    var n = A.length, M = [], i, j, k;
    for (i = 0; i < n; i++) {
      M.push(A[i].slice());
      for (j = 0; j < n; j++) M[i].push(i === j ? 1 : 0);
    }
    for (k = 0; k < n; k++) {
      var p = k;
      for (i = k + 1; i < n; i++) if (Math.abs(M[i][k]) > Math.abs(M[p][k])) p = i;
      var tmp = M[k]; M[k] = M[p]; M[p] = tmp;
      var piv = M[k][k];
      if (Math.abs(piv) < 1e-14) return null;
      for (j = 0; j < 2 * n; j++) M[k][j] /= piv;
      for (i = 0; i < n; i++) {
        if (i === k) continue;
        var f = M[i][k];
        if (f === 0) continue;
        for (j = 0; j < 2 * n; j++) M[i][j] -= f * M[k][j];
      }
    }
    var inv = [];
    for (i = 0; i < n; i++) inv.push(M[i].slice(n));
    return inv;
  }

  // Normal-equations OLS on a design matrix X (rows are arrays) -> SSR + inv(X'X)
  function gramFit(rows, cols) {
    var XtX = [], Xty = [], i, j, k;
    for (j = 0; j < cols; j++) { XtX.push(new Array(cols).fill(0)); Xty.push(0); }
    for (k = 0; k < rows.y.length; k++) {
      var r = rows.x[k], yv = rows.y[k];
      for (i = 0; i < cols; i++) {
        var ri = r[i];
        if (ri === 0) continue;
        Xty[i] += ri * yv;
        for (j = i; j < cols; j++) XtX[i][j] += ri * r[j];
      }
    }
    for (i = 0; i < cols; i++) for (j = 0; j < i; j++) XtX[i][j] = XtX[j][i];
    var inv = invert(XtX);
    if (!inv) return null;
    var coef = [];
    for (i = 0; i < cols; i++) { var s = 0; for (j = 0; j < cols; j++) s += inv[i][j] * Xty[j]; coef.push(s); }
    var ssr = 0;
    for (k = 0; k < rows.y.length; k++) {
      var fit = 0, rk = rows.x[k];
      for (i = 0; i < cols; i++) fit += coef[i] * rk[i];
      var e = rows.y[k] - fit; ssr += e * e;
    }
    return { coef: coef, inv: inv, ssr: ssr, n: rows.y.length, cols: cols };
  }

  // ------------------------------------------------- MacKinnon (N = 2, "c")
  var TAU_MAX = 0.92, TAU_MIN = -18.86, TAU_STAR = -2.62;
  var TAU_SMALL = [2.92, 1.5012, 0.039796];
  var TAU_LARGE = [2.1945, 0.64695, -0.29198, -0.042377];
  // 2010 response-surface coefficients for the 1%, 5%, 10% critical values
  var CRIT = [
    [-3.89644, -10.9519, -33.527, 0],
    [-3.33613, -6.1101, -6.823, 0],
    [-3.04445, -4.2412, -2.72, 0]
  ];

  function normCdf(z) {
    // Abramowitz & Stegun 26.2.17 (|error| < 7.5e-8)
    var t = 1 / (1 + 0.2316419 * Math.abs(z));
    var d = 0.3989422804014327 * Math.exp(-z * z / 2);
    var p = d * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return z > 0 ? 1 - p : p;
  }

  function polyval(coef, x) { // coef[0] + coef[1] x + ...
    var s = 0;
    for (var i = coef.length - 1; i >= 0; i--) s = s * x + coef[i];
    return s;
  }

  function mackinnonP(teststat) { // p-value for N = 2, regression "c"
    if (teststat > TAU_MAX) return 1;
    if (teststat < TAU_MIN) return 0;
    var c = teststat <= TAU_STAR ? TAU_SMALL : TAU_LARGE;
    return normCdf(polyval(c, teststat));
  }

  function mackinnonCrit(nobs) { // nobs = n - 1 (as statsmodels coint does)
    var x = 1 / nobs;
    return CRIT.map(function (c) { return c[0] + x * (c[1] + x * (c[2] + x * c[3])); });
  }

  // ---------------------------------------------------- ADF on residuals
  // regress dx[t] on e[t-1] and dx[t-1..t-L], no constant (regression="n"),
  // lag L chosen by AIC (used on a common sample, as statsmodels _autolag does).
  function adfNoConstant(e) {
    var n = e.length, i, L, j;
    var dx = new Float64Array(n - 1);
    for (i = 0; i < n - 1; i++) dx[i] = e[i + 1] - e[i];
    var maxlag = Math.ceil(12 * Math.pow(n / 100, 0.25));
    maxlag = Math.min(Math.floor(n / 2) - 1, maxlag);
    var T = n - 1 - maxlag; // rows i = maxlag .. n-2

    function fitFor(L, T0) {
      // rows i = T0 .. n-2, columns [e[i], dx[i-1], ..., dx[i-L]]
      var rows = { x: [], y: [] };
      for (i = T0; i <= n - 2; i++) {
        var r = new Array(L + 1);
        r[0] = e[i];
        for (j = 1; j <= L; j++) r[j] = dx[i - j];
        rows.x.push(r); rows.y.push(dx[i]);
      }
      return gramFit(rows, L + 1);
    }

    var bestL = 0, bestAic = Infinity;
    for (L = 0; L <= maxlag; L++) {
      var f = fitFor(L, maxlag);
      if (!f) continue;
      var k = L + 2; // lagged level + L lags (+ variance parameter in statsmodels' llf count)
      var aic = T * Math.log(f.ssr / T) + 2 * k;
      if (aic < bestAic - 1e-12) { bestAic = aic; bestL = L; }
    }
    var res = fitFor(bestL, bestL);
    var T2 = n - 1 - bestL;
    var df = T2 - (bestL + 1);
    var se0 = Math.sqrt((res.ssr / df) * res.inv[0][0]);
    return { tstat: res.coef[0] / se0, lag: bestL, maxlag: maxlag };
  }

  // Plain ADF with a constant, only used for the "don't trust this test" footnote.
  var TAU_SMALL1 = [2.1659, 1.4412, 0.038269], TAU_LARGE1 = [1.7339, 0.93202, -0.12745, -0.010368];
  function mackinnonP1(teststat) { // N = 1, regression "c"
    if (teststat > 2.74) return 1;
    if (teststat < -18.83) return 0;
    return normCdf(polyval(teststat <= -1.61 ? TAU_SMALL1 : TAU_LARGE1, teststat));
  }
  function adfWithConstant(e) {
    var n = e.length, i, j, L;
    var dx = new Float64Array(n - 1);
    for (i = 0; i < n - 1; i++) dx[i] = e[i + 1] - e[i];
    var maxlag = Math.min(Math.floor(n / 2) - 2, Math.ceil(12 * Math.pow(n / 100, 0.25)));
    var T = n - 1 - maxlag;
    function fitFor(L, T0) {
      var rows = { x: [], y: [] };
      for (i = T0; i <= n - 2; i++) {
        var r = new Array(L + 2); r[0] = 1; r[1] = e[i];
        for (j = 1; j <= L; j++) r[j + 1] = dx[i - j];
        rows.x.push(r); rows.y.push(dx[i]);
      }
      return gramFit(rows, L + 2);
    }
    var bestL = 0, bestAic = Infinity;
    for (L = 0; L <= maxlag; L++) {
      var f = fitFor(L, maxlag); if (!f) continue;
      var aic = T * Math.log(f.ssr / T) + 2 * (L + 3);
      if (aic < bestAic - 1e-12) { bestAic = aic; bestL = L; }
    }
    var res = fitFor(bestL, bestL), T2 = n - 1 - bestL, df = T2 - (bestL + 2);
    var se1 = Math.sqrt((res.ssr / df) * res.inv[1][1]);
    return { tstat: res.coef[1] / se1, lag: bestL };
  }

  // Engle-Granger: y0 (first stock) on y1 (second stock), constant included.
  function cointEG(y, x) {
    var fit = ols(y, x), n = y.length;
    var resid = new Array(n);
    for (var i = 0; i < n; i++) resid[i] = y[i] - fit.alpha - fit.beta * x[i];
    // perfectly collinear guard (statsmodels sets t = -inf, p = 0)
    if (fit.r2 > 1 - 100 * Math.sqrt(2.220446049250313e-16)) {
      return { tstat: -Infinity, p: 0, crit: mackinnonCrit(n - 1), beta: fit.beta, alpha: fit.alpha, r2: fit.r2, lag: 0 };
    }
    var adf = adfNoConstant(resid);
    return {
      tstat: adf.tstat, p: mackinnonP(adf.tstat), crit: mackinnonCrit(n - 1),
      beta: fit.beta, alpha: fit.alpha, r2: fit.r2, lag: adf.lag, maxlag: adf.maxlag
    };
  }

  // ------------------------------------------------------------- model
  function defaultState() {
    return {
      pair: 'KO/PEP', formationEnd: '2019-12-31',
      entryZ: 2.0, exitZ: 0.5, stopZ: 4.0, stopOn: true,
      window: 60, betaMode: 'frozen'
    };
  }

  function buildModel(input) {
    var st = Object.assign(defaultState(), input || {});
    var D = data(), dates = D.dates, n = dates.length;
    var parts = st.pair.split('/'), A = D.series[parts[0]], B = D.series[parts[1]];
    var i, j;

    // ---- period boundaries
    var formStart = 0;
    while (formStart < n && dates[formStart] < FORMATION_START) formStart++;
    var formEnd = n - 1;
    for (i = formStart; i < n; i++) { if (dates[i] <= st.formationEnd) formEnd = i; else break; }
    if (formEnd < formStart + 30) formEnd = Math.min(n - 1, formStart + 30);
    var tradeStart = formEnd + 1;

    // ---- formation arrays
    var fA = [], fB = [], fDates = [];
    for (i = formStart; i <= formEnd; i++) { fA.push(A[i]); fB.push(B[i]); fDates.push(dates[i]); }
    var fit = ols(fA, fB);
    var alpha = fit.alpha, beta = fit.beta, r2 = fit.r2;

    // daily returns correlation in formation (first day uses 2014-12-31 close)
    var rA = [], rB = [];
    for (i = formStart; i <= formEnd; i++) { rA.push(A[i] / A[i - 1] - 1); rB.push(B[i] / B[i - 1] - 1); }
    var retCorr = corr(rA, rB);
    var priceCorr = corr(fA, fB);

    // ---- hedge ratio path and spread
    var betas = new Float64Array(n), spread = new Float64Array(n);
    if (st.betaMode === 'rolling') {
      // trailing 252-day OLS slope of A on B; formation beta where history is shorter
      var RB = 252;
      for (i = 0; i < n; i++) {
        if (i < RB - 1) { betas[i] = beta; continue; }
        var sx = 0, sy = 0, sxy = 0, sxx = 0, m = RB;
        for (j = i - m + 1; j <= i; j++) { sx += B[j]; sy += A[j]; sxy += A[j] * B[j]; sxx += B[j] * B[j]; }
        var den = m * sxx - sx * sx;
        betas[i] = Math.abs(den) > 1e-9 ? (m * sxy - sx * sy) / den : beta;
      }
    } else {
      for (i = 0; i < n; i++) betas[i] = beta;
    }
    for (i = 0; i < n; i++) spread[i] = A[i] - betas[i] * B[i];

    // ---- rolling mean / std (sample, ddof = 1) of the spread, and z
    var w = Math.max(5, Math.round(st.window));
    var mu = new Float64Array(n).fill(NaN), sd = new Float64Array(n).fill(NaN), z = new Float64Array(n).fill(NaN);
    var s = 0, s2 = 0;
    for (i = 0; i < n; i++) {
      s += spread[i]; s2 += spread[i] * spread[i];
      if (i >= w) { s -= spread[i - w]; s2 -= spread[i - w] * spread[i - w]; }
      if (i >= w - 1) {
        var m = s / w, v = (s2 - w * m * m) / (w - 1);
        if (v < 0) v = 0;
        mu[i] = m; sd[i] = Math.sqrt(v);
        z[i] = sd[i] > 1e-12 ? (spread[i] - m) / sd[i] : NaN;
      }
    }

    // ---- backtest for a date range, starting flat
    function runPeriod(startIdx, endIdx) {
      var pnl = new Float64Array(endIdx - startIdx + 1);
      var trades = [], pos = 0, cur = null;
      for (var t = startIdx; t <= endIdx; t++) {
        var k = t - startIdx;
        // yesterday's position earns today's spread change
        // (hedged with yesterday's beta: re-estimating beta re-sizes the hedge at
        // today's price, which is not itself a profit or a loss)
        if (t > startIdx && pos !== 0) pnl[k] = pos * ((A[t] - A[t - 1]) - betas[t - 1] * (B[t] - B[t - 1]));
        var zv = z[t];
        if (!isFinite(zv)) continue;
        if (pos === 0) {
          if (zv > st.entryZ) { pos = -1; cur = { side: 'short', entryIdx: t }; }
          else if (zv < -st.entryZ) { pos = 1; cur = { side: 'long', entryIdx: t }; }
        } else {
          var reason = null;
          if (Math.abs(zv) < st.exitZ) reason = 'revert';
          else if (st.stopOn && Math.abs(zv) > st.stopZ) reason = 'stop';
          if (reason) {
            cur.exitIdx = t; cur.exitReason = reason; cur.open = false;
            trades.push(cur); cur = null; pos = 0;
          }
        }
      }
      if (cur) {
        cur.exitIdx = endIdx; cur.exitReason = 'open'; cur.open = true; trades.push(cur);
      }
      // enrich trades
      var closed = 0, wins = 0, total = 0, stops = 0, fakes = 0, daysIn = 0, fakeList = [];
      trades.forEach(function (tr, idx) {
        var sign = tr.side === 'long' ? 1 : -1;
        tr.id = idx;
        tr.entryDate = dates[tr.entryIdx]; tr.exitDate = dates[tr.exitIdx];
        tr.entryZ = z[tr.entryIdx]; tr.exitZ = z[tr.exitIdx];
        tr.entrySpread = spread[tr.entryIdx]; tr.exitSpread = spread[tr.exitIdx];
        tr.entryMean = mu[tr.entryIdx]; tr.exitMean = mu[tr.exitIdx];
        tr.entrySd = sd[tr.entryIdx]; tr.exitSd = sd[tr.exitIdx];
        tr.entryBeta = betas[tr.entryIdx]; tr.exitBeta = betas[tr.exitIdx];
        tr.entryA = A[tr.entryIdx]; tr.exitA = A[tr.exitIdx];
        tr.entryB = B[tr.entryIdx]; tr.exitB = B[tr.exitIdx];
        tr.pnl = 0;
        for (var h = tr.entryIdx + 1; h <= tr.exitIdx; h++) tr.pnl += pnl[h - startIdx];
        tr.spreadMove = spread[tr.exitIdx] - spread[tr.entryIdx];
        tr.meanMove = mu[tr.exitIdx] - mu[tr.entryIdx];
        tr.daysHeld = tr.exitIdx - tr.entryIdx;
        tr.calDays = Math.round((Date.parse(dates[tr.exitIdx]) - Date.parse(dates[tr.entryIdx])) / 864e5);
        // spread moved against the trade, and the average moved further the same way
        tr.fake = tr.exitReason === 'revert' && tr.pnl < 0 && sign * tr.spreadMove < 0 && sign * tr.meanMove < sign * tr.spreadMove;
        if (tr.exitReason === 'stop') stops++;
        if (tr.fake) { fakes++; fakeList.push(tr); }
        if (!tr.open) closed++;
        if (tr.pnl > 0) wins++;
        total += tr.pnl;
        daysIn += tr.daysHeld;
      });
      var cum = new Float64Array(pnl.length), c = 0;
      for (var q = 0; q < pnl.length; q++) { c += pnl[q]; cum[q] = c; }
      return {
        startIdx: startIdx, endIdx: endIdx, pnl: pnl, cum: cum, trades: trades,
        stats: {
          entries: trades.length, closed: closed, wins: wins, winRate: trades.length ? wins / trades.length : 0,
          totalPnl: total, daysInMarket: daysIn, days: endIdx - startIdx + 1, stops: stops, fakes: fakes,
          fakeList: fakeList, avgPnl: trades.length ? total / trades.length : 0, avgDays: trades.length ? daysIn / trades.length : 0
        }
      };
    }

    var formation = runPeriod(formStart, formEnd);
    var trading = tradeStart <= n - 1 ? runPeriod(tradeStart, n - 1) : { stats: { entries: 0, closed: 0, wins: 0, winRate: 0, totalPnl: 0, daysInMarket: 0, days: 0, stops: 0, fakes: 0, fakeList: [], avgPnl: 0, avgDays: 0 }, trades: [], pnl: new Float64Array(0), cum: new Float64Array(0), startIdx: n, endIdx: n - 1 };

    // ---- fitted KO = alpha + beta * PEP (formation regression, full history)
    var fitted = new Float64Array(n), gap = new Float64Array(n);
    for (i = 0; i < n; i++) { fitted[i] = alpha + beta * B[i]; gap[i] = A[i] - fitted[i]; }

    // ---- rolling cointegration (precomputed in Python, step 21 days)
    var rcRows = (D.rollingCoint && D.rollingCoint[st.pair]) || [];
    var rcIdx = rcRows.map(function (r) { return dates.indexOf(r[0]); });
    var rolling = {
      dates: rcRows.map(function (r) { return r[0]; }),
      idx: rcIdx, p: rcRows.map(function (r) { return r[1]; }),
      beta: rcRows.map(function (r) { return r[2]; }), t: rcRows.map(function (r) { return r[3]; }),
      alpha: rcRows.map(function (r) { return r[4]; }), win: D.rollingWin, step: D.rollingStep
    };
    var lastRc = rcRows.length ? rcRows[rcRows.length - 1] : null;

    // ---- "today" snapshot
    var L = n - 1;
    var today = {
      idx: L, date: dates[L], A: A[L], B: B[L], spread: spread[L], mu: mu[L], sd: sd[L], z: z[L],
      beta: betas[L], rollingP: lastRc ? lastRc[1] : NaN, rollingBeta: lastRc ? lastRc[2] : NaN, rollingDate: lastRc ? lastRc[0] : null
    };

    return {
      state: st, pair: st.pair, A: parts[0], B: parts[1], dates: dates, n: n, a: A, b: B,
      formStart: formStart, formEnd: formEnd, tradeStart: tradeStart,
      alpha: alpha, beta: beta, r2: r2, retCorr: retCorr, priceCorr: priceCorr,
      betas: betas, spread: spread, mu: mu, sd: sd, z: z, fitted: fitted, gap: gap,
      formation: formation, trading: trading, rolling: rolling, today: today,
      // helpers used by the widgets
      periods: { formationStart: formStart, formationEnd: formEnd, tradingStart: tradeStart, tradingEnd: L }
    };
  }

  // Cache the cointegration test for a given pair + formation end (expensive-ish)
  var cointCache = {};
  function formationCoint(pair, formationEnd) {
    var key = pair + '|' + formationEnd;
    if (cointCache[key]) return cointCache[key];
    var m = buildModel({ pair: pair, formationEnd: formationEnd });
    var y = [], x = [];
    for (var i = m.formStart; i <= m.formEnd; i++) { y.push(m.a[i]); x.push(m.b[i]); }
    var res = cointEG(y, x);
    // half-life: regress the daily change in the spread on yesterday's spread
    // (frozen-beta spread = residuals of y on x plus a constant; same thing here)
    var resid = y.map(function (v, i) { return v - res.alpha - res.beta * x[i]; });
    var de = [], lag = [];
    for (var t = 1; t < resid.length; t++) { de.push(resid[t] - resid[t - 1]); lag.push(resid[t - 1]); }
    var hl = ols(de, lag);
    res.theta = hl.beta;
    res.halfLife = hl.beta < 0 ? -Math.log(2) / hl.beta : NaN;
    // plain (naive) ADF on the residuals, for the honesty footnote only
    var naive = adfWithConstant(resid);
    res.naiveAdfT = naive.tstat; res.naiveAdfP = mackinnonP1(naive.tstat);
    cointCache[key] = res;
    return res;
  }

  root.PairsEngine = {
    PAIRS: PAIRS, FORMATION_START: FORMATION_START,
    defaultState: defaultState,
    ols: ols, corr: corr, mean: mean, variance: variance,
    cointEG: cointEG, mackinnonP: mackinnonP, mackinnonCrit: mackinnonCrit,
    buildModel: buildModel, formationCoint: formationCoint
  };
})(typeof window !== 'undefined' ? window : globalThis);
