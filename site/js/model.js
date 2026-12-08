// Bahis Başkanı — tahmin motoru (hem derleme betiğinde hem tarayıcıda çalışır)
// Çekirdek: zaman ağırlıklı, rakip gücüne göre düzeltilmiş Poisson gol modeli.
// Maç; ilk yarı ve ikinci yarı ev/deplasman golleri olarak 4 boyutlu bir dağılıma açılır,
// bütün skor tabanlı marketler ve aynı maç kombineleri bu tek dağılımdan hesaplanır.

export const PARAMS = { halfLife: 270, prior: 4, blend: 0.6, rho: -0.05, G: 6, gamma: 1.3 };

const DAY = 86400e3;

// ---- Genel oran uydurma: beklenen = taban(ev/dep) × hücum_i × savunma_j ----
export function fitRates(matches, asOf, getH, getA, P = PARAMS) {
  const rows = [];
  let sw = 0, sh = 0, sa = 0;
  for (const m of matches) {
    const t = m.t ?? +new Date(m.date);
    if (t >= asOf) continue;
    const yh = getH(m), ya = getA(m);
    if (yh == null || ya == null) continue;
    const w = Math.pow(0.5, (asOf - t) / (P.halfLife * DAY));
    rows.push({ h: m.home.id, a: m.away.id, yh, ya, w });
    sw += w; sh += w * yh; sa += w * ya;
  }
  const H = sw ? sh / sw : 1.4, A = sw ? sa / sw : 1.1;
  const att = {}, def = {};
  for (const r of rows) { att[r.h] = att[r.a] = 1; def[r.h] = def[r.a] = 1; }
  const k = P.prior * (H + A) / 2;
  for (let it = 0; it < 40; it++) {
    const an = {}, ad = {}, dn = {}, dd = {};
    for (const r of rows) {
      an[r.h] = (an[r.h] || 0) + r.w * r.yh; ad[r.h] = (ad[r.h] || 0) + r.w * H * def[r.a];
      an[r.a] = (an[r.a] || 0) + r.w * r.ya; ad[r.a] = (ad[r.a] || 0) + r.w * A * def[r.h];
      dn[r.h] = (dn[r.h] || 0) + r.w * r.ya; dd[r.h] = (dd[r.h] || 0) + r.w * A * att[r.a];
      dn[r.a] = (dn[r.a] || 0) + r.w * r.yh; dd[r.a] = (dd[r.a] || 0) + r.w * H * att[r.h];
    }
    for (const id in att) { att[id] = (an[id] + k) / (ad[id] + k); def[id] = (dn[id] + k) / (dd[id] + k); }
  }
  return { H, A, att, def, n: rows.length };
}

// Gol hedefi: gerçek gol ile isabetli şuttan türetilen "beklenen gol" karışımı
export function goalTargets(matches, P = PARAMS) {
  let g = 0, s = 0;
  for (const m of matches) if (m.home.stats?.sot != null && m.away.stats?.sot != null) { g += m.home.score + m.away.score; s += m.home.stats.sot + m.away.stats.sot; }
  const conv = s ? g / s : 0.3;
  const y = (side) => side.stats?.sot != null ? (1 - P.blend) * side.score + P.blend * side.stats.sot * conv : side.score;
  return { conv, getH: m => y(m.home), getA: m => y(m.away) };
}

