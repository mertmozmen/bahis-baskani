// Sürpriz katmanı: modelin favori gördüğü tarafa karşı, sayılarla ölçülebilen "sürpriz sinyalleri".
// Sinyaller yalnızca maçtan ÖNCE bilinen veriden hesaplanır; ağırlıkları geçmiş maçlarda öğrenilir
// ve işe yarayıp yaramadığı sınanır (çapraz doğrulama). İşe yaramayan sinyal olasılığı değiştirmez.

const DAY = 86400e3;
const clip = (x, a, b) => Math.max(a, Math.min(b, x));
const avg = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
const logit = p => Math.log(p / (1 - p));
const sigm = z => 1 / (1 + Math.exp(-z));

export function teamIndex(events) {
  const idx = new Map();
  for (const e of events) for (const s of [e.home, e.away]) { let a = idx.get(s.id); if (!a) idx.set(s.id, a = []); a.push(e); }
  for (const a of idx.values()) a.sort((x, y) => x.t - y.t);
  return idx;
}
// t anından önceki son n maç (en yeni başta)
function before(idx, id, t, n = 20) {
  const a = idx.get(id) || []; let lo = 0, hi = a.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (a[mid].t < t) lo = mid + 1; else hi = mid; }
  return a.slice(Math.max(0, lo - n), lo).reverse();
}
const view = (e, id) => { const home = e.home.id === id, me = home ? e.home : e.away, op = home ? e.away : e.home; return { home, gf: me.score, ga: op.score, pts: me.score > op.score ? 3 : me.score === op.score ? 1 : 0, t: e.t, on: op.name, lg: e.lg }; };

// Bir takımın maç öncesi profili
export function profile(idx, id, t) {
  const ms = before(idx, id, t, 20).map(e => view(e, id));
  const hm = ms.filter(m => m.home).slice(0, 10), aw = ms.filter(m => !m.home).slice(0, 10), l5 = ms.slice(0, 5);
  let unbeaten = 0; for (const m of ms) { if (m.pts === 0) break; unbeaten++; }
  let winless = 0; for (const m of ms) { if (m.pts === 3) break; winless++; }
  let wins = 0; for (const m of ms) { if (m.pts !== 3) break; wins++; }
  return {
    n: ms.length, ppg: avg(ms.map(m => m.pts)), ppg5: avg(l5.map(m => m.pts)), n5: l5.length,
    gd5: avg(l5.map(m => m.gf - m.ga)), gd: avg(ms.map(m => m.gf - m.ga)),
    home: { n: hm.length, ppg: avg(hm.map(m => m.pts)), w: hm.filter(m => m.pts === 3).length, d: hm.filter(m => m.pts === 1).length, l: hm.filter(m => m.pts === 0).length },
    away: { n: aw.length, ppg: avg(aw.map(m => m.pts)), w: aw.filter(m => m.pts === 3).length, d: aw.filter(m => m.pts === 1).length, l: aw.filter(m => m.pts === 0).length },
    rest: ms.length ? (t - ms[0].t) / DAY : null, last: ms[0] || null, unbeaten, winless, wins,
    load: ms.filter(m => t - m.t <= 15 * DAY).length, // son 15 günde oynadığı maç
  };
}

// Aralarındaki maçlar: anahtar "küçükId-büyükId", en yeni başta
export function h2hIndex(events) {
  const ix = new Map();
  for (const e of events) { const k = [e.home.id, e.away.id].sort().join('-'); let a = ix.get(k); if (!a) ix.set(k, a = []); a.push(e); }
  for (const a of ix.values()) a.sort((x, y) => y.t - x.t);
  return (a, b, t, n = 6) => (ix.get([a, b].sort().join('-')) || []).filter(e => e.t < t && t - e.t < 6 * 365 * DAY).slice(0, n);
}

