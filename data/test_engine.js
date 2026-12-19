// Node verification of the browser engine against Python/statsmodels reference values.
global.window = global;
const fs = require('fs');
const path = require('path');
require(path.join(__dirname, '..', 'data', 'market-data.js'));
require(path.join(__dirname, '..', 'engine.js'));
const E = global.PairsEngine;
const ref = JSON.parse(fs.readFileSync(path.join(__dirname, 'reference_stats.json'), 'utf8'));

const m = E.buildModel(E.defaultState());
const c = E.formationCoint('KO/PEP', '2019-12-31');

let failed = 0;
function check(label, ok, info) {
  if (!ok) failed++;
  console.log((ok ? 'OK  ' : 'FAIL') + ' ' + label + (info ? '  ' + info : ''));
}
function show(label, js, py) {
  const ok = Math.abs(js - py) < 1e-6;
  if (!ok) failed++;
  console.log((ok ? 'OK  ' : 'DIFF') + ' ' + label.padEnd(22) + ' js=' + (+js).toFixed(6) + ' py=' + (+py).toFixed(6));
}
show('alpha', m.alpha, ref.ols.alpha);
show('beta', m.beta, ref.ols.beta);
show('r2', m.r2, ref.ols.r2);
show('corr returns', m.retCorr, ref.corr_returns);
show('corr prices', m.priceCorr, ref.corr_prices);
show('coint t', c.tstat, ref.coint.t);
show('coint p', c.p, ref.coint.p);
show('crit 1%', c.crit[0], ref.coint.crit[0]);
show('crit 5%', c.crit[1], ref.coint.crit[1]);
show('crit 10%', c.crit[2], ref.coint.crit[2]);
console.log('lag used', c.lag, '/ maxlag', c.maxlag, ' half-life', c.halfLife.toFixed(3), ' theta', c.theta.toFixed(6));
show('latest spread', m.today.spread, ref.latest.spread);
show('latest mu', m.today.mu, ref.latest.mu);
show('latest sd', m.today.sd, ref.latest.sd);
show('latest z', m.today.z, ref.latest.z);

console.log('formation:', JSON.stringify(Object.assign({}, m.formation.stats, { fakeList: m.formation.stats.fakeList.length })));
console.log('trading  :', JSON.stringify(Object.assign({}, m.trading.stats, { fakeList: m.trading.stats.fakeList.length })));
console.log('fake reversion trades:');
m.trading.stats.fakeList.forEach(t => console.log('  ', t.entryDate, '->', t.exitDate, t.side, 'pnl', t.pnl.toFixed(2), 'spreadMove', t.spreadMove.toFixed(2), 'meanMove', t.meanMove.toFixed(2)));
console.log('all trading trades:');
m.trading.trades.forEach(t => console.log('  ', t.entryDate, t.entryIdx, '->', t.exitDate, t.exitIdx, t.side, t.entryZ.toFixed(2), t.exitZ.toFixed(2), t.exitReason, t.pnl.toFixed(2), t.daysHeld, t.fake ? 'FAKE' : ''));

// P&L must equal the price moves of the shares actually held, for every pair and beta mode
for (const pair of E.PAIRS) for (const betaMode of ['frozen', 'rolling']) {
  const q = E.buildModel({ pair, betaMode });
  for (const name of ['formation', 'trading']) {
    const p = q[name];
    let legs = 0, sum = 0;
    p.trades.forEach(t => {
      const s = t.side === 'long' ? 1 : -1;
      for (let i = t.entryIdx + 1; i <= t.exitIdx; i++) legs += s * ((q.a[i] - q.a[i - 1]) - q.betas[i - 1] * (q.b[i] - q.b[i - 1]));
      sum += t.pnl;
    });
    const end = p.cum[p.cum.length - 1];
    check(`P&L ${pair} ${betaMode} ${name}`, Math.abs(legs - sum) < 1e-6 && Math.abs(end - sum) < 1e-6, sum.toFixed(2));
  }
}

// timing
let t0 = Date.now();
for (let i = 0; i < 20; i++) E.buildModel(E.defaultState());
console.log('buildModel avg ms:', (Date.now() - t0) / 20);
t0 = Date.now();
for (let i = 0; i < 5; i++) { delete E._x; }
const m2 = E.buildModel(Object.assign(E.defaultState(), { betaMode: 'rolling' }));
console.log('rolling beta: entries', m2.formation.stats.entries, m2.formation.stats.totalPnl.toFixed(2), '|', m2.trading.stats.entries, m2.trading.stats.totalPnl.toFixed(2), 'today z', m2.today.z.toFixed(2));
for (const q of ['XOM/CVX', 'V/MA']) {
  const mq = E.buildModel(Object.assign(E.defaultState(), { pair: q }));
  const cq = E.formationCoint(q, '2019-12-31');
  console.log(q, 'beta', mq.beta.toFixed(3), 'alpha', mq.alpha.toFixed(2), 'r2', mq.r2.toFixed(3), 'p', cq.p.toFixed(4), 't', cq.tstat.toFixed(3), 'corr', mq.retCorr.toFixed(3), 'form', mq.formation.stats.entries, mq.formation.stats.totalPnl.toFixed(2), 'trade', mq.trading.stats.entries, mq.trading.stats.totalPnl.toFixed(2), 'z', mq.today.z.toFixed(2));
}

if (failed) { console.error(failed + ' check(s) failed'); process.exit(1); }
console.log('All checks passed');