export function fitLeague(matches, asOf, P = PARAMS, lite = false) {
  const past = matches.filter(m => (m.t ?? +new Date(m.date)) < asOf);
  const gt = goalTargets(past, P);
  const goals = fitRates(past, asOf, gt.getH, gt.getA, P);
  // gerçek gol ortalamasına ölçekle (karışım hedefi ortalamayı kaydırabilir)
  let sw = 0, gh = 0, ga = 0, g1 = 0, gt2 = 0;
  const tHalf = {};
  for (const m of past) {
    const w = Math.pow(0.5, (asOf - (m.t ?? +new Date(m.date))) / (P.halfLife * DAY));
    sw += w; gh += w * m.home.score; ga += w * m.away.score;
    if (m.home.ht != null) {
      const f = m.home.ht + m.away.ht, t = m.home.score + m.away.score;
      g1 += w * f; gt2 += w * t;
      for (const id of [m.home.id, m.away.id]) { const o = (tHalf[id] ||= { f: 0, t: 0 }); o.f += w * f; o.t += w * t; }
    }
  }
  if (sw) { goals.H = gh / sw; goals.A = ga / sw; }
  const s = gt2 ? g1 / gt2 : 0.44;
  const half = {};
  for (const id in tHalf) half[id] = (tHalf[id].f + s * 25) / (tHalf[id].t + 25);
  if (lite) return { goals, s, half, conv: gt.conv };
  const st = k => fitRates(past, asOf, m => m.home.stats?.[k] ?? null, m => m.away.stats?.[k] ?? null, P);
  const cards = fitRates(past, asOf, m => m.home.stats ? (m.home.stats.yc || 0) + (m.home.stats.rc || 0) : null, m => m.away.stats ? (m.away.stats.yc || 0) + (m.away.stats.rc || 0) : null, P);
  const disp = (fn) => { // toplamın varyans/ortalama oranı
    const xs = past.map(fn).filter(x => x != null); if (xs.length < 30) return 1;
    const mu = xs.reduce((a, b) => a + b, 0) / xs.length; const v = xs.reduce((a, b) => a + (b - mu) ** 2, 0) / (xs.length - 1);
    return Math.max(1, v / mu);
  };
  return {
    goals, s, half, conv: gt.conv,
    cor: st('cor'), sh: st('sh'), sot: st('sot'), fc: st('fc'), cards,
    phiCor: disp(m => m.home.stats?.cor != null ? m.home.stats.cor + m.away.stats.cor : null),
    phiCard: disp(m => m.home.stats ? (m.home.stats.yc || 0) + (m.home.stats.rc || 0) + (m.away.stats.yc || 0) + (m.away.stats.rc || 0) : null),
  };
}

export const rate = (fit, h, a) => ({
  h: fit.H * (fit.att[h] ?? 1) * (fit.def[a] ?? 1),
  a: fit.A * (fit.att[a] ?? 1) * (fit.def[h] ?? 1),
});

export function predictGoals(fit, h, a, P = PARAMS) {
  const r = rate(fit.goals, h, a);
  const s = ((fit.half[h] ?? fit.s) + (fit.half[a] ?? fit.s)) / 2;
  // keskinlik: iki takım arasındaki güç farkı (genel ev avantajı hariç) gamma ile büyütülür;
  // küçültme (prior) farkları bastırdığı için geriye dönük testte ayarlanır
  const g = (P.gamma ?? 1) - 1;
  if (g) { const k = Math.exp(g * (Math.log(r.h / r.a) - Math.log(fit.goals.H / fit.goals.A)) / 2); r.h *= k; r.a /= k; }
  return { lh: Math.min(4.5, Math.max(0.15, r.h)), la: Math.min(4.5, Math.max(0.15, r.a)), s };
}

// ---- Dağılımlar ------------------------------------------------------------
export function poisArr(l, n) {
  const p = new Array(n + 1); let v = Math.exp(-l), sum = 0;
  for (let i = 0; i <= n; i++) { p[i] = v; sum += v; v *= l / (i + 1); }
  p[n] += Math.max(0, 1 - sum);
  return p;
}

