// Bahis Başkanı — basketbol modeli
// Her takımın hücum ve savunma gücü (maç başı sayı, lig ortalamasından sapma) zaman ağırlıklı ve
// rakibe göre düzeltilerek bulunur. Maçın farkı ve toplam sayısı normal dağılımla modellenir;
// dağılımın genişliği o ligin geçmiş maçlarındaki sapmadan ölçülür.
const DAY = 86400e3;
export const BP = { halfLife: 70, prior: 5, prevW: 0.3 };
const L = x => String(x).replace('.', ',');
export const cdf = z => { // standart normal birikimli dağılım
  const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989423 * Math.exp(-z * z / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
};
const reg = g => g.q ? [g.q.reduce((s, x) => s + x[0], 0), g.q.reduce((s, x) => s + x[1], 0)] : g.ot ? null : [g.home.score, g.away.score];

export function fitB(games, asOf, P = BP) {
  const rows = [];
  for (const g of games) {
    const t = g.t ?? +new Date(g.date); if (t >= asOf) continue;
    const r = reg(g); if (!r) continue; // çeyrek skoru olmayan uzatmalı maç: normal süre skoru bilinmiyor
    rows.push({ h: g.home.id, a: g.away.id, ph: r[0], pa: r[1], n: !!g.neutral, w: Math.pow(0.5, (asOf - t) / (P.halfLife * DAY)) * (g.prev ? P.prevW : 1), q: g.q, ot: !!g.ot });
  }
  const off = {}, def = {}, cnt = {};
  let sw = 0, sp = 0; for (const r of rows) { sw += 2 * r.w; sp += r.w * (r.ph + r.pa); cnt[r.h] = (cnt[r.h] || 0) + 1; cnt[r.a] = (cnt[r.a] || 0) + 1; }
  const mu = sw ? sp / sw : 80; let H = P.H ?? 3;
  for (const id in cnt) { off[id] = 0; def[id] = 0; }
  for (let it = 0; it < 40; it++) {
    const so = {}, sd = {}, wo = {}; let hs = 0, hw = 0;
    for (const r of rows) {
      const ha = r.n ? 0 : H / 2;
      so[r.h] = (so[r.h] || 0) + r.w * (r.ph - mu - ha - def[r.a]); so[r.a] = (so[r.a] || 0) + r.w * (r.pa - mu + ha - def[r.h]);
      sd[r.h] = (sd[r.h] || 0) + r.w * (r.pa - mu + ha - off[r.a]); sd[r.a] = (sd[r.a] || 0) + r.w * (r.ph - mu - ha - off[r.h]);
      wo[r.h] = (wo[r.h] || 0) + r.w; wo[r.a] = (wo[r.a] || 0) + r.w;
      if (!r.n) { hs += r.w * ((r.ph - r.pa) - (off[r.h] + def[r.a] - off[r.a] - def[r.h])); hw += r.w; }
    }
    for (const id in cnt) { off[id] = so[id] / (wo[id] + P.prior); def[id] = sd[id] / (wo[id] + P.prior); }
    if (hw && P.H == null) H = hs / hw; // P.H verilmişse ev avantajı sabit tutulur
  }
  // sapmalar (örnek içi; geriye dönük testte ayrıca ölçülür) ve ilk yarı payı
  let w = 0, vm = 0, vt = 0, vh = 0, f1 = 0, ft = 0, wq = 0, vm1 = 0, vt1 = 0, ot = 0, on = 0;
  for (const r of rows) {
    const ha = r.n ? 0 : H / 2, eh = mu + ha + off[r.h] + def[r.a], ea = mu - ha + off[r.a] + def[r.h];
    w += r.w; vm += r.w * ((r.ph - r.pa) - (eh - ea)) ** 2; vt += r.w * ((r.ph + r.pa) - (eh + ea)) ** 2; vh += r.w * ((r.ph - eh) ** 2 + (r.pa - ea) ** 2) / 2;
    on += r.w; if (r.ot) ot += r.w;
    if (r.q) { const h1 = r.q[0][0] + r.q[1][0], a1 = r.q[0][1] + r.q[1][1]; f1 += r.w * (h1 + a1); ft += r.w * (r.ph + r.pa); wq += r.w; }
  }
  const s1 = ft ? f1 / ft : 0.5;
  for (const r of rows) if (r.q) {
    const ha = r.n ? 0 : H / 2, eh = mu + ha + off[r.h] + def[r.a], ea = mu - ha + off[r.a] + def[r.h];
    const h1 = r.q[0][0] + r.q[1][0], a1 = r.q[0][1] + r.q[1][1];
    vm1 += r.w * ((h1 - a1) - s1 * (eh - ea)) ** 2; vt1 += r.w * ((h1 + a1) - s1 * (eh + ea)) ** 2;
  }
  const sd = (v, ww, min) => Math.max(min, Math.sqrt(ww ? v / ww : min * min) * 1.04);
  return { mu, H, off, def, cnt, n: rows.length, sm: sd(vm, w, 8), st: sd(vt, w, 10), sh: sd(vh, w, 7), s1, sm1: sd(vm1, wq, 5.5), st1: sd(vt1, wq, 7), hasQ: wq > 0.3 * w, pOT: on ? ot / on : 0.06 };
}

// k: keskinlik (geriye dönük testte gerçek fark / tahmin edilen fark eğimi)
export function predictB(fit, h, a, neutral = false, k = 1) {
  if (fit.off[h] == null || fit.off[a] == null) return null;
  const ha = neutral ? 0 : fit.H / 2;
  const base = fit.mu, dm = k * ((fit.off[h] + fit.def[a]) - (fit.off[a] + fit.def[h])) / 2, tot = (fit.off[h] + fit.def[a]) + (fit.off[a] + fit.def[h]);
  let eh = base + tot / 2 + dm + ha, ea = base + tot / 2 - dm - ha;
  const otAdd = fit.pOT * (eh + ea) * 0.11; // uzatma: maçın yaklaşık %11'i kadar ek süre
  return { eh, ea, m: eh - ea, t: eh + ea + otAdd, otAdd, sm: fit.sm, st: fit.st, sh: fit.sh, s1: fit.s1, sm1: fit.sm1, st1: fit.st1, hasQ: fit.hasQ };
}
export const pWin = p => cdf(p.m / p.sm);
const half = x => Math.round(x - 0.5) + 0.5; // en yakın buçuklu çizgi

// Bütün marketler: [{ id, name, note?, items: [{ k, label, p }] }]
export function marketsB(p, hn, an, odds = null) {
  const out = [], ph = pWin(p);
  out.push({ id: 'bms', name: 'Maç kazananı', note: 'Uzatma dahil', items: [{ k: 'ms1', label: `${hn} kazanır`, p: ph }, { k: 'ms2', label: `${an} kazanır`, p: 1 - ph }] });
  const sgn = x => (x > 0 ? '+' : x < 0 ? '−' : '') + L(Math.abs(x));
  const hLine = l => ({ a: { k: `h:${l}:1`, label: `${hn} ${sgn(l)}`, p: 1 - cdf((-l - p.m) / p.sm) }, b: { k: `h:${l}:2`, label: `${an} ${sgn(-l)}`, p: cdf((-l - p.m) / p.sm) } });
  const tLine = (l, pre, kk, mean, sd) => ({ a: { k: `${kk}:${l}:u`, label: `${pre}${L(l)} Üst`, p: 1 - cdf((l - mean) / sd) }, b: { k: `${kk}:${l}:a`, label: `${pre}${L(l)} Alt`, p: cdf((l - mean) / sd) } });
  const h0 = half(-p.m), hs = [-9, -6, -3, 0, 3, 6, 9].map(d => h0 + d);
  out.push({ id: 'bhnd', name: 'Handikap', note: `Modelin dengeli gördüğü çizgi: ${hn} ${sgn(h0)}`, items: hs.flatMap(l => { const x = hLine(l); return [x.a, x.b]; }) });
  const t0 = half(p.t), ts = [-12, -8, -4, 0, 4, 8, 12].map(d => t0 + d);
  out.push({ id: 'btot', name: 'Toplam sayı', note: `Model toplamı: ${L(p.t.toFixed(1))}`, items: ts.flatMap(l => { const x = tLine(l, '', 't', p.t, p.st); return [x.a, x.b]; }) });
  for (const [side, nm, e] of [['h', hn, p.eh + p.otAdd / 2], ['a', an, p.ea + p.otAdd / 2]]) {
    const c = half(e);
    out.push({ id: 'btt' + side, name: `${nm} toplam sayı`, note: `Model: ${L(e.toFixed(1))}`, items: [-6, -3, 0, 3, 6].flatMap(d => { const x = tLine(c + d, '', `tt${side}`, e, p.sh); return [{ ...x.a, label: `${nm} ${x.a.label}` }, { ...x.b, label: `${nm} ${x.b.label}` }]; }) });
  }
  if (p.hasQ) {
    const m1 = p.s1 * p.m, t1 = p.s1 * (p.eh + p.ea);
    const p1 = 1 - cdf((0.5 - m1) / p.sm1), p2 = cdf((-0.5 - m1) / p.sm1);
    out.push({ id: 'biy', name: 'İlk yarı sonucu', items: [{ k: 'iy:1', label: `İlk yarı ${hn} önde`, p: p1 }, { k: 'iy:x', label: 'İlk yarı berabere', p: Math.max(0, 1 - p1 - p2) }, { k: 'iy:2', label: `İlk yarı ${an} önde`, p: p2 }] });
    const c = half(t1);
    out.push({ id: 'biyt', name: 'İlk yarı toplam sayı', note: `Model: ${L(t1.toFixed(1))}`, items: [-6, -3, 0, 3, 6].flatMap(d => { const x = tLine(c + d, 'İlk yarı ', 'iyt', t1, p.st1); return [x.a, x.b]; }) });
  }
  if (odds && (odds.sp != null || odds.ou != null)) {
    const items = [];
    if (odds.sp != null) { const x = hLine(odds.sp); items.push(x.a, x.b); }
    if (odds.ou != null) { const x = tLine(odds.ou, 'Toplam ', 't', p.t, p.st); items.push(x.a, x.b); }
    out.splice(1, 0, { id: 'bpiyasa', name: 'Piyasa çizgisinde', note: 'Bahis piyasasındaki ana çizgilere göre modelin olasılığı', items });
  }
  return out;
}

// Seçimin sonucu: g = biten maç
export function gradeB(k, g) {
  const hs = g.home.score, as = g.away.score, m = hs - as, t = hs + as, x = k.split(':');
  if (k === 'ms1') return m > 0; if (k === 'ms2') return m < 0;
  if (x[0] === 'h') { const v = m + +x[1]; return v === 0 ? null : x[2] === '1' ? v > 0 : v < 0; }
  if (x[0] === 't') return x[2] === 'u' ? t > +x[1] : t < +x[1];
  if (x[0] === 'tth' || x[0] === 'tta') { const v = x[0] === 'tth' ? hs : as; return x[2] === 'u' ? v > +x[1] : v < +x[1]; }
  if (!g.q) return null;
  const h1 = g.q[0][0] + g.q[1][0], a1 = g.q[0][1] + g.q[1][1];
  if (x[0] === 'iy') return x[1] === '1' ? h1 > a1 : x[1] === '2' ? h1 < a1 : h1 === a1;
  if (x[0] === 'iyt') return x[2] === 'u' ? h1 + a1 > +x[1] : h1 + a1 < +x[1];
  return null;
}

// Geriye dönük test: her maç yalnızca kendisinden önceki maçlarla tahmin edilir
export function backtestB(games, P = BP, minPrior = 60, minTeam = 4) {
  const gs = games.filter(g => !g.prev || true).sort((a, b) => a.t - b.t);
  const rows = []; let fit = null, day = '';
  for (let i = 0; i < gs.length; i++) {
    const g = gs[i]; if (g.prev || i < minPrior) continue;
    const d = new Date(g.t).toISOString().slice(0, 10);
    if (d !== day) { fit = fitB(gs.slice(0, i), +new Date(d + 'T00:00:00Z'), P); day = d; }
    if ((fit.cnt[g.home.id] || 0) < minTeam || (fit.cnt[g.away.id] || 0) < minTeam) continue;
    const p = predictB(fit, g.home.id, g.away.id, g.neutral); if (!p) continue;
    rows.push({ g, p, ha: g.neutral ? 0 : fit.H });
  }
  return rows;
}
// keskinlik eğimi: gerçek fark ≈ k × tahmin edilen fark
export function slopeB(rows) {
  let xy = 0, xx = 0; for (const r of rows) { const d = r.p.m - r.ha; xy += d * (r.g.home.score - r.g.away.score - r.ha); xx += d * d; }
  return xx ? Math.max(0.85, Math.min(1.5, xy / xx)) : 1;
}
export function scoreB(rows, k = 1, adj = { bm: 0, bt: 0, fm: 1, ft: 1 }) {
  let n = 0, acc = 0, ll = 0, llB = 0, home = 0, am = 0, at = 0, sm2 = 0, st2 = 0;
  const bins = {}, lad = { h: { n: 0, exp: 0, hit: 0 }, t: { n: 0, exp: 0, hit: 0 } };
  for (const r of rows) home += r.g.home.score > r.g.away.score ? 1 : 0;
  const base = rows.length ? home / rows.length : 0.5;
  for (const r of rows) {
    const g = r.g, m = r.ha + k * (r.p.m - r.ha) + adj.bm, am0 = g.home.score - g.away.score, t0 = g.home.score + g.away.score;
    const pm = m, sm = r.p.sm * adj.fm, st = r.p.st * adj.ft, pt = r.p.t + adj.bt, ph = cdf(pm / sm), y = am0 > 0 ? 1 : 0;
    n++; acc += (ph >= 0.5) === (y === 1) ? 1 : 0; ll -= Math.log(Math.max(1e-9, y ? ph : 1 - ph)); llB -= Math.log(y ? base : 1 - base);
    am += Math.abs(am0 - pm); at += Math.abs(t0 - pt); sm2 += (am0 - pm) ** 2; st2 += (t0 - pt) ** 2;
    const pf = Math.max(ph, 1 - ph), b = Math.min(9, Math.floor(pf * 10)), o = (bins[b] ||= { n: 0, sp: 0, hit: 0 }); o.n++; o.sp += pf; o.hit += (ph >= 0.5) === (y === 1) ? 1 : 0;
    // çizgi merdiveni: model çizgisinden ±3/±6 (handikap) ve ±4/±8 (toplam) uzaktaki seçimler
    for (const d of [3, 6]) { const l = half(-pm) - d, p = 1 - cdf((-l - pm) / sm), v = am0 + l; if (v !== 0) { lad.h.n++; lad.h.exp += p; lad.h.hit += v > 0 ? 1 : 0; } }
    for (const d of [4, 8]) { const l = half(pt) - d, p = 1 - cdf((l - pt) / st); lad.t.n++; lad.t.exp += p; lad.t.hit += t0 > l ? 1 : 0; }
  }
  const N = n || 1;
  return { n, acc: acc / N, ll: ll / N, llBase: llB / N, home: base, maeM: am / N, maeT: at / N, sdM: Math.sqrt(sm2 / N), sdT: Math.sqrt(st2 / N), bins, lad };
}
