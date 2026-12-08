// Geriye dönük test: her maç, yalnızca o maçtan ÖNCEKİ verilerle tahmin edilir.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PARAMS, fitLeague, predictGoals, buildStates, allProbs, rate, countOver } from '../site/js/model.js';
import { LEAGUES } from './config.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const loadLeague = id => JSON.parse(readFileSync(path.join(ROOT, 'cache', `${id}.json`), 'utf8'));

const BIN = [['ms1', 'ms2'], ['ust25', 'alt25'], ['kgvar', 'kgyok'], ['iyust5', 'iyalt5'], ['ust15', 'alt15'], ['ust35', 'alt35'], ['iyust15', 'iyalt15'], ['2yust15', '2yalt15'], ['cs1x', 'csx2']];

const BKEYS = ['ms1', 'msx', 'ms2', ...BIN.flat()];
export function backtestLeague(events, P = PARAMS, minPrior = 150, lite = false, filter = null) {
  const ms = [...events].sort((a, b) => a.date.localeCompare(b.date));
  for (const m of ms) m.t ??= +new Date(m.date);
  const rows = []; let fit = null, fitDay = '';
  for (let i = 0; i < ms.length; i++) {
    const m = ms[i]; if (i < minPrior || m.home.ht == null || (filter && !filter(m))) continue;
    const day = m.date.slice(0, 10);
    if (day !== fitDay) { fit = fitLeague(ms.slice(0, i), +new Date(day + 'T00:00:00Z'), P, lite); fitDay = day; }
    if (fit.goals.att[m.home.id] == null || fit.goals.att[m.away.id] == null) continue;
    const g = predictGoals(fit, m.home.id, m.away.id, P);
    const st = buildStates({ ...g, rho: P.rho }, P);
    const pr = allProbs(st, lite ? BKEYS : undefined);
    const a = m.home.ht, b = m.away.ht, c = m.home.score - a, d = m.away.score - b;
    if (lite) { rows.push({ m: { home: {}, away: {} }, pr, st: [a, b, c, d], g }); continue; }
    const cor = rate(fit.cor, m.home.id, m.away.id), card = rate(fit.cards, m.home.id, m.away.id);
    rows.push({ m, pr, st: [a, b, c, d], g, corMean: cor.h + cor.a, cardMean: card.h + card.a, phiCor: fit.phiCor, phiCard: fit.phiCard });
  }
  return rows;
}

export function score(rows, selFn) {
  let n = 0, ll = 0, br = 0, acc = 0, llBase = 0;
  const freq = [0, 0, 0];
  for (const r of rows) { const [a, b, c, d] = r.st; const o = a + c > b + d ? 0 : a + c === b + d ? 1 : 2; freq[o]++; }
  const tot = rows.length || 1; const base = freq.map(x => x / tot);
  const bins = {}; const mk = {};
  for (const r of rows) {
    const [a, b, c, d] = r.st; const o = a + c > b + d ? 0 : a + c === b + d ? 1 : 2;
    const p = [r.pr.ms1, r.pr.msx, r.pr.ms2];
    n++; ll -= Math.log(Math.max(1e-9, p[o])); llBase -= Math.log(Math.max(1e-9, base[o]));
    br += p.reduce((s, x, i) => s + (x - (i === o ? 1 : 0)) ** 2, 0);
    if (p.indexOf(Math.max(...p)) === o) acc++;
    for (const [k1, k2] of BIN) {
      const k = r.pr[k1] >= r.pr[k2] ? k1 : k2, pk = r.pr[k];
      const hit = selFn(k).fn(a, b, c, d) ? 1 : 0;
      const o2 = (mk[k1] ||= { n: 0, hit: 0, ll: 0 }); o2.n++; o2.hit += hit; o2.ll -= Math.log(Math.max(1e-9, hit ? pk : 1 - pk));
      const bi = Math.min(9, Math.floor(pk * 10)); const bb = (bins[bi] ||= { n: 0, hit: 0, sp: 0 }); bb.n++; bb.hit += hit; bb.sp += pk;
    }
    // korner / kart 9,5 ve 4,5 çizgileri
    const s = r.m.home.stats, t = r.m.away.stats;
    if (s?.cor != null && t?.cor != null) {
      const p = countOver(r.corMean, r.phiCor, 9.5); const k = p >= 0.5 ? 1 : 0; const hit = (s.cor + t.cor > 9.5 ? 1 : 0) === k ? 1 : 0; const pk = k ? p : 1 - p;
      const o2 = (mk.kor95 ||= { n: 0, hit: 0, ll: 0 }); o2.n++; o2.hit += hit; o2.ll -= Math.log(Math.max(1e-9, hit ? pk : 1 - pk));
    }
    if (s && t) {
      const tc = (s.yc || 0) + (s.rc || 0) + (t.yc || 0) + (t.rc || 0);
      const p = countOver(r.cardMean, r.phiCard, 4.5); const k = p >= 0.5 ? 1 : 0; const hit = (tc > 4.5 ? 1 : 0) === k ? 1 : 0; const pk = k ? p : 1 - p;
      const o2 = (mk.kart45 ||= { n: 0, hit: 0, ll: 0 }); o2.n++; o2.hit += hit; o2.ll -= Math.log(Math.max(1e-9, hit ? pk : 1 - pk));
    }
  }
  return { n, acc: acc / tot, ll: ll / tot, llBase: llBase / tot, brier: br / tot, base, mk, bins };
}

// doğrudan çalıştırılırsa: ayar taraması
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { sel } = await import('../site/js/model.js');
  const data = LEAGUES.map(l => Object.values(loadLeague(l.id).events));
  const grid = [];
  for (const halfLife of [150, 270, 450]) for (const prior of [3, 6, 12]) for (const blend of [0, 0.35, 0.7]) for (const rho of [-0.05]) grid.push({ ...PARAMS, halfLife, prior, blend, rho });
  const res = [];
  for (const P of grid) {
    let rows = []; for (const ev of data) rows = rows.concat(backtestLeague(ev, P, 150, true));
    const s = score(rows, sel);
    const llAU = s.mk.ust25.ll / s.mk.ust25.n, llKG = s.mk.kgvar.ll / s.mk.kgvar.n;
    res.push({ P, n: s.n, ll: s.ll, llAU, llKG, tot: s.ll + llAU + llKG, acc: s.acc, base: s.llBase });
  }
  res.sort((a, b) => a.tot - b.tot);
  for (const r of res.slice(0, 8).concat(res.slice(-3))) console.log(`hl=${r.P.halfLife} prior=${r.P.prior} blend=${r.P.blend} rho=${r.P.rho}  n=${r.n} ll1x2=${r.ll.toFixed(4)} (taban ${r.base.toFixed(4)}) llAU=${r.llAU.toFixed(4)} llKG=${r.llKG.toFixed(4)} isabet=${(r.acc * 100).toFixed(1)}%`);
}