// 4 boyutlu durum uzayı: (iy ev, iy dep, 2y ev, 2y dep) + Dixon–Coles düşük skor düzeltmesi
export function buildStates(m, P = PARAMS) {
  const G = P.G, N = G + 1, rho = m.rho ?? P.rho;
  const p1 = poisArr(m.lh * m.s, G), p2 = poisArr(m.la * m.s, G), p3 = poisArr(m.lh * (1 - m.s), G), p4 = poisArr(m.la * (1 - m.s), G);
  const n = N ** 4, w = new Float64Array(n), s = new Uint8Array(n * 4);
  let i = 0, tot = 0;
  for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) for (let c = 0; c < N; c++) for (let d = 0; d < N; d++) {
    const H = a + c, A = b + d;
    let tau = 1;
    if (H === 0 && A === 0) tau = 1 - m.lh * m.la * rho; else if (H === 0 && A === 1) tau = 1 + m.lh * rho;
    else if (H === 1 && A === 0) tau = 1 + m.la * rho; else if (H === 1 && A === 1) tau = 1 - rho;
    const v = p1[a] * p2[b] * p3[c] * p4[d] * Math.max(0.01, tau);
    w[i] = v; tot += v; s[i * 4] = a; s[i * 4 + 1] = b; s[i * 4 + 2] = c; s[i * 4 + 3] = d; i++;
  }
  for (let j = 0; j < n; j++) w[j] /= tot;
  return { n, w, s };
}

// ---- Market kataloğu: her seçim (h1,a1,h2,a2) üzerinde bir koşuldur ------------
const R = {}; // key → { label, fn, g }
export const GROUPS = [];
function grp(id, name, sels, tab) { GROUPS.push({ id, name, tab, keys: sels.map(x => x[0]) }); for (const [k, label, fn] of sels) R[k] = { label, fn, g: id }; }
const L = x => String(x).replace('.', ',');

grp('ms', 'Maç Sonucu', [
  ['ms1', 'MS 1', (a, b, c, d) => a + c > b + d], ['msx', 'MS X', (a, b, c, d) => a + c === b + d], ['ms2', 'MS 2', (a, b, c, d) => a + c < b + d]], 'mac');
grp('cs', 'Çifte Şans', [
  ['cs1x', 'Çifte Şans 1-X', (a, b, c, d) => a + c >= b + d], ['cs12', 'Çifte Şans 1-2', (a, b, c, d) => a + c !== b + d], ['csx2', 'Çifte Şans X-2', (a, b, c, d) => a + c <= b + d]], 'mac');
grp('hnd', 'Handikaplı Maç Sonucu', [
  ['hnd1', 'Handikap (0:1) MS 1', (a, b, c, d) => a + c - b - d >= 2], ['hndx1', 'Handikap (0:1) MS X', (a, b, c, d) => a + c - b - d === 1],
  ['hnd2', 'Handikap (1:0) MS 2', (a, b, c, d) => b + d - a - c >= 2], ['hndx2', 'Handikap (1:0) MS X', (a, b, c, d) => b + d - a - c === 1]], 'mac');
{
  const s = [];
  for (const l of [0.5, 1.5, 2.5, 3.5, 4.5]) { s.push([`ust${l * 10}`, `${L(l)} Üst`, (a, b, c, d) => a + b + c + d > l]); s.push([`alt${l * 10}`, `${L(l)} Alt`, (a, b, c, d) => a + b + c + d < l]); }
  grp('au', 'Toplam Gol Alt / Üst', s, 'gol');
}
grp('kg', 'Karşılıklı Gol', [['kgvar', 'KG Var', (a, b, c, d) => a + c > 0 && b + d > 0], ['kgyok', 'KG Yok', (a, b, c, d) => !(a + c > 0 && b + d > 0)]], 'gol');
{
  const s = [];
  for (const l of [0.5, 1.5, 2.5]) { s.push([`evust${l * 10}`, `Ev Sahibi ${L(l)} Üst`, (a, b, c, d) => a + c > l]); s.push([`evalt${l * 10}`, `Ev Sahibi ${L(l)} Alt`, (a, b, c, d) => a + c < l]); }
  grp('evau', 'Ev Sahibi Gol Sayısı', s, 'gol');
  const t = [];
  for (const l of [0.5, 1.5, 2.5]) { t.push([`depust${l * 10}`, `Deplasman ${L(l)} Üst`, (a, b, c, d) => b + d > l]); t.push([`depalt${l * 10}`, `Deplasman ${L(l)} Alt`, (a, b, c, d) => b + d < l]); }
  grp('depau', 'Deplasman Gol Sayısı', t, 'gol');
}
grp('tc', 'Toplam Gol Tek / Çift', [['tek', 'Tek', (a, b, c, d) => (a + b + c + d) % 2 === 1], ['cift', 'Çift', (a, b, c, d) => (a + b + c + d) % 2 === 0]], 'gol');
grp('iy', 'İlk Yarı Sonucu', [['iy1', 'İY 1', (a, b) => a > b], ['iyx', 'İY X', (a, b) => a === b], ['iy2', 'İY 2', (a, b) => a < b]], 'yari');
grp('iyau', 'İlk Yarı Alt / Üst', [
  ['iyust5', 'İY 0,5 Üst', (a, b) => a + b > 0.5], ['iyalt5', 'İY 0,5 Alt', (a, b) => a + b < 0.5],
  ['iyust15', 'İY 1,5 Üst', (a, b) => a + b > 1.5], ['iyalt15', 'İY 1,5 Alt', (a, b) => a + b < 1.5]], 'yari');
