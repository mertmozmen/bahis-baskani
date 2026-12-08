// Basketbol maç içi modelinin ayarlarını geçmiş çeyrek skorlarıyla tarar: node scripts/ayar-canli-b.mjs
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASKET } from './config.mjs';
import { BP, backtestB, slopeB, scoreB } from './basket.mjs';
import { BC, kalanB } from '../site/js/canli-b.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export async function durumlar() {
  const out = [];
  for (const lg of BASKET) {
    const file = path.join(ROOT, 'cache', `b.${lg.id}.json`); if (!existsSync(file)) continue;
    const c = JSON.parse(await readFile(file, 'utf8'));
    const games = Object.values(c.games).sort((a, b) => a.date.localeCompare(b.date)); for (const g of games) g.t = +new Date(g.date);
    const P = { ...BP, ...(lg.P || {}) }, bt = backtestB(games, P, lg.minPrior || 60), k = bt.length >= 40 ? slopeB(bt) : 1, sc = scoreB(bt, k);
    const fM = Math.max(1, Math.min(1.35, sc.sdM / (bt[0]?.p.sm || 1))), fT = Math.max(1, Math.min(1.35, sc.sdT / (bt[0]?.p.st || 1)));
    for (const r of bt) {
      const q = r.g.q; if (!q || q.length < 4) continue;
      const pre = { m: r.ha + k * (r.p.m - r.ha), t: r.p.t, sm: r.p.sm * fM, st: r.p.st * fT };
      let h = 0, a = 0;
      for (let i = 0; i < 3; i++) { h += q[i][0]; a += q[i][1]; out.push({ lg: lg.id, pre, s: { h: { score: h }, a: { score: a }, rem: (3 - i) / 4, reg: 1 }, fin: { h: r.g.home.score, a: r.g.away.score }, ot: !!r.g.ot }); }
    }
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const ds = await durumlar(); console.log(ds.length, 'durum');
  const nll = () => { let m = 0, t = 0; for (const d of ds) { const k = kalanB(d.pre, d.s), fm = d.fin.h - d.fin.a, ft = d.fin.h + d.fin.a; m += Math.log(k.sdm) + (fm - k.em) ** 2 / (2 * k.sdm ** 2); t += Math.log(k.sdt) + (ft - k.et) ** 2 / (2 * k.sdt ** 2); } return [m / ds.length, t / ds.length]; };
  let best = null;
  for (const a of [0, 0.3, 0.5, 0.6, 0.7, 0.85, 1]) for (const kt of [0.8, 0.9, 1, 1.1, 1.2]) { Object.assign(BC, { a, kt }); const v = nll()[1]; if (!best || v < best.v) best = { a, kt, v }; }
  console.log('toplam:', best);
  let bm = null;
  for (const b of [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.65]) for (const km of [0.8, 0.9, 1, 1.1, 1.2]) { Object.assign(BC, { b, km }); const v = nll()[0]; if (!bm || v < bm.v) bm = { b, km, v }; }
  console.log('fark:', bm);
}
