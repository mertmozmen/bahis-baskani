// Bahis Başkanı — maç içi model. Hem tarayıcıda (canlı ekran) hem derlemede (geçmiş maçlarla sınama) çalışır.
// Maç öncesi gol beklentisi kalan süreye bölünür; skor, kırmızı kart ve isabetli şut dengesine göre düzeltilir.
import { poisArr } from './model.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const L = x => String(x).replace('.', ',');
const H1 = 47, H2 = 50; // uzatmalarla birlikte yarıların etkin süresi (dk)

// ESPN skor tablosu kaydını sade duruma çevirir
export function parseEvent(e) {
  const c = e.competitions[0], st = c.status || {}, ty = st.type || {};
  const side = ha => {
    const x = c.competitors.find(z => z.homeAway === ha) || {};
    const s = Object.fromEntries((x.statistics || []).map(q => [q.name, parseFloat(q.displayValue)]));
    const num = v => Number.isFinite(v) ? v : null;
    return { id: x.team?.id, n: x.team?.displayName, logo: x.team?.logo || null, score: parseInt(x.score, 10) || 0, sh: num(s.totalShots), sot: num(s.shotsOnTarget), cor: num(s.wonCorners), pos: num(s.possessionPct), fc: num(s.foulsCommitted), yc: 0, rc: 0 };
  };
  const h = side('home'), a = side('away'), goals = [];
  for (const d of c.details || []) {
    const t = d.team?.id === h.id ? h : d.team?.id === a.id ? a : null; if (!t) continue;
    if (d.redCard) t.rc++; else if (d.yellowCard) t.yc++;
    if (d.scoringPlay) goals.push({ min: d.clock?.displayValue || '', side: t === h ? 'h' : 'a', pl: d.athletesInvolved?.[0]?.shortName || '', og: !!d.ownGoal, pen: !!d.penaltyKick });
  }
  const period = st.period || 0, ht = ty.name === 'STATUS_HALFTIME';
  let min = Math.floor((st.clock || 0) / 60);
  if (period === 1) min = Math.min(min, 46); else if (period >= 2) min = clamp(min, 45, 94);
  return { id: String(e.id ?? '').replace(/[^A-Za-z0-9_-]/g, ''), date: e.date, state: ty.state || 'pre', done: !!ty.completed, ht, period, min, clock: ht ? 'Devre' : ty.state === 'post' ? 'Bitti' : (st.displayClock || ''), detail: ty.shortDetail || '', h, a, goals };
}

// Kalan gol beklentisi
export function kalan(pre, s) {
  const sh = pre.s ?? 0.44;
  let f1 = 0, f2 = 1 - sh, left = H1 + H2, el = 0;
  if (s.state === 'pre') { f1 = sh; }
  else if (s.ht) { left = H2; el = H1; }
  else if (s.period <= 1) { const r = clamp((H1 - s.min) / H1, 0.02, 1); f1 = sh * r; left = r * H1 + H2; el = H1 - r * H1; }
  else { const r = clamp((45 + H2 - s.min) / H2, 0.03, 1); f2 = (1 - sh) * r; left = r * H2; el = H1 + H2 - left; }
  const done = 1 - f1 - f2; // beklenen gollerin oynanmış payı
  let fh = 1, fa = 1; const why = [];
  // isabetli şut dengesi (maçın en az %15'i oynandıysa)
  if (pre.sot && s.h.sot != null && s.a.sot != null && done >= 0.15) {
    const K = 2.5;
    const kh = clamp(Math.sqrt((s.h.sot + K) / (pre.sot.h * done + K)), 0.75, 1.4), ka = clamp(Math.sqrt((s.a.sot + K) / (pre.sot.a * done + K)), 0.75, 1.4);
    fh *= kh; fa *= ka;
    if (kh >= 1.12) why.push(`${s.h.n} beklenenden fazla isabetli şut çekiyor (${s.h.sot}).`);
    if (ka >= 1.12) why.push(`${s.a.n} beklenenden fazla isabetli şut çekiyor (${s.a.sot}).`);
    if (kh <= 0.88 && ka <= 0.88) why.push('İki takım da beklenenden az isabetli şut çekti.');
  }
  // kırmızı kart
  if (s.h.rc) { fh *= 0.65 ** s.h.rc; fa *= 1.2 ** s.h.rc; why.push(`${s.h.n} ${11 - s.h.rc} kişi.`); }
  if (s.a.rc) { fa *= 0.65 ** s.a.rc; fh *= 1.2 ** s.a.rc; why.push(`${s.a.n} ${11 - s.a.rc} kişi.`); }
  // skor: geride olan taraf daha çok risk alır
  const d = s.h.score - s.a.score;
  if (d < 0) { fh *= 1.08; fa *= 0.95; } else if (d > 0) { fa *= 1.08; fh *= 0.95; }
  return { lh: pre.lh * (f1 + f2) * fh, la: pre.la * (f1 + f2) * fa, l1h: pre.lh * f1 * fh, l1a: pre.la * f1 * fa, left, el, done, why };
}

const tierOf = p => p > 0.86 ? null : p >= 0.70 ? 'yüksek' : p >= 0.55 ? 'orta' : p >= 0.30 ? 'düşük' : null;