grp('iykg', 'İlk Yarı Karşılıklı Gol', [['iykgvar', 'İY KG Var', (a, b) => a > 0 && b > 0], ['iykgyok', 'İY KG Yok', (a, b) => !(a > 0 && b > 0)]], 'yari');
grp('2y', 'İkinci Yarı Sonucu', [['2y1', '2Y 1', (a, b, c, d) => c > d], ['2yx', '2Y X', (a, b, c, d) => c === d], ['2y2', '2Y 2', (a, b, c, d) => c < d]], 'yari');
grp('2yau', 'İkinci Yarı Alt / Üst', [
  ['2yust5', '2Y 0,5 Üst', (a, b, c, d) => c + d > 0.5], ['2yalt5', '2Y 0,5 Alt', (a, b, c, d) => c + d < 0.5],
  ['2yust15', '2Y 1,5 Üst', (a, b, c, d) => c + d > 1.5], ['2yalt15', '2Y 1,5 Alt', (a, b, c, d) => c + d < 1.5]], 'yari');
grp('cokgol', 'En Çok Gol Olan Yarı', [
  ['cg1', '1. Yarı', (a, b, c, d) => a + b > c + d], ['cgx', 'Eşit', (a, b, c, d) => a + b === c + d], ['cg2', '2. Yarı', (a, b, c, d) => a + b < c + d]], 'yari');
{
  const s = [], sg = (x, y) => x > y ? 1 : x === y ? 0 : 2, nm = ['X', '1', '2'];
  for (const i of [1, 0, 2]) for (const j of [1, 0, 2]) s.push([`iyms${nm[i]}${nm[j]}`.toLowerCase(), `İY/MS ${nm[i]}/${nm[j]}`, (a, b, c, d) => sg(a, b) === i && sg(a + c, b + d) === j]);
  grp('iyms', 'İlk Yarı / Maç Sonucu', s, 'yari');
}
grp('yarigol', 'İki Yarıda da Gol', [
  ['hy1', 'Ev sahibi iki yarıda da gol atar', (a, b, c) => a > 0 && c > 0], ['hy2', 'Deplasman iki yarıda da gol atar', (a, b, c, d) => b > 0 && d > 0],
  ['hyt', 'İki yarıda da gol olur', (a, b, c, d) => a + b > 0 && c + d > 0]], 'yari');

// 'skor2-1' gibi kesin skor anahtarları katalog dışında, anında üretilir
export const sel = k => {
  if (R[k]) return R[k];
  const m = /^skor(\d+)-(\d+)$/.exec(k);
  if (m) { const H = +m[1], A = +m[2]; return (R[k] = { label: `Skor ${H}-${A}`, g: 'skor', fn: (a, b, c, d) => a + c === H && b + d === A, dyn: true }); }
  return null;
};
export const labelOf = k => sel(k)?.label || k;

