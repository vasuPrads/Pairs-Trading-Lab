/* charts-extra.js — scatter plot and z-score histogram (hand-built SVG). */
(function (root) {
  'use strict';
  var C = root.PairsCharts, NS = C.NS, S = C.S;
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };

  // ---------------------------------------------------------------- scatter
  function renderScatter(host, cfg) {
    var pts = cfg.points, W = Math.max(300, Math.round(host.clientWidth || 640)), compact = W < 560;
    var H = compact ? 340 : 400;
    var m = { l: compact ? 44 : 54, r: 14, t: 14, b: compact ? 38 : 44 };
    var pw = W - m.l - m.r, ph = H - m.t - m.b;
    var i, xs = pts.map(function (p) { return p.x; }), ys = pts.map(function (p) { return p.y; });
    var xmin = Math.min.apply(null, xs), xmax = Math.max.apply(null, xs), ymin = Math.min.apply(null, ys), ymax = Math.max.apply(null, ys);
    var xd = C.niceDomain(xmin - (xmax - xmin) * 0.04, xmax + (xmax - xmin) * 0.04, compact ? 4 : 5);
    var yd = C.niceDomain(ymin - (ymax - ymin) * 0.04, ymax + (ymax - ymin) * 0.04, compact ? 4 : 5);
    var X = function (v) { return m.l + ((v - xd.lo) / (xd.hi - xd.lo)) * pw; };
    var Y = function (v) { return m.t + ph - ((v - yd.lo) / (yd.hi - yd.lo)) * ph; };
    var svg = S('svg', { xmlns: NS, width: W, height: H, viewBox: '0 0 ' + W + ' ' + H, 'class': 'chart-svg', role: 'img', 'aria-label': 'Scatter plot of ' + cfg.ay + ' price against ' + cfg.ax + ' price during the formation period, with the fitted regression line.' });
    host.innerHTML = ''; host.appendChild(svg);
    // grid + axes
    xd.ticks.forEach(function (t) {
      svg.appendChild(S('line', { x1: X(t), x2: X(t), y1: m.t, y2: m.t + ph, stroke: '#E9E3D7', 'stroke-width': 1 }));
      svg.appendChild(S('text', { x: X(t), y: m.t + ph + 17, 'text-anchor': 'middle', 'font-size': compact ? 10 : 11, fill: '#666B77' }, (cfg.xFmt || function (v) { return '$' + v.toFixed(0); })(t)));
    });
    yd.ticks.forEach(function (t) {
      svg.appendChild(S('line', { x1: m.l, x2: m.l + pw, y1: Y(t), y2: Y(t), stroke: '#E9E3D7', 'stroke-width': 1 }));
      svg.appendChild(S('text', { x: m.l - 7, y: Y(t) + 3.5, 'text-anchor': 'end', 'font-size': compact ? 10 : 11, fill: '#666B77' }, (cfg.yFmt || function (v) { return '$' + v.toFixed(0); })(t)));
    });
    svg.appendChild(S('text', { x: m.l + pw / 2, y: H - 6, 'text-anchor': 'middle', 'font-size': compact ? 10.5 : 11.5, 'font-weight': 600, fill: cfg.axColor }, cfg.ax + ' price ($ per share)'));
    svg.appendChild(S('text', { x: compact ? 12 : 14, y: m.t + ph / 2, 'text-anchor': 'middle', 'font-size': compact ? 10.5 : 11.5, 'font-weight': 600, fill: cfg.ayColor, transform: 'rotate(-90 ' + (compact ? 12 : 14) + ' ' + (m.t + ph / 2) + ')' }, cfg.ay + ' price ($)'));
    // points
    var pxs = new Float32Array(pts.length), pys = new Float32Array(pts.length);
    for (i = 0; i < pts.length; i++) { pxs[i] = X(pts[i].x); pys[i] = Y(pts[i].y); }
    var gPts = S('g');
    for (i = 0; i < pts.length; i++) gPts.appendChild(S('circle', { cx: pxs[i].toFixed(1), cy: pys[i].toFixed(1), r: compact ? 1.8 : 2.2, fill: '#3A4658', 'fill-opacity': 0.36 }));
    svg.appendChild(gPts);
    // residuals (optional)
    var gRes = S('g', { opacity: cfg.showResiduals ? 1 : 0 });
    for (i = 0; i < pts.length; i++) gRes.appendChild(S('line', { x1: pxs[i].toFixed(1), y1: pys[i].toFixed(1), x2: pxs[i].toFixed(1), y2: Y(pts[i].fit).toFixed(1), stroke: '#D08700', 'stroke-width': 1, 'stroke-opacity': 0.5 }));
    svg.appendChild(gRes);
    // regression line
    var lx1 = xd.lo, lx2 = xd.hi;
    svg.appendChild(S('line', { x1: X(lx1), y1: Y(cfg.alpha + cfg.beta * lx1), x2: X(lx2), y2: Y(cfg.alpha + cfg.beta * lx2), stroke: cfg.ayColor, 'stroke-width': 2.6, 'stroke-linecap': 'round' }));
    // equation panel
    var eq1 = cfg.ay + ' = ' + cfg.alpha.toFixed(2) + ' + ' + cfg.beta.toFixed(3) + ' × ' + cfg.ax;
    var eq2 = 'R² = ' + cfg.r2.toFixed(2) + '  ·  ' + pts.length.toLocaleString('en-US') + ' trading days';
    var boxW = compact ? 196 : 228;
    svg.appendChild(S('rect', { x: m.l + 8, y: m.t + 8, width: boxW, height: 46, rx: 8, fill: '#FFFFFF', 'fill-opacity': 0.88, stroke: '#E4DED2' }));
    svg.appendChild(S('text', { x: m.l + 18, y: m.t + 26, 'font-size': compact ? 11.5 : 12.5, 'font-weight': 700, fill: '#1A1C1F' }, eq1));
    svg.appendChild(S('text', { x: m.l + 18, y: m.t + 43, 'font-size': compact ? 10.5 : 11.5, fill: '#636874' }, eq2));
    // hover
    var ring = S('circle', { r: 7, fill: 'none', stroke: '#1A1C1F', 'stroke-width': 2, opacity: 0, 'pointer-events': 'none' });
    svg.appendChild(ring);
    var tip = host.querySelector(':scope > .chart-tip');
    if (!tip) { tip = document.createElement('div'); tip.className = 'chart-tip'; host.appendChild(tip); }
    function find(px, py) {
      var best = -1, bd = 26 * 26;
      for (var k = 0; k < pts.length; k++) { var dx = pxs[k] - px, dy = pys[k] - py, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = k; } }
      return best;
    }
    function onMove(ev) {
      if (ev.pointerType === 'touch' && ev.type === 'pointermove') return;
      var r = svg.getBoundingClientRect(), px = (ev.clientX - r.left) * (W / r.width), py = (ev.clientY - r.top) * (H / r.height);
      var k = find(px, py);
      if (k < 0) { ring.setAttribute('opacity', 0); tip.classList.remove('on'); return; }
      var p = pts[k];
      ring.setAttribute('cx', pxs[k]); ring.setAttribute('cy', pys[k]); ring.setAttribute('opacity', 1);
      tip.innerHTML = '<div class="tt-date">' + C.esc(C.fmtDate(p.date)) + '</div><div class="tt-group">' +
        '<div class="tt-row"><i style="background:' + cfg.axColor + '"></i><span>' + cfg.ax + ' price</span><b>' + C.money(p.x) + '</b></div>' +
        '<div class="tt-row"><i style="background:' + cfg.ayColor + '"></i><span>' + cfg.ay + ' price</span><b>' + C.money(p.y) + '</b></div>' +
        '<div class="tt-row"><i style="background:#B9B2A6"></i><span>Fitted ' + cfg.ay + '</span><b>' + C.money(p.fit) + '</b></div>' +
        '<div class="tt-row"><i style="background:#D08700"></i><span>Gap (residual)</span><b>' + C.signedMoney(p.resid) + '</b></div></div>';
      tip.classList.add('on');
      var tw = tip.offsetWidth, th = tip.offsetHeight, left = pxs[k] + 14, top = pys[k] - th - 10;
      if (left + tw > W - 4) left = pxs[k] - tw - 14; if (top < 4) top = pys[k] + 16;
      tip.style.left = clamp(left, 4, W - tw - 4) + 'px'; tip.style.top = clamp(top, 4, H - th - 4) + 'px';
    }
    svg.addEventListener('pointermove', onMove); svg.addEventListener('pointerdown', onMove);
    svg.addEventListener('pointerleave', function () { ring.setAttribute('opacity', 0); tip.classList.remove('on'); });
    return { svg: svg, setResiduals: function (on) { gRes.setAttribute('opacity', on ? 1 : 0); } };
  }

  // -------------------------------------------------------------- histogram
  function renderHistogram(host, cfg) {
    var W = Math.max(280, Math.round(host.clientWidth || 520)), compact = W < 480;
    var H = compact ? 250 : 272;
    var m = { l: 38, r: 14, t: 34, b: compact ? 44 : 46 };
    var pw = W - m.l - m.r, ph = H - m.t - m.b;
    var zs = cfg.zs, N = zs.length, dom = cfg.domain || [-5, 5], nb = 25, bw = (dom[1] - dom[0]) / nb;
    var bins = new Array(nb).fill(0), k, i;
    for (k = 0; k < N; k++) { var zi = zs[k]; if (!isFinite(zi)) continue; var b = Math.floor((zi - dom[0]) / bw); b = clamp(b, 0, nb - 1); bins[b]++; }
    var peak = N * bw * 0.3989422804014327 * 1.0; // normal density at 0 times N times bin width
    var ymaxData = Math.max.apply(null, bins.concat([peak]));
    var yd = C.niceDomain(0, ymaxData * 1.16, 4);
    var X = function (z) { return m.l + ((z - dom[0]) / (dom[1] - dom[0])) * pw; };
    var Y = function (v) { return m.t + ph - ((v - yd.lo) / (yd.hi - yd.lo)) * ph; };
    var svg = S('svg', { xmlns: NS, width: W, height: H, viewBox: '0 0 ' + W + ' ' + H, 'class': 'chart-svg', role: 'img', 'aria-label': 'Histogram of the spread z-scores over the last 250 trading days with a bell curve and lines at 0, plus and minus 1 and 2 standard deviations.' });
    host.innerHTML = ''; host.appendChild(svg);
    // shaded "stretched" zones
    svg.appendChild(S('rect', { x: X(2), y: m.t, width: X(dom[1]) - X(2), height: ph, fill: '#F6D58A', 'fill-opacity': 0.20 }));
    svg.appendChild(S('rect', { x: X(dom[0]), y: m.t, width: X(-2) - X(dom[0]), height: ph, fill: '#F6D58A', 'fill-opacity': 0.20 }));
    // grid
    yd.ticks.forEach(function (t) {
      svg.appendChild(S('line', { x1: m.l, x2: m.l + pw, y1: Y(t), y2: Y(t), stroke: '#E9E3D7' }));
      svg.appendChild(S('text', { x: m.l - 6, y: Y(t) + 3.4, 'text-anchor': 'end', 'font-size': 10, fill: '#666B77' }, String(t)));
    });
    svg.appendChild(S('text', { x: compact ? 10 : 11, y: m.t + ph / 2, 'text-anchor': 'middle', 'font-size': 10, 'font-weight': 600, fill: '#7A7F8B', transform: 'rotate(-90 ' + (compact ? 10 : 11) + ' ' + (m.t + ph / 2) + ')' }, 'days'));
    // bars
    for (i = 0; i < nb; i++) {
      if (!bins[i]) continue;
      var b0 = dom[0] + i * bw, b1 = b0 + bw, mid = Math.abs((b0 + b1) / 2);
      var fill = mid < 1.0 ? '#B8C3D3' : mid < 2.0 ? '#93A5BF' : mid < 3.0 ? '#E9B65A' : '#DC9640';
      var x = X(b0) + 0.8, w = X(b1) - X(b0) - 1.6, y = Y(bins[i]);
      svg.appendChild(S('rect', { x: x, y: y, width: Math.max(1, w), height: Y(0) - y, rx: Math.min(3, w / 2), fill: fill }));
    }
    // hover tooltip: which bin is under the pointer, and how many days sit in it
    var hTip = document.createElement('div'); hTip.className = 'chart-tip'; hTip.setAttribute('role', 'status'); host.appendChild(hTip);
    svg.addEventListener('pointermove', function (ev) {
      var r = svg.getBoundingClientRect(), px = (ev.clientX - r.left) * (W / r.width), py = (ev.clientY - r.top) * (H / r.height);
      if (px < m.l || px > m.l + pw || py < m.t || py > m.t + ph) { hTip.classList.remove('on'); return; }
      var zi = dom[0] + ((px - m.l) / pw) * (dom[1] - dom[0]);
      var bi = clamp(Math.floor((zi - dom[0]) / bw), 0, nb - 1), b0 = dom[0] + bi * bw, b1 = b0 + bw, bmid = Math.abs((b0 + b1) / 2);
      var col = bmid < 1.0 ? '#B8C3D3' : bmid < 2.0 ? '#93A5BF' : bmid < 3.0 ? '#E9B65A' : '#DC9640';
      hTip.innerHTML = '<div class="tt-date">z between ' + C.signed(b0, 1) + ' and ' + C.signed(b1, 1) + '</div><div class="tt-row"><i style="background:' + col + '"></i><span>Days in this bin</span><b>' + bins[bi] + '</b></div>' + (bmid >= 2 ? '<div class="tt-note">A stretch of \u00b12\u03c3 or more \u2014 where the default rules open trades.</div>' : '');
      hTip.classList.add('on');
      var hr = host.getBoundingClientRect(), tw = hTip.offsetWidth, th = hTip.offsetHeight;
      var lx = ev.clientX - hr.left + 14; if (lx + tw > host.clientWidth - 4) lx = ev.clientX - hr.left - tw - 14;
      hTip.style.left = clamp(lx, 4, Math.max(4, host.clientWidth - tw - 4)) + 'px';
      hTip.style.top = clamp(ev.clientY - hr.top - th - 12, 4, Math.max(4, host.clientHeight - th - 4)) + 'px';
    });
    svg.addEventListener('pointerleave', function () { hTip.classList.remove('on'); });
    // bell curve
    var d = '';
    for (i = 0; i <= 120; i++) { var z = dom[0] + (i / 120) * (dom[1] - dom[0]); var v = N * bw * Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI); d += (i ? 'L' : 'M') + X(z).toFixed(1) + ' ' + Y(v).toFixed(1); }
    svg.appendChild(S('path', { d: d, fill: 'none', stroke: '#1A1C1F', 'stroke-width': 2, 'stroke-linejoin': 'round' }));
    // vertical lines
    [-2, -1, 0, 1, 2].forEach(function (zz) {
      var strong = Math.abs(zz) === 2, zero = zz === 0;
      svg.appendChild(S('line', { x1: X(zz), x2: X(zz), y1: m.t - 4, y2: m.t + ph, stroke: strong ? '#C98A12' : zero ? '#1A1C1F' : '#A9A292', 'stroke-width': strong ? 1.8 : zero ? 1.6 : 1, 'stroke-dasharray': strong ? '5 4' : zero ? null : '2 4' }));
      var lab = zz === 0 ? '0' : (zz > 0 ? '+' : '\u2212') + Math.abs(zz) + '\u03c3';
      svg.appendChild(S('text', { x: X(zz), y: m.t + ph + (compact ? 15 : 16), 'text-anchor': 'middle', 'font-size': compact ? 10 : 11, 'font-weight': strong || zero ? 700 : 500, fill: strong ? '#946400' : zero ? '#1A1C1F' : '#777160' }, lab));
    });
    // x ticks (at 0, ±1, ±2 labels already); outer
    svg.appendChild(S('text', { x: m.l + pw / 2, y: H - 6, 'text-anchor': 'middle', 'font-size': compact ? 10 : 11, fill: '#636874' }, 'z-score (how many "usual moves" from the average)'));
    // marker (moved by setZ)
    var g = S('g', { 'pointer-events': 'none' });
    var pin = S('line', { x1: 0, x2: 0, y1: m.t - 6, y2: m.t + ph, stroke: '#5B3FD1', 'stroke-width': 2.4 });
    var chip = S('rect', { x: 0, y: 4, width: 10, height: 21, rx: 6, fill: '#5B3FD1' });
    var chipTxt = S('text', { x: 0, y: 19, 'font-size': compact ? 10.5 : 11.5, 'font-weight': 700, fill: '#fff', 'text-anchor': 'middle' });
    var knob = S('path', { d: '', fill: '#5B3FD1', stroke: '#fff', 'stroke-width': 1.6 });
    g.appendChild(pin); g.appendChild(knob); g.appendChild(chip); g.appendChild(chipTxt);
    svg.appendChild(g);
    function setZ(z) {
      z = clamp(z, dom[0], dom[1]);
      var px = X(z);
      pin.setAttribute('x1', px); pin.setAttribute('x2', px);
      knob.setAttribute('d', 'M' + px + ',' + (m.t + ph) + ' l-7,-11 l7,-7 l7,7 Z');
      var label = 'you: z = ' + C.signed(z, 2);
      var tw = label.length * 6.3 + 18;
      var cx = clamp(px, m.l + tw / 2, m.l + pw - tw / 2);
      chip.setAttribute('x', cx - tw / 2); chip.setAttribute('width', tw);
      chipTxt.setAttribute('x', cx); chipTxt.textContent = label;
    }
    setZ(cfg.z || 0);
    return { svg: svg, setZ: setZ };
  }

  // ---------------------------------------------------------------- decay
  function renderDecay(host, cfg) {
    var W = Math.max(240, Math.round(host.clientWidth || 420)), compact = W < 400;
    var H = compact ? 168 : 184;
    var m = { l: 44, r: 14, t: 12, b: compact ? 30 : 32 }, pw = W - m.l - m.r, ph = H - m.t - m.b;
    var hl = cfg.halfLife, valid = isFinite(hl) && hl > 0;
    var rawMax = valid ? Math.max(hl * 2.75, 40) : 120;
    var stepX = rawMax <= 60 ? 10 : rawMax <= 120 ? 20 : rawMax <= 300 ? 50 : rawMax <= 600 ? 100 : 250;
    var xHi = Math.ceil(rawMax / stepX) * stepX, yHi = 1.08;
    var X = function (d) { return m.l + (d / xHi) * pw; }, Y = function (v) { return m.t + ph - (v / yHi) * ph; };
    var svg = S('svg', { xmlns: NS, width: W, height: H, viewBox: '0 0 ' + W + ' ' + H, 'class': 'chart-svg', role: 'img', 'aria-label': valid ? 'Chart: a stretch of the spread loses half its size every ' + Math.round(hl) + ' trading days.' : 'Chart: the stretch does not decay (no mean reversion).' });
    host.innerHTML = ''; host.appendChild(svg);
    var t, d, v;
    [0, 0.25, 0.5, 0.75, 1].forEach(function (tv) {
      svg.appendChild(S('line', { x1: m.l, x2: m.l + pw, y1: Y(tv), y2: Y(tv), stroke: '#E9E3D7' }));
      svg.appendChild(S('text', { x: m.l - 6, y: Y(tv) + 3.4, 'text-anchor': 'end', 'font-size': 10, fill: '#666B77' }, (tv * 100) + '%'));
    });
    svg.appendChild(S('text', { x: compact ? 10 : 11, y: m.t + ph / 2, 'text-anchor': 'middle', 'font-size': 10, 'font-weight': 600, fill: '#7A7F8B', transform: 'rotate(-90 ' + (compact ? 10 : 11) + ' ' + (m.t + ph / 2) + ')' }, 'stretch left'));
    for (t = 0; t <= xHi + 1e-6; t += stepX) {
      svg.appendChild(S('text', { x: X(t), y: m.t + ph + 15, 'text-anchor': 'middle', 'font-size': compact ? 9.5 : 10.5, fill: '#636874' }, String(Math.round(t))));
    }
    svg.appendChild(S('text', { x: m.l + pw / 2, y: H - 3, 'text-anchor': 'middle', 'font-size': compact ? 9.5 : 10.5, fill: '#636874' }, 'trading days after the stretch'));
    // area + curve
    var dd = 'M' + X(0) + ' ' + Y(1), ddL = 'M' + X(0) + ' ' + Y(0);
    for (t = 0; t <= xHi; t += xHi / 140) {
      v = valid ? Math.pow(0.5, t / hl) : 1;
      dd += 'L' + X(t).toFixed(1) + ' ' + Y(v).toFixed(1); ddL += 'L' + X(t).toFixed(1) + ' ' + Y(v).toFixed(1);
    }
    ddL += 'L' + X(xHi) + ' ' + Y(0) + 'Z';
    svg.appendChild(S('path', { d: ddL, fill: '#C98200', 'fill-opacity': valid ? 0.13 : 0.07 }));
    svg.appendChild(S('path', { d: dd, fill: 'none', stroke: valid ? '#2B3440' : '#B0453E', 'stroke-width': 2.4, 'stroke-linejoin': 'round' }));
    // guides
    if (valid) {
      svg.appendChild(S('line', { x1: X(0), x2: X(hl), y1: Y(0.5), y2: Y(0.5), stroke: '#C98200', 'stroke-width': 1.3, 'stroke-dasharray': '4 3' }));
      svg.appendChild(S('line', { x1: X(hl), x2: X(hl), y1: Y(0.5), y2: Y(0), stroke: '#C98200', 'stroke-width': 1.3, 'stroke-dasharray': '4 3' }));
      svg.appendChild(S('circle', { cx: X(hl), cy: Y(0.5), r: 5, fill: '#C98200', stroke: '#fff', 'stroke-width': 1.8 }));
      var lab = compact ? 'half gone in ' + Math.round(hl) + 'd' : 'half gone after ' + Math.round(hl) + ' trading days';
      var above = X(hl) + 8 + lab.length * 5.6 > m.l + pw;
      svg.appendChild(S('text', { x: X(hl) + (above ? -9 : 9), y: Y(0.5) + (above ? -8 : 4), 'text-anchor': above ? 'end' : 'start', 'font-size': compact ? 9.5 : 10.5, 'font-weight': 700, fill: '#8A5A00' }, lab));
      if (hl * 2 <= xHi) { svg.appendChild(S('circle', { cx: X(hl * 2), cy: Y(0.25), r: 4, fill: '#fff', stroke: '#2B3440', 'stroke-width': 1.6 })); svg.appendChild(S('text', { x: X(hl * 2) + 8, y: Y(0.25) + 4, 'font-size': compact ? 9.5 : 10.5, fill: '#4B505B', 'font-weight': 600 }, compact ? '75% gone' : '75% gone at ' + Math.round(hl * 2) + 'd')); }
    } else {
      svg.appendChild(S('text', { x: m.l + 10, y: m.t + 18, 'font-size': 10.5, 'font-weight': 700, fill: '#A0241C' }, 'θ ≥ 0 — no pull back toward the average'));
    }
    // hover
    var tip = host.querySelector(':scope > .chart-tip');
    if (!tip) { tip = document.createElement('div'); tip.className = 'chart-tip'; host.appendChild(tip); }
    var hov = S('line', { y1: m.t, y2: m.t + ph, stroke: '#8B8577', 'stroke-width': 1, 'stroke-dasharray': '3 3', opacity: 0, 'pointer-events': 'none' });
    var hovDot = S('circle', { r: 4, fill: '#2B3440', stroke: '#fff', 'stroke-width': 1.5, opacity: 0, 'pointer-events': 'none' });
    svg.appendChild(hov); svg.appendChild(hovDot);
    svg.addEventListener('pointermove', function (ev) {
      if (ev.pointerType === 'touch') return;
      var r = svg.getBoundingClientRect(), px = (ev.clientX - r.left) * (W / r.width);
      if (px < m.l || px > m.l + pw) { hov.setAttribute('opacity', 0); hovDot.setAttribute('opacity', 0); tip.classList.remove('on'); return; }
      var day = (px - m.l) / pw * xHi, val = valid ? Math.pow(0.5, day / hl) : 1;
      hov.setAttribute('x1', X(day)); hov.setAttribute('x2', X(day)); hov.setAttribute('opacity', 0.8);
      hovDot.setAttribute('cx', X(day)); hovDot.setAttribute('cy', Y(val)); hovDot.setAttribute('opacity', 1);
      tip.innerHTML = '<div class="tt-date">' + Math.round(day) + ' trading days later</div><div class="tt-row"><i style="background:#2B3440"></i><span>Stretch remaining</span><b>' + Math.round(val * 100) + '%</b></div><div class="tt-note">' + (valid && day > 0 ? 'Half-life: ' + Math.round(hl) + ' days' : (valid ? 'A fresh stretch: 100% remains.' : 'No decay.')) + '</div>';
      tip.classList.add('on'); var tw = tip.offsetWidth, th = tip.offsetHeight;
      var left = X(day) + 14 > W - tw - 6 ? X(day) - tw - 14 : X(day) + 14;
      tip.style.left = Math.max(4, left) + 'px'; tip.style.top = Math.max(4, Math.min(Y(val) - th - 8, H - th - 4)) + 'px';
    });
    svg.addEventListener('pointerleave', function () { hov.setAttribute('opacity', 0); hovDot.setAttribute('opacity', 0); tip.classList.remove('on'); });
    return { svg: svg };
  }

  // ---------------------------------------------------------------- gauge
  function renderGauge(host, cfg) {
    var W = Math.max(260, Math.round(host.clientWidth || 640)), compact = W < 520;
    var NS = C.NS, S = C.S, H = 96;
    var L = 16, R = 16, pw = W - L - R, ty = 32, th = 20, zMin = -5, zMax = 5;
    var X = function (z) { return L + ((clamp(z, zMin, zMax) - zMin) / (zMax - zMin)) * pw; };
    var e = cfg.entryZ, x = cfg.exitZ, s = cfg.stopZ, stopOn = cfg.stopOn;
    var svg = S('svg', { xmlns: NS, width: W, height: H, viewBox: '0 0 ' + W + ' ' + H, 'class': 'gauge-svg', role: 'img', 'aria-label': 'Gauge of today’s z-score: ' + C.signed(cfg.z, 2) + '. Zones: long below ' + C.minus(e.toFixed(1)) + ', short above ' + e.toFixed(1) + (stopOn ? ', stop beyond plus or minus ' + s.toFixed(1) : '') + '.' });
    host.innerHTML = ''; host.appendChild(svg);
    var defs = S('defs'), cp = S('clipPath', { id: 'gclip' }); cp.appendChild(S('rect', { x: L, y: ty, width: pw, height: th, rx: th / 2 })); defs.appendChild(cp); svg.appendChild(defs);
    svg.appendChild(S('rect', { x: L, y: ty, width: pw, height: th, rx: th / 2, fill: '#E9E5DC' }));
    var g = S('g', { 'clip-path': 'url(#gclip)' });
    var A = cfg.A || 'A', B = cfg.B || 'B', betaTxt = cfg.beta === undefined ? '\u03b2' : cfg.beta.toFixed(3);
    function zone(a, b, fill, title) {
      var xa = X(Math.max(a, zMin)), xb = X(Math.min(b, zMax)); if (xb <= xa) return;
      var rc = S('rect', { x: xa, y: ty, width: xb - xa, height: th, fill: fill });
      if (title) rc.appendChild(S('title', null, title));
      g.appendChild(rc);
    }
    if (stopOn) {
      zone(-5, -s, '#16181C', 'Stop-loss zone: z below ' + C.minus(s.toFixed(1)) + ' \u2014 the gap kept stretching; close both legs.');
      zone(s, 5, '#16181C', 'Stop-loss zone: z above ' + s.toFixed(1) + ' \u2014 the gap kept stretching; close both legs.');
    }
    zone(stopOn ? -s : -5, -e, '#BFE3D2', 'Long zone: z below ' + C.minus(e.toFixed(1)) + ' \u2014 buy 1 ' + A + ', sell short ' + betaTxt + ' ' + B + '.');
    zone(e, stopOn ? s : 5, '#F3C9C6', 'Short zone: z above ' + e.toFixed(1) + ' \u2014 sell short 1 ' + A + ', buy ' + betaTxt + ' ' + B + '.');
    zone(-e, -x, '#ECE8DF', 'No-signal zone: between the exit line and the long entry.');
    zone(-x, x, '#D9E6F8', 'Exit zone: |z| below ' + x.toFixed(2) + ' \u2014 an open trade closes.');
    zone(x, e, '#ECE8DF', 'No-signal zone: between the exit line and the short entry.');
    svg.appendChild(g);
    function lab(a, b, text, fill, minW) {
      var xa = X(a), xb = X(b); if (xb - xa < (minW || 56)) return;
      svg.appendChild(S('text', { x: (xa + xb) / 2, y: ty + th / 2 + 3.8, 'text-anchor': 'middle', 'font-size': compact ? 9.5 : 10.5, 'font-weight': 800, fill: fill, 'letter-spacing': '.02em' }, text));
    }
    lab(stopOn ? -s : -5, -e, '▲ LONG ZONE', '#0E5C41', 70);
    lab(e, stopOn ? s : 5, 'SHORT ZONE ▼', '#9A1B1F', 70);
    lab(-x, x, 'exit', '#1B4694', 44);
    // ticks + labels
    function tick(z, text, fill, bold, skip) {
      if (skip) return; var px = X(z);
      svg.appendChild(S('line', { x1: px, x2: px, y1: ty + th, y2: ty + th + 5, stroke: '#8B8577', 'stroke-width': 1.2 }));
      svg.appendChild(S('text', { x: px, y: ty + th + 18, 'text-anchor': 'middle', 'font-size': compact ? 9.5 : 10.5, 'font-weight': bold ? 800 : 600, fill: fill }, text));
    }
    tick(0, '0', '#3C4048', true);
    tick(-e, C.minus(e.toFixed(1)), '#0E6043', true, Math.abs(e - x) < 0.45);
    tick(e, '+' + e.toFixed(1), '#9A1B1F', true, Math.abs(e - x) < 0.45);
    tick(-x, x === 0 ? '' : C.minus(x.toFixed(1)), '#1B4694', false, false);
    tick(x, x === 0 ? '' : '+' + x.toFixed(1), '#1B4694', false, false);
    if (stopOn) {
      var skipS = (s - e) < 0.5;
      tick(-s, C.minus(s.toFixed(1)), '#16181C', true, skipS); tick(s, '+' + s.toFixed(1), '#16181C', true, skipS);
      svg.appendChild(S('text', { x: X(-5) + 2, y: ty + th + 33, 'font-size': 9.5, fill: '#8B8F99' }, '← stop'));
      svg.appendChild(S('text', { x: X(5) - 2, y: ty + th + 33, 'text-anchor': 'end', 'font-size': 9.5, fill: '#8B8F99' }, 'stop →'));
    }
    // needle + bubble
    var z = cfg.z, px = X(isFinite(z) ? z : 0);
    var inLong = z < -e && !(stopOn && z < -s), inShort = z > e && !(stopOn && z > s);
    var bubFill = inLong ? '#0E6043' : inShort ? '#A81E25' : '#16181C';
    var txt = 'z = ' + C.minus(C.signed(isFinite(z) ? z : 0, 2));
    var bw = txt.length * 6.6 + 18, bx = clamp(px - bw / 2, 2, W - bw - 2);
    svg.appendChild(S('line', { x1: px, x2: px, y1: ty - 4, y2: ty + th + 5, stroke: '#16181C', 'stroke-width': 2.4, 'stroke-linecap': 'round' }));
    svg.appendChild(S('circle', { cx: px, cy: ty + th / 2, r: 4.2, fill: '#fff', stroke: '#16181C', 'stroke-width': 2 }));
    var bg = S('g'); bg.appendChild(S('rect', { x: bx, y: 3, width: bw, height: 21, rx: 10.5, fill: bubFill }));
    bg.appendChild(S('path', { d: 'M' + (px - 5) + ',24 L' + px + ',29 L' + (px + 5) + ',24 Z', fill: bubFill }));
    bg.appendChild(S('text', { x: bx + bw / 2, y: 17.5, 'text-anchor': 'middle', 'font-size': 11.5, 'font-weight': 700, fill: '#fff' }, txt));
    svg.appendChild(bg);
    bg.appendChild(S('title', null, 'Today: ' + txt + (inLong ? ' \u2014 long zone' : inShort ? ' \u2014 short zone' : (stopOn && Math.abs(z) > s ? ' \u2014 stop-loss zone' : ' \u2014 no signal, wait'))));
    return { svg: svg };
  }

  root.PairsCharts.renderScatter = renderScatter;
  root.PairsCharts.renderGauge = renderGauge;
  root.PairsCharts.renderHistogram = renderHistogram;
  root.PairsCharts.renderDecay = renderDecay;
})(typeof window !== 'undefined' ? window : globalThis);