// Öneriler: her biri { g: grup, label, p, tier, chk?(sonuç) }
export function oneriler(pre, s, names = {}) {
  const k = kalan(pre, s), N = 9;
  const ph = poisArr(k.lh, N), pa = poisArr(k.la, N);
  const hn = names.h || s.h.n || 'Ev sahibi', an = names.a || s.a.n || 'Deplasman';
  const out = []; const add = (g, label, p, chk) => { if (p > 0.001 && p < 0.999) out.push({ g, label, p, tier: tierOf(p), chk }); };
  // maç sonucu
  let p1 = 0, px = 0, p2 = 0; const d0 = s.h.score - s.a.score;
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) { const p = ph[i] * pa[j], d = d0 + i - j; if (d > 0) p1 += p; else if (d === 0) px += p; else p2 += p; }
  add('ms', `${hn} kazanır`, p1, r => r.h > r.a); add('ms', 'Beraberlik', px, r => r.h === r.a); add('ms', `${an} kazanır`, p2, r => r.h < r.a);
  add('cs', `${hn} kaybetmez (1-X)`, p1 + px, r => r.h >= r.a); add('cs', `${an} kaybetmez (X-2)`, p2 + px, r => r.h <= r.a);
  // toplam gol
  const T = s.h.score + s.a.score, lam = k.lh + k.la, pt = poisArr(lam, 12);
  let cdf = 0;
  for (let n = 0; n <= 3; n++) { cdf += pt[n]; const line = T + n + 0.5; add('au', `${L(line)} Üst`, 1 - cdf, r => r.h + r.a > line); add('au', `${L(line)} Alt`, cdf, r => r.h + r.a < line); }
  // sıradaki gol
  if (lam > 0) { const any = 1 - Math.exp(-lam); add('sg', `Sıradaki gol: ${hn}`, any * k.lh / lam, r => r.next === 'h'); add('sg', `Sıradaki gol: ${an}`, any * k.la / lam, r => r.next === 'a'); }
  // takım golü
  add('tg', `${hn} bir gol daha atar`, 1 - Math.exp(-k.lh), r => r.h > s.h.score); add('tg', `${an} bir gol daha atar`, 1 - Math.exp(-k.la), r => r.a > s.a.score);
  // karşılıklı gol (henüz gerçekleşmediyse)
  if (!(s.h.score > 0 && s.a.score > 0)) {
    const nh = s.h.score > 0 ? 1 : 1 - Math.exp(-k.lh), na = s.a.score > 0 ? 1 : 1 - Math.exp(-k.la);
    add('kg', 'Karşılıklı gol olur', nh * na, r => r.h > 0 && r.a > 0); add('kg', 'Karşılıklı gol olmaz', 1 - nh * na, r => !(r.h > 0 && r.a > 0));
  }
  // ilk yarı (oynanıyorsa)
  if (s.state === 'in' && !s.ht && s.period <= 1 && s.min < 44) { const l1 = k.l1h + k.l1a; add('iy', 'İlk yarıda bir gol daha olur', 1 - Math.exp(-l1), r => r.h1 > T); add('iy', 'İlk yarıda başka gol olmaz', Math.exp(-l1), r => r.h1 === T); }
  // korner ve kart: maç öncesi tempo ile o ana kadarki tempo harmanlanır
  const cnt = (g, ad, cur, pre0, share) => {
    if (cur == null || !pre0) return;
    const expSoFar = pre0 * (1 - share), sc = clamp((cur + 2) / (expSoFar + 2), 0.6, 1.6), rem = pre0 * share * sc, pp = poisArr(rem, 14);
    const base = Math.floor(cur + rem); let c2 = 0; const cum = pp.map(v => (c2 += v));
    for (const line of [base - 0.5, base + 0.5, base + 1.5]) { const need = Math.floor(line - cur); if (need < 0) continue; const under = cum[need] ?? 1; add(g, `${ad} ${L(line)} Üst`, 1 - under); add(g, `${ad} ${L(line)} Alt`, under); }
  };
  const tShare = k.left / (H1 + H2); // kalan süre payı
  if (pre.cor && s.h.cor != null && s.a.cor != null) cnt('kor', 'Korner', s.h.cor + s.a.cor, pre.cor.h + pre.cor.a, tShare);
  // kartların yaklaşık %62'si ikinci yarıda çıkar
  const cShare = s.state === 'pre' ? 1 : s.ht ? 0.62 : s.period <= 1 ? 0.62 + 0.38 * clamp((H1 - s.min) / H1, 0, 1) : 0.62 * clamp((45 + H2 - s.min) / H2, 0.03, 1);
  if (pre.card && s.state !== 'pre') cnt('kart', 'Kart', s.h.yc + s.h.rc + s.a.yc + s.a.rc, pre.card.h + pre.card.a, cShare);
  // güven düzeyine göre: her düzeyde grup başına tek öneri
  const tiers = {};
  for (const t of ['yüksek', 'orta', 'düşük']) {
    const seen = new Set(); tiers[t] = [];
    for (const x of out.filter(x => x.tier === t).sort((a, b) => b.p - a.p)) { if (seen.has(x.g)) continue; seen.add(x.g); tiers[t].push(x); if (tiers[t].length >= 4) break; }
  }
  return { k, all: out, tiers, pr: { p1, px, p2 } };
}