export function probOf(st, keys) {
  const fns = keys.map(k => sel(k).fn); let p = 0; const s = st.s;
  for (let i = 0; i < st.n; i++) {
    const a = s[i * 4], b = s[i * 4 + 1], c = s[i * 4 + 2], d = s[i * 4 + 3];
    let ok = true; for (const f of fns) if (!f(a, b, c, d)) { ok = false; break; }
    if (ok) p += st.w[i];
  }
  return p;
}
export function allProbs(st, only) {
  const out = {}; const keys = only || Object.keys(R).filter(k => !R[k].dyn); const acc = new Float64Array(keys.length); const s = st.s;
  for (let i = 0; i < st.n; i++) {
    const a = s[i * 4], b = s[i * 4 + 1], c = s[i * 4 + 2], d = s[i * 4 + 3], w = st.w[i];
    for (let j = 0; j < keys.length; j++) if (R[keys[j]].fn(a, b, c, d)) acc[j] += w;
  }
  keys.forEach((k, j) => out[k] = acc[j]);
  return out;
}
export function scoreTable(st, top = 8) {
  const m = new Map(); const s = st.s;
  for (let i = 0; i < st.n; i++) { const k = (s[i * 4] + s[i * 4 + 2]) + '-' + (s[i * 4 + 1] + s[i * 4 + 3]); m.set(k, (m.get(k) || 0) + st.w[i]); }
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, top).map(([k, p]) => ({ k, p }));
}

// Aynı maçta birden çok seçimin birlikte gerçekleşme olasılığı.
// Bacak türleri: {t:'s',k}  skor koşulu · {t:'pg',side:'h'|'a',q}  oyuncu gol atar (takım golünün q payı)
//               {t:'i',p}  skordan bağımsız sayılan seçim (korner, kart, şut…)
export function jointProb(st, legs) {
  const fns = legs.filter(l => l.t === 's').map(l => sel(l.k).fn);
  const pgs = legs.filter(l => l.t === 'pg');
  let indep = 1; for (const l of legs) if (l.t === 'i') indep *= l.p;
  let p = 0; const s = st.s;
  for (let i = 0; i < st.n; i++) {
    const a = s[i * 4], b = s[i * 4 + 1], c = s[i * 4 + 2], d = s[i * 4 + 3];
    let ok = true; for (const f of fns) if (!f(a, b, c, d)) { ok = false; break; }
    if (!ok) continue;
    let v = st.w[i];
    for (const g of pgs) { const n = g.side === 'h' ? a + c : b + d; v *= 1 - Math.pow(1 - g.q, n); if (v === 0) break; }
    p += v;
  }
  return p * indep;
}

// Sayım marketleri (korner, kart): negatif binom; phi ≈ 1 ise Poisson
export function countOver(mean, phi, line) {
  const kmax = Math.floor(line); let cdf = 0;
  if (phi <= 1.03) { let v = Math.exp(-mean); for (let k = 0; k <= kmax; k++) { cdf += v; v *= mean / (k + 1); } }
  else {
    const r = mean / (phi - 1), q = 1 / phi; let v = Math.pow(q, r);
    for (let k = 0; k <= kmax; k++) { cdf += v; v *= (k + r) / (k + 1) * (1 - q); }
  }
  return Math.min(1, Math.max(0, 1 - cdf));
}
export const poisAtLeast = (l, k) => { let v = Math.exp(-l), cdf = 0; for (let i = 0; i < k; i++) { cdf += v; v *= l / (i + 1); } return Math.max(0, 1 - cdf); };

export const fair = p => p > 0 ? 1 / p : 99;
export const COR_LINES = [7.5, 8.5, 9.5, 10.5, 11.5];
export const CARD_LINES = [2.5, 3.5, 4.5, 5.5];
