/* app.js — Pairs Lab: state, rendering, playback, interactions. */
(function () {
  'use strict';
  var C = window.PairsCharts, E = window.PairsEngine, D = window.MARKET_DATA;
  var doc = document;
  function $(id) { return doc.getElementById(id); }
  function qsa(sel, root) { return Array.prototype.slice.call((root || doc).querySelectorAll(sel)); }
  var money = C.money, signedMoney = C.signedMoney, signed = C.signed, fmtDate = C.fmtDate, esc = C.esc, minus = C.minus;
  var KO = '#C41E24', PEP = '#1F55B0', SPREAD = '#2B3440', MEAN = '#C98200', SHORT = '#C8232C', LONG = '#13805A', EXIT = '#2563C9', VIOLET = '#5B3FD1', INK = '#16181C';
  function int(n) { return Math.round(n).toLocaleString('en-US'); }
  function pct(v, dp) { return (v * 100).toFixed(dp === undefined ? 1 : dp) + '%'; }
  function signedFixed(v, dp) { if (!isFinite(v)) return '\u2014'; return (v < 0 ? '\u2212' : '+') + Math.abs(v).toFixed(dp); }
  function fmtP(p) { if (!isFinite(p)) return '\u2014'; return p < 0.001 ? '<0.001' : p.toFixed(3); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function shortDate(iso) { var p = iso.split('-'); return (+p[2]) + ' ' + MON[+p[1] - 1] + ' ' + p[0]; }
  function monthYear(iso) { var p = iso.split('-'); return MON[+p[1] - 1] + ' ' + p[0]; }
  function sideLabel(side) { return side === 'short' ? 'Short' : 'Long'; }
  function reasonLabel(tr) { return tr.open ? 'Open at end' : tr.exitReason === 'stop' ? 'Stopped out' : tr.fake ? 'Fake reversion' : 'Reverted'; }

  // ---------------------------------------------------------------- state
  var DEFAULTS = E.defaultState();
  var state = Object.assign({ view: null }, DEFAULTS);
  var model = null, coint = null, allTrades = [], H = {}, keys = {};
  var sort = { key: 'id', dir: 1 }, logFilter = 'all', fakeGid = null;

  // month-end trading days from Mar 2017 to Dec 2022 (for the formation-end slider)
  var formEndDates = [];
  (function () {
    var want = {}, last = {};
    for (var y = 2017; y <= 2022; y++) for (var m = (y === 2017 ? 3 : 1); m <= 12; m++) want[y + '-' + (m < 10 ? '0' + m : '' + m)] = true;
    for (var i = 0; i < D.dates.length; i++) { var k = D.dates[i].slice(0, 7); if (want[k]) last[k] = D.dates[i]; }
    Object.keys(last).sort().forEach(function (k) { formEndDates.push(last[k]); });
  })();

  function isDefault() {
    for (var k in DEFAULTS) if (DEFAULTS[k] !== state[k]) return false;
    return true;
  }

  // ---------------------------------------------------------------- legend helpers
  function lgHTML(icon, label) { return '<span class="lg-item">' + icon + '<span>' + label + '</span></span>'; }
  function lgLine(color, label, dash) {
    return lgHTML('<svg class="lg-ico" width="20" height="10" viewBox="0 0 20 10" aria-hidden="true"><line x1="1" y1="5" x2="19" y2="5" stroke="' + color + '" stroke-width="2.6" stroke-linecap="round"' + (dash ? ' stroke-dasharray="' + dash + '"' : '') + '/></svg>', label);
  }
  function lgBox(color, label, opacity) {
    return lgHTML('<i class="lg-box" style="background:' + color + (opacity !== undefined ? ';opacity:' + opacity : '') + '"></i>', label);
  }
  function lgDot(color, label) { return lgHTML('<svg class="lg-ico" width="14" height="14" viewBox="-7 -7 14 14" aria-hidden="true"><circle r="4" fill="' + color + '"/></svg>', label); }
  function lgMark(kind, label) {
    var S = C.S, svg = S('svg', { 'class': 'lg-ico', width: '16', height: '16', viewBox: '-8 -8 16 16', 'aria-hidden': 'true' });
    if (kind === 'short') svg.appendChild(S('path', { d: 'M0,-6.2 L5.6,4.2 L-5.6,4.2 Z', fill: SHORT, stroke: '#fff', 'stroke-width': 0.6 }));
    else if (kind === 'long') svg.appendChild(S('path', { d: 'M0,6.2 L5.6,-4.2 L-5.6,-4.2 Z', fill: LONG, stroke: '#fff', 'stroke-width': 0.6 }));
    else if (kind === 'exit') svg.appendChild(S('circle', { r: 4.6, fill: EXIT, stroke: '#fff', 'stroke-width': 0.9 }));
    else if (kind === 'fake') svg.appendChild(S('path', { d: 'M0,-6 L6,0 L0,6 L-6,0 Z', fill: '#F2B33D', stroke: EXIT, 'stroke-width': 1.8, 'stroke-linejoin': 'round' }));
    else if (kind === 'stop') svg.appendChild(S('path', { d: 'M-4.4,-4.4 L4.4,4.4 M4.4,-4.4 L-4.4,4.4', stroke: INK, 'stroke-width': 2.4, 'stroke-linecap': 'round' }));
    else if (kind === 'pass') svg.appendChild(S('circle', { r: 4.2, fill: LONG, stroke: '#fff', 'stroke-width': 0.8 }));
    else if (kind === 'now') { svg.appendChild(S('circle', { r: 5, fill: '#fff', stroke: INK, 'stroke-width': 2 })); svg.appendChild(S('circle', { r: 2, fill: INK })); }
    return lgHTML(svg.outerHTML, label);
  }

  // ================================================================ HERO ANIMATION
  function initHero() {
    var host = $('hero-anim'); if (!host) return;
    var W = 560, H = 296, NS = C.NS, S = C.S, N = 140, i;
    var xs = [], ko = [], pe = [];
    function common(t) { return Math.pow(t, 0.92) + 0.085 * Math.sin(6.283 * 2.15 * t + 0.3) * (0.3 + t) + 0.035 * Math.sin(6.283 * 5.1 * t + 1.1) * t; }
    var kMin = 1e9, kMax = -1e9;
    for (i = 0; i <= N; i++) {
      var t = i / N, c = common(t);
      var k = 0.34 + 0.46 * c + 0.085 * Math.sin(6.283 * 1.35 * t + 0.5) + 0.038 * Math.sin(6.283 * 3.1 * t + 2.2) * (0.4 + 0.6 * t);
      var p = 0.28 + 0.36 * c + 0.07 * Math.sin(6.283 * 1.05 * t + 2.6) + 0.032 * Math.sin(6.283 * 3.6 * t + 0.4) * (0.4 + 0.6 * t);
      xs.push(t); ko.push(k); pe.push(p); if (k < kMin) kMin = k; if (k > kMax) kMax = k; if (p < kMin) kMin = p; if (p > kMax) kMax = p;
    }
    var PL = 18, PR = 62, PT = 26, PB = 26, span = kMax - kMin;
    function X(t) { return PL + t * (W - PL - PR); }
    function Y(v) { return PT + (1 - (v - kMin) / span) * (H - PT - PB); }
    var svg = S('svg', { xmlns: NS, viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Animation: Coca-Cola and PepsiCo prices wander upward together; the gap between them opens and closes like a stretchy band.' });
    var defs = S('defs'), cp = S('clipPath', { id: 'heroClip' }), cpR = S('rect', { x: 0, y: 0, width: 0, height: H }); cp.appendChild(cpR); defs.appendChild(cp); svg.appendChild(defs);
    // soft baseline grid
    [0.25, 0.5, 0.75].forEach(function (f) { var y = PT + f * (H - PT - PB); svg.appendChild(S('line', { x1: PL, x2: W - PR + 14, y1: y, y2: y, stroke: '#E7E0D2', 'stroke-width': 1, 'stroke-dasharray': '3 5' })); });
    svg.appendChild(S('text', { x: PL, y: 17, 'font-size': 10.5, 'font-weight': 700, fill: '#8B8F99', 'letter-spacing': '.1em' }, '2015  \u2192  2026  \u00b7  ONE SHARE PACKAGE'));
    // band
    var dUp = '', dLo = '';
    for (i = 0; i <= N; i++) { dUp += (i ? 'L' : 'M') + X(xs[i]).toFixed(1) + ' ' + Y(ko[i]).toFixed(1); }
    for (i = N; i >= 0; i--) { dLo += 'L' + X(xs[i]).toFixed(1) + ' ' + Y(pe[i]).toFixed(1); }
    var gData = S('g', { 'clip-path': 'url(#heroClip)' });
    gData.appendChild(S('path', { d: dUp + dLo + 'Z', fill: '#E2A72E', 'fill-opacity': 0.22 }));
    function linePath(arr, col, w) { var d = ''; for (var q = 0; q <= N; q++) d += (q ? 'L' : 'M') + X(xs[q]).toFixed(1) + ' ' + Y(arr[q]).toFixed(1); return S('path', { d: d, fill: 'none', stroke: col, 'stroke-width': w, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }); }
    gData.appendChild(linePath(pe, PEP, 2.6)); gData.appendChild(linePath(ko, KO, 2.8));
    svg.appendChild(gData);
    // head labels
    function pill(text, fill) { var g = S('g'); g.appendChild(S('rect', { x: 0, y: -10, width: 38, height: 20, rx: 7, fill: fill })); g.appendChild(S('text', { x: 19, y: 4, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 800, fill: '#fff', 'letter-spacing': '.03em' }, text)); return g; }
    var gK = pill('KO', KO), gP = pill('PEP', PEP), gHead = S('g');
    gHead.appendChild(gK); gHead.appendChild(gP); svg.appendChild(gHead);
    var revealLine = S('line', { y1: 6, y2: H - 6, stroke: '#16181C', 'stroke-width': 1.2, 'stroke-dasharray': '3 4', opacity: 0.35 });
    svg.appendChild(revealLine);
    host.innerHTML = ''; host.appendChild(svg);
    function setReveal(f) {
      var fi = f * N, i0 = Math.floor(fi), i1 = Math.min(N, i0 + 1), fr = fi - i0;
      var cx = X(f);
      cpR.setAttribute('width', Math.max(0, cx));
      revealLine.setAttribute('x1', cx); revealLine.setAttribute('x2', cx);
      var kx = cx + 5, ky = Y(ko[i0] + (ko[i1] - ko[i0]) * fr), px = cx + 5, py = Y(pe[i0] + (pe[i1] - pe[i0]) * fr);
      if (Math.abs(ky - py) < 24) { if (ky > py) { ky += 6; py -= 6; } else { ky -= 6; py += 6; } }
      gK.setAttribute('transform', 'translate(' + kx.toFixed(1) + ',' + ky.toFixed(1) + ')');
      gP.setAttribute('transform', 'translate(' + px.toFixed(1) + ',' + py.toFixed(1) + ')');
    }
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { setReveal(1); return; }
    var DRAW = 8200, HOLD = 2100, t0 = null, visible = true, raf = 0, running = false;
    function frame(ts) {
      if (!running) return;
      if (t0 === null) t0 = ts;
      var ph = (ts - t0) % (DRAW + HOLD), f = clamp(ph / DRAW, 0, 1);
      setReveal(f);
      raf = requestAnimationFrame(frame);
    }
    function start() { if (running || !visible) return; running = true; raf = requestAnimationFrame(frame); }
    function stop() { running = false; cancelAnimationFrame(raf); }
    setReveal(0);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) { visible = es[0].isIntersecting; t0 = null; if (visible) start(); else stop(); }, { threshold: 0.05 }).observe(host);
    } else start();
  }

  // ================================================================ PAIR CHART
  function renderPairChart(force) {
    var host = $('pair-chart');
    var key = state.pair + '|' + host.clientWidth;
    if (!force && keys.pair === key) return; keys.pair = key;
    var A = model.A, B = model.B, sA = D.series[A], sB = D.series[B], n = model.n, i;
    var nA = new Float64Array(n), nB = new Float64Array(n);
    for (i = 0; i < n; i++) { nA[i] = sA[i] / sA[0] * 100; nB[i] = sB[i] / sB[0] * 100; }
    var compact = host.clientWidth < 560;
    H.pair = C.renderPanels(host, {
      model: model, x0: 1, x1: n - 1, ariaLabel: 'Rebased share prices of ' + A + ' and ' + B + ', 2015 to 2026',
      panels: [{ h: compact ? 210 : 280, padFrac: 0.08, zeroLine: false, yLabel: 'index (31 Dec 2014 = 100)',
        series: [{ name: A + ' rebased', values: nA, color: KO, width: 2.4, fmt: function (v) { return v.toFixed(0); } },
                 { name: B + ' rebased', values: nB, color: PEP, width: 2.4, fmt: function (v) { return v.toFixed(0); } }] }]
    });
    $('pair-legend').innerHTML = lgLine(KO, A + ' (' + (NAMES[A] || A) + ')') + lgLine(PEP, B + ' (' + (NAMES[B] || B) + ')');
    keys.pair = key;
  }

  var NAMES = { KO: 'Coca-Cola', PEP: 'PepsiCo', XOM: 'ExxonMobil', CVX: 'Chevron', V: 'Visa', MA: 'Mastercard' };

  // ================================================================ Z-SCORE EXPLAINER
  function renderZExplainer() {
    var t = model.today, mu = t.mu, sd = t.sd, zs = [], i;
    for (i = Math.max(0, model.n - 250); i < model.n; i++) zs.push(model.z[i]);
    var sl = $('zs-slider'), lo = mu - 5 * sd, hi = mu + 5 * sd;
    if (!(isFinite(lo) && isFinite(hi) && hi > lo)) { lo = t.spread - 10; hi = t.spread + 10; }
    sl.min = lo.toFixed(2); sl.max = hi.toFixed(2); sl.step = '0.01'; sl.value = t.spread.toFixed(2);
    $('zs-min').textContent = '\u22125\u03c3 \u00b7 ' + money(lo);
    $('zs-max').textContent = '+5\u03c3 \u00b7 ' + money(hi);
    $('zs-window-note').textContent = state.window + '-day average & \u03c3 \u00b7 latest close, ' + shortDate(t.date);
    H.zhist = C.renderHistogram($('z-hist'), { zs: zs, domain: [-5, 5], z: t.spread });
    H.zmeta = { mu: mu, sd: sd };
    updateZWidget();
  }
  function updateZWidget() {
    if (!H.zmeta || !H.zhist) return;
    var mu = H.zmeta.mu, sd = H.zmeta.sd, sp = parseFloat($('zs-slider').value);
    if (!isFinite(sp)) sp = mu;
    var z = isFinite(sd) && sd > 1e-12 ? (sp - mu) / sd : 0, az = Math.abs(z), A = model.A, B = model.B;
    H.zhist.setZ(z);
    $('zs-spread-val').textContent = money(sp);
    $('zs-spread').textContent = sp.toFixed(2);
    $('zs-mean').textContent = mu.toFixed(2);
    $('zs-sd').textContent = sd.toFixed(2); $('zs-sd2').textContent = sd.toFixed(2);
    $('zs-num').textContent = minus(signedFixed(sp - mu, 2));
    $('zs-z').textContent = minus(signedFixed(z, 2));
    var cls, verdict, note, rare, e = state.entryZ, eTxt = e.toFixed(1).replace(/\.0$/, '');
    if (az < 1 && az <= e) {
      cls = 'v-normal'; verdict = 'Normal';
      note = 'Within \u00b11\u03c3: an ordinary day. The gap is not stretched.';
      rare = 'Beyond \u00b12\u03c3 happens on about 5 of every 100 quiet days; beyond \u00b13\u03c3 on about 3 in 1,000.';
    } else if (az <= e) {
      cls = 'v-warn'; verdict = 'Stretched';
      note = 'Beyond \u00b11\u03c3: notable, but the strategy is still waiting. It acts past \u00b1' + eTxt + '.';
      rare = 'On quiet days, roughly 1 day in 3 lands beyond \u00b11\u03c3, and about 5 in 100 beyond \u00b12\u03c3.';
    } else if (z > 0) {
      cls = 'v-short'; verdict = az >= 3 ? 'Short \u00b7 extreme' : 'Short signal \u25bc';
      note = 'Past +' + eTxt + '\u03c3: ' + A + ' looks unusually expensive against ' + B + '. The strategy would sell short 1 ' + A + ' and buy \u03b2 ' + B + ', betting the gap narrows.';
      rare = 'Out here on roughly 5 of every 100 quiet days (about 3 in 1,000 beyond \u00b13\u03c3) \u2014 unusual, not impossible.';
    } else {
      cls = 'v-long'; verdict = az >= 3 ? 'Long \u00b7 extreme' : 'Long signal \u25b2';
      note = 'Past \u2212' + eTxt + '\u03c3: ' + A + ' looks unusually cheap against ' + B + '. The strategy would buy 1 ' + A + ' and sell short \u03b2 ' + B + ', betting the gap widens back.';
      rare = 'Out here on roughly 5 of every 100 quiet days (about 3 in 1,000 beyond \u00b13\u03c3) \u2014 unusual, not impossible.';
    }
    var v = $('zs-verdict'); v.textContent = verdict; v.className = 'verdict ' + cls;
    $('zs-note').textContent = note; $('zs-rare').textContent = rare;
  }

  // ================================================================ SCATTER
  function renderScatter() {
    var pts = [], i, A = model.A, B = model.B;
    for (i = model.formStart; i <= model.formEnd; i++) {
      var x = model.b[i], fit = model.alpha + model.beta * x;
      pts.push({ x: x, y: model.a[i], fit: fit, resid: model.a[i] - fit, date: model.dates[i] });
    }
    H.scatter = C.renderScatter($('scatter-host'), {
      points: pts, alpha: model.alpha, beta: model.beta, r2: model.r2, ax: B, ay: A, axColor: PEP, ayColor: KO,
      xFmt: function (v) { return money(v, 0); }, yFmt: function (v) { return money(v, 0); },
      showResiduals: $('resid-toggle').checked
    });
    $('fit-legend').innerHTML = lgDot('#3A4658', 'one trading day') + lgLine(KO, 'OLS fit') + lgLine('#D08700', 'gap (residual)');
    $('fit-foot').innerHTML = 'Fitted by OLS on <b>' + int(pts.length) + ' trading days</b> (' + shortDate(model.dates[model.formStart]) + ' \u2192 ' + shortDate(model.dates[model.formEnd]) + '): <b>' + A + ' = ' + model.alpha.toFixed(2) + ' + ' + model.beta.toFixed(3) + ' \u00d7 ' + B + '</b>. The slope ' + model.beta.toFixed(3) + ' is also the hedge ratio: hold 1 ' + A + ' share against ' + model.beta.toFixed(3) + ' ' + B + ' shares. R\u00b2 = ' + model.r2.toFixed(3) + ' looks high partly because both prices trended upward. Tick \u201cShow the gaps\u201d to see the residuals, and hover a dot for its date and numbers.';
  }

  // ================================================================ LEASH TEST
  function renderLeash() {
    var c = coint, p = c.p, pr = p < 0.05, weak = p < 0.10 && !pr, A = model.A, B = model.B;
    var badge = $('leash-badge');
    badge.textContent = pr ? 'Pass' : weak ? 'Weak' : 'Fail';
    badge.className = 'verdict ' + (pr ? 'v-long' : weak ? 'v-warn' : 'v-mute');
    $('coint-sentence').innerHTML = 'p = <b>' + fmtP(p) + '</b> \u2014 ' + (pr
      ? 'below 0.05: in the formation period the gap between ' + A + ' and ' + B + ' behaves like it is pulled back toward an average. The strategy has the statistical green light (never a guarantee).'
      : weak
        ? 'above the 0.05 bar but inside 0.10: hints of a leash, not enough to pass the usual test. The strategy would be trading on a yellow light.'
        : 'above 0.05: the formation-period gap is not statistically distinguishable from a random walk. No proven leash \u2014 any mean reversion is hope.');
    $('coint-t').textContent = minus(c.tstat.toFixed(2));
    $('coint-p').textContent = fmtP(p);
    $('coint-cv5').textContent = minus(c.crit[1].toFixed(2));
    $('coint-cv110').textContent = minus(c.crit[0].toFixed(2)) + ' / ' + minus(c.crit[2].toFixed(2));
    $('coint-verdict').innerHTML = '<b>Verdict at the 5% bar:</b> ' + (pr ? 'cointegrated \u2014 the test finds a leash.' : 'not cointegrated \u2014 the test does not prove a leash.');
    $('adf-naive').innerHTML = '<b>Why not just test the residuals with a plain ADF test?</b> It would report p = ' + fmtP(c.naiveAdfP) + (c.naiveAdfP < 0.05 ? ' and look significant at 5%. ' : '. ') + 'Don\u2019t trust it: the residuals came from the best-fit regression on this very data, which makes them look more stationary than they are. Engle\u2013Granger uses stricter critical values for exactly that reason \u2014 and the honest p-value here is <b>' + fmtP(p) + '</b>.';
    renderPscale(p);
    renderHalfLife();
  }
  function renderPscale(p) {
    var pos = clamp(p * 100, 0.6, 99.4), cls = p > 0.86 ? ' is-left' : p < 0.09 ? ' is-right' : '';
    $('pscale').innerHTML = '<div class="ps-track"><span class="ps-z" style="left:0;width:5%;background:#2E9E74"></span><span class="ps-z" style="left:5%;width:5%;background:#E0B24A"></span><i class="ps-pin' + cls + '" style="left:' + pos.toFixed(1) + '%"><b>p = ' + fmtP(p) + '</b></i></div>' +
      '<div class="ps-ticks"><span style="left:0%">0</span><span style="left:25%">0.25</span><span style="left:50%">0.50</span><span style="left:75%">0.75</span><span style="left:100%">1.00</span></div>' +
      '<p class="ps-cap"><i style="background:#2E9E74"></i>pass: p &lt; 0.05 <i style="background:#E0B24A"></i>weak: 0.05\u20130.10 <i style="background:#C9C2B4"></i>fail: above 0.10</p>';
  }
  function renderHalfLife() {
    var c = coint, hl = c.halfLife, valid = isFinite(hl) && hl > 0;
    $('coint-hl').textContent = valid ? Math.round(hl) + ' days' : '\u2014';
    $('hl-theta').textContent = '\u03b8 = ' + minus(signedFixed(c.theta, 4));
    $('hl-days').textContent = valid ? Math.round(hl) + ' trading days' : 'no finite half-life';
    $('hl-note').innerHTML = valid
      ? '<b>' + Math.round(hl) + ' trading days</b> is about ' + (hl / 21).toFixed(1) + ' months. ' + (hl >= 30 ? 'That is slow: a trade waiting for a stretch of the gap to close half-way can sit for months \u2014 plenty of time for the relationship itself to change. ' : '') + 'Hover the curve to see how much of a stretch remains after any number of days.'
      : 'The slope \u03b8 is not negative, so the gap shows no tendency to shrink back toward its average. There is no finite half-life.';
    H.hl = C.renderDecay($('hl-host'), { halfLife: valid ? hl : NaN });
  }

  // ================================================================ TODAY PANEL
  function renderToday() {
    var t = model.today, A = model.A, B = model.B, z = t.z, ok = isFinite(z);
    $('today-date').textContent = shortDate(t.date);
    $('today-params').innerHTML = 'entry <b>\u00b1' + state.entryZ.toFixed(1) + '</b> \u00b7 exit <b>\u00b1' + state.exitZ.toFixed(2).replace(/0$/, '') + '</b> \u00b7 stop <b>' + (state.stopOn ? '\u00b1' + state.stopZ.toFixed(1) : 'off') + '</b> \u00b7 <b>' + state.window + '-day</b> window \u00b7 <b>' + (state.betaMode === 'frozen' ? 'frozen \u03b2' : 'rolling \u03b2') + '</b>';
    $('today-a-lab').textContent = A + ' close'; $('today-b-lab').textContent = B + ' close'; $('today-spread-lab').textContent = A + ' \u2212 \u03b2 \u00d7 ' + B;
    $('today-ko').textContent = money(t.A); $('today-pep').textContent = money(t.B);
    $('today-spread').textContent = money(t.spread); $('today-mean').textContent = money(t.mu); $('today-sd').textContent = money(t.sd);
    $('today-z').textContent = minus(signedFixed(z, 2));
    $('today-mean-lab').textContent = state.window + ' days'; $('today-sd-lab').textContent = state.window + ' days';
    var sig = !ok ? 'none' : z > state.entryZ ? 'short' : z < -state.entryZ ? 'long' : 'none';
    var sigEl = $('today-signal'), sigNote;
    if (sig === 'short') {
      sigEl.textContent = 'Short signal \u25bc'; sigEl.className = 'verdict v-short';
      sigNote = 'z = ' + minus(signedFixed(z, 2)) + ' is past +' + state.entryZ.toFixed(1) + ': the rule says sell short 1 ' + A + ' and buy ' + t.beta.toFixed(3) + ' ' + B + ' at the close, to hold from the next day.';
    } else if (sig === 'long') {
      sigEl.textContent = 'Long signal \u25b2'; sigEl.className = 'verdict v-long';
      sigNote = 'z = ' + minus(signedFixed(z, 2)) + ' is past \u2212' + state.entryZ.toFixed(1) + ': the rule says buy 1 ' + A + ' and sell short ' + t.beta.toFixed(3) + ' ' + B + ' at the close, to hold from the next day.';
    } else {
      sigEl.textContent = 'No signal'; sigEl.className = 'verdict v-normal';
      sigNote = 'z = ' + (ok ? minus(signedFixed(z, 2)) : '\u2014') + ' sits inside \u00b1' + state.entryZ.toFixed(1) + ': the gap is not stretched enough to open a trade.';
    }
    $('today-signal-note').textContent = sigNote;
    if (state.stopOn && ok && Math.abs(z) > state.stopZ) sigNote += ' It is also beyond the \u00b1' + state.stopZ.toFixed(1) + ' stop zone \u2014 the relationship looks broken, not merely stretched.';
    $('today-signal-note').textContent = sigNote;

    var rp = t.rollingP, st = $('today-status'), pass = isFinite(rp) && rp < 0.05, weak = isFinite(rp) && rp < 0.10 && !pass;
    st.textContent = pass ? 'Cointegrated' : weak ? 'Weak \u2014 fails 5% bar' : 'Not cointegrated';
    st.className = 'verdict ' + (pass ? 'v-long' : weak ? 'v-warn' : 'v-mute');
    $('today-status-note').textContent = isFinite(rp)
      ? 'Rolling 2-year Engle\u2013Granger test: p = ' + fmtP(rp) + ' (window ending ' + shortDate(model.rolling.dates[model.rolling.dates.length - 1]) + '). Below 0.05 is a pass; ' + (pass ? 'it passes.' : 'this does not pass.')
      : 'No rolling window is available for this pair.';
    var bottom;
    if (sig !== 'none' && pass) bottom = 'Bottom line: the gap is stretched and the relationship still passes its test \u2014 the checklist would allow this ' + sig + ' (decided at today\u2019s close, earned from the next day).';
    else if (sig !== 'none') bottom = 'Bottom line: the gap looks stretched, but the relationship test does not back it. A careful trader would stand aside.';
    else if (pass) bottom = 'Bottom line: the relationship still passes its test, but the gap is not stretched enough to trade today. Wait.';
    else bottom = isFinite(rp) ? 'Bottom line: no signal, and the leash test fails. Standing aside is the trade.' : 'Bottom line: no signal today. Standing aside is the trade.';
    $('today-verdict').textContent = bottom;
    $('today-plain').textContent = 'Here is the same checklist applied to the latest day in the data (' + shortDate(t.date) + '): ' + (sig === 'none' ? 'no signal' : 'a ' + sig + ' signal') + ', and the relationship test ' + (pass ? 'passes' : 'does not pass') + '. ' + (sig !== 'none' && !pass ? 'The signal is not backed by the test, so a careful trader stays out.' : sig !== 'none' && pass ? 'Both line up, so the checklist would allow the trade.' : pass ? 'Nothing is stretched enough to trade; wait.' : 'There is nothing to do \u2014 and that is a valid answer.');
    H.gauge = C.renderGauge($('gauge-host'), { z: ok ? z : 0, entryZ: state.entryZ, exitZ: state.exitZ, stopZ: state.stopZ, stopOn: state.stopOn, A: model.A, B: model.B, beta: t.beta });
  }

  // ================================================================ TIME-ALIGNED CHARTS
  function baseRange(x0, x1) {
    if (!state.view) return [x0, x1];
    var a = Math.max(x0, state.view.i0), b = Math.min(x1, state.view.i1);
    return (b - a >= 8) ? [a, b] : [x0, x1];
  }
  function updateZoomButtons() { qsa('.js-reset-zoom').forEach(function (b) { b.hidden = !state.view; }); }

  function eventTag(ev) {
    var tr = ev.tr, kind;
    if (ev.type === 'entry') return '<div class="tt-tag ' + tr.side + '">' + (tr.side === 'short' ? '\u25bc Short entry' : '\u25b2 Long entry') + ' \u00b7 ' + shortDate(tr.entryDate) + ' \u00b7 trade #' + tr.num + '</div>';
    kind = tr.exitReason === 'stop' ? 'stop' : tr.fake ? 'fake' : 'exit';
    return '<div class="tt-tag ' + kind + '">' + (kind === 'stop' ? '\u00d7 Stop-loss' : kind === 'fake' ? '\u25c6 Exit \u2014 fake reversion' : tr.open ? '\u25cf Open at end (marked to market)' : '\u25cf Exit \u2014 reverted') + ' \u00b7 ' + signedMoney(tr.pnl) + '</div>';
  }
  function buildEvents() {
    var ev = {};
    function push(i, e) { (ev[i] = ev[i] || []).push(e); }
    allTrades.forEach(function (tr) {
      push(tr.entryIdx, { type: 'entry', tr: tr });
      push(tr.exitIdx, { type: 'exit', tr: tr });
    });
    return ev;
  }
  function buildMarkers() {
    var mk = [];
    allTrades.forEach(function (tr) {
      mk.push({ i: tr.entryIdx, v: model.z[tr.entryIdx], kind: tr.side === 'short' ? 'short' : 'long', tradeId: tr._gid,
        tip: '<div class="tt-tag ' + tr.side + '">' + (tr.side === 'short' ? '\u25bc Short entry' : '\u25b2 Long entry') + ' \u00b7 ' + shortDate(tr.entryDate) + ' \u00b7 #' + tr.num + '</div>' +
          '<div class="tt-row"><span>z-score</span><b>' + minus(signed(tr.entryZ, 2)) + '</b></div><div class="tt-row"><span>Spread</span><b>' + money(tr.entrySpread) + '</b></div>' +
          '<div class="tt-note">' + (tr.side === 'short' ? 'Sell short 1 ' + model.A + ', buy ' + tr.entryBeta.toFixed(3) + ' ' + model.B : 'Buy 1 ' + model.A + ', sell short ' + tr.entryBeta.toFixed(3) + ' ' + model.B) + '. Click for the trade card.</div>',
        aria: (tr.side === 'short' ? 'Short entry' : 'Long entry') + ' ' + shortDate(tr.entryDate) + ', trade ' + tr.num + '. Open trade card.' });
      var kind = tr.exitReason === 'stop' ? 'stop' : tr.fake ? 'fake' : 'exit';
      mk.push({ i: tr.exitIdx, v: model.z[tr.exitIdx], kind: kind, tradeId: tr._gid,
        tip: '<div class="tt-tag ' + kind + '">' + (kind === 'stop' ? '\u00d7 Stopped out' : kind === 'fake' ? '\u25c6 Fake reversion' : tr.open ? '\u25cf Open at end' : '\u25cf Reverted') + ' \u00b7 ' + shortDate(tr.exitDate) + '</div>' +
          '<div class="tt-row"><span>Exit z</span><b>' + minus(signed(tr.exitZ, 2)) + '</b></div><div class="tt-row"><span>Trade P&amp;L</span><b class="' + (tr.pnl >= 0 ? 'pos' : 'neg') + '">' + signedMoney(tr.pnl) + '</b></div>' +
          '<div class="tt-row"><span>Held</span><b>' + tr.daysHeld + ' trading days</b></div><div class="tt-note">Click for the trade card.</div>',
        aria: (kind === 'stop' ? 'Stop-loss exit' : kind === 'fake' ? 'Fake reversion exit' : 'Exit') + ' ' + shortDate(tr.exitDate) + ', trade ' + tr.num + '. Open trade card.' });
    });
    return mk;
  }

  function renderSpread() {
    var host = $('spread-host'), v = baseRange(1, model.n - 1), compact = host.clientWidth < 560, w = state.window, i;
    var up = new Float64Array(model.n), lo = new Float64Array(model.n);
    for (i = 0; i < model.n; i++) { up[i] = model.mu[i] + 2 * model.sd[i]; lo[i] = model.mu[i] - 2 * model.sd[i]; }
    H.spread = C.renderPanels(host, {
      model: model, x0: v[0], x1: v[1], onBrush: setView, onBrushReset: clearView,
      ariaLabel: 'Two stacked charts, 2015 to 2026: the spread with its rolling average and plus or minus 2 sigma band, and the z-score that the strategy reads.',
      panels: [
        { h: compact ? 170 : 210, padFrac: 0.1, zeroLine: false, yLabel: 'spread ($)',
          band: { upper: up, lower: lo, color: '#C98200', opacity: 0.17 },
          series: [{ name: 'Spread (' + model.A + ' \u2212 \u03b2\u00b7' + model.B + ')', values: model.spread, color: SPREAD, width: 2, fmt: money },
                   { name: 'Rolling avg (' + w + 'd)', values: model.mu, color: MEAN, width: 1.7, fmt: money }] },
        { h: compact ? 120 : 140, padFrac: 0.14, yLabel: 'z-score',
          hlines: [{ y: state.entryZ, color: SHORT, width: 1.3, dash: '5 4', label: '+' + state.entryZ.toFixed(1) + ' short entry' },
                   { y: -state.entryZ, color: LONG, width: 1.3, dash: '5 4', label: '\u2212' + state.entryZ.toFixed(1) + ' long entry' }],
          series: [{ name: 'z-score', values: model.z, color: VIOLET, width: 1.4, fmt: function (v) { return minus(signed(v, 2)); } }] }
      ]
    });
    $('spread-legend').innerHTML = lgLine(SPREAD, 'Spread') + lgLine(MEAN, 'Avg (' + w + 'd)') + lgBox('#E6C78C', '\u00b12\u03c3 band') + lgLine(VIOLET, 'z-score') + lgLine(LONG, '\u2212' + state.entryZ.toFixed(1) + ' long entry') + lgLine(SHORT, '+' + state.entryZ.toFixed(1) + ' short entry');
  }

  function cumulativeAll() {
    var n = model.n, cum = new Float64Array(n).fill(NaN), form = model.formation, trad = model.trading, i, fTotal = form.stats.totalPnl;
    for (i = model.formStart; i <= model.formEnd; i++) cum[i] = form.cum[i - model.formStart];
    if (trad.cum && trad.cum.length) for (i = model.tradeStart; i < n; i++) cum[i] = fTotal + trad.cum[i - model.tradeStart];
    return cum;
  }

  function renderStrat() {
    var host = $('strat-host'), v = baseRange(1, model.n - 1), compact = host.clientWidth < 560, n = model.n;
    var cumAll = cumulativeAll(), markers = buildMarkers(), events = buildEvents();
    H.stratCum = cumAll; H.eventsAt = events; H.markers = markers;
    function tip(i) {
      var html = '<div class="tt-date">' + fmtDate(model.dates[i]) + '</div>';
      html += '<div class="tt-group"><div class="tt-label">Prices ($ per share)</div>' +
        '<div class="tt-row"><i style="background:' + KO + '"></i><span>' + model.A + '</span><b>' + money(model.a[i]) + '</b></div>' +
        '<div class="tt-row"><i style="background:' + PEP + '"></i><span>' + model.B + '</span><b>' + money(model.b[i]) + '</b></div></div>';
      html += '<div class="tt-group"><div class="tt-label">z-score</div><div class="tt-row"><i style="background:' + VIOLET + '"></i><span>z (' + state.window + '-day spread)</span><b>' + minus(signed(model.z[i], 2)) + '</b></div></div>';
      if (events[i]) events[i].forEach(function (ev) { html += eventTag(ev); });
      html += '<div class="tt-group"><div class="tt-label">Cumulative P&amp;L per package, since 2015</div><div class="tt-row"><i style="background:' + SPREAD + '"></i><span>Running total</span><b class="' + (cumAll[i] >= 0 ? 'pos' : 'neg') + '">' + (isFinite(cumAll[i]) ? signedMoney(cumAll[i]) : '\u2014') + '</b></div></div>';
      return html;
    }
    var zero = { y: 0, color: '#B4AD9F', width: 1.1, dash: '' };
    H.strat = C.renderPanels(host, {
      model: model, x0: v[0], x1: v[1], onBrush: setView, onBrushReset: clearView, onMarker: function (gid) { openTrade(gid); }, tipHTML: tip,
      cursorLabel: function (i) { return fmtDate(model.dates[i]); },
      ariaLabel: 'Three stacked charts over 2015 to 2026: ' + model.A + ' and ' + model.B + ' prices, the z-score with every trade marker, and cumulative profit and loss per package.',
      panels: [
        { h: compact ? 115 : 145, padFrac: 0.08, zeroLine: false, yLabel: '$ per share',
          series: [{ name: model.A + ' price', values: model.a, color: KO, width: 2, fmt: money }, { name: model.B + ' price', values: model.b, color: PEP, width: 2, fmt: money }] },
        { h: compact ? 170 : 190, padFrac: 0.16, yLabel: 'z-score', topPad: 14, hlines: [{ y: state.entryZ, color: SHORT, width: 1.2, dash: '5 4' }, { y: -state.entryZ, color: LONG, width: 1.2, dash: '5 4' }, zero],
          markers: markers, series: [{ name: 'z-score', values: model.z, color: VIOLET, width: 1.3, fmt: function (v) { return minus(signed(v, 2)); } }] },
        { h: compact ? 110 : 140, padFrac: 0.12, yLabel: 'cum. P&L ($)', padFrac: 0.14,
          series: [{ name: 'Cumulative P&L since 2015', values: cumAll, color: SPREAD, width: 2, fmt: signedMoney }] }
      ]
    });
    H.strat.setReveal(null);
    $('strat-legend').innerHTML = lgLine(KO, model.A + ' price') + lgLine(PEP, model.B + ' price') + lgLine(VIOLET, 'z-score') + lgMark('short', 'short entry') + lgMark('long', 'long entry') + lgMark('exit', 'exit (reverted)') + lgMark('fake', 'fake reversion') + lgMark('stop', 'stop-loss') + lgLine(SPREAD, 'cumulative P&L');
    keys.stratX0 = v[0]; keys.stratX1 = v[1];
  }

  function renderFitted() {
    var host = $('fitted-host'), v = baseRange(model.formStart, model.n - 1), compact = host.clientWidth < 560, n = model.n, i;
    var up = new Float64Array(n), lo = new Float64Array(n);
    for (i = 0; i < n; i++) { up[i] = Math.max(model.a[i], model.fitted[i]); lo[i] = Math.min(model.a[i], model.fitted[i]); }
    var fitName = 'Fitted ' + model.A + ' = ' + model.alpha.toFixed(2) + ' + ' + model.beta.toFixed(3) + '\u00b7' + model.B;
    var nowTip = '<div class="tt-tag exit">\u25cf Latest close \u00b7 ' + shortDate(model.dates[n - 1]) + '</div><div class="tt-row"><span>' + model.A + ' actual</span><b>' + money(model.a[n - 1]) + '</b></div><div class="tt-row"><span>' + model.A + ' fitted</span><b>' + money(model.fitted[n - 1]) + '</b></div><div class="tt-row"><span>Gap</span><b>' + signedMoney(model.gap[n - 1]) + '</b></div>';
    H.fitted = C.renderPanels(host, {
      model: model, x0: v[0], x1: v[1], onBrush: setView, onBrushReset: clearView,
      ariaLabel: 'Chart from 2015 to 2026 comparing actual ' + model.A + ' price with the value implied by the formation-period regression against ' + model.B + '.',
      panels: [{ h: compact ? 200 : 255, padFrac: 0.08, zeroLine: false, yLabel: '$ per share',
        band: { upper: up, lower: lo, color: KO, opacity: 0.09 },
        series: [{ name: model.A + ' actual', values: model.a, color: KO, width: 2.4, fmt: money }, { name: fitName, values: model.fitted, color: '#5F6B7C', width: 2, dash: '6 5', fmt: money }],
        markers: [{ i: n - 1, v: model.a[n - 1], kind: 'now', tip: nowTip, aria: 'Latest close, ' + shortDate(model.dates[n - 1]) + ': ' + model.A + ' at ' + money(model.a[n - 1]) }] }]
    });
    $('fitted-legend').innerHTML = lgLine(KO, model.A + ' actual price') + lgLine('#5F6B7C', 'Fitted value', '6 5') + lgBox('#F2C9C6', 'gap');
    var gLo = Infinity, gHi = -Infinity, k;
    for (k = model.formStart; k <= model.formEnd; k++) { if (model.gap[k] < gLo) gLo = model.gap[k]; if (model.gap[k] > gHi) gHi = model.gap[k]; }
    var gNow = model.gap[n - 1];
    $('fitted-foot').innerHTML = 'By the latest close the fitted line implies ' + model.A + ' at <b>' + money(model.fitted[n - 1]) + '</b>, while ' + model.A + ' actually costs <b>' + money(model.a[n - 1]) + '</b> \u2014 a gap of <b>' + signedMoney(gNow) + '</b>. During the formation years the same gap stayed between ' + signedMoney(gLo) + ' and ' + signedMoney(gHi) + '. The line was fitted to ' + formYears() + ' only; it never promised to describe ' + model.dates[n - 1].slice(0, 4) + '.';
  }

  function renderRolling() {
    var host = $('rolling-host'), rc = model.rolling, idx = rc.idx, n = model.n, compact = host.clientWidth < 560, k;
    if (!idx.length) return;
    var x0 = idx[0], x1 = n - 1;
    if (state.view) {
      var cnt = 0;
      for (k = 0; k < idx.length; k++) if (idx[k] >= state.view.i0 && idx[k] <= state.view.i1) cnt++;
      if (cnt >= 4) { x0 = Math.max(x0, state.view.i0); x1 = Math.min(x1, state.view.i1); }
    }
    var ptsP = [], ptsB = [], passMk = [];
    for (k = 0; k < idx.length; k++) {
      ptsP.push([idx[k], rc.p[k]]); ptsB.push([idx[k], rc.beta[k]]);
      if (rc.p[k] < 0.05) passMk.push({ i: idx[k], v: rc.p[k], kind: 'pass', tip: '<div class="tt-tag long">\u25cf Passes at 5% \u00b7 ' + shortDate(rc.dates[k]) + '</div><div class="tt-row"><span>p-value</span><b>' + fmtP(rc.p[k]) + '</b></div><div class="tt-row"><span>\u03b2</span><b>' + rc.beta[k].toFixed(3) + '</b></div>', aria: 'Rolling window passing the 5 percent bar' });
    }
    H.rolling = C.renderPanels(host, {
      model: model, x0: x0, x1: x1, onBrush: setView, onBrushReset: clearView,
      ariaLabel: 'Two stacked rolling charts: the Engle-Granger p-value of 504-day windows re-tested every 21 days with a 0.05 pass line, and the re-estimated hedge ratio beta.',
      panels: [
        { h: compact ? 135 : 165, padFrac: 0.1, yDomain: [0, 1], yTicks: 5, yTickFmt: function (v) { return v.toFixed(1); }, zeroLine: false, yLabel: 'p-value',
          hlines: [{ y: 0.05, color: LONG, width: 1.6, dash: '5 4', label: '0.05 pass bar' }],
          series: [{ name: 'Rolling p-value', pts: ptsP, color: '#B45309', width: 2, fmt: function (v) { return v.toFixed(3); } }], markers: passMk },
        { h: compact ? 115 : 135, padFrac: 0.14, yLabel: 'hedge ratio \u03b2',
          hlines: [{ y: 0, color: '#B4AD9F', width: 1.1, dash: '' }],
          series: [{ name: 'Rolling \u03b2', pts: ptsB, color: SPREAD, width: 2, fmt: function (v) { return minus(signed(v, 3)); } }] }
      ]
    });
    $('rolling-legend').innerHTML = lgLine('#B45309', 'rolling p-value') + lgMark('pass', 'passes at 5%') + lgLine(LONG, '0.05 bar') + lgLine(SPREAD, 'rolling \u03b2') + lgLine('#B4AD9F', '\u03b2 = 0');
    $('roll-count').textContent = idx.length;
    var passes = [];
    for (k = 0; k < idx.length; k++) if (rc.p[k] < 0.05) passes.push(k);
    var bMin = 0, bMax = 0;
    for (k = 1; k < idx.length; k++) { if (rc.beta[k] < rc.beta[bMin]) bMin = k; if (rc.beta[k] > rc.beta[bMax]) bMax = k; }
    var last = idx.length - 1, txt = '';
    if (passes.length) {
      var lp = passes[passes.length - 1], after = idx.length - 1 - lp;
      txt = '<b>' + passes.length + ' of ' + idx.length + '</b> rolling windows pass at 5%' + (passes.length === 1 ? ': the window ending <b>' + shortDate(rc.dates[lp]) + '</b> (p = ' + fmtP(rc.p[lp]) + '). ' : '; the most recent was the window ending <b>' + shortDate(rc.dates[lp]) + '</b> (p = ' + fmtP(rc.p[lp]) + '). ') + (after > 0 ? 'None of the ' + after + ' windows since has passed.' : '');
    } else txt = '<b>None of the ' + idx.length + ' rolling windows passes at 5%.</b>';
    txt += ' The latest window (ending ' + shortDate(rc.dates[last]) + ') reads p = <b>' + fmtP(rc.p[last]) + '</b> with \u03b2 = ' + rc.beta[last].toFixed(3) + '. Over the chart \u03b2 swings from ' + signedFixed(rc.beta[bMin], 2) + ' (' + monthYear(rc.dates[bMin]) + ') to ' + signedFixed(rc.beta[bMax], 2) + ' (' + monthYear(rc.dates[bMax]) + ') \u2014 the hedge ratio itself is not stable.';
    $('rolling-foot').innerHTML = txt;
  }

  function renderPreview() {
    var host = $('pg-preview'), v = baseRange(1, model.n - 1), compact = host.clientWidth < 560;
    var cumAll = cumulativeAll(), markers = buildMarkers();
    H.preview = C.renderPanels(host, {
      model: model, x0: v[0], x1: v[1], onBrush: setView, onBrushReset: clearView, onMarker: function (gid) { openTrade(gid); },
      ariaLabel: 'Live preview: z-score with trade markers and cumulative profit and loss for the current settings.',
      panels: [
        { h: compact ? 150 : 170, padFrac: 0.16, yLabel: 'z-score', topPad: 12, hlines: [{ y: state.entryZ, color: SHORT, width: 1.2, dash: '5 4' }, { y: -state.entryZ, color: LONG, width: 1.2, dash: '5 4' }],
          markers: markers, series: [{ name: 'z-score', values: model.z, color: VIOLET, width: 1.3, fmt: function (v) { return minus(signed(v, 2)); } }] },
        { h: compact ? 110 : 130, padFrac: 0.14, yLabel: 'cum. P&L ($)', series: [{ name: 'Cumulative P&L since 2015', values: cumAll, color: SPREAD, width: 2, fmt: signedMoney }] }
      ]
    });
  }

  function renderTimeCharts() {
    renderSpread(); renderStrat(); renderFitted(); renderRolling(); renderPreview();
    keys.time = true;
  }
  function setView(i0, i1) {
    stopPlayback(false);
    i0 = clamp(Math.round(i0), 1, model.n - 1); i1 = clamp(Math.round(i1), 1, model.n - 1);
    if (i1 - i0 < 10) return;
    state.view = { i0: i0, i1: i1 };
    updateZoomButtons();
    renderTimeCharts();
  }
  function clearView() {
    if (!state.view) return;
    stopPlayback(false);
    state.view = null; updateZoomButtons(); renderTimeCharts();
  }

  // ================================================================ FAKE REVERSION
  function fakeTrades() { return allTrades.filter(function (t) { return t.fake; }); }
  function ensureFakeSelection() {
    var fs = fakeTrades();
    if (!fs.length) { fakeGid = null; return; }
    if (!fs.some(function (t) { return t._gid === fakeGid; })) {
      var worst = fs[0];
      fs.forEach(function (t) { if (t.pnl < worst.pnl) worst = t; });
      fakeGid = worst._gid;
    }
  }
  function chipFakes() {
    var fs = fakeTrades();
    if (!fs.length) return [];
    var top = fs.slice().sort(function (a, b) { return a.pnl - b.pnl; }).slice(0, 6);
    if (!top.some(function (t) { return t._gid === fakeGid; })) {
      var sel = fs.filter(function (t) { return t._gid === fakeGid; })[0];
      if (sel) top[top.length - 1] = sel;
    }
    return top.sort(function (a, b) { return a._gid - b._gid; });
  }
  function nearestRolling(exitIdx) {
    var rc = model.rolling, best = null;
    for (var k = 0; k < rc.idx.length; k++) if (rc.idx[k] <= exitIdx) best = k; else break;
    return best === null ? null : { p: rc.p[best], beta: rc.beta[best], date: rc.dates[best] };
  }
  function renderFake() {
    ensureFakeSelection();
    var chips = $('fake-chips'), host = $('fake-host'), call = $('fake-callout'), foot = $('fake-foot'), A = model.A, B = model.B;
    if (fakeGid === null) {
      chips.innerHTML = '';
      host.innerHTML = '<p class="empty-note">No fake reversions with these settings. A fake reversion is an exit that books a loss while |z| drops inside the exit band only because the rolling average moved toward the spread. Try the default settings, a longer window or a tighter exit band.</p>';
      call.innerHTML = ''; call.hidden = true; foot.textContent = ''; H.fake = null; return;
    }
    call.hidden = false;
    var fs = chipFakes();
    chips.innerHTML = fs.map(function (t) {
      return '<button type="button" class="chip' + (t._gid === fakeGid ? ' is-on' : '') + '" data-gid="' + t._gid + '" aria-pressed="' + (t._gid === fakeGid) + '">' + monthYear(t.exitDate) + ' <b>' + signedMoney(t.pnl) + '</b></button>';
    }).join('');
    var tr = allTrades.filter(function (t) { return t._gid === fakeGid; })[0];
    if (!tr) { H.fake = null; return; }
    var n = model.n, w = state.window, compact = host.clientWidth < 560;
    var x0 = Math.max(1, tr.entryIdx - Math.max(w, 35)), x1 = Math.min(n - 1, tr.exitIdx + 14);
    var sign = tr.side === 'long' ? 1 : -1;
    function tip(i) {
      var html = '<div class="tt-date">' + fmtDate(model.dates[i]) + '</div><div class="tt-group">' +
        '<div class="tt-row"><i style="background:' + SPREAD + '"></i><span>Spread</span><b>' + money(model.spread[i]) + '</b></div>' +
        '<div class="tt-row"><i style="background:' + MEAN + '"></i><span>Avg (' + w + 'd)</span><b>' + money(model.mu[i]) + '</b></div>' +
        '<div class="tt-row"><i style="background:' + VIOLET + '"></i><span>z-score</span><b>' + minus(signed(model.z[i], 2)) + '</b></div></div>';
      (H.fakeEvents && H.fakeEvents[i] || []).forEach(function (ev) { html += eventTag(ev); });
      return html;
    }
    H.fakeEvents = {};
    (H.fakeEvents[tr.entryIdx] = H.fakeEvents[tr.entryIdx] || []).push({ type: 'entry', tr: tr });
    (H.fakeEvents[tr.exitIdx] = H.fakeEvents[tr.exitIdx] || []).push({ type: 'exit', tr: tr });
    var mk = [
      { i: tr.entryIdx, v: model.z[tr.entryIdx], kind: tr.side === 'short' ? 'short' : 'long', tradeId: tr._gid, tip: '<div class="tt-tag ' + tr.side + '">' + (tr.side === 'short' ? '\u25bc Short entry' : '\u25b2 Long entry') + ' \u00b7 ' + shortDate(tr.entryDate) + '</div><div class="tt-row"><span>z-score</span><b>' + minus(signed(tr.entryZ, 2)) + '</b></div><div class="tt-row"><span>Spread</span><b>' + money(tr.entrySpread) + '</b></div>' + (function () { var r = nearestRolling(tr.entryIdx); return '<div class="tt-note">Rolling 2-year p at entry: ' + (r ? fmtP(r.p) : 'not yet available') + '</div>'; })() },
      { i: tr.exitIdx, v: model.z[tr.exitIdx], kind: 'fake', tradeId: tr._gid, tip: '<div class="tt-tag fake">\u25c6 Fake reversion \u00b7 ' + shortDate(tr.exitDate) + '</div><div class="tt-row"><span>Exit z</span><b>' + minus(signed(tr.exitZ, 2)) + '</b></div><div class="tt-row"><span>Booked P&amp;L</span><b class="neg">' + signedMoney(tr.pnl) + '</b></div>' }
    ];
    H.fake = C.renderPanels(host, {
      model: model, x0: x0, x1: x1, onMarker: function (gid) { openTrade(gid); }, tipHTML: tip,
      ariaLabel: 'Zoomed chart of the spread and its rolling average around one fake-reversion trade, with the z-score below.',
      panels: [
        { h: compact ? 130 : 160, padFrac: 0.12, zeroLine: false, yLabel: 'spread ($)', series: [{ name: 'Spread', values: model.spread, color: SPREAD, width: 2.1, fmt: money }, { name: 'Avg (' + w + 'd)', values: model.mu, color: MEAN, width: 1.8, fmt: money }] },
        { h: compact ? 105 : 125, padFrac: 0.18, yLabel: 'z-score', topPad: 12, markers: mk, series: [{ name: 'z-score', values: model.z, color: VIOLET, width: 1.3, fmt: function (v) { return minus(signed(v, 2)); } }],
          hlines: [{ y: state.exitZ, color: '#1B4694', width: 1.2, dash: '2 3' }, { y: -state.exitZ, color: '#1B4694', width: 1.2, dash: '2 3' }, { y: state.entryZ, color: SHORT, width: 1.1, dash: '5 4' }, { y: -state.entryZ, color: LONG, width: 1.1, dash: '5 4' }] }
      ]
    });
    var rExit = nearestRolling(tr.exitIdx), rEntry = nearestRolling(tr.entryIdx);
    var sd = model.sd[tr.exitIdx] || 0, zNow = model.z[tr.exitIdx];
    call.innerHTML = '<div class="fc-grid">' +
      '<div class="fc-cell"><span>Entry \u00b7 ' + shortDate(tr.entryDate) + '</span><b>' + (tr.side === 'short' ? 'Short' : 'Long') + ' at z ' + minus(signed(tr.entryZ, 2)) + '</b><small>spread ' + money(tr.entrySpread) + ' \u00b7 avg ' + money(tr.entryMean) + ' \u00b7 \u03c3 ' + money(tr.entrySd) + '</small></div>' +
      '<div class="fc-cell"><span>Exit \u00b7 ' + shortDate(tr.exitDate) + '</span><b>\u201cReverted\u201d at z ' + minus(signed(tr.exitZ, 2)) + '</b><small>spread ' + money(tr.exitSpread) + ' \u00b7 avg ' + money(tr.exitMean) + ' \u00b7 \u03c3 ' + money(tr.exitSd) + '</small></div>' +
      '<div class="fc-cell bad"><span>Booked P&amp;L</span><b>' + signedMoney(tr.pnl) + '</b><small>' + tr.daysHeld + ' trading days held \u00b7 trade #' + tr.num + '</small></div></div>' +
      '<p class="fc-story">The spread moved <b class="neg">' + money(Math.abs(tr.spreadMove)) + '</b> against the ' + tr.side + ' (from ' + money(tr.entrySpread) + ' to ' + money(tr.exitSpread) + ') while the ' + w + '-day average moved <b class="warn">' + money(Math.abs(tr.meanMove)) + '</b> (from ' + money(tr.entryMean) + ' to ' + money(tr.exitMean) + ') the same way. The z-score went from ' + minus(signed(tr.entryZ, 2)) + ' to ' + minus(signed(tr.exitZ, 2)) + ' because the <em>average</em> moved \u2014 not because the gap closed. Rolling 2-year cointegration p at entry: <b>' + (rEntry ? fmtP(rEntry.p) : 'not yet available') + '</b>; at exit: <b>' + (rExit ? fmtP(rExit.p) : 'not yet available') + '</b>.</p>';
    foot.innerHTML = '<b>What you are looking at:</b> the dark line is the spread; the amber line is its ' + w + '-day rolling average. A fake reversion is an exit that passes the z-score test while the spread moves <em>against</em> the trade and the average moves even further. Read the exit z-score (dotted blue lines = the \u00b1' + state.exitZ.toFixed(2).replace(/0$/, '') + ' exit band) and you would think the trade reverted. Read the top panel and you see the truth: the gap never closed.';
  }

  // ================================================================ SUMMARY, PUNCHLINE, LESSONS
  function winCell(s) { var r = s.entries ? (s.winRate === undefined || !isFinite(s.winRate) ? s.wins / s.entries : s.winRate) : 0; return s.entries ? s.wins + '/' + s.entries + ' \u00b7 ' + Math.round(r * 100) + '%' : '\u2014'; }
  function pnlCell(v) { return '<b class="' + (v >= 0 ? 'pos' : 'neg') + '">' + signedMoney(v) + '</b>'; }
  function periodLabel(prefix, a, b, tag) { return prefix + ' <small>' + tag + '</small>'; }
  function renderSummary() {
    var f = model.formation, t = model.trading, fs = f.stats, ts = t.stats, ds = model.dates;
    var both = { entries: fs.entries + ts.entries, wins: fs.wins + ts.wins, daysInMarket: fs.daysInMarket + ts.daysInMarket, days: fs.days + ts.days, stops: fs.stops + ts.stops, fakes: fs.fakes + ts.fakes, totalPnl: fs.totalPnl + ts.totalPnl };
    function row(label, s) {
      return '<tr><th scope="row">' + label + '</th><td>' + s.entries + '</td><td>' + winCell(s) + '</td><td>' + pnlCell(s.totalPnl) + '</td><td>' + int(s.daysInMarket) + ' / ' + int(s.days) + '</td><td>' + s.stops + '</td><td>' + s.fakes + '</td></tr>';
    }
    $('summary-body').innerHTML = row(periodLabel('Formation', ds[model.formStart], ds[model.formEnd], 'in-sample'), fs) + row(periodLabel('Trading', ds[model.tradeStart] || ds[model.n - 1], ds[model.n - 1], 'out-of-sample'), ts) + '<tr class="sum-total"><th scope="row">Both <small>all ' + int(both.days) + ' days</small></th><td>' + both.entries + '</td><td>' + winCell(both) + '</td><td>' + pnlCell(both.totalPnl) + '</td><td>' + int(both.daysInMarket) + ' / ' + int(both.days) + '</td><td>' + both.stops + '</td><td>' + both.fakes + '</td></tr>';
    var p = $('strat-punch');
    var fP = fs.totalPnl, tP = ts.totalPnl;
    if (!fs.entries && !ts.entries) p.innerHTML = 'No trades were opened with these settings. Loosen the entry z, shorten the rolling window, or pick another pair.';
    else {
      p.innerHTML = 'Same rules, two lives. On the years the model was fitted to, one package made ' + pnlCell(fP) + ' (in-sample). On the years it had never seen, it made ' + pnlCell(tP) + ' (' + ts.entries + ' trades' + (ts.fakes ? ', ' + ts.fakes + ' of them fake reversions' : '') + '). ' +
        (tP < 0 ? 'The ' + formYears() + ' fit described the past; the trading period was the honest test \u2014 and the rules failed it.' : tP < fP ? 'Positive out-of-sample, but less than the rehearsal promised \u2014 and still before any costs.' : 'Here the out-of-sample years happened to treat the rules better than the fit did. Encouraging \u2014 not proof: one pair over one stretch of history can flatter any rule.') +
        (isDefault() ? '' : ' <span class="punch-custom">(Custom settings \u2014 press Reset to defaults in the playground to return to the story\u2019s numbers.)</span>');
    }
  }
  function rollingStats() {
    var rc = model.rolling, passIdx = [], k;
    for (k = 0; k < rc.idx.length; k++) if (rc.p[k] < 0.05) passIdx.push(k);
    var last = rc.idx.length - 1, lastPass = passIdx.length ? passIdx[passIdx.length - 1] : -1;
    return { n: rc.idx.length, passes: passIdx.length, lastPass: lastPass, after: lastPass >= 0 ? last - lastPass : rc.idx.length, latestP: last >= 0 ? rc.p[last] : NaN, latestPass: last >= 0 && rc.p[last] < 0.05, rc: rc };
  }
  function renderLessons() {
    var rs = rollingStats(), rc = rs.rc, ts = model.trading.stats, fs = model.formation.stats, A = model.A, B = model.B;
    var l1 = 'A p-value fitted once only describes those years. Re-testing the leash on rolling 2-year windows shows how it really behaves: <b>' + rs.passes + '</b> of <b>' + rs.n + '</b> windows passed at 5%' +
      (rs.passes ? ' \u2014 the last ending <b>' + shortDate(rc.dates[rs.lastPass]) + '</b> (p = ' + fmtP(rc.p[rs.lastPass]) + ')' : '') + '. ' +
      (rs.after > 0 ? (rs.lastPass >= 0 ? 'None of the <b>' + rs.after + '</b> windows since has passed.' : 'No window has passed, including the latest (p = ' + fmtP(rs.latestP) + ').') : 'The latest window reads p = <b>' + fmtP(rs.latestP) + '</b>.');
    $('ls-1-p').innerHTML = l1;
    $('ls-2-p').innerHTML = (state.betaMode === 'frozen' ? 'Same rules, same \u03b2: ' : 'Same rules: ') + pnlCell(fs.totalPnl) + ' in the formation period it was fitted on, ' + pnlCell(ts.totalPnl) + ' on the years it had never seen. R\u00b2 = ' + model.r2.toFixed(2) + ' ' + (model.r2 >= 0.8 ? 'described the past beautifully' : 'was a loose fit even in-sample') + ' \u2014 out-of-sample is where a strategy earns its keep.';
    var worstStop = null, worstFake = null;
    // the sentence below is about out-of-sample trades, so leave the formation period out
    model.trading.trades.forEach(function (tr) {
      if (tr.exitReason === 'stop' && (!worstStop || tr.pnl < worstStop.pnl)) worstStop = tr;
      if (tr.fake && (!worstFake || tr.pnl < worstFake.pnl)) worstFake = tr;
    });
    var l3 = '';
    if (worstStop) l3 += 'The stop-loss fired <b>' + ts.stops + '</b> time' + (ts.stops === 1 ? '' : 's') + ' out-of-sample; the worst of those trades booked <b class="' + (worstStop.pnl >= 0 ? 'pos' : 'neg') + '">' + signedMoney(worstStop.pnl) + '</b> (' + monthYear(worstStop.exitDate) + '). ';
    else l3 += state.stopOn ? 'No stop-loss fired out-of-sample. ' : 'The stop-loss is switched off. ';
    if (worstFake) l3 += 'A stop only fires if the gap stretches fast enough: the worst fake reversion sat <b>' + worstFake.daysHeld + ' trading days</b> and lost <b class="neg">' + signedMoney(worstFake.pnl) + '</b> (' + monthYear(worstFake.exitDate) + '). Of <b>' + ts.entries + '</b> out-of-sample trades, <b>' + ts.fakes + '</b> ended in a fake reversion \u2014 every one of them a loser.';
    $('ls-3-p').innerHTML = l3;
    var worst = null, worstP = null, worstNote = '';
    model.trading.trades.forEach(function (tr) { if (tr.pnl < 0 && (!worst || tr.pnl < worst.pnl)) worst = tr; });
    if (worst) worstP = nearestRolling(worst.entryIdx);
    if (worstP && worstP.p >= 0.05) worstNote = ' The worst out-of-sample trade (<b class="neg">' + signedMoney(worst.pnl) + '</b>) was opened when the test was already failing (p = ' + fmtP(worstP.p) + ').';
    var l4 = 'A z-score of +2 only says the gap is wide <em>versus its recent average</em>. Without a leash, wide can get wider. The latest 2-year window reads p = <b>' + fmtP(rs.latestP) + '</b>' + (rs.latestPass ? ' (a pass, but one window is a snapshot)' : ' \u2014 no leash') + (rs.after > 0 && rs.after < rs.n ? '; the test has now failed in <b>' + rs.after + '</b> consecutive windows' : '') + '.' + worstNote;
    $('ls-4-p').innerHTML = l4;
  }

  // ================================================================ TRADE LOG
  var SORTS = {
    id: function (t) { return t._gid; }, entryDate: function (t) { return t.entryIdx; }, period: function (t) { return (t.period === 'formation' ? 0 : 1) * 1e5 + t.entryIdx; },
    side: function (t) { return t.side === 'long' ? 0 : 1; }, entryZ: function (t) { return t.entryZ; }, exitDate: function (t) { return t.exitIdx; },
    exitReason: function (t) { return (t.exitReason === 'revert' ? (t.fake ? 1 : 0) : t.exitReason === 'stop' ? 2 : 3) * 1e6 + t.exitIdx; },
    daysHeld: function (t) { return t.daysHeld; }, pnl: function (t) { return t.pnl; }
  };
  function logRows() {
    var rows = allTrades.filter(function (t) {
      if (logFilter === 'formation') return t.period === 'formation';
      if (logFilter === 'trading') return t.period === 'trading';
      if (logFilter === 'fake') return t.fake;
      return true;
    });
    var key = SORTS[sort.key] ? sort.key : 'id';
    rows.sort(function (a, b) { var d = SORTS[key](a) - SORTS[key](b); return d * sort.dir || a._gid - b._gid; });
    return rows;
  }
  function reasonBadge(tr) {
    var lab = reasonLabel(tr), cls = tr.open ? 'r-open' : tr.exitReason === 'stop' ? 'r-stop' : tr.fake ? 'r-fake' : 'r-rev';
    var ico = tr.open ? '\u25cf' : tr.exitReason === 'stop' ? '\u00d7' : tr.fake ? '\u25c6' : '\u25cf';
    return '<span class="rbadge ' + cls + '">' + ico + ' ' + lab + '</span>';
  }
  function renderLog() {
    var rows = logRows(), body = $('trade-log-body');
    if (!rows.length) body.innerHTML = '<tr class="log-empty"><td colspan="9">No trades match this filter with the current settings.</td></tr>';
    else body.innerHTML = rows.map(function (tr) {
      return '<tr class="log-row" data-gid="' + tr._gid + '" tabindex="0" aria-label="Trade ' + tr.num + ', ' + tr.side + ', ' + tr.period + ', P and L ' + signedMoney(tr.pnl) + '. Open trade card.">' +
        '<td class="c-num">' + tr.num + '</td><td class="c-date">' + shortDate(tr.entryDate) + '</td>' +
        '<td><span class="perbadge p-' + tr.period + '">' + (tr.period === 'formation' ? 'Formation' : 'Trading') + '</span></td>' +
        '<td><span class="sidebadge s-' + tr.side + '">' + (tr.side === 'short' ? '\u25bc Short' : '\u25b2 Long') + '</span></td>' +
        '<td class="c-num">' + minus(signed(tr.entryZ, 2)) + '</td>' +
        '<td class="c-date">' + shortDate(tr.exitDate) + '<small>z ' + minus(signed(tr.exitZ, 2)) + '</small></td>' +
        '<td>' + reasonBadge(tr) + '</td><td class="c-num">' + tr.daysHeld + '</td>' +
        '<td class="c-pnl">' + pnlCell(tr.pnl) + '</td></tr>';
    }).join('');
    qsa('.sort-btn').forEach(function (b) {
      var on = b.getAttribute('data-sort') === sort.key;
      b.classList.toggle('is-sorted', on);
      b.setAttribute('data-dir', on ? (sort.dir > 0 ? 'asc' : 'desc') : '');
      var th = b.parentNode; if (on) th.setAttribute('aria-sort', sort.dir > 0 ? 'ascending' : 'descending'); else th.removeAttribute('aria-sort');
    });
    qsa('#log-filter .seg-btn').forEach(function (b) { var on = b.getAttribute('data-filter') === logFilter; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
  }

  // ================================================================ TRADE CARD DIALOG
  var dlgTrade = -1;
  function openTrade(gid) {
    var tr = allTrades.filter(function (t) { return t._gid === gid; })[0];
    if (!tr) return;
    if (play.on) pausePlayback();
    dlgTrade = gid;
    fillTradeDialog(tr);
    var dlg = $('trade-dialog');
    if (!dlg.open) { if (dlg.showModal) { try { dlg.showModal(); } catch (e) { dlg.setAttribute('open', ''); } } else dlg.setAttribute('open', ''); }
  }
  function whyText(tr) {
    var w = state.window, dir = tr.side === 'short' ? -1 : 1;
    var moved = Math.abs(tr.spreadMove), overshot = tr.exitReason === 'stop' && dir * tr.exitZ > 0;
    var zs = 'from ' + minus(signed(tr.entryZ, 2)) + ' to ' + minus(signed(tr.exitZ, 2));
    if (tr.open) return '<b>Open at the end of the data.</b> No exit signal had fired by the last close (' + shortDate(tr.exitDate) + '), so the position is marked to market there. The P&amp;L shown is what it would be if it were closed at that price.';
    if (overshot) return '<b>\u00d7 Stop level hit on the other side.</b> The z-score swung ' + zs + ', straight through the average and past the opposite \u00b1' + state.stopZ.toFixed(1) + ' line, without a close inside the exit band. The rule closed both legs, booking <b>' + signedMoney(tr.pnl) + '</b>.';
    if (tr.exitReason === 'stop') return '<b>\u00d7 Stop-loss.</b> The z-score stretched ' + zs + ', beyond the \u00b1' + state.stopZ.toFixed(1) + ' stop. The gap kept stretching instead of snapping back, so the rule closed both legs \u2014 accepting <b>' + signedMoney(tr.pnl) + '</b> rather than risking a deeper loss.';
    if (tr.fake) return '<b>\u25c6 \u201cReverted\u201d \u2014 but not really.</b> The z-score went ' + zs + ', inside the exit band, so the rule closed the trade. But look at the gap: the spread moved from ' + money(tr.entrySpread) + ' to ' + money(tr.exitSpread) + ' \u2014 <b class="neg">' + money(moved) + '</b> against the ' + tr.side + ' trade \u2014 while the ' + w + '-day average moved <b class="warn">' + money(Math.abs(tr.meanMove)) + '</b> the same way. The average caught up to the spread; the prices never converged. That is a fake reversion.';
    return '<b>\u25cf Reverted.</b> The z-score went ' + zs + ', inside the exit band. The spread moved from ' + money(tr.entrySpread) + ' to ' + money(tr.exitSpread) + ' \u2014 <b class="' + (tr.pnl >= 0 ? 'pos' : 'neg') + '">' + signedMoney(tr.pnl) + '</b> per package for the ' + tr.side + ' trade.';
  }
  function fillTradeDialog(tr) {
    var A = model.A, B = model.B, sign = tr.side === 'long' ? 1 : -1;
    var leg1 = sign * (tr.exitA - tr.entryA), leg2 = -sign * tr.entryBeta * (tr.exitB - tr.entryB), hedge = tr.pnl - leg1 - leg2;
    $('td-kicker').textContent = 'Trade #' + tr.num + ' \u00b7 ' + (tr.period === 'formation' ? 'formation period (in-sample)' : 'trading period (out-of-sample)');
    $('td-title').innerHTML = '<span class="td-dir ' + tr.side + '">' + (tr.side === 'short' ? '\u25bc Short' : '\u25b2 Long') + '</span> the spread <span class="td-pair">' + A + ' vs ' + B + '</span>';
    function row(cls, ico, title, sub, pnl) { return '<div class="td-legrow ' + cls + '"><span class="td-ico">' + ico + '</span><div class="td-legmain"><b>' + title + '</b><small>' + sub + '</small></div><span class="td-legpnl ' + (pnl >= 0 ? 'pos' : 'neg') + '">' + signedMoney(pnl) + '</span></div>'; }
    var leg1Title = (tr.side === 'short' ? 'Sell short 1 ' : 'Buy 1 ') + A + ' share';
    var leg2Title = (tr.side === 'short' ? 'Buy ' : 'Sell short ') + tr.entryBeta.toFixed(3) + ' ' + B + ' shares';
    var legsHTML = row('leg-a', '<i class="dot" style="background:' + KO + '"></i>', leg1Title, money(tr.entryA) + ' \u2192 ' + money(tr.exitA) + (sign > 0 ? ' \u00d7 1' : ' \u00d7 (entry \u2212 exit)'), leg1) +
      row('leg-b', '<i class="dot" style="background:' + PEP + '"></i>', leg2Title, money(tr.entryB) + ' \u2192 ' + money(tr.exitB) + ' \u00d7 ' + tr.entryBeta.toFixed(3) + ' shares', leg2) +
      (Math.abs(hedge) > 0.005 ? row('leg-h', '<i class="dot" style="background:#8B8F99"></i>', 'Rolling-\u03b2 hedge adjustment', '\u03b2 changed ' + tr.entryBeta.toFixed(3) + ' \u2192 ' + tr.exitBeta.toFixed(3) + '; effect of re-sizing the ' + B + ' leg every day', hedge) : '') +
      '<div class="td-legrow net"><span class="td-ico"></span><div class="td-legmain"><b>Net P&amp;L per package</b><small>1 ' + A + ' share vs ' + tr.entryBeta.toFixed(3) + ' ' + B + ' shares (at entry' + (Math.abs(hedge) > 0.005 ? '), hedge re-struck daily' : ')') + '</small></div><span class="td-legpnl ' + (tr.pnl >= 0 ? 'pos' : 'neg') + '">' + signedMoney(tr.pnl) + '</span></div>';
    var r = nearestRolling(tr.exitIdx), leash;
    if (r) leash = '<h4>The leash at the exit</h4><p class="td-leash-p">Nearest rolling 2-year Engle\u2013Granger test (window ending ' + shortDate(r.date) + '): <b>p = ' + fmtP(r.p) + '</b>, rolling \u03b2 = ' + r.beta.toFixed(3) + ' \u2014 ' + (r.p < 0.05 ? 'passes at 5%.' : r.p < 0.10 ? 'still fails the 5% bar (weak).' : 'not cointegrated: no statistical leash.') + '</p>';
    else leash = '<h4>The leash at the exit</h4><p class="td-leash-p">No rolling 2-year test was available yet \u2014 the first window needs 504 trading days, and this exit came before that.</p>';
    var badgeCls = tr.open ? 'r-open' : tr.exitReason === 'stop' ? 'r-stop' : tr.fake ? 'r-fake' : 'r-rev';
    var badgeIco = tr.open ? '\u25cf' : tr.exitReason === 'stop' ? '\u00d7' : tr.fake ? '\u25c6' : '\u25cf';
    $('td-body').innerHTML =
      '<div class="td-top">' +
        '<div class="td-fact"><span>Entry</span><b>' + shortDate(tr.entryDate) + '</b><small>z ' + minus(signed(tr.entryZ, 2)) + ' \u00b7 spread ' + money(tr.entrySpread) + '</small></div>' +
        '<div class="td-fact"><span>Exit</span><b>' + shortDate(tr.exitDate) + '</b><small>z ' + minus(signed(tr.exitZ, 2)) + ' \u00b7 spread ' + money(tr.exitSpread) + '</small></div>' +
        '<div class="td-fact"><span>Held</span><b>' + tr.daysHeld + ' trading days</b><small>' + tr.calDays + ' calendar days</small></div>' +
        '<div class="td-fact res"><span>P&amp;L per package</span><b class="' + (tr.pnl >= 0 ? 'pos' : 'neg') + '">' + signedMoney(tr.pnl) + '</b><small><span class="rbadge ' + badgeCls + '">' + badgeIco + ' ' + reasonLabel(tr) + '</span></small></div>' +
      '</div>' +
      '<h4>Where the money came from</h4>' +
      '<div class="td-legs">' + legsHTML + '</div>' +
      '<p class="td-formula">Leg P&amp;L in dollars per package. ' + (tr.side === 'short' ? 'Short ' + A + ' earns when its price falls; long ' + B + ' earns when its price rises.' : 'Long ' + A + ' earns when its price rises; short ' + B + ' earns when its price falls.') + (state.betaMode === 'frozen' ? ' Sum = the change in the spread, signed by the trade\u2019s direction.' : ' With a rolling \u03b2 the spread also shifts when \u03b2 is re-estimated; that shift is not money earned, so the sum can differ from the change in the spread.') + '</p>' +
      '<h4>What happened</h4><p class="td-why">' + whyText(tr) + '</p>' + leash;
    $('td-count').textContent = 'Trade ' + (tr._gid + 1) + ' of ' + allTrades.length;
  }
  function stepTrade(d) {
    if (dlgTrade < 0 || !allTrades.length) return;
    var i = allTrades.findIndex(function (t) { return t._gid === dlgTrade; });
    i = (i + d + allTrades.length) % allTrades.length;
    dlgTrade = allTrades[i]._gid; fillTradeDialog(allTrades[i]);
  }

  // ================================================================ PLAYGROUND
  var PAIR_HELP = {
    'KO/PEP': 'Coca-Cola vs PepsiCo \u2014 the story this page was written around.',
    'XOM/CVX': 'ExxonMobil vs Chevron \u2014 two oil majors. The only one of the three whose 2015\u20132019 test passes at 5%; yet it still lost money out-of-sample.',
    'V/MA': 'Visa vs Mastercard \u2014 two payments networks. Its 2015\u20132019 test fails, yet it made money out-of-sample. One test is not a promise.'
  };
  function renderPlayground() {
    var t = model.today, n = model.n, A = model.A, B = model.B, ds = model.dates;
    $('pg-pair').value = state.pair; $('pg-pair-val').textContent = state.pair.replace('/', ' / ');
    $('pg-pair-help').textContent = PAIR_HELP[state.pair] || '';
    $('pg-entry').value = state.entryZ; $('pg-entry-val').textContent = '\u00b1' + state.entryZ.toFixed(2);
    $('pg-exit').value = state.exitZ; $('pg-exit-val').textContent = '\u00b1' + state.exitZ.toFixed(2);
    $('pg-stop').value = state.stopZ; $('pg-stop').disabled = !state.stopOn;
    $('pg-stop-val').textContent = state.stopOn ? '\u00b1' + state.stopZ.toFixed(1) : 'off';
    $('pg-stop-on').checked = state.stopOn;
    $('pg-stop').closest('.ctrl').classList.toggle('is-off', !state.stopOn);
    $('pg-window').value = state.window; $('pg-window-val').textContent = state.window + ' days';
    var fe = formEndDates.indexOf(state.formationEnd); if (fe < 0) { fe = 0; for (var k = 0; k < formEndDates.length; k++) if (formEndDates[k] <= state.formationEnd) fe = k; }
    $('pg-formend').min = 0; $('pg-formend').max = formEndDates.length - 1; $('pg-formend').value = fe;
    $('pg-formend-val').textContent = shortDate(state.formationEnd);
    $('pg-formend-help').innerHTML = '\u03b1 and \u03b2 are fitted on ' + shortDate(ds[model.formStart]) + ' \u2192 <b>' + shortDate(ds[model.formEnd]) + '</b> (in-sample); everything after is the out-of-sample trading period (' + (n - 1 - model.formEnd) + ' trading days).';
    qsa('#pg-beta .seg-btn').forEach(function (b) { var on = b.getAttribute('data-beta') === state.betaMode; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    $('pg-beta-val').textContent = state.betaMode === 'frozen' ? 'frozen ' + model.beta.toFixed(3) : 'rolling \u00b7 today ' + model.today.beta.toFixed(3);
    $('pg-beta-help').innerHTML = state.betaMode === 'frozen'
      ? 'Frozen: use the \u03b2 learned in the formation period (<b>' + model.beta.toFixed(3) + '</b>) for every day \u2014 so the spread is always ' + A + ' \u2212 ' + model.beta.toFixed(3) + ' \u00d7 ' + B + '.'
      : 'Rolling: re-estimate \u03b2 every day from the trailing 252 trading days (about one year) and re-strike the hedge to match. The spread shifts whenever \u03b2 changes, and so do the signals. P&amp;L counts only the price moves of the shares held.';
    $('pg-dirty').hidden = isDefault();

    var f = model.formation.stats, tr = model.trading.stats;
    function row(label, s) { return '<tr><th scope="row">' + label + '</th><td>' + s.entries + '</td><td>' + winCell(s) + '</td><td>' + pnlCell(s.totalPnl) + '</td><td>' + int(s.daysInMarket) + ' / ' + int(s.days) + '</td></tr>'; }
    var both = { entries: f.entries + tr.entries, wins: f.wins + tr.wins, totalPnl: f.totalPnl + tr.totalPnl, daysInMarket: f.daysInMarket + tr.daysInMarket, days: f.days + tr.days };
    $('pg-summary-body').innerHTML = row('Formation <small>in-sample</small>', f) + row('Trading <small>out-of-sample</small>', tr) + '<tr class="sum-total"><th scope="row">Both</th><td>' + both.entries + '</td><td>' + winCell(both) + '</td><td>' + pnlCell(both.totalPnl) + '</td><td>' + int(both.daysInMarket) + ' / ' + int(both.days) + '</td></tr>';

    var z = t.z, sig = !isFinite(z) ? 'none' : z > state.entryZ ? 'short' : z < -state.entryZ ? 'long' : 'none';
    var sigHTML = sig === 'short' ? '<b class="neg">short signal \u25bc</b>' : sig === 'long' ? '<b class="pos">long signal \u25b2</b>' : '<b>no signal</b>';
    $('pg-today-line').innerHTML = '<b>Today (' + shortDate(t.date) + '):</b> z = ' + minus(signed(z, 2)) + ' \u00b7 spread ' + money(t.spread) + ' vs ' + state.window + '-day average ' + money(t.mu) + ' (\u03c3 ' + money(t.sd) + ') \u2192 ' + sigHTML + '. Rolling 2-year leash test: p = ' + fmtP(t.rollingP) + (t.rollingP < 0.05 ? ' (passes).' : ' (fails at 5%).');
    $('pg-preview-sub').textContent = A + '/' + B + ' \u00b7 entry \u00b1' + state.entryZ.toFixed(1) + ' \u00b7 exit \u00b1' + state.exitZ.toFixed(2).replace(/0$/, '') + ' \u00b7 stop ' + (state.stopOn ? '\u00b1' + state.stopZ.toFixed(1) : 'off') + ' \u00b7 ' + state.window + '-day window \u00b7 formation ends ' + shortDate(state.formationEnd) + ' \u00b7 ' + (state.betaMode === 'frozen' ? 'frozen \u03b2 ' + model.beta.toFixed(3) : 'rolling \u03b2 (today ' + t.beta.toFixed(3) + ')') + '.';
    qsa('#compare-body tr').forEach(function (r) { r.classList.toggle('is-active', r.getAttribute('data-pair') === state.pair); });
  }
  function renderCompare() {
    $('compare-body').innerHTML = E.PAIRS.map(function (pr) {
      var c = E.formationCoint(pr, '2019-12-31'), m = E.buildModel(Object.assign(E.defaultState(), { pair: pr }));
      var pass = c.p < 0.05, weak = c.p < 0.10 && !pass;
      var parts = pr.split('/');
      return '<tr data-pair="' + pr + '"><th scope="row">' + parts[0] + ' / ' + parts[1] + ' <small>' + NAMES[parts[0]] + ' vs ' + NAMES[parts[1]] + '</small></th><td><b>' + fmtP(c.p) + '</b></td><td><span class="verdict ' + (pass ? 'v-long' : weak ? 'v-warn' : 'v-mute') + '">' + (pass ? 'Pass' : weak ? 'Weak' : 'Fail') + '</span></td><td>' + c.beta.toFixed(3) + '</td><td>' + pnlCell(m.formation.stats.totalPnl) + '</td><td>' + pnlCell(m.trading.stats.totalPnl) + '</td></tr>';
    }).join('');
  }

  // ================================================================ GLOSSARY & TOOLTIPS
  var GLOSS = [
    { id: 'adjusted', term: 'Adjusted closing price', def: 'The official end-of-day price, edited backwards so dividends and stock splits do not create fake jumps. It reflects what an investor would actually have earned.', ex: 'KO closed at $93.38 and PEP at $139.37 on 18 Dec 2026, adjusted for dividends and splits.' },
    { id: 'correlation', term: 'Correlation', def: 'How much two numbers tend to move together, on a scale from −1 (always opposite) through 0 (no link) to +1 (always the same).', ex: 'KO and PEP daily returns had correlation 0.71 in 2015–2019. Correlation alone says nothing about whether the gap between them must close.' },
    { id: 'cointegration', term: 'Cointegration', def: 'A statistical property meaning two wandering prices are tied together so that their gap is pulled back toward a stable average — like two dogs on one leash. It is tested with the Engle–Granger test; a p-value below 0.05 counts as passing.', ex: 'In 2015–2019 the KO/PEP p-value was 0.089 — above 0.05. The leash was not even proven in the learning period, and no rolling 2-year window has passed since the one ending 10 Feb 2022.' },
    { id: 'spread', term: 'Spread', def: 'The gap between a pair expressed as a single number: the price of the first stock minus the hedge ratio times the price of the second. It is what a pairs trade bets on.', ex: 'spread = KO − 0.345 × PEP = $93.38 − 0.345 × $139.37 = $45.32 on 18 Dec 2026.' },
    { id: 'hedge-ratio', term: 'Hedge ratio (β)', def: 'How many shares of the second stock offset one share of the first, so that shared moves cancel. It is the slope of the regression of the first price on the second. (Not the same as “beta” in market-risk models.)', ex: 'β = 0.345 means 1 KO share against 0.345 PEP shares. At the ticket’s prices that is about $52 of Pepsi against $60 of Coke.' },
    { id: 'ols', term: 'Regression (OLS)', def: 'Ordinary least squares: the method that draws the one straight line closest to a cloud of points, where “closest” means the total squared vertical distance is smallest. In pairs trading it delivers α (intercept) and β (slope).', ex: 'Fitted on 2015–2019: KO = 5.45 + 0.345 × PEP. Plug in Pepsi’s price and it predicts Coke’s.' },
    { id: 'residual', term: 'Residual', def: 'The vertical distance between an actual data point and the line’s prediction — the part of the move the model did not explain.', ex: 'On 18 Dec 2026 the line predicts KO = $5.45 + 0.345 × $139.37 = $53.51; actual KO is $93.38, so the residual is +$39.87. In 2015–2019 it never went beyond about $3.32 either way.' },
    { id: 'r2', term: 'R² (R-squared)', def: 'The share of one thing’s variation that another explains, from 0 to 1. In a price-level regression it is often high simply because both prices trended upward.', ex: 'R² = 0.92: Pepsi’s price level explains 92% of Coke’s level in 2015–2019. It did not stop the gap from breaking afterwards.' },
    { id: 'zscore', term: 'z-score', def: 'How many standard deviations (“typical wiggles”) a value sits away from its own rolling average. +2 means unusually high, −2 unusually low, 0 perfectly average.', ex: '18 Dec 2026: spread $45.32, 60-day average $46.53, σ $2.02 → z = (45.32 − 46.53) ÷ 2.02 = −0.60, an ordinary reading.' },
    { id: 'sd', term: 'Standard deviation (σ, sigma)', def: 'One number for how much a value typically differs from its average. For roughly bell-shaped data, about two-thirds of days sit within ±1σ and about 95% within ±2σ.', ex: 'The spread’s 60-day σ on 18 Dec 2026 was $2.02, so a typical day’s gap was about $2 either side of its average.' },
    { id: 'rolling-window', term: 'Rolling window', def: 'A fixed number of recent days that slides forward one day at a time. Each day the average, the σ or a whole test is computed using only that window.', ex: 'A 60-day rolling average on 18 Dec 2026 uses the spread from late September to 18 December. The leash test uses a 504-day (2-year) window, refreshed every 21 trading days.' },
    { id: 'mean-reversion', term: 'Mean reversion', def: 'The tendency of a stretched value to drift back toward its average — the rubber band. A pairs trade makes money reliably only if the spread truly mean-reverts.', ex: 'A spread at +2σ is expected to shrink back toward 0. For KO/PEP after 2019 it often did not: the rolling average rose to meet the spread instead.' },
    { id: 'half-life', term: 'Half-life', def: 'The time it takes for half of a stretch away from the average to disappear. It equals −ln 2 ÷ θ, where θ is the slope from regressing each day’s change in the spread on yesterday’s spread.', ex: 'θ = −0.0156 → half-life = −ln 2 ÷ −0.0156 = 44 trading days. If the gap were stretched, two months later half of the stretch would typically be gone.' },
    { id: 'p-value', term: 'p-value', def: 'The probability of seeing evidence this strong for mean reversion if there were no leash at all. Smaller is stronger evidence; by convention below 0.05 counts as significant.', ex: 'The formation-period test gave p = 0.089 — roughly 9 in 100, so it fails the 5% bar. The rolling 2-year windows now read p = 0.97.' },
    { id: 'long', term: 'Long & short selling', def: 'Going long means buying a share and profiting if it rises. Going short means borrowing a share and selling it, hoping to buy it back cheaper. A pairs trade is long one leg and short the other.', ex: 'Short 1 KO at $60, buy it back at $58 → +$2.00. Borrow fees and costs are not modelled here.' },
    { id: 'stop-loss', term: 'Stop-loss', def: 'An automatic exit meant to cut a losing trade short. Here it fires when |z| passes the stop level, not at a dollar amount, so a slow drift can still lose a lot without triggering it.', ex: 'The March 2020 long spread was stopped at z = −4.31 for −$2.78 instead of being held as the gap kept widening.' },
    { id: 'fake-reversion', term: 'Fake reversion', def: 'An exit that passes the “reverted” test — |z| falls inside the exit band — only because the rolling average moved toward the spread, while the spread itself moved against the trade and the prices never converged.', ex: 'The 2026 short: the spread rose $21.03 against it, but the 60-day average rose $22.81, so z fell from +2.16 to +0.16. The exit booked −$21.03.' },
    { id: 'out-of-sample', term: 'In-sample vs out-of-sample', def: 'In-sample data is what the rules were fitted on; out-of-sample data is what the rules never saw. Testing only in-sample flatters any strategy, because the fit was chosen to suit those very numbers.', ex: 'Fitting on 2015–2019 and trading 2020 onward makes 2015–2019 in-sample and 2020–2026 the honest out-of-sample test: +$2.53 versus −$32.63 for KO/PEP.' }
  ];
  var GLOSS_MAP = {};
  GLOSS.forEach(function (g) { GLOSS_MAP[g.id] = g; });
  function renderGlossary() {
    $('gloss-grid').innerHTML = GLOSS.map(function (g, i) {
      return '<article class="gloss-card" id="g-' + g.id + '"><div class="gloss-top"><span class="gloss-n">' + (i + 1 < 10 ? '0' : '') + (i + 1) + '</span><h3>' + g.term + '</h3></div><p>' + g.def + '</p><p class="gloss-ex"><b>On this page:</b> ' + g.ex + '</p></article>';
    }).join('');
  }
  var tipEl = null, tipTerm = null, lastPtr = 'mouse';
  function showTerm(el) {
    var g = GLOSS_MAP[el.getAttribute('data-term')]; if (!g || !tipEl) return;
    tipTerm = el;
    tipEl.innerHTML = '<b>' + g.term + '<i>glossary</i></b><span>' + g.def + '</span><em>' + g.ex + '</em><a href="#g-' + g.id + '" data-gloss-link="' + g.id + '">Open in the glossary \u2193</a>';
    tipEl.hidden = false; tipEl.classList.add('on');
    var r = el.getBoundingClientRect(), tw = tipEl.offsetWidth, th = tipEl.offsetHeight;
    var left = clamp(r.left + r.width / 2 - tw / 2, 8, Math.max(8, window.innerWidth - tw - 8));
    var top = r.bottom + 9;
    if (top + th > window.innerHeight - 8) top = Math.max(8, r.top - th - 9);
    tipEl.style.left = left + 'px'; tipEl.style.top = top + 'px';
  }
  function hideTerm() { if (!tipEl) return; tipEl.hidden = true; tipEl.classList.remove('on'); tipTerm = null; }
  function initTerms() {
    tipEl = $('term-tip');
    qsa('.term[data-term]').forEach(function (el) {
      el.setAttribute('tabindex', '0'); el.setAttribute('role', 'button');
      el.setAttribute('aria-label', el.textContent + ' \u2014 show definition of ' + (GLOSS_MAP[el.getAttribute('data-term')] || {}).term);
      el.addEventListener('pointerenter', function (ev) { if (ev.pointerType !== 'touch') showTerm(el); });
      el.addEventListener('pointerleave', function (ev) { if (ev.pointerType !== 'touch') hideTerm(); });
      el.addEventListener('focus', function () { if (lastPtr === 'touch') return; if (tipTerm !== el) showTerm(el); });
      el.addEventListener('blur', function () { setTimeout(function () { if (document.activeElement !== el && !(tipEl && tipEl.matches(':hover'))) hideTerm(); }, 160); });
      el.addEventListener('click', function (ev) {
        ev.preventDefault();
        if (lastPtr === 'touch') { if (tipTerm === el && tipEl && !tipEl.hidden) hideTerm(); else showTerm(el); }
        else { if (tipTerm === el && tipEl && !tipEl.hidden) hideTerm(); else showTerm(el); }
        void ev;
      });
      el.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); if (tipTerm === el && tipEl && !tipEl.hidden) hideTerm(); else showTerm(el); }
        else if (ev.key === 'Escape') hideTerm();
      });
    });
    if (tipEl) {
      tipEl.addEventListener('pointerleave', function () { if (!(tipTerm && document.activeElement === tipTerm)) hideTerm(); });
      // let the glossary link work even though the term loses focus when the link is pressed
      tipEl.addEventListener('mousedown', function (ev) {
        var a = ev.target.closest ? ev.target.closest('a[data-gloss-link]') : null; if (!a) return;
        ev.preventDefault(); var id = a.getAttribute('data-gloss-link'); hideTerm();
        var target = $('g-' + id); if (target) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
      tipEl.addEventListener('click', function (ev) { var a = ev.target.closest ? ev.target.closest('a[data-gloss-link]') : null; if (a) { ev.preventDefault(); var id = a.getAttribute('data-gloss-link'); hideTerm(); var target = $('g-' + id); if (target) target.scrollIntoView({ behavior: 'smooth', block: 'center' }); } });
    }
    document.addEventListener('pointerdown', function (e) { lastPtr = e.pointerType || 'mouse'; if (e.pointerType === 'touch' && tipEl && !tipEl.hidden && !e.target.closest('.term') && !e.target.closest('#term-tip')) hideTerm(); }, true);
    window.addEventListener('scroll', hideTerm, { passive: true });
    window.addEventListener('resize', hideTerm);
    document.addEventListener('keydown', function (e) { if (e.key === 'Tab') lastPtr = 'kbd'; hideIfEsc(e); }, true);
    document.addEventListener('keydown', function (e) { hideIfEsc(e); });
    function hideIfEsc(e) { if (e.key === 'Escape') hideTerm(); }
  }

  // ================================================================ TRADE TICKET (section 3)
  var tt = { dir: 'short', p1: 60, p2: 150 };
  function ticketUpdate() {
    var b = model.beta, A = model.A, B = model.B, s1 = tt.dir === 'short' ? -1 : 1, s2 = -s1, isShort = tt.dir === 'short';
    $('tt-t1').textContent = A; $('tt-t2').textContent = B; $('tt-e1').textContent = A; $('tt-e2').textContent = B;
    $('tt-b-lab').textContent = B; $('tt-a-lab').textContent = A;
    $('tt-title').textContent = 'Trade ticket: one ' + A + ' / ' + B + ' package';
    $('tt-net-sub').textContent = 'per package: 1 ' + A + ' vs \u03b2 ' + B;
    $('tt-gapnote').textContent = 'gap = ' + A + ' \u2212 \u03b2 \u00d7 ' + B;
    $('tt-preset-example').textContent = 'Worked example: ' + A + ' $58, ' + B + ' $148';
    $('tt-preset-market').textContent = 'Pure market move: ' + B + ' +$5, ' + A + ' +$' + (b * 5).toFixed(2);
    qsa('#ticket .nudge').forEach(function (x) { var lg = x.getAttribute('data-leg'), d = +x.getAttribute('data-step'); x.setAttribute('aria-label', (lg === '1' ? A : B) + ' price ' + (d > 0 ? 'up' : 'down') + ' $1'); });
    var b1 = $('tt-leg1-badge'), b2 = $('tt-leg2-badge');
    b1.textContent = isShort ? '\u25bc SHORT' : '\u25b2 LONG'; b1.className = 'pill ' + (isShort ? 'pill-short' : 'pill-long');
    b2.textContent = isShort ? '\u25b2 LONG' : '\u25bc SHORT'; b2.className = 'pill ' + (isShort ? 'pill-long' : 'pill-short');
    $('tt-leg1-shares').textContent = '\u00d7 1 share'; $('tt-leg2-shares').textContent = '\u00d7 ' + b.toFixed(3) + ' shares';
    $('tt-leg1-price').textContent = money(tt.p1); $('tt-leg2-price').textContent = money(tt.p2);
    var leg1 = s1 * (tt.p1 - 60), leg2 = s2 * b * (tt.p2 - 150), net = leg1 + leg2;
    var e1 = $('tt-leg1-pnl'), e2 = $('tt-leg2-pnl'), en = $('tt-net');
    e1.textContent = signedMoney(leg1); e1.className = leg1 > 0.0001 ? 'pos' : leg1 < -0.0001 ? 'neg' : '';
    e2.textContent = signedMoney(leg2); e2.className = leg2 > 0.0001 ? 'pos' : leg2 < -0.0001 ? 'neg' : '';
    en.textContent = signedMoney(net); en.className = 'tk-net-val' + (net > 0.0001 ? ' pos' : net < -0.0001 ? ' neg' : '');
    $('tt-net-label').textContent = isShort ? 'Package P&L \u2014 short the spread' : 'Package P&L \u2014 long the spread';
    var gap0 = 60 - b * 150, gap1 = tt.p1 - b * tt.p2;
    $('tt-gap-entry').textContent = money(gap0); $('tt-gap-now').textContent = money(gap1); $('tt-gap-change').textContent = signedMoney(gap1 - gap0);
    var mx = Math.max(Math.abs(leg1), Math.abs(leg2), Math.abs(net), 0.02);
    function bar(label, v, netRow) {
      var w = Math.min(50, Math.abs(v) / mx * 50), left = v >= 0 ? 50 : 50 - w;
      return '<div class="ttb-row' + (netRow ? ' net' : '') + '"><span class="ttb-lab">' + label + '</span><div class="ttb-track"><i class="ttb-mid"></i><i class="ttb-bar ' + (v >= 0 ? 'pos' : 'neg') + '" style="left:' + left.toFixed(1) + '%;width:' + Math.max(w, 0.4).toFixed(1) + '%"></i></div><span class="ttb-val ' + (v > 0.0001 ? 'pos' : v < -0.0001 ? 'neg' : '') + '">' + signedMoney(v) + '</span></div>';
    }
    $('tt-bars').innerHTML = bar((s1 < 0 ? '\u25bc Short ' : '\u25b2 Long ') + '1 ' + A, leg1, false) + bar((s2 < 0 ? '\u25bc Short ' : '\u25b2 Long ') + b.toFixed(3) + ' ' + B, leg2, false) + bar('Package', net, true);
    var story;
    if (Math.abs(gap1 - gap0) < 0.005) story = 'The gap is unchanged at <b>' + money(gap0) + '</b>, so the package is flat. Both legs moved the way the hedge ratio expects \u2014 shared market moves cancel out. Now nudge just one price to see what is left.';
    else {
      var narrowed = gap1 < gap0, fav = isShort ? narrowed : !narrowed;
      story = 'The gap ' + (narrowed ? '<b>narrowed</b>' : '<b>widened</b>') + ' from ' + money(gap0) + ' to ' + money(gap1) + ' (a change of ' + signedMoney(gap1 - gap0) + '). The ' + (s1 < 0 ? 'short ' + A : 'long ' + A) + ' leg ' + (leg1 >= 0 ? 'made ' : 'lost ') + '<span class="hl">' + money(Math.abs(leg1)) + '</span>, the ' + (s2 < 0 ? 'short ' : 'long ') + b.toFixed(3) + ' ' + B + ' leg ' + (leg2 >= 0 ? 'made ' : 'lost ') + '<span class="hl">' + money(Math.abs(leg2)) + '</span>, so the package ' + (net >= 0 ? 'made ' : 'lost ') + '<span class="hl">' + money(Math.abs(net)) + '</span>' + (fav ? ' \u2014 exactly the direction the ' + (isShort ? 'short' : 'long') + ' spread wants.' : ' \u2014 the gap moved against the ' + (isShort ? 'short' : 'long') + ' spread.');
    }
    $('tt-story').innerHTML = story;
    qsa('#tt-direction .seg-btn').forEach(function (x) { var on = x.getAttribute('data-dir') === tt.dir; x.classList.toggle('is-on', on); x.setAttribute('aria-pressed', on ? 'true' : 'false'); });
  }
  function initTicket() {
    $('tt-direction').addEventListener('click', function (ev) { var b = ev.target.closest('.seg-btn'); if (!b) return; tt.dir = b.getAttribute('data-dir'); ticketUpdate(); });
    qsa('#ticket .nudge').forEach(function (b) {
      b.addEventListener('click', function () {
        var leg = b.getAttribute('data-leg'), d = +b.getAttribute('data-step');
        if (leg === '1') tt.p1 = clamp(tt.p1 + d, 10, 999); else tt.p2 = clamp(tt.p2 + d, 10, 999);
        ticketUpdate();
      });
    });
    $('tt-preset-example').addEventListener('click', function () { tt.dir = 'short'; tt.p1 = 58; tt.p2 = 148; ticketUpdate(); });
    $('tt-preset-market').addEventListener('click', function () { tt.p1 = Math.round((60 + model.beta * 5) * 100) / 100; tt.p2 = 155; ticketUpdate(); });
    $('tt-reset').addEventListener('click', function () { tt.dir = 'short'; tt.p1 = 60; tt.p2 = 150; ticketUpdate(); });
  }

  // ================================================================ PLAYBACK
  var play = { on: false, paused: false, finished: false, raf: 0, last: 0, pos: 0, idx: -1, holdUntil: 0, pendingEnd: false, speed: 2, sig: null, ev: null, hold: null };
  var DPS = { 1: 40, 2: 90, 4: 180 };
  function buildPlayData() {
    var ev = {}, sig = {}, hold = new Array(model.n), k;
    model.trading.trades.forEach(function (tr) {
      ev[tr.entryIdx] = ev[tr.entryIdx] || {}; ev[tr.entryIdx].entry = tr;
      ev[tr.exitIdx] = ev[tr.exitIdx] || {}; ev[tr.exitIdx].exit = tr;
      sig[tr.entryIdx] = true; sig[tr.exitIdx] = true;
      for (k = tr.entryIdx + 1; k < tr.exitIdx; k++) hold[k] = tr;
    });
    play.ev = ev; play.sig = sig; play.hold = hold;
  }
  function playCaption(i) {
    var d = model.dates[i], e = play.ev[i], A = model.A, B = model.B, hold = play.hold[i], html;
    html = '<span class="pc-date">' + fmtDate(d) + '</span><span class="pc-nums"><i style="background:' + KO + '"></i>' + A + ' ' + money(model.a[i]) + '<i style="background:' + PEP + '"></i>' + B + ' ' + money(model.b[i]) + '<i style="background:' + VIOLET + '"></i>z ' + minus(signed(model.z[i], 2)) + '</span>';
    if (e && e.entry) {
      var tr = e.entry, isShort = tr.side === 'short';
      html += '<span class="pc-sig ' + tr.side + '">' + (isShort ? '\u25bc Short entry' : '\u25b2 Long entry') + ' \u2014 ' + (isShort ? 'sell short 1 ' + A + ', buy ' + tr.entryBeta.toFixed(3) + ' ' + B : 'buy 1 ' + A + ', sell short ' + tr.entryBeta.toFixed(3) + ' ' + B) + '<em>#' + tr.num + '</em></span>';
    } else if (e && e.exit) {
      var x = e.exit, kind = x.exitReason === 'stop' ? 'stop' : x.fake ? 'fake' : 'exit';
      var lab = kind === 'stop' ? '\u00d7 Stop-loss \u2014 close both legs' : kind === 'fake' ? '\u25c6 \u201cReverted\u201d \u2014 but the average caught up, not the gap' : x.open ? '\u25cf Open at the end of the data \u2014 marked to market' : '\u25cf Exit \u2014 reverted, close both legs';
      html += '<span class="pc-sig ' + kind + '">' + lab + '<em>' + signedMoney(x.pnl) + '</em></span>';
    } else if (hold) {
      var tc = model.trading, op = tc.cum[i - tc.startIdx] - tc.cum[hold.entryIdx - tc.startIdx];
      html += '<span class="pc-sig hold">Holding ' + hold.side + ' \u00b7 open P&amp;L <b class="' + (op >= 0 ? 'pos' : 'neg') + '">' + signedMoney(op) + '</b></span>';
    } else html += '<span class="pc-sig flat">Flat \u2014 waiting for |z| to pass \u00b1' + state.entryZ.toFixed(1) + '</span>';
    $('play-caption').innerHTML = html;
  }
  function idleCaption() {
    if (!model) return;
    $('play-caption').innerHTML = '<span class="pc-idle">Press <b>Play</b> to replay the trading period from ' + shortDate(model.dates[model.tradeStart]) + ' \u2014 the rules trading prices they never saw. It pauses at every signal.</span>';
  }
  function endCaption() {
    var s = model.trading.stats;
    $('play-caption').innerHTML = '<span class="pc-idle"><b>End of the replay.</b> ' + s.entries + ' trades \u00b7 ' + s.wins + ' winners \u00b7 ' + s.fakes + ' fake reversion' + (s.fakes === 1 ? '' : 's') + ' \u00b7 ' + s.stops + ' stop' + (s.stops === 1 ? '' : 's') + ' \u00b7 total <b class="' + (s.totalPnl >= 0 ? 'pos' : 'neg') + '">' + signedMoney(s.totalPnl) + '</b> per package, out-of-sample.</span>';
  }
  function updatePlayButton() {
    var b = $('play-btn'), ico = $('play-ico'), lab = $('play-label');
    b.classList.toggle('is-playing', play.on);
    if (play.on) { ico.textContent = '\u275a\u275a'; lab.textContent = 'Pause'; }
    else if (play.paused) { ico.textContent = '\u25b6'; lab.textContent = 'Resume'; }
    else { ico.textContent = '\u25b6'; lab.textContent = play.finished ? 'Replay the trading period' : 'Play the trading period'; }
  }
  function stopPlayback(resetCaption) {
    cancelAnimationFrame(play.raf);
    var wasActive = play.on || play.paused || play.finished;
    play.on = false; play.paused = false; play.finished = false; play.pendingEnd = false; play.holdUntil = 0; play.last = 0; play.pos = 0; play.idx = -1;
    if (wasActive) {
      if (H.strat) H.strat.clearReveal();
      if (resetCaption) idleCaption();
      updatePlayButton();
    } else if (resetCaption) { idleCaption(); updatePlayButton(); }
  }
  function pausePlayback() {
    if (!play.on) return;
    play.on = false; play.paused = true; cancelAnimationFrame(play.raf); play.holdUntil = 0; play.last = 0;
    updatePlayButton();
  }
  function finishPlayback() {
    cancelAnimationFrame(play.raf);
    play.on = false; play.paused = false; play.pendingEnd = false; play.holdUntil = 0; play.finished = true; play.idx = model.n - 1; play.pos = model.n - 1;
    if (H.strat) H.strat.setReveal(model.n - 1);
    updatePlayButton(); endCaption();
  }
  function tick(ts) {
    if (!play.on) return;
    if (!play.last) play.last = ts;
    var dt = Math.min(90, Math.max(0, ts - play.last)); play.last = ts;
    if (play.holdUntil > 0) {
      if (ts < play.holdUntil) { play.raf = requestAnimationFrame(tick); return; }
      play.holdUntil = 0;
      if (play.pendingEnd) { finishPlayback(); return; }
    }
    if (play.pendingEnd) { finishPlayback(); return; } // paused on the last day, then resumed
    // keep the fraction of a day: at 60 fps one frame is worth less than a day at 1x
    play.pos += dt * DPS[play.speed] / 1000;
    var lastIdx = model.n - 1, target = Math.min(lastIdx, Math.floor(play.pos));
    if (target > play.idx) {
      var hit = -1, k;
      for (k = play.idx + 1; k <= target; k++) if (play.sig[k]) { hit = k; break; }
      var ni = hit >= 0 ? hit : target;
      if (hit >= 0) play.pos = ni;
      play.idx = ni;
      if (H.strat) H.strat.setReveal(ni);
      playCaption(ni);
      if (hit >= 0) play.holdUntil = ts + 620;
      if (ni >= lastIdx) { play.pendingEnd = true; if (!play.holdUntil) play.holdUntil = ts + 650; }
    }
    play.raf = requestAnimationFrame(tick);
  }
  function togglePlayback() {
    if (play.on) { pausePlayback(); return; }
    if (play.paused) { play.on = true; play.paused = false; play.last = 0; play.holdUntil = 0; updatePlayButton(); play.raf = requestAnimationFrame(tick); return; }
    var n = model.n, ts = model.tradeStart;
    if (ts >= n - 1) return;
    state.view = { i0: ts, i1: n - 1 }; updateZoomButtons(); renderTimeCharts();
    if (!H.strat) return;
    buildPlayData();
    play.on = true; play.paused = false; play.finished = false; play.pendingEnd = false;
    play.pos = ts; play.idx = ts; play.last = 0; play.holdUntil = 0;
    H.strat.setReveal(ts); playCaption(ts);
    if (play.sig[ts]) play.holdUntil = performance.now() + 650;
    updatePlayButton(); play.raf = requestAnimationFrame(tick);
  }
  function skipPlayback() {
    cancelAnimationFrame(play.raf);
    play.on = false; play.paused = false; play.finished = true; play.pendingEnd = false; play.holdUntil = 0; play.idx = model.n - 1; play.pos = model.n - 1;
    if (state.view) { state.view = null; updateZoomButtons(); }
    renderTimeCharts(); endCaption(); updatePlayButton();
  }

  // ================================================================ FACTS, NAV, INIT
  function updateFacts() {
    var f = model.formation.stats, t = model.trading.stats, ds = model.dates, sA = D.series[model.A], sB = D.series[model.B], n = model.n;
    $('h-days').textContent = int(n - 1);
    $('h-retcorr').textContent = model.retCorr.toFixed(2);
    var hf = $('h-formpnl'); hf.textContent = signedMoney(f.totalPnl); hf.className = f.totalPnl >= 0 ? 'pos' : 'neg';
    var ht = $('h-tradepnl'); ht.textContent = signedMoney(t.totalPnl); ht.className = t.totalPnl >= 0 ? 'pos' : 'neg';
    $('h-formlab').textContent = 'learned in ' + ds[model.formStart].slice(0, 4) + '\u2013' + ds[model.formEnd].slice(2, 4) + ' (in-sample)';
    $('h-tradelab').textContent = 'earned ' + ds[model.tradeStart].slice(0, 4) + '\u2013' + ds[n - 1].slice(2, 4) + ' (out-of-sample)';
    $('sc-retcorr').textContent = model.retCorr.toFixed(2);
    $('sc-retlab').textContent = 'correlation of daily returns, ' + ds[model.formStart].slice(0, 4) + '\u2013' + ds[model.formEnd].slice(0, 4);
    $('sc-pricecorr').textContent = model.priceCorr.toFixed(2);
    $('sc-growa').textContent = (sA[n - 1] / sA[0]).toFixed(1) + '\u00d7'; $('sc-growb').textContent = (sB[n - 1] / sB[0]).toFixed(1) + '\u00d7';
    $('sc-growth-sub').textContent = model.A + ' ' + money(sA[0]) + ' \u2192 ' + money(sA[n - 1]) + ' \u00b7 ' + model.B + ' ' + money(sB[0]) + ' \u2192 ' + money(sB[n - 1]);
    qsa('.js-beta').forEach(function (el) { el.textContent = model.beta.toFixed(3); });
    qsa('.brand-pair').forEach(function (el) { el.textContent = model.A + ' \u00d7 ' + model.B; });
    $('foot-asof').textContent = ds[n - 1];
  }
  function initNav() {
    var links = qsa('.nav a'), secs = links.map(function (a) { return doc.getElementById(a.getAttribute('href').slice(1)); });
    var bar = $('readbar'), ticking = false;
    function onScroll() {
      ticking = false;
      var y = window.scrollY || window.pageYOffset, docH = doc.documentElement.scrollHeight - window.innerHeight;
      bar.style.width = clamp(docH > 0 ? y / docH * 100 : 0, 0, 100) + '%';
      var mid = y + window.innerHeight * 0.33, active = -1, i;
      for (i = 0; i < secs.length; i++) if (secs[i] && secs[i].offsetTop <= mid) active = i;
      if (y + window.innerHeight >= doc.documentElement.scrollHeight - 6) active = secs.length - 1;
      links.forEach(function (a, k) { a.classList.toggle('is-active', k === active); });
    }
    window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
    window.addEventListener('resize', onScroll);
    onScroll();
  }
  function initDialog() {
    var dlg = $('trade-dialog');
    function close() { if (dlg.close) { try { dlg.close(); } catch (e) { dlg.removeAttribute('open'); } } else dlg.removeAttribute('open'); }
    $('td-close').addEventListener('click', close);
    $('td-prev').addEventListener('click', function () { stepTrade(-1); });
    $('td-next').addEventListener('click', function () { stepTrade(1); });
    dlg.addEventListener('click', function (ev) { if (ev.target === dlg) close(); });
    dlg.addEventListener('keydown', function (ev) { if (ev.key === 'ArrowLeft') { ev.preventDefault(); stepTrade(-1); } else if (ev.key === 'ArrowRight') { ev.preventDefault(); stepTrade(1); } });
  }
  function formYears() { return model.dates[model.formStart].slice(0, 4) + '\u2013' + model.dates[model.formEnd].slice(0, 4); }
  // Story headlines describe KO/PEP at the default settings; anything else gets a neutral title.
  var storyTitles = null;
  function updateHeadings() {
    var A = model.A, B = model.B, b = model.beta.toFixed(3), frozen = state.betaMode === 'frozen', story = isDefault();
    var alt = {
      'pair-title': A + ' and ' + B + ', both starting at 100.',
      'fit-title': 'A straight line explains ' + Math.round(model.r2 * 100) + '% of the variation in ' + A + '\u2019s price in ' + formYears() + '.',
      'fit-sub': 'Each dot is one trading day: ' + B + ' price on the horizontal axis, ' + A + ' price on the vertical. The line is the OLS fit.',
      'spread-title': 'The ' + A + ' / ' + B + ' spread and its z-score.',
      'spread-sub': 'Top: the spread (' + A + ' \u2212 ' + (frozen ? b : 'rolling \u03b2') + ' \u00d7 ' + B + ') with its ' + state.window + '-day average and \u00b12\u03c3 band. Bottom: the z-score the strategy reads. Same time axis for both.',
      'fitted-title': A + ' against its fitted value.',
      'fitted-sub': 'Actual ' + A + ' price against the value the ' + formYears() + ' relationship implies: fitted ' + A + ' = ' + model.alpha.toFixed(2) + ' + ' + b + ' \u00d7 ' + B + '.',
      'sum-pkg': 'One package = 1 ' + A + ' share vs ' + (frozen ? b : 'a daily re-estimated number of') + ' ' + B + ' shares.'
    };
    if (!storyTitles) { storyTitles = {}; Object.keys(alt).forEach(function (id) { storyTitles[id] = $(id).textContent; }); }
    // the rebased-price headline depends on the pair only
    Object.keys(alt).forEach(function (id) { $(id).textContent = story || (id === 'pair-title' && state.pair === DEFAULTS.pair) ? storyTitles[id] : alt[id]; });
  }
  function reconcile() {
    model.formation.trades.forEach(function (t, i) { t._gid = i; t.period = 'formation'; t.num = i + 1; });
    var off = model.formation.trades.length;
    model.trading.trades.forEach(function (t, i) { t._gid = off + i; t.period = 'trading'; t.num = i + 1; });
    allTrades = model.formation.trades.concat(model.trading.trades);
  }
  function renderAll(force) {
    renderPairChart(force);
    var sqk = state.pair + '|' + state.formationEnd + '|' + $('scatter-host').clientWidth + '|' + $('resid-toggle').checked;
    if (force || keys.scatter !== sqk) { keys.scatter = sqk; renderScatter(); }
    updateZoomButtons();
    renderZExplainer(); renderLeash(); renderTimeCharts(); renderFake(); renderSummary(); renderLessons();
    renderLog(); renderToday(); renderPlayground(); ticketUpdate(); updateFacts(); updateHeadings();
    if (!play.on && !play.paused && !play.finished) idleCaption();
  }
  function rebuild() {
    stopPlayback(true);
    model = E.buildModel(state);
    reconcile();
    coint = E.formationCoint(state.pair, state.formationEnd);
    renderAll(false);
  }
  function renderDogs() {
    var S = C.S, NS = C.NS;
    function dog(x, y, flip, color, s) {
      var g = S('g', { transform: 'translate(' + x + ',' + y + ') scale(' + (flip ? -s : s) + ',' + s + ')' });
      g.appendChild(S('path', { d: 'M-21,-27 Q-35,-33 -32,-45', fill: 'none', stroke: color, 'stroke-width': 4.2, 'stroke-linecap': 'round' }));
      g.appendChild(S('rect', { x: -24, y: -32, width: 46, height: 19, rx: 9.5, fill: color }));
      [[-17, 0], [-7, 0], [8, 0], [16, 0]].forEach(function (l) { g.appendChild(S('rect', { x: l[0], y: -15, width: 5, height: 15, rx: 2.5, fill: color })); });
      g.appendChild(S('path', { d: 'M12,-46 L8,-31 L20,-37 Z', fill: color }));
      g.appendChild(S('circle', { cx: 20, cy: -39, r: 10, fill: color }));
      g.appendChild(S('rect', { x: 24, y: -39, width: 14, height: 8, rx: 4, fill: color }));
      g.appendChild(S('circle', { cx: 31.5, cy: -36.5, r: 1.6, fill: '#fff' }));
      g.appendChild(S('circle', { cx: 21, cy: -42, r: 1.6, fill: '#fff' }));
      g.appendChild(S('circle', { cx: 10, cy: -46, r: 2.6, fill: '#DDA62B' }));
      return g;
    }
    var gy = 93, s = 0.92;
    // --- on a leash
    var a = S('svg', { xmlns: NS, viewBox: '0 0 320 116', role: 'img', 'aria-label': 'Two dogs on one leash: they wander but stay close together.' });
    a.appendChild(S('line', { x1: 12, x2: 308, y1: gy + 1, y2: gy + 1, stroke: '#DDD5C6', 'stroke-width': 1.5 }));
    a.appendChild(S('ellipse', { cx: 160, cy: gy, rx: 74, ry: 7, fill: '#E2A72E', 'fill-opacity': 0.16 }));
    a.appendChild(S('text', { x: 160, y: 25, 'text-anchor': 'middle', 'font-size': 10.5, 'font-weight': 700, fill: '#6B4E00' }, 'the gap stays on a short leash'));
    a.appendChild(S('path', { d: 'M84,52 Q160,76 236,52', fill: 'none', stroke: '#2B3440', 'stroke-width': 2.6, 'stroke-linecap': 'round' }));
    a.appendChild(dog(86, gy, false, KO, s));
    a.appendChild(dog(234, gy, true, PEP, s));
    // --- off a leash
    var b = S('svg', { xmlns: NS, viewBox: '0 0 320 116', role: 'img', 'aria-label': 'Two dogs walking near each other without a leash: the gap between them grows over time.' });
    b.appendChild(S('line', { x1: 12, x2: 308, y1: gy + 1, y2: gy + 1, stroke: '#DDD5C6', 'stroke-width': 1.5 }));
    b.appendChild(S('path', { d: 'M100,50 Q160,40 226,54', fill: 'none', stroke: '#B9B2A6', 'stroke-width': 2, 'stroke-dasharray': '3 6', 'stroke-linecap': 'round' }));
    b.appendChild(S('text', { x: 160, y: 25, 'text-anchor': 'middle', 'font-size': 10.5, 'font-weight': 700, fill: '#5F6572' }, 'no leash \u2014 the gap can drift for years'));
    b.appendChild(dog(86, gy, false, KO, s));
    b.appendChild(dog(252, gy, false, PEP, s));
    b.appendChild(S('path', { d: 'M104,74 L236,74', stroke: '#8B8F99', 'stroke-width': 1.4, 'stroke-dasharray': '2 4' }));
    b.appendChild(S('path', { d: 'M108,70 L102,74 L108,78 M232,70 L238,74 L232,78', fill: 'none', stroke: '#8B8F99', 'stroke-width': 1.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
    $('dog-leash').appendChild(a); $('dog-free').appendChild(b);
  }
  function init() {
    initHero(); renderDogs(); renderGlossary(); initTerms(); initNav(); initDialog(); initTicket(); renderCompare();
    $('zs-slider').addEventListener('input', updateZWidget);
    $('resid-toggle').addEventListener('change', function () {
      renderScatter(); keys.scatter = state.pair + '|' + state.formationEnd + '|' + $('scatter-host').clientWidth + '|' + $('resid-toggle').checked;
    });
    qsa('.sort-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        var k = b.getAttribute('data-sort');
        if (sort.key === k) sort.dir = -sort.dir; else { sort.key = k; sort.dir = (k === 'pnl' || k === 'entryZ' || k === 'daysHeld') ? -1 : 1; }
        renderLog();
      });
    });
    qsa('#log-filter .seg-btn').forEach(function (b) { b.addEventListener('click', function () { logFilter = b.getAttribute('data-filter'); renderLog(); }); });
    var lb = $('trade-log-body');
    lb.addEventListener('click', function (ev) { var r = ev.target.closest('.log-row'); if (r) openTrade(+r.getAttribute('data-gid')); });
    lb.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { var r = ev.target.closest('.log-row'); if (r) { ev.preventDefault(); openTrade(+r.getAttribute('data-gid')); } } });
    $('fake-chips').addEventListener('click', function (ev) { var b = ev.target.closest('.chip'); if (!b) return; fakeGid = +b.getAttribute('data-gid'); renderFake(); });
    qsa('.js-reset-zoom').forEach(function (b) { b.addEventListener('click', clearView); });
    $('play-btn').addEventListener('click', togglePlayback);
    $('play-skip').addEventListener('click', skipPlayback);
    qsa('.speed-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        play.speed = +b.getAttribute('data-speed');
        qsa('.speed-btn').forEach(function (x) { var on = x === b; x.classList.toggle('is-on', on); x.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      });
    });
    $('pg-pair').addEventListener('change', function () { state.pair = this.value; tt = { dir: 'short', p1: 60, p2: 150 }; rebuild(); });
    $('pg-entry').addEventListener('input', function () { state.entryZ = +this.value; rebuild(); });
    $('pg-exit').addEventListener('input', function () { state.exitZ = +this.value; rebuild(); });
    $('pg-stop').addEventListener('input', function () { state.stopZ = +this.value; rebuild(); });
    $('pg-stop-on').addEventListener('change', function () { state.stopOn = this.checked; rebuild(); });
    $('pg-window').addEventListener('input', function () { state.window = +this.value; rebuild(); });
    $('pg-formend').addEventListener('input', function () { state.formationEnd = formEndDates[+this.value]; rebuild(); });
    qsa('#pg-beta .seg-btn').forEach(function (b) { b.addEventListener('click', function () { state.betaMode = b.getAttribute('data-beta'); rebuild(); }); });
    $('pg-reset').addEventListener('click', function () {
      var s = E.defaultState(); Object.keys(s).forEach(function (k) { state[k] = s[k]; });
      state.view = null; fakeGid = null; sort = { key: 'id', dir: 1 }; logFilter = 'all';
      rebuild();
    });
    var lastW = window.innerWidth, rt = 0;
    window.addEventListener('resize', function () {
      if (Math.abs(window.innerWidth - lastW) < 2) return;
      clearTimeout(rt); rt = setTimeout(function () { lastW = window.innerWidth; rebuild(); }, 180);
    });
    rebuild();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