// Sinyaller: hepsi "sürpriz yapacak taraf" (düşük olasılıklı taraf) lehine pozitif
export function features(m, pr, idx, nextOf, h2hOf) {
  const favHome = pr.ms1 >= pr.ms2;
  const fav = favHome ? m.home : m.away, dog = favHome ? m.away : m.home;
  const pFav = favHome ? pr.ms1 : pr.ms2, pDog = favHome ? pr.ms2 : pr.ms1;
  const F = profile(idx, fav.id, m.t), D = profile(idx, dog.id, m.t);
  const dv = favHome ? D.away : D.home, fv = favHome ? F.home : F.away; // bu maçtaki saha konumları
  const x = {};
  // 1) saha: takıma özgü iç/dış saha farkı (model yalnızca genel ev avantajını bilir)
  x.saha = (dv.n >= 4 && D.n >= 8 ? dv.ppg - D.ppg : 0) + (fv.n >= 4 && F.n >= 8 ? F.ppg - fv.ppg : 0);
  // 2) moral: son 5 maçın, takımın kendi son 20 ortalamasına göre farkı (ikisi arası)
  x.moral = (D.n5 >= 4 && D.n >= 8 ? D.ppg5 - D.ppg : 0) - (F.n5 >= 4 && F.n >= 8 ? F.ppg5 - F.ppg : 0);
  // 3) dinlenme: gün farkı (±4 ile sınırlı)
  x.dinlenme = D.rest != null && F.rest != null ? clip(Math.min(D.rest, 9) - Math.min(F.rest, 9), -4, 4) : 0;
  // 4) yoğunluk: son 15 günde maç sayısı farkı
  x.yogunluk = clip(F.load - D.load, -3, 3);
  // 5) favorinin önünde 4 gün içinde başka maç var mı (rotasyon ihtimali) — sürpriz tarafın varsa tersine sayılır
  const nf = nextOf ? nextOf(fav.id, m.t) : null, nd = nextOf ? nextOf(dog.id, m.t) : null;
  x.sonraki = (nf != null && nf <= 4.2 ? 1 : 0) - (nd != null && nd <= 4.2 ? 1 : 0);
  // 6) ev: sürpriz taraf ev sahibi mi
  x.ev = favHome ? 0 : 1;
  // 7) aralarındaki son maçlar: sürpriz tarafın puan üstünlüğü (az maçta sıfıra çekilir)
  const hm = h2hOf ? h2hOf(fav.id, dog.id, m.t) : []; let dw = 0, dd = 0, dl = 0;
  for (const e of hm) { const d = e.home.id === dog.id ? e.home.score - e.away.score : e.away.score - e.home.score; if (d > 0) dw++; else if (d === 0) dd++; else dl++; }
  const h2h = { n: hm.length, dw, dd, dl };
  x.h2h = hm.length >= 2 ? (dw - dl) / (hm.length + 2) : 0;
  return { x, favHome, fav, dog, pFav, pDog, F, D, dv, fv, nf, nd, h2h };
}
export const FKEYS = ['saha', 'moral', 'dinlenme', 'yogunluk', 'sonraki', 'ev', 'h2h'];

// Lojistik regresyon (ridge), taban: logit(model olasılığı)
function fitLogit(X, y, lambda = 2) {
  const n = X.length, k = X[0].length; const w = new Array(k).fill(0); w[1] = 1; // w0 sabit, w1 logit(p)
  for (let it = 0; it < 400; it++) {
    const g = new Array(k).fill(0), H = Array.from({ length: k }, () => new Array(k).fill(0));
    for (let i = 0; i < n; i++) {
      const p = sigm(X[i].reduce((s, v, j) => s + v * w[j], 0)), d = p - y[i], q = p * (1 - p);
      for (let j = 0; j < k; j++) { g[j] += d * X[i][j]; for (let l = 0; l <= j; l++) H[j][l] += q * X[i][j] * X[i][l]; }
    }
    for (let j = 2; j < k; j++) { g[j] += lambda * w[j]; H[j][j] += lambda; }
    for (let j = 0; j < k; j++) { H[j][j] += 1e-6; for (let l = j + 1; l < k; l++) H[j][l] = H[l][j]; }
    const step = solve(H, g); let mx = 0;
    for (let j = 0; j < k; j++) { w[j] -= step[j]; mx = Math.max(mx, Math.abs(step[j])); }
    if (mx < 1e-7) break;
  }
  return w;
}
function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r;
    [M[i], M[p]] = [M[p], M[i]];
    for (let r = i + 1; r < n; r++) { const f = M[r][i] / M[i][i]; for (let c = i; c <= n; c++) M[r][c] -= f * M[i][c]; }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) { let s = M[i][n]; for (let c = i + 1; c < n; c++) s -= M[i][c] * x[c]; x[i] = s / M[i][i]; }
  return x;
}
const ll = (p, y) => -Math.log(Math.max(1e-9, y ? p : 1 - p));

// rows: [{ x, pDog, y }] — y: sürpriz taraf kazandı mı
export function learn(rows, keys = FKEYS) {
  const sd = {}; for (const k of keys) { const v = rows.map(r => r.x[k]); const mu = avg(v); sd[k] = Math.sqrt(avg(v.map(a => (a - mu) ** 2))) || 1; }
  const vec = (r, ks) => [1, logit(clip(r.pDog, 0.01, 0.99)), ...ks.map(k => r.x[k] / sd[k])];
  // çapraz doğrulama: tarihe göre 5 blok
  const cv = ks => {
    let a = 0; const K = 5, n = rows.length;
    for (let f = 0; f < K; f++) {
      const te = rows.filter((_, i) => Math.floor(i * K / n) === f), tr = rows.filter((_, i) => Math.floor(i * K / n) !== f);
      const w = fitLogit(tr.map(r => vec(r, ks)), tr.map(r => r.y));
      for (const r of te) a += ll(sigm(vec(r, ks).reduce((s, v, j) => s + v * w[j], 0)), r.y);
    }
    return a / n;
  };
  const raw = avg(rows.map(r => ll(r.pDog, r.y))), base = cv([]);
  // ileri seçim: yalnızca çapraz doğrulamada kaybı düşüren sinyaller kalır
  let chosen = [], best = base; const single = {};
  for (const k of keys) single[k] = cv([k]) - base;
  for (;;) {
    let pick = null, bv = best;
    for (const k of keys) { if (chosen.includes(k)) continue; const v = cv([...chosen, k]); if (v < bv - 2e-4) { bv = v; pick = k; } }
    if (!pick) break; chosen.push(pick); best = bv;
  }
  const w = fitLogit(rows.map(r => vec(r, chosen)), rows.map(r => r.y));
  const coef = {}; chosen.forEach((k, i) => coef[k] = w[i + 2] / sd[k]);
  const all = fitLogit(rows.map(r => vec(r, keys)), rows.map(r => r.y));
  const coefAll = {}; keys.forEach((k, i) => coefAll[k] = all[i + 2] / sd[k]);
  return { n: rows.length, raw, base, best, chosen, single, a: w[0], b: w[1], coef, coefAll, sd };
}
export function adjust(model, pDog, x) {
  let z = model.a + model.b * logit(clip(pDog, 0.01, 0.99));
  for (const k in model.coef) z += model.coef[k] * x[k];
  return sigm(z);
}

