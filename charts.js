/* charts.js — hand-built SVG chart renderers (no external dependencies).
 * PairsCharts.renderPanels(host, cfg): one or more time-aligned panels sharing a
 * date axis, with hover crosshair + tooltip, clickable markers, drag-to-zoom
 * brush (optional), and a reveal cursor for the play-through animation.
 */
(function (root) {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var uid = 0;

  // ------------------------------------------------------------- formatting
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function minus(s) { return String(s).replace(/-/g, '\u2212'); }
  function money(v, dp) {
    if (v === null || v === undefined || !isFinite(v)) return '\u2014';
    return (v < 0 ? '\u2212' : '') + '$' + Math.abs(v).toFixed(dp === undefined ? 2 : dp);
  }
  function signedMoney(v, dp) {
    if (v === null || v === undefined || !isFinite(v)) return '\u2014';
    return (v < 0 ? '\u2212' : '+') + '$' + Math.abs(v).toFixed(dp === undefined ? 2 : dp);
  }
  function signed(v, dp) {
    if (v === null || v === undefined || !isFinite(v)) return '\u2014';
    return (v < 0 ? '\u2212' : '+') + Math.abs(v).toFixed(dp === undefined ? 2 : dp);
  }
  function fmtDate(iso, style) {
    var p = String(iso).split('-'), m = MONTHS[+p[1] - 1];
    if (style === 'year') return p[0];
    if (style === 'monthYear') return m + ' ' + p[0];
    return m + ' ' + (+p[2]) + ', ' + p[0];
  }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function S(tag, attrs, text) {
    var el = document.createElementNS(NS, tag), k, v;
    if (attrs) for (k in attrs) { v = attrs[k]; if (v === undefined || v === null || v === false) continue; el.setAttribute(k, v); }
    if (text !== undefined && text !== null) el.textContent = text;
    return el;
  }

  function niceStep(range, target) {
    var raw = range / Math.max(1, target), mag = Math.pow(10, Math.floor(Math.log10(raw))), r = raw / mag;
    var f = r < 1.5 ? 1 : r < 2.25 ? 2 : r < 3.5 ? 2.5 : r < 7.5 ? 5 : 10;
    return f * mag;
  }
  function niceDomain(min, max, target) {
    if (!(isFinite(min) && isFinite(max))) { min = 0; max = 1; }
    if (max - min < 1e-9) { var d = Math.max(Math.abs(min) * 0.05, 1); min -= d; max += d; }
    var step = niceStep(max - min, target || 5);
    var lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
    var ticks = [];
    for (var v = lo; v <= hi + step * 1e-6; v += step) ticks.push(Math.abs(v) < step * 1e-9 ? 0 : v);
    return { lo: lo, hi: hi, step: step, ticks: ticks };
  }
  // fewest decimals that print the step exactly (2.5 needs one, 0.25 needs two)
  function decimalsFor(step) {
    for (var d = 0; d < 4; d++) { var m = step * Math.pow(10, d); if (Math.abs(m - Math.round(m)) < 1e-6) return d; }
    return 4;
  }

  function xTickIndices(dates, i0, i1, width) {
    var out = [], i, d, prevKey = null;
    var years = Math.floor((i1 - i0) / 245);
    var want = years >= 5 ? 'year' : years >= 2 ? 'half' : 'month';
    if (years >= 9 && width < 520) want = 'twoYear';
    for (i = i0 + 1; i <= i1; i++) {
      var p = dates[i].split('-'), py = dates[i - 1].split('-');
      var mo = +p[1];
      if (want === 'month' && mo !== +py[1]) {
        var q = Math.floor((mo - 1) / 3);
        if (q !== Math.floor((+py[1] - 1) / 3)) { out.push({ i: i, label: MONTHS[mo - 1] + " '" + p[0].slice(2) }); }
      } else if (want === 'half' && mo !== +py[1] && (mo === 1 || mo === 7)) {
        out.push({ i: i, label: (mo === 1 ? 'Jan ' : 'Jul ') + p[0] });
      } else if ((want === 'year' || want === 'twoYear') && p[0] !== py[0]) {
        if (want === 'twoYear' && (+p[0]) % 2 !== 0) continue;
        out.push({ i: i, label: p[0] });
      }
    }
    // thin labels so they do not collide
    var minPx = want === 'month' ? 62 : 46, lastI = -1e9, res = [];
    var scale = (i1 - i0) || 1;
    for (var k = 0; k < out.length; k++) {
      if (lastI > -1e8 && ((out[k].i - lastI) / scale) * width < minPx) continue;
      res.push(out[k]); lastI = out[k].i;
    }
    return res;
  }

  // -------------------------------------------------- panel time-series chart
  function renderPanels(host, cfg) {
    var model = cfg.model, dates = model.dates, n = dates.length;
    var x0 = Math.max(0, cfg.x0 === undefined ? 0 : cfg.x0);
    var x1 = Math.min(n - 1, cfg.x1 === undefined ? n - 1 : cfg.x1);
    if (x1 <= x0) x1 = Math.min(n - 1, x0 + 1);
    var W = Math.max(300, Math.round(host.clientWidth || 720));
    var compact = W < 560;
    var hasRight = cfg.panels.some(function (p) { return p.series.some(function (s) { return s.side === 'right'; }); });
    var padL = compact ? 42 : 56, padR = hasRight ? (compact ? 44 : 54) : (compact ? 10 : 16);
    var padT = 2, periodH = cfg.showPeriodBar === false ? 0 : (compact ? 24 : 24);
    var xLabelH = cfg.xLabels === false ? 0 : 26;
    var plotW = W - padL - padR;
    var plotRight = padL + plotW;
    var X = function (i) { return padL + ((i - x0) / Math.max(1, x1 - x0)) * plotW; };

    // tools for reading series values
    function makeGetter(s) {
      if (s.pts) {
        var map = new Map();
        for (var k = 0; k < s.pts.length; k++) map.set(s.pts[k][0], s.pts[k][1]);
        return { get: function (i) { return map.get(i); }, pts: s.pts };
      }
      return { get: function (i) { return s.values ? s.values[i] : undefined; }, pts: null };
    }
    cfg.panels.forEach(function (p) { p.series.forEach(function (s) { s._g = makeGetter(s); }); if (p.band) { p.band._up = p.band.upper; p.band._lo = p.band.lower; } });

    // ---- layout + y domains
    var yTop = padT + periodH + (cfg.showPeriodBar === false ? 0 : 8);
    var panels = cfg.panels;
    panels.forEach(function (p) {
      p._top = yTop + (p.topPad === undefined ? 10 : p.topPad);
      p._h = p.h;
      p._bot = p._top + p.h;
      var lo = Infinity, hi = -Infinity, k, v;
      function scanVals(arr) {
        if (!arr) return;
        for (var i = x0; i <= x1; i++) { v = arr[i]; if (v !== undefined && v !== null && isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; } }
      }
      function scanPts(pts, onlySide) { // onlySide undefined = all
        if (!pts) return; for (var q = 0; q < pts.length; q++) { if (pts[q][0] >= x0 && pts[q][0] <= x1) { v = pts[q][1]; if (v < lo) lo = v; if (v > hi) hi = v; } }
      }
      function scanSide(side) {
        p.series.forEach(function (s) {
          if ((s.side || 'left') !== side) return;
          if (s.pts) scanPts(s.pts); else scanVals(s.values);
        });
      }
      scanSide('left');
      if (p.band) { scanVals(p.band.upper); scanVals(p.band.lower); }
      (p.hlines || []).forEach(function (h) { if (!p.yDomain) { if (h.y < lo) lo = h.y; if (h.y > hi) hi = h.y; } });
      if (p.zeroLine !== false && lo > 0 && lo < 1e-9) lo = 0;
      if (!isFinite(lo)) { lo = 0; hi = 1; }
      if (p.yDomain) p._y = niceDomain(p.yDomain[0], p.yDomain[1], p.yTicks || 5);
      else {
        var pad = (hi - lo) * (p.padFrac === undefined ? 0.10 : p.padFrac) || 1;
        p._y = niceDomain(lo - pad, hi + pad, p.yTicks || (compact ? 4 : 5));
        if (p.yDomainMinSpan && p._y.hi - p._y.lo < p.yDomainMinSpan) { p._y = niceDomain(-p.yDomainMinSpan / 2, p.yDomainMinSpan / 2, p.yTicks || 5); }
      }
      p._Y = function (v) { return p._bot - ((v - p._y.lo) / (p._y.hi - p._y.lo)) * p._h; };
      if (hasRight) {
        var rlo = Infinity, rhi = -Infinity;
        p.series.forEach(function (s) { if (s.side !== 'right') return; if (s.pts) { for (var q = 0; q < s.pts.length; q++) { if (s.pts[q][0] >= x0 && s.pts[q][0] <= x1) { v = s.pts[q][1]; if (v < rlo) rlo = v; if (v > rhi) rhi = v; } } } else { for (var i = x0; i <= x1; i++) { v = s.values[i]; if (isFinite(v)) { if (v < rlo) rlo = v; if (v > rhi) rhi = v; } } } });
        if (!isFinite(rlo)) { rlo = 0; rhi = 1; }
        var rpad = (rhi - rlo) * 0.1 || 1;
        p._yr = niceDomain(rlo - rpad, rhi + rpad, compact ? 4 : 5);
        p._Yr = function (v) { return p._bot - ((v - p._yr.lo) / (p._yr.hi - p._yr.lo)) * p._h; };
      }
      yTop = p._bot + (p.gap === undefined ? 18 : p.gap);
    });
    var bottom = yTop - (panels[panels.length - 1].gap === undefined ? 18 : panels[panels.length - 1].gap);
    var H = bottom + xLabelH + 4;

    // ---- root
    var svg = S('svg', { xmlns: NS, width: W, height: H, viewBox: '0 0 ' + W + ' ' + H, 'class': 'chart-svg', role: 'img', 'aria-label': cfg.ariaLabel || 'Time series chart' });
    host.innerHTML = '';
    host.appendChild(svg);
    var defs = S('defs'); svg.appendChild(defs);

    // ---- background shading (formation / trading)
    var fEnd = model.formEnd, tStart = model.tradeStart;
    function shadeRect(panelTop, panelBot) {
      var fa = Math.max(x0, 0), fb = Math.min(x1, fEnd), ta = Math.max(x0, tStart), tb = x1;
      if (fb > fa) svg.appendChild(S('rect', { x: X(fa), y: panelTop, width: X(fb) - X(fa) + (fa === x0 ? 0 : 0), height: panelBot - panelTop, fill: '#F1E4C3', 'fill-opacity': 0.42 }));
      if (tb > ta) svg.appendChild(S('rect', { x: X(ta), y: panelTop, width: X(tb) - X(ta), height: panelBot - panelTop, fill: '#D6E4F6', 'fill-opacity': 0.42 }));
    }
    if (cfg.shade !== false) panels.forEach(function (p) { shadeRect(p._top, p._bot); });

    // ---- period bar
    if (cfg.showPeriodBar !== false) {
      var by = padT + 1, bh = periodH - 5;
      var fa = x0, fb = Math.min(x1, fEnd), ta = Math.max(x0, tStart), tb = x1;
      var fs = X(fa), fe = X(fb), ts = X(ta), te = X(tb);
      if (fb > fa) {
        svg.appendChild(S('rect', { x: fs, y: by, width: Math.max(0, fe - fs - 2), height: bh, rx: 4, fill: '#EFDBA9' }));
        if (fe - fs > (compact ? 60 : 150)) svg.appendChild(S('text', { x: (fs + fe) / 2 - 1, y: by + bh / 2 + 3.5, 'text-anchor': 'middle', 'font-size': compact ? 9.5 : 10.5, 'font-weight': 700, 'letter-spacing': '.04em', fill: '#6B4E00' }, fe - fs > 230 ? 'FORMATION · learn the relationship' : (fe - fs > 110 ? 'FORMATION' : '')));
      }
      if (tb > ta) {
        svg.appendChild(S('rect', { x: ts + (fb > fa ? 2 : 0), y: by, width: Math.max(0, te - ts - (fb > fa ? 0 : 0)), height: bh, rx: 4, fill: '#C7DBF4' }));
        if (te - ts > (compact ? 70 : 150)) svg.appendChild(S('text', { x: (ts + te) / 2 + 2, y: by + bh / 2 + 3.5, 'text-anchor': 'middle', 'font-size': compact ? 9.5 : 10.5, 'font-weight': 700, 'letter-spacing': '.04em', fill: '#16407D' }, te - ts > 250 ? 'TRADING · out-of-sample test' : 'TRADING'));
      }
    }

    // ---- per-panel axes, grid, data
    var revealClipId = 'rev' + (++uid);
    var clip = S('clipPath', { id: revealClipId }); clip.appendChild(S('rect', { x: padL - 1, y: 0, width: plotW + 2, height: H })); defs.appendChild(clip);
    var dataLayer = S('g', { 'clip-path': 'url(#' + revealClipId + ')' });
    var markerLayer = S('g');
    var markersAll = [];
    var overlay = S('g');

    panels.forEach(function (p) {
      var gGrid = S('g');
      // grid + left ticks
      p._y.ticks.forEach(function (t) {
        var y = p._Y(t);
        gGrid.appendChild(S('line', { x1: padL, x2: plotRight, y1: y, y2: y, stroke: '#E9E3D7', 'stroke-width': 1 }));
        gGrid.appendChild(S('text', { x: padL - 7, y: y + 3.4, 'text-anchor': 'end', 'font-size': compact ? 10 : 11, fill: (p.tickColor || '#666B77'), 'font-variant-numeric': 'tabular-nums' }, (p.yTickFmt || function (v) { return minus(v.toFixed(decimalsFor(p._y.step))); })(t)));
      });
      if (p._yr) p._yr.ticks.forEach(function (t) {
        var y = p._Yr(t);
        gGrid.appendChild(S('text', { x: plotRight + 7, y: y + 3.4, 'text-anchor': 'start', 'font-size': compact ? 10 : 11, fill: p.colorY2 || '#666B77', 'font-variant-numeric': 'tabular-nums' }, (p.y2TickFmt || function (v) { return minus(v.toFixed(decimalsFor(p._yr.step))); })(t)));
      });
      // y-axis title(s)
      if (p.yLabel) {
        var yl = S('text', { x: compact ? 11 : 13, y: (p._top + p._bot) / 2, 'text-anchor': 'middle', 'font-size': compact ? 9.5 : 10.5, 'font-weight': 600, fill: p.yLabelColor || '#7A7F8B', transform: 'rotate(-90 ' + (compact ? 11 : 13) + ' ' + ((p._top + p._bot) / 2) + ')' }, p.yLabel);
        gGrid.appendChild(yl);
      }
      if (p.y2Label) {
        var yl2 = S('text', { x: W - 11, y: (p._top + p._bot) / 2, 'text-anchor': 'middle', 'font-size': compact ? 9.5 : 10.5, 'font-weight': 600, fill: p.colorY2 || '#7A7F8B', transform: 'rotate(90 ' + (W - 11) + ' ' + ((p._top + p._bot) / 2) + ')' }, p.y2Label);
        gGrid.appendChild(yl2);
      }
      // top accent rule for the panel (subtle)
      svg.appendChild(gGrid);
      if (p.zeroLine) {
        var zy = p._Y(Math.max(p._y.lo, Math.min(p._y.hi, 0)));
        svg.appendChild(S('line', { x1: padL, x2: plotRight, y1: zy, y2: zy, stroke: '#B4AD9F', 'stroke-width': 1.1 }));
      }
      (p.hlines || []).forEach(function (h) {
        if (h.y > p._y.hi || h.y < p._y.lo) return;
        var hy = p._Y(h.y);
        var line = S('line', { x1: padL, x2: plotRight, y1: hy, y2: hy, stroke: h.color || '#888', 'stroke-width': h.width || 1.3, 'stroke-dasharray': h.dash === undefined ? '5 4' : h.dash, opacity: h.opacity === undefined ? 0.9 : h.opacity });
        svg.appendChild(line);
        if (h.label) svg.appendChild(S('text', { x: plotRight - 5, y: hy - 4, 'text-anchor': 'end', 'font-size': compact ? 9.5 : 10.5, 'font-weight': 700, fill: h.color || '#555', stroke: 'rgba(255,255,255,.85)', 'stroke-width': 3, 'paint-order': 'stroke', 'stroke-linejoin': 'round' }, h.label));
      });

      // band
      if (p.band) {
        var up = p.band.upper, loA = p.band.lower, dd = '', started = false, a = x0, b = x1;
        var seg = [];
        for (var i = a; i <= b; i++) { if (isFinite(up[i]) && isFinite(loA[i])) seg.push(i); }
        if (seg.length > 1) {
          for (var q = 0; q < seg.length; q++) { var ii = seg[q]; dd += (q === 0 ? 'M' : 'L') + X(ii).toFixed(1) + ' ' + p._Y(up[ii]).toFixed(1); }
          for (var r = seg.length - 1; r >= 0; r--) { var jj = seg[r]; dd += 'L' + X(jj).toFixed(1) + ' ' + p._Y(loA[jj]).toFixed(1); }
          dd += 'Z';
          dataLayer.appendChild(S('path', { d: dd, fill: p.band.color || '#7C8BA1', 'fill-opacity': p.band.opacity === undefined ? 0.13 : p.band.opacity, stroke: 'none' }));
        }
      }

      // series lines
      p.series.forEach(function (s) {
        var d = '', pen = false, Yf = s.side === 'right' ? p._Yr : p._Y, v;
        if (s.pts) {
          var pts = s.pts.filter(function (pt) { return pt[0] >= x0 && pt[0] <= x1; });
          for (var q = 0; q < pts.length; q++) { d += (q === 0 ? 'M' : 'L') + X(pts[q][0]).toFixed(1) + ' ' + Yf(pts[q][1]).toFixed(1); }
        } else {
          for (var i = x0; i <= x1; i++) {
            v = s.values[i];
            if (v !== undefined && v !== null && isFinite(v)) { d += (pen ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Yf(v).toFixed(1); pen = true; }
            else pen = false;
          }
        }
        if (!d) return;
        dataLayer.appendChild(S('path', s.cls ? { d: d, 'class': s.cls } : { d: d, fill: 'none', stroke: s.color, 'stroke-width': s.width || 2, 'stroke-dasharray': s.dash || null, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', opacity: s.opacity === undefined ? 1 : s.opacity }));
      });

      // markers
      (p.markers || []).forEach(function (m) {
        if (m.i < x0 - 0.5 || m.i > x1 + 0.5) return;
        var mx = X(m.i), my = p._Y(m.v), ms = compact ? 0.8 : 1;
        var g = S('g', { 'class': 'mk mk-' + m.kind + (m.dim ? ' mk-dim' : ''), transform: 'translate(' + mx.toFixed(1) + ',' + my.toFixed(1) + ')' + (ms !== 1 ? ' scale(' + ms + ')' : ''), 'data-trade': m.tradeId, 'data-kind': m.kind, tabindex: 0, role: 'button', 'aria-label': m.aria || m.kind });
        g.appendChild(S('circle', { r: compact ? 15 : 12, fill: 'transparent', 'class': 'mk-hit' }));
        var hit = S('circle', { r: 7.5, fill: '#fff', 'fill-opacity': 0.85, 'class': 'mk-halo' });
        g.appendChild(hit);
        if (m.kind === 'short') g.appendChild(S('path', { d: 'M0,-6.2 L5.6,4.2 L-5.6,4.2 Z', fill: '#C8232C', stroke: '#fff', 'stroke-width': 1.2, 'stroke-linejoin': 'round' }));
        else if (m.kind === 'long') g.appendChild(S('path', { d: 'M0,6.2 L5.6,-4.2 L-5.6,-4.2 Z', fill: '#13805A', stroke: '#fff', 'stroke-width': 1.2, 'stroke-linejoin': 'round' }));
        else if (m.kind === 'exit') g.appendChild(S('circle', { r: 4.6, fill: '#2563C9', stroke: '#fff', 'stroke-width': 1.3 }));
        else if (m.kind === 'fake') g.appendChild(S('path', { d: 'M0,-6 L6,0 L0,6 L-6,0 Z', fill: '#F2B33D', stroke: '#2563C9', 'stroke-width': 1.8, 'stroke-linejoin': 'round' }));
        else if (m.kind === 'stop') { g.appendChild(S('path', { d: 'M-4.4,-4.4 L4.4,4.4 M4.4,-4.4 L-4.4,4.4', stroke: '#16181C', 'stroke-width': 2.4, 'stroke-linecap': 'round' })); }
        else if (m.kind === 'pass') g.appendChild(S('circle', { r: 4.2, fill: '#13805A', stroke: '#fff', 'stroke-width': 1.2 }));
        else if (m.kind === 'now') { g.appendChild(S('circle', { r: 5, fill: '#fff', stroke: '#16181C', 'stroke-width': 2.2 })); g.appendChild(S('circle', { r: 2, fill: '#16181C' })); }
        g._tip = m.tip || m.aria || '';
        g._mi = m.i;
        markerLayer.appendChild(g);
        markersAll.push(g);
      });
    });

    svg.appendChild(dataLayer);
    svg.appendChild(markerLayer);

    // ---- x axis
    if (cfg.xLabels !== false) {
      var ticks = xTickIndices(dates, x0, x1, plotW);
      ticks.forEach(function (t) {
        var tx = X(t.i);
        svg.appendChild(S('line', { x1: tx, x2: tx, y1: bottom, y2: bottom + 4, stroke: '#C9C2B4', 'stroke-width': 1 }));
        svg.appendChild(S('text', { x: tx, y: bottom + 17, 'text-anchor': 'middle', 'font-size': compact ? 10 : 11, fill: '#636874', 'font-variant-numeric': 'tabular-nums' }, t.label));
      });
    }

    // ---- hover crosshair + dots + tooltip
    var tip = host.querySelector(':scope > .chart-tip');
    if (!tip) { tip = document.createElement('div'); tip.className = 'chart-tip'; tip.setAttribute('role', 'status'); host.appendChild(tip); }
    var cross = S('line', { x1: 0, x2: 0, y1: panels[0]._top, y2: bottom, stroke: '#8B8577', 'stroke-width': 1, 'stroke-dasharray': '3 3', opacity: 0, 'pointer-events': 'none' });
    svg.appendChild(cross);
    var dotLayer = S('g', { 'pointer-events': 'none' });
    panels.forEach(function (p) { p.series.forEach(function (s) { var c = S('circle', { r: 3.6, fill: s.side === 'right' ? s.color : s.color, stroke: '#fff', 'stroke-width': 1.4, opacity: 0, cx: -20, cy: -20 }); s._dot = c; dotLayer.appendChild(c); }); });
    svg.appendChild(dotLayer);

    // ---- reveal cursor (playback)
    var cursorG = S('g', { opacity: 0, 'pointer-events': 'none' });
    cursorG.appendChild(S('line', { x1: 0, x2: 0, y1: panels[0]._top - 4, y2: bottom, stroke: '#16181C', 'stroke-width': 1.5, opacity: 0.75 }));
    var cursorChip = S('rect', { x: 0, y: 0, width: 1, height: 16, rx: 4, fill: '#16181C' });
    var cursorTxt = S('text', { x: 0, y: 0, 'font-size': 10, 'font-weight': 700, fill: '#fff', 'text-anchor': 'start' });
    cursorG.appendChild(cursorChip); cursorG.appendChild(cursorTxt);
    svg.appendChild(cursorG);
    var clipRect = clip.firstChild;
    var revealIdx = null;

    function applyReveal(i) {
      revealIdx = i;
      var revealed = (i === null || i === undefined);
      markersAll.forEach(function (g) { g.style.display = (revealed || g._mi <= i) ? '' : 'none'; });
      if (revealed || i >= x1) {
        clipRect.setAttribute('width', plotW + 2); cursorG.setAttribute('opacity', 0); revealIdx = (i === undefined ? null : i);
        return;
      }
      var cx = X(Math.max(x0, i)) + 1.2;
      clipRect.setAttribute('width', Math.max(0, cx - (padL - 1)));
      cursorG.setAttribute('opacity', 1); cursorG.querySelector('line').setAttribute('x1', cx); cursorG.querySelector('line').setAttribute('x2', cx);
      var label = cfg.cursorLabel ? cfg.cursorLabel(i) : dates[i];
      cursorTxt.textContent = label;
      var tw = Math.max(34, label.length * 5.9 + 14);
      var lx = clamp(cx - tw / 2, padL, plotRight - tw);
      cursorChip.setAttribute('x', lx); cursorChip.setAttribute('width', tw); cursorChip.setAttribute('y', panels[0]._top - 21);
      cursorTxt.setAttribute('x', lx + 7); cursorTxt.setAttribute('y', panels[0]._top - 9.5);
    }
    if (cfg.reveal !== undefined && cfg.reveal !== null) applyReveal(cfg.reveal);

    // ---- brush zoom
    var brushing = false, brushStartX = 0, brushRect = null, lastBrushEnd = 0, pendingBrush = null;
    if (cfg.onBrush) {
      brushRect = S('rect', { x: 0, y: 0, width: 0, height: 0, fill: '#1F55B0', 'fill-opacity': 0.10, stroke: '#1F55B0', 'stroke-width': 1, 'stroke-dasharray': '4 3', opacity: 0, 'pointer-events': 'none' });
      svg.appendChild(brushRect);
    }
    function svgX(ev) { var r = svg.getBoundingClientRect(); return (ev.clientX - r.left) * (W / r.width); }
    function idxAt(px) { return Math.round(x0 + ((px - padL) / plotW) * (x1 - x0)); }
    function hideHover() { cross.setAttribute('opacity', 0); tip.classList.remove('on'); panels.forEach(function (p) { p.series.forEach(function (s) { if (s._dot) s._dot.setAttribute('opacity', 0); }); }); }
    function hoverIdxAt(px) {
      if (!cfg.snapIdx) return clamp(Math.round(x0 + ((px - padL) / plotW) * (x1 - x0)), x0, x1);
      var arr = cfg.snapIdx, best = arr[0], bd = Infinity;
      for (var k = 0; k < arr.length; k++) { var d = Math.abs(X(arr[k]) - px); if (d < bd) { bd = d; best = arr[k]; } }
      return bd < 40 ? best : null;
    }
    function tipHTML(i) {
      if (cfg.tipHTML) return cfg.tipHTML(i);
      var html = '<div class="tt-date">' + esc(fmtDate(dates[i])) + '</div>';
      panels.forEach(function (p) {
        var rows = '';
        p.series.forEach(function (s) {
          var v = s._g.get(i);
          if (v === undefined || v === null || !isFinite(v)) return;
          var f = s.fmt || p.yFmt || (p._yFmt) || function (x) { return x.toFixed(2); };
          rows += '<div class="tt-row"><i style="background:' + s.color + '"></i><span>' + esc(s.name) + '</span><b>' + esc(f(v, i)) + '</b></div>';
        });
        if (p.tipExtra) rows += p.tipExtra(i);
        if (rows) html += '<div class="tt-group">' + (p.tipLabel ? '<div class="tt-label">' + esc(p.tipLabel) + '</div>' : '') + rows + '</div>';
      });
      return html;
    }
    function showTip(html, x, y) {
      tip.innerHTML = html; tip.classList.add('on');
      var tw = tip.offsetWidth, th = tip.offsetHeight;
      var left = x + 16; if (left + tw > W - 4) left = x - tw - 16;
      left = clamp(left, 4, Math.max(4, W - tw - 4));
      var top = clamp(y, 4, Math.max(4, H - th - 4));
      tip.style.left = left + 'px'; tip.style.top = top + 'px';
    }
    function onMove(ev) {
      if (!cfg.onBrush && ev.pointerType === 'touch') return;
      var px = svgX(ev);
      if (pendingBrush && !brushing) {
        if (ev.pointerId !== pendingBrush.id) return;
        if (Math.abs(px - pendingBrush.x) < 7) return;
        brushing = true; brushStartX = clamp(pendingBrush.x, padL, plotRight);
        try { svg.setPointerCapture(ev.pointerId); } catch (e) { }
        pendingBrush = null;
        hideHover(); tip.classList.remove('on');
      }
      if (brushing) {
        var cur = clamp(px, padL, plotRight);
        brushRect.setAttribute('x', Math.min(brushStartX, cur)); brushRect.setAttribute('width', Math.abs(cur - brushStartX)); brushRect.setAttribute('y', panels[0]._top); brushRect.setAttribute('height', bottom - panels[0]._top); brushRect.setAttribute('opacity', 1);
        return;
      }
      if (px < padL - 2 || px > plotRight + 2) { hideHover(); return; }
      if (ev.target.closest && ev.target.closest('.mk')) return; // the marker shows its own tooltip
      var i = hoverIdxAt(px);
      if (i === null) { hideHover(); return; }
      var cx = X(i);
      cross.setAttribute('x1', cx); cross.setAttribute('x2', cx); cross.setAttribute('opacity', 0.9);
      panels.forEach(function (p) {
        p.series.forEach(function (s) {
          var v = s._g.get(i); if (v === undefined || v === null || !isFinite(v)) { s._dot.setAttribute('opacity', 0); return; }
          s._dot.setAttribute('cx', cx); s._dot.setAttribute('cy', (s.side === 'right' ? p._Yr : p._Y)(v)); s._dot.setAttribute('opacity', 1);
        });
      });
      showTip(tipHTML(i), cx, Math.max(6, panels[0]._top - 6));
    }
    svg.addEventListener('pointermove', onMove);
    svg.addEventListener('pointerleave', function () { hideHover(); tip.classList.remove('on'); });
    if (cfg.onBrush) {
      svg.addEventListener('pointerdown', function (ev) {
        if (ev.button !== undefined && ev.button !== 0) return;
        var px = svgX(ev);
        if (px < padL || px > plotRight) return;
        if (ev.target.closest && ev.target.closest('.mk')) { pendingBrush = { x: px, id: ev.pointerId }; hideHover(); tip.classList.remove('on'); return; }
        brushing = true; brushStartX = clamp(px, padL, plotRight);
        try { svg.setPointerCapture(ev.pointerId); } catch (e) { }
        hideHover(); tip.classList.remove('on');
      });
      svg.addEventListener('pointerup', function (ev) {
        pendingBrush = null;
        if (!brushing) return; brushing = false;
        var cur = clamp(svgX(ev), padL, plotRight);
        brushRect.setAttribute('opacity', 0);
        try { svg.releasePointerCapture(ev.pointerId); } catch (e) { }
        if (Math.abs(cur - brushStartX) < 12) return;
        lastBrushEnd = Date.now();
        var ia = idxAt(Math.min(cur, brushStartX)), ib = idxAt(Math.max(cur, brushStartX));
        ia = clamp(ia, x0, x1); ib = clamp(ib, x0, x1);
        if (ib - ia >= 5) cfg.onBrush(ia, ib);
      });
      svg.addEventListener('pointercancel', function () { pendingBrush = null; brushing = false; brushRect.setAttribute('opacity', 0); });
      if (cfg.onBrushReset) svg.addEventListener('dblclick', function () { cfg.onBrushReset(); });
    }

    // ---- markers: hover tooltip + click
    markersAll.forEach(function (g) {
      g.addEventListener('pointerenter', function (ev) {
        if (ev.pointerType === 'touch') return;
        var html = g._tip; if (!html) return;
        var r = g.getBoundingClientRect(), hr = host.getBoundingClientRect();
        showTip(html, r.left - hr.left + r.width / 2, Math.max(4, r.top - hr.top - 8));
      });
      g.addEventListener('pointerleave', function () { if (!brushing) tip.classList.remove('on'); });
      g.addEventListener('click', function (ev) { ev.stopPropagation(); if (Date.now() - lastBrushEnd < 300) return; if (cfg.onMarker) cfg.onMarker(+g.getAttribute('data-trade'), g.getAttribute('data-kind')); hideHover(); tip.classList.remove('on'); });
      g.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); if (cfg.onMarker) cfg.onMarker(+g.getAttribute('data-trade'), g.getAttribute('data-kind')); } });
    });

    return {
      svg: svg, W: W, H: H, padL: padL, plotW: plotW,
      setReveal: function (i) { applyReveal(i); },
      clearReveal: function () { applyReveal(null); },
      hideTip: function () { hideHover(); tip.classList.remove('on'); }
    };
  }

  root.PairsCharts = {
    NS: NS, S: S, money: money, signedMoney: signedMoney, signed: signed, minus: minus,
    fmtDate: fmtDate, esc: esc, niceDomain: niceDomain, decimalsFor: decimalsFor,
    renderPanels: renderPanels
  };
})(typeof window !== 'undefined' ? window : globalThis);
