// Bahis Başkanı — basketbol maç içi model. Hem tarayıcıda (canlı ekran) hem derlemede (çeyrek skorlarıyla sınama) çalışır.
// Maç öncesi fark ve toplam beklentisi kalan süreye indirilir; o ana kadarki skor ve tempo ile harmanlanır.

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const L = x => String(x).replace('.', ',').replace('-', '−');
export const cdf = z => { const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989423 * Math.exp(-z * z / 2); const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; };
const half = x => Math.round(x - 0.5) + 0.5;

// a: toplamda gözlenen tempoya verilen ağırlık, b: farkta gözlenen farka verilen ağırlık, km/kt: belirsizlik ölçeği
// (scripts/ayar-canli-b.mjs ile geçmiş çeyrek skorlarından seçildi)
export const BC = { a: 0.3, b: 0, km: 1, kt: 1 };

// ESPN basketbol skor tablosu kaydını sade duruma çevirir. qLen: çeyrek süresi (dk)
export function parseEventB(e, qLen = 12) {
  const c = e.competitions[0], st = c.status || e.status || {}, ty = st.type || {};
  const side = ha => { const x = c.competitors.find(z => z.homeAway === ha) || {}; return { id: x.team?.id, n: x.team?.displayName, logo: x.team?.logo || null, score: parseInt(x.score, 10) || 0, q: (x.linescores || []).map(l => +l.value || 0) }; };
  const h = side('home'), a = side('away'), per = st.period || 0, reg = 4 * qLen, ht = ty.name === 'STATUS_HALFTIME';
  const dc = String(st.displayClock || ''), saat = dc && !dc.includes(':') ? '0:' + String(Math.floor(+dc || 0)).padStart(2, '0') : dc; // son dakikada ESPN "23.9" verir
  let rem = reg;
  if (ty.state === 'in') rem = ht ? reg / 2 : per <= 4 ? (4 - per) * qLen + Math.min(qLen, (st.clock || 0) / 60) : Math.min(5, (st.clock || 0) / 60);
  else if (ty.state === 'post') rem = 0;
  return { id: 'e' + String(e.id ?? '').replace(/[^A-Za-z0-9_-]/g, ''), sp: 'b', date: e.date, state: ty.state || 'pre', done: !!ty.completed, ht, period: per, ot: per > 4, rem, reg,
    clock: ty.state === 'post' ? 'Bitti' : ht ? 'Devre' : per > 4 ? `Uz. ${saat}` : per ? `${per}. çeyrek ${saat}` : '', h, a };
}

// Kalan süre için beklenti. pre: { m, t, sm, st } (maç öncesi fark, toplam ve sapmaları); s: { h:{score}, a:{score}, rem, reg, ot }
export function kalanB(pre, s) {
  const d = s.h.score - s.a.score, S = s.h.score + s.a.score;
  if (s.ot) { // uzatma: 5 dakikalık kısa maç, güç farkının etkisi küçük
    const r = clamp(s.rem / 5, 0.05, 1), u = 5 / s.reg;
    return { r, el: 1, em: d + pre.m * u * r, et: S + pre.t * u * r, sdm: Math.max(1.2, pre.sm * Math.sqrt(u * r) * BC.km), sdt: Math.max(1.5, pre.st * Math.sqrt(u * r) * BC.kt), why: [] };
  }
  const r = clamp(s.rem / s.reg, 0.004, 1), el = 1 - r, why = [];
  // toplam: kalan süre × (maç öncesi beklenti ile o ana kadarki tempo arasında ağırlıklı ortalama)
  const tKalan = r * ((1 - BC.a * el) * pre.t + BC.a * S);
  // fark: gözlenen fark, takım gücü hakkında da bilgi taşır
  const mKalan = r * ((1 - BC.b * el) * pre.m + BC.b * d);
  if (el >= 0.2) {
    const tempo = S / el;
    if (tempo >= pre.t + 12) why.push(`Tempo beklenenden yüksek: bu hızla maç ${L(Math.round(tempo))} sayıya gider (maç öncesi beklenti ${L(Math.round(pre.t))}).`);
    else if (tempo <= pre.t - 12) why.push(`Tempo beklenenden düşük: bu hızla maç ${L(Math.round(tempo))} sayıda biter (maç öncesi beklenti ${L(Math.round(pre.t))}).`);
    const bekFark = pre.m * el;
    if (Math.abs(d - bekFark) >= 10) why.push(`${d > bekFark ? (s.h.n || 'Ev sahibi') : (s.a.n || 'Deplasman')} maç öncesi beklentiye göre ${L(Math.round(Math.abs(d - bekFark)))} sayı önde gidiyor.`);
  }
  return { r, el, em: d + mKalan, et: S + tKalan, sdm: Math.max(1.2, pre.sm * Math.sqrt(r) * BC.km), sdt: Math.max(1.5, pre.st * Math.sqrt(r) * BC.kt), why };
}

const tierOf = p => p > 0.86 ? null : p >= 0.70 ? 'yüksek' : p >= 0.55 ? 'orta' : p >= 0.30 ? 'düşük' : null;

// Öneriler: her biri { g, label, p, tier, chk(sonuç {h, a}) }
export function onerilerB(pre, s, names = {}) {
  const k = kalanB(pre, s), hn = names.h || s.h.n || 'Ev sahibi', an = names.a || s.a.n || 'Deplasman';
  const out = [], add = (g, label, p, chk) => { if (p > 0.001 && p < 0.999) out.push({ g, label, p, tier: tierOf(p), chk }); };
  const p1 = cdf(k.em / k.sdm);
  add('ms', `${hn} kazanır`, p1, r => r.h > r.a); add('ms', `${an} kazanır`, 1 - p1, r => r.h < r.a);
  // handikap: beklenen maç sonu farkının çevresindeki çizgiler
  const adim = Math.max(1, Math.round(0.4 * k.sdm)), h0 = half(-k.em);
  for (const x of [-2, -1, 0, 1, 2]) {
    const l = h0 + x * adim, p = 1 - cdf((-l - k.em) / k.sdm); // ev sahibi l handikapla
    add('hnd', `${hn} ${l > 0 ? '+' : ''}${L(l)}`, p, r => r.h - r.a + l > 0); add('hnd', `${an} ${-l > 0 ? '+' : ''}${L(-l)}`, 1 - p, r => r.h - r.a + l < 0);
  }
  // toplam sayı
  const adimT = Math.max(1, Math.round(0.4 * k.sdt)), t0 = half(k.et), S = s.h.score + s.a.score;
  for (const x of [-2, -1, 0, 1, 2]) {
    const l = t0 + x * adimT; if (l <= S) continue; const p = 1 - cdf((l - k.et) / k.sdt);
    add('tot', `Toplam ${L(l)} Üst`, p, r => r.h + r.a > l); add('tot', `Toplam ${L(l)} Alt`, 1 - p, r => r.h + r.a < l);
  }
  const tiers = { 'yüksek': [], orta: [], 'düşük': [] };
  // her gruptan en fazla iki öneri; yükseklerde olasılığı düşük (oranı yüksek) olan öne alınır
  for (const t of Object.keys(tiers)) {
    const xs = out.filter(o => o.tier === t).sort((a, b) => t === 'düşük' ? a.p - b.p : a.p - b.p), say = {};
    for (const o of xs) { say[o.g] = (say[o.g] || 0) + 1; if (say[o.g] <= 2) tiers[t].push(o); }
  }
  return { k, pr: { p1, p2: 1 - p1 }, all: out, tiers };
}