// Gerekçeler: sürpriz lehine (pro) ve aleyhine (con) kısa, sayıya dayalı cümleler
export function reasons(f) {
  const { F, D, dv, fv, fav, dog, favHome } = f; const pro = [], con = [];
  const rec = v => `${v.w}G ${v.d}B ${v.l}M`;
  const dogWhere = favHome ? 'deplasmanda' : 'iç sahada', favWhere = favHome ? 'iç sahada' : 'deplasmanda';
  if (dv.n >= 4 && dv.ppg >= 1.8) pro.push({ k: 'saha', t: `${dog.name} ${dogWhere} güçlü: son ${dv.n} maçta ${rec(dv)}.` });
  else if (dv.n >= 4 && dv.ppg <= 0.8) con.push({ k: 'saha', t: `${dog.name} ${dogWhere} zayıf: son ${dv.n} maçta ${rec(dv)}.` });
  if (fv.n >= 4 && fv.ppg <= 1.3) pro.push({ k: 'saha', t: `${fav.name} ${favWhere} zorlanıyor: son ${fv.n} maçta ${rec(fv)}.` });
  else if (fv.n >= 4 && fv.ppg >= 2.3) con.push({ k: 'saha', t: `${fav.name} ${favWhere} çok sağlam: son ${fv.n} maçta ${rec(fv)}.` });
  const p5 = P => Math.round(P.ppg5 * P.n5);
  if (D.unbeaten >= 4) pro.push({ k: 'moral', t: `${dog.name} ${D.unbeaten} maçtır yenilmiyor.` });
  else if (D.n5 >= 4 && D.n >= 8 && D.ppg5 - D.ppg >= 0.5) pro.push({ k: 'moral', t: `${dog.name} yükselişte: son ${D.n5} maçta ${p5(D)} puan.` });
  if (D.winless >= 4) con.push({ k: 'moral', t: `${dog.name} ${D.winless} maçtır kazanamıyor.` });
  if (F.winless >= 2) pro.push({ k: 'moral', t: `${fav.name} son ${F.winless} maçını kazanamadı.` });
  else if (F.n5 >= 4 && F.n >= 8 && F.ppg5 - F.ppg <= -0.5) pro.push({ k: 'moral', t: `${fav.name} düşüşte: son ${F.n5} maçta ${p5(F)} puan.` });
  if (F.wins >= 4) con.push({ k: 'moral', t: `${fav.name} ${F.wins} maçtır kazanıyor.` });
  if (D.rest != null && F.rest != null) {
    const dr = Math.round(D.rest), fr = Math.round(F.rest);
    if (D.rest - F.rest >= 2 && F.rest <= 4.5) pro.push({ k: 'dinlenme', t: `${fav.name} ${fr} gün önce oynadı; ${dog.name} ${dr} gündür dinleniyor.` });
    else if (F.rest - D.rest >= 2 && D.rest <= 4.5) con.push({ k: 'dinlenme', t: `${dog.name} ${dr} gün önce oynadı; ${fav.name} ${fr} gündür dinleniyor.` });
  }
  if (F.load >= 5 && F.load - D.load >= 2) pro.push({ k: 'dinlenme', t: `${fav.name} son 15 günde ${F.load} maç oynadı.` });
  if (f.nf != null && f.nf <= 4.2 && !(f.nd != null && f.nd <= 4.2)) pro.push({ k: 'sonraki', t: `${fav.name} ${Math.max(1, Math.round(f.nf))} gün sonra yeniden sahada; rotasyon ihtimali var.` });
  const h = f.h2h;
  if (h && h.n >= 3) {
    if (h.dw + h.dd >= h.n * 0.67 && h.dw >= 1) pro.push({ k: 'h2h', t: `Aralarındaki son ${h.n} maçta ${dog.name}: ${h.dw}G ${h.dd}B ${h.dl}M.` });
    else if (h.dl >= h.n * 0.8) con.push({ k: 'h2h', t: `Aralarındaki son ${h.n} maçta ${fav.name}: ${h.dl}G ${h.dd}B ${h.dw}M.` });
  }
  return { pro, con };
}
