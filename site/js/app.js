// Bahis Başkanı — arayüz
import { parseEvent, oneriler } from './canli.js';
import { parseEventB, onerilerB, cdf } from './canli-b.js';
import { iddaaYukle, iddaaHazir, basketOlasilik } from './iddaa.js';
import { tabloKur } from './tablo.js';
import { buildStates, allProbs, jointProb, scoreTable, GROUPS, labelOf, sel, countOver, poisAtLeast, COR_LINES, CARD_LINES } from './model.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const tr = (x, d = 2) => x == null ? '–' : Number(x).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = p => p == null ? '–' : '%' + Math.round(p * 100);
const oran = p => p > 0 ? tr(Math.min(99, 1 / p)) : '–';
const pcls = p => p >= 0.7 ? 'y-yuk' : p >= 0.55 ? 'y-ort' : 'y-dus';
const TZ = 'Europe/Istanbul';
const fGun = new Intl.DateTimeFormat('tr-TR', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
const fSaat = new Intl.DateTimeFormat('tr-TR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
const fKisa = new Intl.DateTimeFormat('tr-TR', { timeZone: TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const fTarih = new Intl.DateTimeFormat('tr-TR', { timeZone: TZ, day: '2-digit', month: '2-digit', year: '2-digit' });
const LG = { 'tur.1': 'Süper Lig', 'eng.1': 'Premier Lig', 'esp.1': 'La Liga', 'ita.1': 'Serie A', 'uefa.champions': 'Şampiyonlar Ligi', 'uefa.europa': 'Avrupa Ligi', 'uefa.europa.conf': 'Konferans Ligi' };
const KISA = { 'tur.1': 'SL', 'eng.1': 'PL', 'esp.1': 'LL', 'ita.1': 'SA', 'uefa.champions': 'ŞL', 'uefa.europa': 'AL', 'uefa.europa.conf': 'KL' };
const lgAd = id => LG[id] || 'Lig';
const LIG = {};
let CANLI_LG = Object.keys(LG);
const basket = f => f?.sp === 'b';
const sayi = (x, d = 1) => tr(x, d);
const isaretli = x => (x > 0 ? '+' : x < 0 ? '−' : '') + tr(Math.abs(x), 1);

const cache = {};
const ADIK = /^[A-Za-z0-9_.-]{1,80}$/, guvenliAd = x => ADIK.test(x) && !x.includes('..');
const load = name => (cache[name] ??= (name.split('/').every(guvenliAd) ? fetch(`data/${name}.json`) : Promise.reject(new Error('geçersiz ad'))).then(r => { if (!r.ok) throw new Error(name); return r.json(); }));
const stCache = new Map();
const statesOf = f => { if (!stCache.has(f.id)) stCache.set(f.id, buildStates(f.m)); return stCache.get(f.id); };
const prCache = new Map();
const probsOf = f => { if (!prCache.has(f.id)) prCache.set(f.id, allProbs(statesOf(f))); return prCache.get(f.id); };

const arma = (t, cls = '') => t.logo
  ? `<img class="arma ${cls}" src="${esc(t.logo)}" alt="" loading="lazy">`
  : `<span class="arma arma-yok ${cls}">${esc((t.n || '?').slice(0, 2).toUpperCase())}</span>`;
document.addEventListener('error', e => { if (e.target instanceof HTMLImageElement && e.target.classList.contains('arma')) e.target.style.visibility = 'hidden'; }, true);
const formHtml = s => `<span class="form" title="Son 5 maç (en yeni solda)">${[...(s || '')].map(c => `<i class="${c}"></i>`).join('')}</span>`;

// ---- kupon durumu ---------------------------------------------------------------
let slip = [];
try { slip = JSON.parse(localStorage.getItem('bb-kupon') || '[]'); } catch { slip = []; }
const saveSlip = () => { try { localStorage.setItem('bb-kupon', JSON.stringify(slip)); } catch { /* özel sekme */ } };
const inSlip = key => slip.some(l => l.key === key);
const reg = new Map(); let regN = 0;
function payload(f, key, label, leg, p) { return { key: `${f.id}|${key}`, fid: f.id, match: `${f.home.n} – ${f.away.n}`, date: f.date, label, leg, p }; }
function pickPayload(f, x) {
  if (x.t === 'b') return payload(f, `b:${x.k}`, x.label, { t: 'b', k: x.k, p: x.p }, x.p);
  if (x.t === 's') return payload(f, `s:${x.k}`, x.label, { t: 's', k: x.k }, x.p);
  if (x.t === 'c') return payload(f, `c:${x.st}:${x.dir}:${x.line}`, x.label, { t: 'i', p: x.p }, x.p);
  if (x.t === 'pg' || (x.t === 'p' && x.kind === 'gol')) return payload(f, `p:${x.pid}:gol`, x.label, { t: 'pg', side: x.side, q: x.q }, x.p ?? (1 - Math.exp(-(x.side === 'h' ? f.m.lh : f.m.la) * x.q)));
  return payload(f, `p:${x.pid}:${x.kind}`, x.label, { t: 'i', p: x.p }, x.p);
}
function selAttr(pl) { const id = 'r' + (++regN); reg.set(id, pl); return `data-sel="${esc(id)}" aria-pressed="${inSlip(pl.key)}"`; }
const secBtn = (pl, etiket) => `<button type="button" class="sec ${pcls(pl.p)}${inSlip(pl.key) ? ' secili' : ''}" ${selAttr(pl)}>
  <span class="ad">${etiket ? `<span class="etiket ${etiket === 'güvenli' ? 'yesil' : etiket === 'oyuncu' ? 'mavi' : etiket === 'riskli' || etiket === 'sürpriz' ? 'kirmizi' : 'altin'}">${esc(etiket)}</span> ` : ''}${esc(pl.label)}</span>
  <span class="alt3"><span class="yz">${pct(pl.p)}</span><span class="oran" title="Adil oran">${oran(pl.p)}</span></span><i class="dolgu" style="width:${Math.round(pl.p * 100)}%"></i></button>`;

// Basketbolda aynı maçtaki seçimler: aynı ölçüye (fark, toplam…) bakan seçimler aralık olarak birleştirilir
function basketJoint(legs) {
  const dims = new Map(); let p = 1, karisik = false;
  const koy = (d, yon, sinir, pr) => { if (!dims.has(d)) dims.set(d, { lo: -Infinity, hi: Infinity, pLo: 1, pHi: 1 }); const o = dims.get(d); if (yon > 0) { if (sinir > o.lo) o.lo = sinir; o.pLo = Math.min(o.pLo, pr); } else { if (sinir < o.hi) o.hi = sinir; o.pHi = Math.min(o.pHi, pr); } };
  const iy = new Set();
  for (const l of legs) {
    const k = l.leg.k || '', a = k.split(':');
    if (k === 'ms1') koy('m', 1, 0, l.p); else if (k === 'ms2') koy('m', -1, 0, l.p);
    else if (a[0] === 'h') koy('m', a[2] === '1' ? 1 : -1, -a[1], l.p);
    else if (a[0] === 'iy') { iy.add(a[1]); if (iy.size > 1) return { p: 0, karisik }; p *= l.p; }
    else if (a.length === 3) koy(a[0], a[2] === 'u' ? 1 : -1, +a[1], l.p);
    else p *= l.p;
  }
  if (dims.size + (iy.size ? 1 : 0) > 1) karisik = true;
  for (const o of dims.values()) p *= o.lo >= o.hi ? 0 : Math.max(0, o.pLo + o.pHi - 1);
  return { p, karisik };
}
function slipCalc(fx, secimler = slip) {
  const byF = new Map(), parca = []; for (const l of secimler) { if (!byF.has(l.fid)) byF.set(l.fid, []); byF.get(l.fid).push(l); }
  let p = 1, joint = false, stale = false, conflict = false, karisik = false;
  for (const [fid, legs] of byF) {
    const f = fx.find(x => x.id === fid);
    let v;
    if (!f) { stale = true; v = legs.reduce((a, l) => a * l.p, 1); }
    else if (legs.length === 1) v = legs[0].p;
    else if (basket(f)) { const b = basketJoint(legs); joint = true; if (b.karisik) karisik = true; if (b.p < 1e-6) conflict = true; v = b.p; }
    else { v = jointProb(statesOf(f), legs.map(l => l.leg)); joint = true; if (v < 1e-6) conflict = true; }
    p *= v; parca.push({ f, legs, p: v });
  }
  return { p, joint, stale, conflict, karisik, matches: byF.size, parca };
}
async function renderSlip() {
  const n = slip.length; analizKupon();
  for (const id of ['kuponSayi', 'kuponSayi2']) { const el = $('#' + id); el.textContent = n; el.dataset.n = n; }
  const g = $('#kuponGovde');
  if (!n) { g.innerHTML = `<div class="kupon-bos">Kuponun boş.<br>Maç sayfalarında bir seçime dokun, buraya eklensin; toplam olasılık ve adil oran kendiliğinden hesaplanır.<br><br>Başka yerde yaptığın kuponu girmek için: <a class="altin-link" href="#/analiz" id="kuponAnalizBos">Kuponunu test et ›</a></div>`; return; }
  const { fixtures } = await load('fikstur');
  const c = slipCalc(fixtures);
  g.innerHTML = slip.map((l, i) => `<div class="kl"><span class="m">${esc(l.match)} · ${fKisa.format(new Date(l.date))}</span><span class="s">${esc(l.label)}</span><span class="y ${pcls(l.p)}">${pct(l.p)}</span><button type="button" data-sil="${i}" aria-label="Seçimi kaldır">×</button></div>`).join('') +
    `<div class="ozet"><div><span>Toplam olasılık</span><b class="${pcls(c.p)}">${c.p < 0.01 && c.p > 0 ? '%' + tr(c.p * 100, 1) : pct(c.p)}</b></div><div><span>Adil oran (${n} seçim, ${c.matches} maç)</span><b class="altin">${oran(c.p)}</b></div></div>` +
    (c.conflict ? `<p class="kupon-not uyari">Aynı maçtaki bazı seçimler birlikte gerçekleşemiyor; birini kaldır.</p>` : '') +
    (c.joint ? `<p class="kupon-not">Aynı maçtaki seçimler birbirine bağlı olduğu için çarpılmadı, birlikte gerçekleşme olasılığı hesaplandı.</p>` : '') +
    (c.karisik ? `<p class="kupon-not">Basketbolda aynı maçtan farklı türde seçimler (örneğin kazanan ile toplam sayı) birbirinden bağımsız sayıldı; gerçekte az da olsa bağlıdırlar.</p>` : '') +
    (c.stale ? `<p class="kupon-not">Bazı maçlar listeden çıktı (başlamış ya da bitmiş olabilir); eski olasılıkla sayıldı.</p>` : '') +
    `<p class="kupon-not">Adil oran, modele göre marjsız orandır. Bir bahis sitesindeki toplam oran bunun altındaysa beklenen değer eksidir.</p>
    <button type="button" class="tam dolu" id="kuponAnaliz" style="margin-top:12px">Oranını gir, kuponu değerlendir</button>
    <div class="kupon-eylem"><button type="button" class="tam" id="kuponKopya">Metin olarak kopyala</button><button type="button" class="tam" id="kuponTemizle">Temizle</button></div>`;
}
function toggle(pl) {
  const i = slip.findIndex(l => l.key === pl.key);
  if (i >= 0) { slip.splice(i, 1); toast('Kupondan çıkarıldı'); }
  else { slip.push(pl); toast('Kupona eklendi: ' + pl.label); }
  saveSlip(); renderSlip(); syncSel();
}
function syncSel() { for (const b of document.querySelectorAll('[data-sel]')) { const pl = reg.get(b.dataset.sel); const on = !!pl && inSlip(pl.key); b.classList.toggle('secili', on); b.setAttribute('aria-pressed', on); } for (const b of document.querySelectorAll('[data-kupon]')) { const legs = regMulti.get(b.dataset.kupon) || []; const all = legs.length && legs.every(l => inSlip(l.key)); b.classList.toggle('dolu', all); b.textContent = all ? 'Kuponda ✓' : b.dataset.yazi; } }
const regMulti = new Map();
const multiBtn = (legs, yazi = 'Kuponuma ekle', cls = 'tam') => { const id = 'm' + (++regN); regMulti.set(id, legs); const all = legs.every(l => inSlip(l.key)); return `<button type="button" class="${cls}${all ? ' dolu' : ''}" data-kupon="${esc(id)}" data-yazi="${esc(yazi)}">${all ? 'Kuponda ✓' : esc(yazi)}</button>`; };
let toastT; function toast(m) { const el = $('#bildirim'); el.textContent = m; el.classList.add('acik'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('acik'), 1700); }

function openSlip() { $('#kupon').hidden = false; $('#perde').hidden = false; document.body.style.overflow = 'hidden'; history.pushState({ kupon: 1 }, ''); $('#kuponKapat').focus(); }
function closeSlip(fromPop) { if ($('#kupon').hidden) return; $('#kupon').hidden = true; $('#perde').hidden = true; document.body.style.overflow = ''; if (!fromPop && history.state?.kupon) history.back(); }
addEventListener('popstate', () => closeSlip(true));
addEventListener('keydown', e => { if (e.key === 'Escape') closeSlip(); });

// ---- sayfalar ---------------------------------------------------------------------
let ligFiltre = 'hepsi', bransFiltre = 'hepsi', geceFiltre = false, araQ = '', macLimit = 30;
const fSaatNo = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' });
const geceMi = f => +fSaatNo.format(new Date(f.date)) < 8;
const BRANSLAR = [
  ['hepsi', 'Tümü', ''],
  ['futbol', 'Futbol', '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7.5l4 3-1.5 4.7h-5L8 10.5z"/></svg>'],
  ['basket', 'Basketbol', '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3v18M5.6 5.6c3 2.8 3 10 0 12.8M18.4 5.6c-3 2.8-3 10 0 12.8"/></svg>'],
];
const bransUygun = (f, b) => b === 'hepsi' || (b === 'basket' ? basket(f) : !basket(f));
const katUygun = (f, b = bransFiltre) => bransUygun(f, b) && (!geceFiltre || geceMi(f));
// arama: Türkçe harf ve aksan farkı gözetmez; her kelime takım ya da lig adında geçmeli
const araNorm = s => String(s || '').toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFD').replace(/[̀-ͯ]/g, '');
const araEslesir = (f, s) => { const q = araNorm(s).split(/\s+/).filter(Boolean); if (!q.length) return true; const h = araNorm(`${f.home.n} ${f.away.n} ${lgAd(f.lg)}`); return q.every(t => h.includes(t)); };
const araUygun = f => araEslesir(f, araQ);
// ---- günün popüler maçları ------------------------------------------------------------
// İlgi puanı: Betfair borsasında maç sonucuna eşleşen para (asıl ölçü), ligin ağırlığı,
// Türk takımı, büyük dört kulüp ve iki zirve takımının karşılaşması. Hacmi olmayan maça
// aynı ligin o günkü hacimlerinden ihtiyatlı bir tahmin verilir.
const LIG_AGIRLIK = { 'uefa.champions': 24, 'eng.1': 20, 'esp.1': 18, 'tur.1': 18, nba: 18, euroleague: 16, 'ita.1': 16, 'uefa.europa': 12, 'uefa.europa.conf': 6, 'ita.2': 3 };
const ZIRVE_LIG = new Set(['eng.1', 'esp.1', 'ita.1', 'tur.1', 'nba', 'euroleague']);
const TR_BASKET = /anadolu efes|fenerbah|be[sş]ikta[sş]|galatasaray|t[uü]rk telekom|bah[cç]e[sş]ehir|karş?[iı]yaka|tofa[sş]|bursaspor|manisa/i;
const BUYUK_DORT = /galatasaray|fenerbah|beşiktaş|besiktas|trabzonspor/i;
const SIMDI_BITMIS = f => Date.now() - +new Date(f.date) > (basket(f) ? 3 : 2.25) * 3600e3; // büyük ihtimalle bitti
let popId = new Map(); // maç kimliği → sıra
function trTakimlar() { return new Set((LIG['tur.1']?.teams || []).map(t => String(t.id))); }
function populerMaclar(fixtures, adet = 6) {
  // Türkiye günü: bugünün maçları ve sabah 08:00'e kadarki gece maçları (NBA dahil)
  const gun = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
  const gunSonu = Date.parse(`${gun}T08:00:00+03:00`) + 864e5;
  let aday = fixtures.filter(f => !SIMDI_BITMIS(f) && +new Date(f.date) < gunSonu);
  if (aday.length < 4) aday = fixtures.filter(f => !SIMDI_BITMIS(f) && +new Date(f.date) < Date.now() + 36 * 3600e3);
  const trSet = trTakimlar(), hacim = f => f.para?.ms?.tot || 0;
  const ligHacim = new Map();
  for (const f of aday) if (hacim(f)) { if (!ligHacim.has(f.lg)) ligHacim.set(f.lg, []); ligHacim.get(f.lg).push(hacim(f)); }
  const medyan = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
  const puanli = aday.map(f => {
    const neden = [], v = hacim(f), lite = !!LIG[f.lg]?.lite;
    let p = (LIG_AGIRLIK[f.lg] ?? 0) - (lite ? 12 : 0);
    if (v) { p += 10 * Math.log10(v); neden.push(['altin', `${para(v)} eşleşti`]); }
    else if (basket(f)) { if (f.lg === 'nba' || f.lg === 'euroleague') p += 30 + (f.rank?.h && f.rank?.a ? Math.max(0, 30 - (f.rank.h + f.rank.a) / 2) / 3 : 0); } // NBA ve EuroLeague'de hacim yok: güçlü takımların maçı öne
    else if (ligHacim.has(f.lg)) p += 10 * Math.log10(medyan(ligHacim.get(f.lg)) * 0.5);
    else if (LIG_AGIRLIK[f.lg]) p += 25;
    const trVar = [f.home, f.away].some(t => trSet.has(String(t.id)) || (basket(f) && TR_BASKET.test(t.n)));
    if (trVar && f.lg !== 'tur.1') { p += 16; neden.push(['kirmizi', 'Türk takımı']); }
    if ([f.home, f.away].some(t => BUYUK_DORT.test(t.n))) { p += 10; if (f.lg === 'tur.1') neden.push(['kirmizi', 'Büyük maç']); }
    const zirve = basket(f) ? 8 : 4;
    if (ZIRVE_LIG.has(f.lg) && f.rank?.h && f.rank?.a && f.rank.h <= zirve && f.rank.a <= zirve) { p += 8; neden.push(['yesil', 'Zirve maçı']); }
    if (f.sur?.lvl === 'yüksek') { p += 3; neden.push(['kirmizi', 'Sürpriz alarmı']); }
    return { f, p, neden };
  }).filter(x => x.p >= 40).sort((a, b) => b.p - a.p);
  // aynı ligden en çok dört maç: vitrin tek lige kalmasın
  const say = new Map(), sec = [];
  for (const x of puanli) { const n = say.get(x.f.lg) || 0; if (n >= 4) continue; say.set(x.f.lg, n + 1); sec.push(x); if (sec.length === adet) break; }
  popId = new Map(sec.map((x, i) => [x.f.id, i + 1]));
  return sec;
}
function popKart({ f, neden }, sira) {
  const b = basket(f), bas = basladi(f), canliVar = !canliYok(f.lg), x = f.top[0];
  let alt;
  if (bas) alt = canliVar ? `<a class="sc" href="#/canli/${esc(f.id)}">Canlı ekran ›</a>` : `<span class="sc pasif">Maç başladı</span>`;
  else if (x) { const pl = pickPayload(f, x); alt = `<button type="button" class="sc${inSlip(pl.key) ? ' secili' : ''}" ${selAttr(pl)}>${esc(x.label)} <b class="${pcls(x.p)}">${pct(x.p)}</b></button>`; }
  else alt = '';
  return `<article class="kart pop mk${sira === 1 ? ' bir' : ''}" data-sp="${b ? 'b' : 'f'}" ${renkAttr(f)}>
    <a class="pop-link" href="#/mac/${esc(f.id)}" aria-label="${sira}. popüler maç: ${esc(f.home.n)} – ${esc(f.away.n)} analizi">
      <div class="mk-bant"><span class="pop-sira" aria-hidden="true">${sira}</span><span class="lig">${esc(lgAd(f.lg))}</span><span class="saat${bas ? ' canli' : ''}">${bas ? 'Başladı' : fSaat.format(new Date(f.date))}</span></div>
      ${karsiHtml(f)}
      ${skorbordHtml(f)}
      ${neden.length ? `<div class="pop-neden">${neden.slice(0, 2).map(([c, t]) => `<span class="etiket ${c}">${esc(t)}</span>`).join('')}</div>` : ''}
    </a>
    <div class="pop-alt">${alt}<a href="#/mac/${esc(f.id)}">Analiz ›</a></div>
  </article>`;
}
function populerHtml(fixtures) {
  const xs = populerMaclar(fixtures);
  if (xs.length < 3) return '';
  return `<section class="bolum populer"><div class="bolum-bas"><h2>Günün popüler maçları</h2><span class="soluk">En çok para ve ilgi görenler</span></div>
    <div class="pop-izgara">${xs.map((x, i) => popKart(x, i + 1)).join('')}</div></section>`;
}

// ---- iddaa oranları ---------------------------------------------------------------------
// Oranlar iddaa.com resmi bülteninden tarayıcıda çekilir (js/iddaa.js); sayfa önce çizilir, oranlar gelince yerine yazılır.
const kadinLig = lg => lg === 'ncaaw' || /kad[ıi]n|women/i.test(LIG[lg]?.name || '');
const iddKey = pl => { const m = /\|([sb]):(.+)$/.exec(pl?.key || ''); return m ? m[2] : null; };
const IDD_FUT = [['Maç sonucu', ['ms1', 'msx', 'ms2']], ['Çifte şans', ['cs1x', 'cs12', 'csx2']], ['Toplam gol', ['alt15', 'ust15', 'alt25', 'ust25', 'alt35', 'ust35']], ['Karşılıklı gol', ['kgvar', 'kgyok']], ['İlk yarı sonucu', ['iy1', 'iyx', 'iy2']], ['İlk yarı gol', ['iyalt5', 'iyust5', 'iyalt15', 'iyust15']], ['Handikaplı maç sonucu', ['hnd1', 'hndx1', 'hnd2', 'hndx2']], ['Ev sahibi gol', ['evalt5', 'evust5', 'evalt15', 'evust15', 'evalt25', 'evust25']], ['Deplasman gol', ['depalt5', 'depust5', 'depalt15', 'depust15', 'depalt25', 'depust25']], ['Tek / çift', ['tek', 'cift']]];
function iddaaBolumHtml(f, x) {
  const not = `<p class="soluk iddaa-not">Oranlar iddaa.com resmi bülteninden anlık alınır; Nesine, Misli, Bilyoner gibi yasal bayilerde aynıdır. Oynamadan önce bayide son oranı kontrol et. <span class="idd deger">yeşil</span> oran, modelin adil oranından yüksek demektir.</p>`;
  if (!x) return `<section class="kart grup iddaa-k"><h3>iddaa oranları</h3><p class="soluk" style="margin:0;font-size:14px">Bu maç şu an iddaa bülteninde yok. Bülten genelde maçtan birkaç gün önce açılır; küçük liglerin bir kısmı hiç açılmaz.</p></section>`;
  let grs;
  if (basket(f)) {
    const it = (k, label, p) => x.o[k] && p != null ? secBtn(payload(f, `b:${k}`, label, { t: 'b', k, p }, p)) : '';
    const H = x.cizgi?.h, T = x.cizgi?.t;
    grs = [['Maç sonucu', it('ms1', `${f.home.n} kazanır`, f.pr.ms1) + it('ms2', `${f.away.n} kazanır`, f.pr.ms2)],
      H != null ? [`Handikap (${esc(f.home.n)} ${isaretli(H)})`, it(`h:${H}:1`, `${f.home.n} ${isaretli(H)}`, basketOlasilik(f, `h:${H}:1`)) + it(`h:${H}:2`, `${f.away.n} ${isaretli(-H)}`, basketOlasilik(f, `h:${H}:2`))] : null,
      T != null ? [`Toplam sayı ${tr(T, 1)}`, it(`t:${T}:a`, `Toplam ${tr(T, 1)} Alt`, basketOlasilik(f, `t:${T}:a`)) + it(`t:${T}:u`, `Toplam ${tr(T, 1)} Üst`, basketOlasilik(f, `t:${T}:u`))] : null].filter(g => g && g[1]);
  } else {
    const pr = probsOf(f);
    grs = IDD_FUT.map(([n, ks]) => [n, ks.filter(k => x.o[k] && pr[k] != null).map(k => secBtn(payload(f, `s:${k}`, labelOf(k), { t: 's', k }, pr[k]))).join('')]).filter(g => g[1]);
  }
  if (!grs.length) return '';
  return `<section class="kart grup genis iddaa-k"><h3>iddaa oranları <small>Yüzde: modelin olasılığı · adil oran · iddaa oranı</small></h3>
    <div class="idd-gruplar">${grs.map(([n, h]) => `<div class="idd-grup"><h4 class="alt-bas">${esc(n)}</h4><div class="izgara ${(h.match(/data-sel/g) || []).length === 3 ? 'uc' : 'iki'}">${h}</div></div>`).join('')}</div>${not}</section>`;
}
function iddaaDoldur(root = document) {
  const I = iddaaHazir(); if (!I) return;
  const bol = root.querySelector('#iddaaBolum:not([data-dolu])') || (root.id === 'iddaaBolum' && !root.dataset.dolu ? root : null);
  if (bol) { bol.dataset.dolu = '1'; load('fikstur').then(d => { const f = d.fixtures.find(y => y.id === bol.dataset.fid); if (f) { bol.innerHTML = iddaaBolumHtml(f, I.m[f.id]); iddaaDoldur(bol); } }); }
  for (const b of root.querySelectorAll('.sec[data-sel], .sc[data-sel]')) {
    if (b.querySelector('.idd')) continue;
    const pl = reg.get(b.dataset.sel), k = iddKey(pl), o = k && I.m[pl.fid]?.o[k]; if (!o) continue;
    const deger = pl.p > 0 && o * pl.p > 1.03; // iddaa oranı adil orandan en az %3 yüksek
    const el = document.createElement('span'); el.className = 'idd' + (deger ? ' deger' : '');
    el.title = deger ? 'iddaa oranı modelin adil oranından yüksek' : 'iddaa oranı'; el.textContent = (b.classList.contains('sec') ? 'iddaa ' : '') + tr(o);
    (b.querySelector('.alt3') || b).append(el);
  }
  for (const el of root.querySelectorAll('[data-idd]:not([data-dolu])')) {
    const x = I.m[el.dataset.idd]; el.dataset.dolu = '1'; if (!x) continue;
    let n = 0;
    for (const h of el.querySelectorAll('[data-o]')) {
      const v = x.o[h.dataset.o], p = +h.dataset.p; if (!v) continue;
      h.textContent = tr(v); n++;
      if (p > 0 && v * p > 1.03) { h.classList.add('deger'); h.title = 'iddaa oranı modelin adil oranından yüksek'; }
    }
    if (n) el.classList.add('idd-var');
  }
}
function iddaaBaslat() {
  iddaaDoldur();
  if (!document.querySelector('[data-idd], #iddaaBolum, [data-sel]')) return;
  load('fikstur').then(d => iddaaYukle(d.fixtures, kadinLig)).then(() => iddaaDoldur()).catch(e => {
    console.warn('iddaa oranları alınamadı:', e);
    const b = $('#iddaaBolum:not([data-dolu])'); if (b) { b.dataset.dolu = '1'; b.innerHTML = '<section class="kart grup iddaa-k"><h3>iddaa oranları</h3><p class="soluk" style="margin:0;font-size:14px">iddaa bülteni şu an alınamadı. Sayfayı biraz sonra yenile.</p></section>'; }
  });
}

// ---- maç kutucuğu ---------------------------------------------------------------------
// Karşılaşma (ev solda, deplasman sağda, ortada beklenen skor) + skorbord: 1-X-2 sütunları,
// bir satırda modelin olasılığı, altında iddaa oranı (oranlar gelince iddaaDoldur yazar).
// ---- takım renkleri -------------------------------------------------------------------
// ESPN takımlarının rengi veride (c, 6 haneli hex). Olmayanlarda (küçük ligler) logodan çıkarılır.
const RENK = new Map((() => { try { return JSON.parse(sessionStorage.getItem('bb-renk') || '[]'); } catch { return []; } })());
const hexOk = h => /^[0-9a-f]{6}$/i.test(h || '');
function renkAyar(hex) { // çok açık renk beyaz kartta kaybolur; griye çek
  const [r, g, b] = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.84 ? 'c3c9d4' : hex.toLowerCase();
}
const takimRenk = t => hexOk(t.c) ? '#' + renkAyar(t.c) : RENK.get(t.logo) || null;
function renkAttr(f) {
  const e = takimRenk(f.home), d = takimRenk(f.away);
  const st = [e && `--ev:${e}`, d && `--dep:${d}`].filter(Boolean).join(';');
  const eks = [!e && f.home.logo ? `data-rev="${esc(f.home.logo)}"` : '', !d && f.away.logo ? `data-rdep="${esc(f.away.logo)}"` : ''].filter(Boolean).join(' ');
  return (st ? `style="${st}"` : '') + (eks ? ' ' + eks : '');
}
function logoRengi(url) {
  if (RENK.has(url)) return Promise.resolve(RENK.get(url));
  return new Promise(res => {
    const im = new Image(); im.crossOrigin = 'anonymous'; im.decoding = 'async';
    im.onload = () => {
      try {
        const N = 24, c = document.createElement('canvas'); c.width = c.height = N;
        const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, N, N);
        const d = x.getImageData(0, 0, N, N).data, kova = new Map();
        for (let i = 0; i < d.length; i += 4) {
          const [r, g, b, a] = [d[i], d[i + 1], d[i + 2], d[i + 3]]; if (a < 200) continue;
          const mx = Math.max(r, g, b), mn = Math.min(r, g, b); if (mn > 228) continue; // beyaz zemin
          const w = mx > 50 && (mx - mn) / mx > 0.35 ? 3 : 1, k = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5);
          const o = kova.get(k) || { w: 0, r: 0, g: 0, b: 0 }; o.w += w; o.r += r * w; o.g += g * w; o.b += b * w; kova.set(k, o);
        }
        const en = [...kova.values()].sort((a, b) => b.w - a.w)[0];
        res(en ? '#' + renkAyar([en.r, en.g, en.b].map(v => Math.round(v / en.w).toString(16).padStart(2, '0')).join('')) : null);
      } catch { res(null); } // CORS izni olmayan logo
    };
    im.onerror = () => res(null); im.src = url;
  }).then(c => { RENK.set(url, c); clearTimeout(logoRengi.t); logoRengi.t = setTimeout(() => { try { sessionStorage.setItem('bb-renk', JSON.stringify([...RENK].slice(-600))); } catch { /* dolu */ } }, 500); return c; });
}
function renkDoldur(root = document) {
  for (const el of root.querySelectorAll('[data-rev], [data-rdep]')) {
    for (const [a, v] of [['rev', '--ev'], ['rdep', '--dep']]) {
      const u = el.dataset[a]; if (!u) continue; delete el.dataset[a];
      logoRengi(u).then(c => { if (c) el.style.setProperty(v, c); });
    }
  }
}
function karsiHtml(f) {
  const b = basket(f);
  const [h, a, n] = b ? [tr(f.b.eh, 0), tr(f.b.ea, 0), 'beklenen sayı'] : [tr(f.m.lh, 1), tr(f.m.la, 1), 'beklenen gol'];
  const t = (x, fm, yan) => `<div class="kt-t ${yan}"><span class="disk">${arma(x, 'm')}</span><span class="ad">${esc(x.n)}</span>${fm ? formHtml(fm) : ''}</div>`;
  return `<div class="kt">${t(f.home, f.form?.h, 'ev')}<div class="kt-o"><b>${h}<i>–</i>${a}</b><small>${n}</small></div>${t(f.away, f.form?.a, 'dep')}</div>`;
}
function skorbordHtml(f) {
  const b = basket(f), pr = f.pr;
  const s = b ? [['1', 'ms1', pr.ms1, 'c1'], ['2', 'ms2', pr.ms2, 'c2']] : [['1', 'ms1', pr.ms1, 'c1'], ['X', 'msx', pr.msx, 'cx'], ['2', 'ms2', pr.ms2, 'c2']];
  const enb = Math.max(...s.map(x => x[2] || 0));
  const ack = b ? `Kazanma olasılıkları: ${esc(f.home.n)} ${pct(pr.ms1)}, ${esc(f.away.n)} ${pct(pr.ms2)}` : `Maç sonucu olasılıkları: ev ${pct(pr.ms1)}, beraberlik ${pct(pr.msx)}, deplasman ${pct(pr.ms2)}`;
  return `<div class="sb${b ? ' iki' : ''}" data-idd="${esc(f.id)}" role="group" aria-label="${ack}">
        <span class="sb-b"></span>${s.map(([n, , , c]) => `<span class="sb-n ${c}">${n}</span>`).join('')}
        <span class="sb-b">Olasılık</span>${s.map(([, , p]) => `<b class="sb-y${p === enb ? ' fav' : ''}">${pct(p)}</b>`).join('')}
        <span class="sb-b sb-i">iddaa</span>${s.map(([, k, p]) => `<i class="sb-i" data-o="${esc(k)}" data-p="${p}">–</i>`).join('')}
        <div class="sb-cubuk" aria-hidden="true">${s.map(([, , p, c]) => `<span class="${c}" style="flex:${p}"></span>`).join('')}</div>
      </div>`;
}
function macKart(f) {
  const xs = f.top.slice(0, 3), b = basket(f), bas = basladi(f), canliVar = !canliYok(f.lg);
  const alt = b ? (f.rec?.h && f.rec?.a ? `${esc(f.home.s || '')} ${f.rec.h} · ${esc(f.away.s || '')} ${f.rec.a}` : '') : f.rank.h && f.rank.a ? `${f.rank.h}. – ${f.rank.a}. sıra` : '';
  const etk = (popId.has(f.id) ? '<span class="etiket altin">Popüler</span>' : '') + (f.kupon === false ? '<span class="etiket">model zayıf</span>' : f.sur?.lvl === 'yüksek' ? '<span class="etiket kirmizi">Sürpriz alarmı</span>' : '');
  return `<article class="kart mk" data-sp="${b ? 'b' : 'f'}" ${renkAttr(f)}>
    <a class="mk-link" href="#/mac/${esc(f.id)}" aria-label="${esc(f.home.n)} – ${esc(f.away.n)} analizi">
      <div class="mk-bant"><span class="lig">${esc(lgAd(f.lg))}</span>${etk}<span class="saat${bas ? ' canli' : ''}">${bas ? 'Başladı' : fSaat.format(new Date(f.date))}</span></div>
      ${karsiHtml(f)}
      ${skorbordHtml(f)}
    </a>
    <div class="secimler" aria-label="Başkanın seçimleri">${bas ? (canliVar ? `<a class="sc" href="#/canli/${esc(f.id)}">Canlı ekran ve maç içi öneriler ›</a>` : `<span class="sc pasif">Maç başladı; bu ligde canlı skor yok</span>`) : xs.map(x => { const pl = pickPayload(f, x); return `<button type="button" class="sc${inSlip(pl.key) ? ' secili' : ''}" ${selAttr(pl)}><span class="sc-ad">${esc(x.label)}</span> <b class="${pcls(x.p)}">${pct(x.p)}</b></button>`; }).join('')}</div>
    <div class="mk-alt"><span>${alt}</span><a href="#/mac/${esc(f.id)}">Tüm marketler ›</a></div>
  </article>`;
}
const suzulen = fixtures => fixtures.filter(f => katUygun(f) && (ligFiltre === 'hepsi' || f.lg === ligFiltre) && araUygun(f));
function fixtureList(fixtures) {
  const fs = suzulen(fixtures), q = araQ.trim();
  if (!fs.length) return q
    ? `<div class="ara-bos"><p>“${esc(q)}” için maç bulunamadı.</p><p class="soluk">Takımın kısa adını dene (ör. “Fener”, “Lakers”) ya da branş ve lig seçimini “Tümü” yap.</p><button type="button" class="tam" data-aratemizle>Aramayı temizle</button></div>`
    : `<p class="soluk">Bu seçimde önümüzdeki günlerde maç görünmüyor.</p>`;
  const days = new Map();
  for (const f of fs.slice(0, macLimit)) { const k = fGun.format(new Date(f.date)); if (!days.has(k)) days.set(k, []); days.get(k).push(f); }
  return (q ? `<p class="ara-sonuc" role="status">“${esc(q)}” · ${fs.length} maç bulundu</p>` : '') + [...days].map(([d, list]) => `<h3 class="gun-bas">${esc(d)}</h3><div class="maclar">${list.map(macKart).join('')}</div>`).join('') +
    (fs.length > macLimit ? `<button type="button" class="tam" id="dahaFazla" style="margin-top:18px">Daha fazla göster · ${fs.length - macLimit} maç daha</button>` : '');
}
function ligSecHtml(fixtures) {
  const say = new Map(); for (const f of fixtures) if (katUygun(f)) say.set(f.lg, (say.get(f.lg) || 0) + 1);
  const ops = ids => ids.filter(id => say.has(id)).map(id => `<option value="${esc(id)}"${ligFiltre === id ? ' selected' : ''}>${esc(lgAd(id))} (${say.get(id)})</option>`).join('');
  const ids = Object.keys(LIG), fut = ops(ids.filter(id => !LIG[id].sp)), bas = ops(ids.filter(id => LIG[id].sp === 'b'));
  return `<option value="hepsi">Tüm ligler (${[...say.values()].reduce((a, b) => a + b, 0)})</option>${fut ? `<optgroup label="Futbol">${fut}</optgroup>` : ''}${bas ? `<optgroup label="Basketbol">${bas}</optgroup>` : ''}`;
}
const bransHtml = fixtures => BRANSLAR.map(([id, n, ik]) => `<button type="button" class="brans-d${bransFiltre === id ? ' aktif' : ''}" data-brans="${esc(id)}" aria-pressed="${bransFiltre === id}">${ik}<span>${n}</span><small>${fixtures.filter(f => katUygun(f, id)).length}</small></button>`).join('');
const geceHtml = fixtures => `<button type="button" class="cip${geceFiltre ? ' aktif' : ''}" data-gece aria-pressed="${geceFiltre}">Gece maçları <small>${fixtures.filter(f => bransUygun(f, bransFiltre) && geceMi(f)).length}</small></button>`;
function macYenile(d, hepsi) {
  if (hepsi) { $('#bransSec').innerHTML = bransHtml(d.fixtures); $('#geceCip').innerHTML = geceHtml(d.fixtures); $('#ligSec').innerHTML = ligSecHtml(d.fixtures); }
  $('#macListe').innerHTML = fixtureList(d.fixtures); iddaaDoldur($('#macListe')); renkDoldur($('#macListe'));
}
async function pageHome() {
  const [d, meta] = await Promise.all([load('fikstur'), load('meta')]);
  const nF = meta.leagues.filter(l => !l.sp).length, nB = meta.leagues.filter(l => l.sp === 'b').length;
  return `<section class="giris">
      <div><h1>Bu haftanın maçları, olasılıklarıyla</h1>
      <p>Futbolda ${nF} lig ve kupa, basketbolda ${nB} lig. Büyük liglerde her takımın son 20 maçı, oyuncu istatistikleri ve sakat–cezalı listeleriyle; küçük liglerde ve basketbolda skor verisiyle çalışan istatistik modeli her maçın olasılıklarını hesaplar. Favoriyi de sürprizi de açıkça söyler; adil oranı 1,35'in altında kalan seçimi önermez.</p></div>
      <div class="sayilar">
        <div class="sayi"><b>${meta.counts.fixtures}</b><span>maç tahmini</span></div>
        <div class="sayi"><b>${meta.counts.matches.toLocaleString('tr-TR')}</b><span>işlenen maç</span></div>
        <div class="sayi"><b>${nF + nB}</b><span>lig ve kupa</span></div>
        <div class="sayi"><b>${meta.counts.players.toLocaleString('tr-TR')}</b><span>oyuncu</span></div>
      </div>
    </section>
    ${populerHtml(d.fixtures)}
    <div style="margin-top:14px">${anGiris}</div>
    ${d.bankolar.length ? `<section class="bolum"><div class="bolum-bas"><h2>En güvenilir seçimler</h2><a class="soluk" href="#/kuponlar">Hazır kuponlar ›</a></div>
      <div class="serit">${d.bankolar.map(l => { const f = d.fixtures.find(x => x.id === l.fid); if (!f) return ''; const pl = pickPayload(f, l); return `<div class="kart banko"><a class="mac" href="#/mac/${esc(f.id)}">${esc(l.match)} ›</a><span class="secim">${esc(l.label)}</span><div class="satir"><span class="yuzde ${pcls(l.p)}">${pct(l.p)}</span><button type="button" class="ekle${inSlip(pl.key) ? ' secili' : ''}" ${selAttr(pl)}>Kupona ekle</button></div></div>`; }).join('')}</div></section>` : ''}
    ${(d.surprizler || []).length ? `<section class="bolum"><div class="bolum-bas"><h2>Sürpriz adayları</h2><a class="soluk" href="#/karne">Sürpriz karnesi ›</a></div>
      <div class="serit">${d.surprizler.map(l => { const f = d.fixtures.find(x => x.id === l.fid); if (!f) return ''; const dog = f.sur.dog === 'h' ? f.home : f.away; const pl = payload(f, `s:${l.k}`, `${dog.n} kazanır (${l.label})`, { t: 's', k: l.k }, l.p); return `<div class="kart banko sur"><a class="mac" href="#/mac/${esc(f.id)}">${esc(l.match)} ›</a><span class="secim">${esc(dog.n)} kazanır</span><span class="neden-kisa">${esc(l.why || 'Favori sanıldığı kadar önde değil.')}</span><div class="satir"><span class="yuzde y-dus">${pct(l.p)} <small>oran ${oran(l.p)}</small></span><button type="button" class="ekle${inSlip(pl.key) ? ' secili' : ''}" ${selAttr(pl)}>Kupona ekle</button></div></div>`; }).join('')}</div></section>` : ''}
    <section class="bolum" id="maclar"><div class="bolum-bas"><h2>Maçlar</h2><span class="soluk">Saatler Türkiye saatiyle</span></div>
      <div class="arac">
        <div class="brans" id="bransSec" role="group" aria-label="Branş seç">${bransHtml(d.fixtures)}</div>
        <label class="ara"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L20 20"/></svg><input id="macAra" type="search" inputmode="search" enterkeyhint="search" autocomplete="off" spellcheck="false" placeholder="Takım veya lig ara" aria-label="Maç ara" value="${esc(araQ)}"><button type="button" class="ara-sil" data-aratemizle aria-label="Aramayı temizle"${araQ ? '' : ' hidden'}>×</button></label>
      </div>
      <div class="filtre-satir"><span id="geceCip">${geceHtml(d.fixtures)}</span><label class="lig-sec"><span>Lig</span><select id="ligSec" aria-label="Lig seç">${ligSecHtml(d.fixtures)}</select></label></div>
      <div id="macListe">${fixtureList(d.fixtures)}</div>
    </section>`;
}

const grupHtml = (f, pr, g, cls = '') => `<section class="kart grup"><h3>${esc(g.name)}</h3><div class="izgara ${cls || (g.keys.length === 3 ? 'uc' : g.keys.length === 2 ? 'iki' : '')}">${g.keys.map(k => secBtn(payload(f, `s:${k}`, labelOf(k), { t: 's', k }, pr[k]))).join('')}</div></section>`;
function eksikHtml(t, list) {
  const lbl = { sakat: ['Sakat', 'kirmizi'], 'cezalı': ['Cezalı', 'kirmizi'], 'sınırda': ['Kart sınırı', 'altin'], 'dönüyor': ['Dönüyor', 'yesil'] };
  return `<div><h3 class="sol-h">${arma(t, 'k')} ${esc(t.n)}</h3><div class="eksik-liste">${list.length ? list.map(a => `<div class="eksik"><span class="etiket ${lbl[a.k]?.[1] || ''}">${lbl[a.k]?.[0] || esc(a.k)}</span><span><span class="n">${esc(a.n)}</span> <span class="a">${esc(a.pos || '')}${a.why && a.k !== 'sınırda' ? ' · ' + esc(a.why) : a.k === 'sınırda' ? ' · ' + esc(a.why.replace('Sarı kart sınırında ', '')) : ''}${a.until ? ' · dönüş: ' + esc(a.until) : ''}${a.note ? ' · ' + esc(a.note) : ''}</span></span></div>`).join('') : '<span class="soluk">Bildirilen eksik yok.</span>'}</div></div>`;
}
// ---- basketbol maç sayfası ------------------------------------------------------------
const bEtiket = (g, x) => g.id === 'btot' ? 'Toplam ' + x.label : x.label;
const bGrup = (f, g, cls = '') => `<section class="kart grup ${cls}"><h3>${esc(g.name)}${g.note ? ` <small>${esc(g.note)}</small>` : ''}</h3><div class="izgara ${g.items.length === 3 ? 'uc' : 'iki'}">${g.items.map(x => secBtn(payload(f, `b:${x.k}`, bEtiket(g, x), { t: 'b', k: x.k, p: x.p }, x.p))).join('')}</div></section>`;
const zayifNot = f => f.kupon === false ? `<p class="kart grup genis uyari-kutu"><b>Bu ligde model zayıf.</b> Geçmiş maçlarda tabandan daha iyi sonuç vermedi; bu yüzden seçimleri hazır kuponlara alınmıyor. Olasılıkları temkinli oku.</p>` : '';
function pageMatchB(f, tab) {
  const TABS = [['ozet', 'Özet'], ['analiz', 'Analiz'], ['cizgi', 'Handikap · Toplam'], ['takim', 'Takım sayıları'], ['yari', 'İlk yarı'], ['tablo', 'Paylaşım tablosu']];
  if (!TABS.some(([k]) => k === tab)) tab = 'ozet';
  const g = id => f.mk.find(x => x.id === id), grup = (id, cls) => g(id) ? bGrup(f, g(id), cls) : '';
  const od = f.odds, fav = f.b.m >= 0 ? f.home : f.away;
  let body = '';
  if (tab === 'ozet') {
    body = `<div class="mac-duzen">
      ${zayifNot(f)}
      <section class="kart grup genis hukum"><h3>Başkanın hükmü</h3><p class="hukum-yazi">${esc(f.hukum)}</p></section>
      <section class="kart grup genis"><h3>Başkanın seçimleri <small>Yüzde: modelin olasılığı · sağdaki: adil oran</small></h3><div class="izgara">${f.top.map(x => secBtn(pickPayload(f, x), x.tag)).join('')}</div></section>
      <div class="genis" id="iddaaBolum" data-fid="${esc(f.id)}"></div>
      ${grup('bms')}${grup('bpiyasa')}
      <section class="kart grup"><h3>Model beklentisi</h3><div class="beklenti">
        <span class="l">${tr(f.b.eh, 1)}</span><span class="o">Sayı</span><span class="r">${tr(f.b.ea, 1)}</span>
        </div><p class="soluk" style="font-size:13px;margin:10px 0 0">Beklenen fark: ${esc(fav.n)} ${tr(Math.abs(f.b.m), 1)} sayı · beklenen toplam: ${tr(f.b.t, 1)}.${od?.sp != null || od?.ou != null ? ` Piyasa çizgisi: ${od.sp != null ? `${esc(f.home.n)} ${isaretli(od.sp)}` : ''}${od.sp != null && od.ou != null ? ' · ' : ''}${od.ou != null ? `toplam ${tr(od.ou, 1)}` : ''}.` : ''}</p></section>
      <section class="kart grup"><h3>Analiz</h3><ul class="notlar">${f.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul></section>
      ${f.h2h?.length ? `<section class="kart grup genis"><h3>Aralarındaki maçlar <small>Son ${f.h2h.length} maç</small></h3><div class="h2h">${f.h2h.map(m => `<div class="h2-satir"><span class="soluk">${fTarih.format(new Date(m.d))}</span><span class="${m.hn === f.home.n ? 'biz' : ''}">${esc(m.hn)}</span><b>${m.hs}-${m.as}</b><span class="${m.hn === f.home.n ? '' : 'biz'}">${esc(m.an)}</span></div>`).join('')}</div></section>` : ''}
    </div>
    <p class="soluk" style="font-size:13px">Basketbol modeli yalnızca skorlara bakar: sakatlık, dinlendirilen oyuncu ve kadro değişikliğini bilmez. Piyasa çizgisi olan maçlarda beklenti o çizgiyle harmanlanır. Oyuncu marketi yoktur.</p>`;
  } else if (tab === 'cizgi') body = `<div class="mac-duzen">${grup('bhnd', 'genis')}${grup('btot', 'genis')}</div><p class="soluk" style="font-size:13px">Handikapta eksi işaret, takımın o farktan fazla kazanması gerektiğini gösterir. Uzatmalar dahildir.</p>`;
  else if (tab === 'takim') body = `<div class="mac-duzen">${grup('btth')}${grup('btta')}</div>`;
  else if (tab === 'tablo') body = tabloGovde(f);
  else if (tab === 'analiz') body = analizHtml(f);
  else body = g('biy') || g('biyt') ? `<div class="mac-duzen">${grup('biy')}${grup('biyt')}</div>` : `<p class="soluk">Bu ligde çeyrek skorları olmadığı için ilk yarı tahmini yok.</p>`;
  return `<a class="geri" href="#/">‹ Maçlar</a>
    <section class="kart mac-bas" ${renkAttr(f)}>
      <div class="ust2"><span class="etiket">${esc(lgAd(f.lg))}</span><span>${fGun.format(new Date(f.date))} · ${fSaat.format(new Date(f.date))}</span>${f.venue ? `<span>${esc(f.venue)}</span>` : ''}${f.neutral ? '<span>Tarafsız saha</span>' : ''}</div>
      <div class="karsi">
        <a class="t" href="#/takim/${esc(f.home.id)}">${arma(f.home, 'b')}<span class="ad">${esc(f.home.n)}</span><span class="alt2">${f.rec?.h ? esc(f.rec.h) : ''} ${formHtml(f.form.h)}</span></a>
        <div class="orta"><span class="bek">${tr(f.b.eh, 0)} – ${tr(f.b.ea, 0)}</span><small>beklenen sayı</small></div>
        <a class="t" href="#/takim/${esc(f.away.id)}">${arma(f.away, 'b')}<span class="ad">${esc(f.away.n)}</span><span class="alt2">${formHtml(f.form.a)} ${f.rec?.a ? esc(f.rec.a) : ''}</span></a>
      </div>
      <div class="cubuk" style="margin-bottom:6px"><span class="c1" style="flex:${f.pr.ms1}">${pct(f.pr.ms1)}</span><span class="c2" style="flex:${f.pr.ms2}">${pct(f.pr.ms2)}</span></div>
      <div class="cubuk-ack" style="margin:0"><span>${esc(f.home.n)} kazanır</span><span>${esc(f.away.n)} kazanır</span></div>
    </section>
    ${basladi(f) ? `<a class="kart grup canli-bant" style="display:block;margin-top:12px" href="#/canli/${esc(f.id)}">Bu maç başladı. <b>Canlı ekran ve maç içi öneriler ›</b></a>` : ''}
    <div class="sekmeler" role="tablist">${TABS.map(([k, n]) => `<a class="sekme${tab === k ? ' aktif' : ''}" role="tab" aria-selected="${tab === k}" href="#/mac/${esc(f.id)}/${esc(k)}" data-yerinde="1">${n}</a>`).join('')}</div>
    ${body}`;
}
async function pageMatch(id, tab = 'ozet') {
  const d = await load('fikstur'); const f = d.fixtures.find(x => x.id === id);
  if (!f) return `<a class="geri" href="#/">‹ Maçlar</a><p class="soluk">Bu maç artık listede değil (başlamış ya da bitmiş olabilir).</p>`;
  if (basket(f)) return pageMatchB(f, tab);
  const pr = probsOf(f), st = statesOf(f), lite = !!f.lite;
  const TABS = [['ozet', 'Özet'], ['analiz', 'Analiz'], ['mac', 'Maç sonucu'], ['gol', 'Gol'], ['yari', 'Yarılar'], ['kk', 'Korner · Kart'], ['oyuncu', 'Oyuncular'], ['tablo', 'Paylaşım tablosu']].filter(([k]) => !lite || (k !== 'kk' && k !== 'oyuncu'));
  if (!TABS.some(([k]) => k === tab)) tab = 'ozet';
  let body = '';
  if (tab === 'tablo') body = tabloGovde(f);
  else if (tab === 'analiz') body = analizHtml(f);
  else if (tab === 'ozet') {
    const od = f.odds;
    body = `<div class="mac-duzen">
      ${basladi(f) ? (canliYok(f.lg) ? '<p class="kart grup genis">Bu maç başladı. Bu ligde canlı skor kaynağı yok; aşağıdaki olasılıklar maç öncesine aittir.</p>' : `<a class="kart grup genis canli-bant" href="#/canli/${esc(f.id)}">Bu maç başladı. <b>Canlı ekran ve maç içi öneriler ›</b></a>`) : ''}
      ${zayifNot(f)}
      ${f.sur ? hukumHtml(f) : ''}
      <section class="kart grup genis"><h3>Başkanın seçimleri <small>Yüzde: modelin olasılığı · sağdaki: adil oran</small></h3><div class="izgara">${f.top.map(x => secBtn(pickPayload(f, x), x.tag)).join('')}</div></section>
      <div class="genis" id="iddaaBolum" data-fid="${esc(f.id)}"></div>
      <section class="kart grup"><h3>Analiz</h3><ul class="notlar">${f.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul></section>
      <section class="kart grup"><h3>Model beklentisi</h3><div class="beklenti">
        ${[['Gol', f.m.lh, f.m.la], ...(f.cnt ? [['Şut', f.cnt.sh.h, f.cnt.sh.a], ['İsabetli şut', f.cnt.sot.h, f.cnt.sot.a], ['Korner', f.cnt.cor.h, f.cnt.cor.a], ['Kart', f.cnt.card.h, f.cnt.card.a]] : [])].map(([n, a, b]) => `<span class="l">${tr(a, 1)}</span><span class="o">${n}</span><span class="r">${tr(b, 1)}</span>`).join('')}
        </div>${lite ? '<p class="soluk" style="font-size:13px;margin:10px 0 0">Bu ligde yalnızca skor ve devre skoru verisi var; şut, korner, kart ve oyuncu marketleri hesaplanmıyor.</p>' : ''}</section>
      ${piyasaHtml(f, pr)}
      ${h2hHtml(f)}
      ${(f.smc || []).length ? `<section class="kart grup genis"><h3>Aynı maç kombineleri <small>Birlikte gerçekleşme olasılığı</small></h3>${f.smc.map(s => { const legs = s.legs.map(l => pickPayload(f, { ...l, p: l.t === 's' ? pr[l.k] : undefined })); return `<div class="komb"><div class="bacak">${s.legs.map(l => `<span>${esc(l.label)}</span>`).join('')}</div><div class="sag"><span class="yuzde ${pcls(s.p)}" style="font-size:18px">${pct(s.p)}</span><small>adil oran ${oran(s.p)}</small></div>${multiBtn(legs, 'Ekle', 'ekle')}</div>`; }).join('')}</section>` : ''}
      ${lite || !LIG[f.lg]?.absAt ? '' : `<section class="kart grup genis"><h3>Eksikler <small>Kaynak: Transfermarkt</small></h3><div class="eksikler">${eksikHtml(f.home, f.abs.h)}${eksikHtml(f.away, f.abs.a)}</div></section>`}
    </div>`;
  } else if (tab === 'kk') {
    const cm = f.cnt.cor.h + f.cnt.cor.a, km = f.cnt.card.h + f.cnt.card.a;
    const lines = (ls, mean, phi, stn, ad) => ls.map(l => { const p = countOver(mean, phi, l), L = String(l).replace('.', ','); return secBtn(payload(f, `c:${stn}:u:${l}`, `${ad} ${L} Üst`, { t: 'i', p }, p)) + secBtn(payload(f, `c:${stn}:a:${l}`, `${ad} ${L} Alt`, { t: 'i', p: 1 - p }, 1 - p)); }).join('');
    body = `<section class="kart grup"><h3>Toplam korner <small>Beklenen: ${tr(cm, 1)} (${esc(f.home.n)} ${tr(f.cnt.cor.h, 1)} · ${esc(f.away.n)} ${tr(f.cnt.cor.a, 1)})</small></h3><div class="izgara iki">${lines(COR_LINES, cm, f.cnt.cor.phi, 'cor', 'Korner')}</div></section>
      <section class="kart grup"><h3>Toplam kart <small>Beklenen: ${tr(km, 1)}${f.ref ? ' · Hakem: ' + esc(f.ref) : ''}</small></h3><div class="izgara iki">${lines(CARD_LINES, km, f.cnt.card.phi, 'card', 'Kart')}</div></section>
      <p class="soluk" style="font-size:13px">Sarı ve kırmızı kartların her biri 1 sayılır. Korner ve kart seçimleri kuponda skordan bağımsız kabul edilir.</p>`;
  } else if (tab === 'oyuncu') {
    const tablo = (t, list, side, lam) => `<section class="kart grup"><h3>${arma(t, 'k')} ${esc(t.n)} <small>Oyuncu sahaya çıkarsa geçerli olasılıklar</small></h3><div class="tablo-sar"><table><thead><tr><th class="sabit">Oyuncu</th><th title="Beklenen süre">Dk</th><th>Gol</th><th>Asist</th><th>Gol/Asist</th><th>Şut 1,5+</th><th>Şut 2,5+</th><th>İsb. 0,5+</th><th>Kart</th></tr></thead><tbody>${list.map(x => {
      const pg = 1 - Math.exp(-lam * x.q), pa = 1 - Math.exp(-x.la), pga = 1 - Math.exp(-(lam * x.q + x.la));
      const cell = (key, label, leg, p) => p < 0.03 ? `<td><button class="oy-hucre" disabled>–</button></td>` : `<td><button type="button" class="oy-hucre ${pcls(p)}${inSlip(`${f.id}|${key}`) ? ' secili' : ''}" ${selAttr(payload(f, key, label, leg, p))}>${Math.round(p * 100)}</button></td>`;
      return `<tr><td class="sabit"><b>${esc(x.n)}</b>${x.nt ? ' <span class="etiket altin" title="' + esc(x.nt) + '">not</span>' : ''}<br><span class="soluk">${{ G: 'Kaleci', D: 'Defans', M: 'Orta saha', F: 'Forvet' }[x.pos]} · ${x.g}G ${x.a}A${x.nt ? ' · ' + esc(x.nt) : ''}</span></td><td>${x.min}'</td>
        ${cell(`p:${x.id}:gol`, `${x.n} gol atar`, { t: 'pg', side, q: x.q }, pg)}${cell(`p:${x.id}:asist`, `${x.n} asist yapar`, { t: 'i', p: pa }, pa)}${cell(`p:${x.id}:ga`, `${x.n} gol veya asist`, { t: 'i', p: pga }, pga)}
        ${cell(`p:${x.id}:sut2`, `${x.n} 1,5 üst şut`, { t: 'i', p: poisAtLeast(x.sh, 2) }, poisAtLeast(x.sh, 2))}${cell(`p:${x.id}:sut3`, `${x.n} 2,5 üst şut`, { t: 'i', p: poisAtLeast(x.sh, 3) }, poisAtLeast(x.sh, 3))}${cell(`p:${x.id}:isb1`, `${x.n} isabetli şut 0,5 üst`, { t: 'i', p: poisAtLeast(x.sot, 1) }, poisAtLeast(x.sot, 1))}${cell(`p:${x.id}:kart`, `${x.n} kart görür`, { t: 'i', p: x.yc }, x.yc)}</tr>`;
    }).join('')}</tbody></table></div></section>`;
    body = tablo(f.home, f.pl.h, 'h', f.m.lh) + tablo(f.away, f.pl.a, 'a', f.m.la) + `<p class="soluk" style="font-size:13px">Sayılar yüzde olasılıktır; bir hücreye dokununca seçim kupona eklenir. Sakat ve cezalı oyuncular listede yer almaz. İlk 11 açıklanmadan hesaplandığı için kadro dışı kalan oyuncuda seçim geçersiz sayılır.</p>`;
  } else {
    const gs = GROUPS.filter(g => g.tab === tab);
    body = `<div class="mac-duzen">${gs.map(g => grupHtml(f, pr, g, g.id === 'iyms' ? 'uc' : g.keys.length > 3 ? 'iki' : '')).join('')}
      ${tab === 'mac' ? `<section class="kart grup genis"><h3>En olası skorlar</h3><div class="izgara">${scoreTable(st, 8).map(s => secBtn(payload(f, `s:skor${s.k}`, `Skor ${s.k}`, { t: 's', k: `skor${s.k}` }, s.p))).join('')}</div></section>` : ''}</div>`;
  }
  return `<a class="geri" href="#/">‹ Maçlar</a>
    <section class="kart mac-bas" ${renkAttr(f)}>
      <div class="ust2"><span class="etiket">${esc(lgAd(f.lg))}</span><span>${fGun.format(new Date(f.date))} · ${fSaat.format(new Date(f.date))}</span>${f.venue ? `<span>${esc(f.venue)}</span>` : ''}</div>
      <div class="karsi">
        <a class="t" href="#/takim/${esc(f.home.id)}">${arma(f.home, 'b')}<span class="ad">${esc(f.home.n)}</span><span class="alt2">${f.rank.h ? f.rank.h + '. sıra' : ''} ${formHtml(f.form.h)}</span></a>
        <div class="orta"><span class="bek">${tr(f.m.lh, 1)} – ${tr(f.m.la, 1)}</span><small>beklenen gol</small></div>
        <a class="t" href="#/takim/${esc(f.away.id)}">${arma(f.away, 'b')}<span class="ad">${esc(f.away.n)}</span><span class="alt2">${formHtml(f.form.a)} ${f.rank.a ? f.rank.a + '. sıra' : ''}</span></a>
      </div>
      <div class="cubuk" style="margin-bottom:6px"><span class="c1" style="flex:${pr.ms1}">${pct(pr.ms1)}</span><span class="cx" style="flex:${pr.msx}">${pct(pr.msx)}</span><span class="c2" style="flex:${pr.ms2}">${pct(pr.ms2)}</span></div>
      <div class="cubuk-ack" style="margin:0"><span>MS 1</span><span>Beraberlik</span><span>MS 2</span></div>
    </section>
    <div class="sekmeler" role="tablist">${TABS.map(([k, n]) => `<a class="sekme${tab === k ? ' aktif' : ''}" role="tab" aria-selected="${tab === k}" href="#/mac/${esc(f.id)}/${esc(k)}" data-yerinde="1">${n}</a>`).join('')}</div>
    ${body}`;
}

// ---- analiz sekmesi: maçın bütün analizi, yayın grafiği diliyle ---------------------------
// Koyu panel; iki takımın renginde çapraz sahne, dev olasılıklar, mavi blokta Başkan'ın seçimi,
// sonra hüküm, iki takımın beklentileri karşılıklı çubukta, gol/çizgi olasılıkları, skorlar, notlar.
const ygKoyu = hex => { const n = parseInt(String(hex || '').slice(1, 7), 16); if (isNaN(n)) return hex; const l = (0.2126 * (n >> 16 & 255) + 0.7152 * (n >> 8 & 255) + 0.0722 * (n & 255)) / 255; return l < 0.09 ? '#e6e9ef' : hex; };
// koyu panelde çubuk ve yazı için: koyu takım rengini okunur olana dek beyazla karıştırır
const ygAcik = hex => { let [r, g, b] = [1, 3, 5].map(i => parseInt(String(hex).slice(i, i + 2), 16)); if ([r, g, b].some(isNaN)) return hex; for (let i = 0; i < 12 && (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 < 0.3; i++) [r, g, b] = [r, g, b].map(v => Math.round(v + (255 - v) * 0.18)); return '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join(''); };
const ygOdd = (k, p) => k ? `<em class="yg-o" data-o="${esc(k)}" data-p="${p}"></em>` : '';
const ygEt = t => t ? `<span class="yg-chip ${t === 'güvenli' ? 'yesil' : t === 'riskli' || t === 'sürpriz' ? 'kirmizi' : 'mavi'}">${esc(t)}</span>` : '';
// tıklanınca kupona giren olasılık çubuğu
const ygBar = (pl, ad = pl.label) => `<button type="button" class="yg-bar${inSlip(pl.key) ? ' secili' : ''}" ${selAttr(pl)}><span class="ad">${esc(ad)}</span><span class="iz"><i style="width:${Math.round(pl.p * 100)}%"></i></span><b class="${pcls(pl.p)}">${pct(pl.p)}</b><small>${oran(pl.p)}${ygOdd(iddKey(pl), pl.p)}</small></button>`;
// ayna çubuk: iki takımın aynı ölçüdeki beklentisi
const ygAyna = (ad, a, b, d = 1) => { const t = (a + b) || 1; return `<div class="yg-ayna"><small>${esc(ad)}</small><b>${tr(a, d)}</b><span class="iz"><i class="ev" style="flex:${a / t}"></i><i class="dep" style="flex:${b / t}"></i></span><b>${tr(b, d)}</b></div>`; };
const ygKutu = (baslik, ic, alt = '', cls = '') => `<section class="yg-kutu ${cls}"><h3>${baslik}${alt ? ` <small>${alt}</small>` : ''}</h3>${ic}</section>`;
const formPuan = s => [...(s || '')].reduce((t, c) => t + (c === 'G' ? 3 : c === 'B' ? 1 : 0), 0);

function ygAynaVeri(f) {
  const b = basket(f), pr = b ? f.pr : probsOf(f);
  let ayna;
  if (b) {
    const gal = r => +(String(r || '').split('-')[0]) || 0, gs = s2 => [...(s2 || '')].filter(c => c === 'G').length;
    ayna = [['Beklenen sayı', f.b.eh, f.b.ea, 1], ['Kazanma olasılığı (%)', pr.ms1 * 100, pr.ms2 * 100, 0], ['Son 5 maçta galibiyet', gs(f.form?.h), gs(f.form?.a), 0], ...(f.rec?.h && f.rec?.a ? [['Sezon galibiyeti', gal(f.rec.h), gal(f.rec.a), 0]] : [])];
  } else {
    ayna = [['Beklenen gol', f.m.lh, f.m.la, 2], ...(f.cnt ? [['Şut', f.cnt.sh.h, f.cnt.sh.a, 1], ['İsabetli şut', f.cnt.sot.h, f.cnt.sot.a, 1], ['Korner', f.cnt.cor.h, f.cnt.cor.a, 1], ['Kart', f.cnt.card.h, f.cnt.card.a, 1]] : []), ['Son 5 maç puanı', formPuan(f.form?.h), formPuan(f.form?.a), 0]];
  }
  return ayna;
}
function analizHtml(f) {
  const b = basket(f), pr = b ? f.pr : probsOf(f);
  const re = ygKoyu(takimRenk(f.home) || '#2f54ff'), rd = ygKoyu(takimRenk(f.away) || '#5b6377');
  const takim = (t, fm, alt) => `<div class="yg-t"><span class="yg-disk">${arma(t)}</span><span class="yg-ad">${esc(t.n)}</span><span class="yg-alt">${alt ? `<span>${esc(alt)}</span>` : ''}${fm ? formHtml(fm) : ''}</span></div>`;
  const [bh, ba, bn] = b ? [tr(f.b.eh, 0), tr(f.b.ea, 0), 'beklenen sayı'] : [tr(f.m.lh, 1), tr(f.m.la, 1), 'beklenen gol'];
  const [altE, altD] = b ? [f.rec?.h || '', f.rec?.a || ''] : [f.rank?.h ? f.rank.h + '. sıra' : '', f.rank?.a ? f.rank.a + '. sıra' : ''];
  const sahne = `<div class="yg-sahne">
      <div class="yg-bas"><span>${esc(lgAd(f.lg))}</span><span>${fGun.format(new Date(f.date))} · ${fSaat.format(new Date(f.date))}${f.venue ? ' · ' + esc(f.venue) : ''}</span></div>
      <div class="yg-karsi">${takim(f.home, f.form?.h, altE)}<div class="yg-skor"><b>${bh}–${ba}</b><small>${bn}</small></div>${takim(f.away, f.form?.a, altD)}</div>
    </div>`;
  const olas = b ? [['ms1', `${f.home.n} kazanır`, pr.ms1, 'ev'], ['ms2', `${f.away.n} kazanır`, pr.ms2, 'dep']]
    : [['ms1', 'MS 1 · ' + f.home.n, pr.ms1, 'ev'], ['msx', 'Beraberlik', pr.msx, 'x'], ['ms2', 'MS 2 · ' + f.away.n, pr.ms2, 'dep']];
  const enY = Math.max(...olas.map(o => o[2]));
  const olasHtml = `<div class="yg-olas${b ? ' iki' : ''}">${olas.map(([k, ad, p]) => `<div class="yg-o1${p === enY ? ' en' : ''}"><b>${pct(p)}</b><span>${esc(ad)}</span><small>adil oran ${oran(p)}${ygOdd(k, p)}</small></div>`).join('')}
      <div class="yg-serit">${olas.map(([, , p, c]) => `<i class="${c}" style="flex:${p}"></i>`).join('')}</div></div>`;

  // Başkan'ın seçimi ve diğer seçimler
  const [ilk, ...diger] = f.top || [];
  let secim = '';
  if (ilk) {
    const pl = pickPayload(f, ilk);
    secim = `<button type="button" class="yg-ana${inSlip(pl.key) ? ' secili' : ''}" ${selAttr(pl)}>
        <span class="yg-et">Başkanın seçimi ${ygEt(ilk.tag)}</span>
        <span class="yg-ana-ad">${esc(pl.label)}</span>
        <span class="yg-ana-p"><b>${pct(pl.p)}</b><small>adil oran ${oran(pl.p)}${ygOdd(iddKey(pl), pl.p)}</small></span>
        <span class="yg-ekle"></span></button>`;
  }
  const digerHtml = diger.length ? ygKutu('Diğer seçimler', diger.map(x => { const pl = pickPayload(f, x); return `<button type="button" class="yg-sr${inSlip(pl.key) ? ' secili' : ''}" ${selAttr(pl)}>${ygEt(x.tag)}<span class="ad">${esc(pl.label)}</span><b class="${pcls(pl.p)}">${pct(pl.p)}</b><small>${oran(pl.p)}${ygOdd(iddKey(pl), pl.p)}</small></button>`; }).join(''), 'model · adil oran · iddaa') : '';

  // hüküm: sürpriz alarmı ve iki tarafın lehine olanlar
  const s = f.sur, al = s && s.lvl !== 'dengeli' && ALARM[s.lvl];
  const dog = s && (s.dog === 'h' ? f.home : f.away), fav = s && (s.dog === 'h' ? f.away : f.home);
  const liste = (ad, xs) => xs?.length ? `<div><h4>${esc(ad)} lehine</h4><ul>${xs.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '';
  const hukum = f.hukum ? ygKutu(`Başkanın hükmü${al ? ` <span class="yg-chip ${al[1]}">${al[0]}</span>` : ''}`,
    `<p class="yg-hukum">${esc(f.hukum)}</p>${s && (s.pro?.length || s.con?.length) ? `<div class="yg-neden">${liste(dog.n, s.pro)}${liste(fav.n, s.con)}</div>` : ''}${(f.nots || []).map(n => `<p class="yg-not"><b>Not · ${esc(n.ad)}:</b> ${esc(n.not)}</p>`).join('')}`, '', 'yg-hk') : '';
  const notlar = f.notes?.length ? ygKutu('Analiz', `<ol class="yg-notlar">${f.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ol>`) : '';

  // iki takımın beklentileri karşılıklı
  const ayBas = `<div class="yg-ayna-bas"><span>${esc(f.home.n)}</span><span>${esc(f.away.n)}</span></div>`;
  const ayna = ygAynaVeri(f);
  const aynaHtml = ygKutu('Karşılaştırma', ayBas + ayna.map(([ad, x, y, d]) => ygAyna(ad, x, y, d)).join(''), 'model beklentisi');

  // olasılık çubukları
  let piyasa = '', ek = '';
  if (b) {
    const g = id => f.mk.find(x => x.id === id);
    const sec = (id, n = 5) => { const gr = g(id); if (!gr) return []; const xs = gr.items.map((x, i) => [x, i]).filter(([x]) => x.p > 0.12 && x.p < 0.9).sort((a, c) => Math.abs(a[0].p - 0.55) - Math.abs(c[0].p - 0.55)).slice(0, n).sort((a, c) => a[1] - c[1]); return xs.map(([x]) => ygBar(payload(f, `b:${x.k}`, bEtiket(gr, x), { t: 'b', k: x.k, p: x.p }, x.p))); };
    const hnd = sec('bhnd'), tot = sec('btot'), iy = [...sec('biy', 2)];
    piyasa = ygKutu('Handikap ve toplam', `${hnd.length ? `<h4 class="yg-ara">Handikap</h4>${hnd.join('')}` : ''}${tot.length ? `<h4 class="yg-ara">Toplam sayı</h4>${tot.join('')}` : ''}${iy.length ? `<h4 class="yg-ara">İlk yarı</h4>${iy.join('')}` : ''}`, 'dokun: kupona ekle');
    const od = f.odds, fv = f.b.m >= 0 ? f.home : f.away;
    ek = ygKutu('Çizgiler', `<div class="yg-kare">
        <div><small>Beklenen toplam</small><b>${tr(f.b.t, 1)}</b>${od?.ou != null ? `<span>piyasa ${tr(od.ou, 1)}</span>` : ''}</div>
        <div><small>Beklenen fark</small><b>${tr(Math.abs(f.b.m), 1)}</b><span>${esc(fv.n)}</span></div>
        <div><small>Model çizgisi</small><b>${isaretli(f.b.line)}</b><span>${esc(f.home.n)}</span></div>
        ${od?.sp != null ? `<div><small>Piyasa çizgisi</small><b>${isaretli(od.sp)}</b><span>${esc(f.home.n)}</span></div>` : ''}</div>`);
  } else {
    const st = statesOf(f), sb = (k, ad) => ygBar(payload(f, `s:${k}`, ad, { t: 's', k }, pr[k]), ad);
    piyasa = ygKutu('Gol olasılıkları', `<h4 class="yg-ara">Toplam gol</h4>${[['ust5', '0,5 Üst'], ['ust15', '1,5 Üst'], ['ust25', '2,5 Üst'], ['ust35', '3,5 Üst'], ['ust45', '4,5 Üst']].map(([k, ad]) => sb(k, ad)).join('')}
        <h4 class="yg-ara">Karşılıklı gol ve yarılar</h4>${sb('kgvar', 'KG Var')}${sb('iyust5', 'İY 0,5 Üst')}${sb('iyust15', 'İY 1,5 Üst')}
        <h4 class="yg-ara">Takım golleri</h4>${sb('evust15', `${f.home.n} 1,5 Üst`)}${sb('depust15', `${f.away.n} 1,5 Üst`)}${sb('evust5', `${f.home.n} gol atar`)}${sb('depust5', `${f.away.n} gol atar`)}`, 'dokun: kupona ekle');
    const sk = scoreTable(st, 6);
    ek = ygKutu('En olası skorlar', `<div class="yg-skorlar">${sk.map((x, i) => { const pl = payload(f, `s:skor${x.k}`, `Skor ${x.k}`, { t: 's', k: `skor${x.k}` }, x.p); return `<button type="button" class="${i ? '' : 'en'}${inSlip(pl.key) ? ' secili' : ''}" ${selAttr(pl)}><b>${esc(x.k)}</b><small>${pct(x.p)}</small></button>`; }).join('')}</div>`, 'ev – deplasman');
  }

  // aralarındaki maçlar
  let h2h = '';
  if (!b && f.h2h?.list?.length) {
    const h = f.h2h, a = h.all;
    h2h = ygKutu('Aralarındaki maçlar', `<div class="yg-kare">
        <div><small>${esc(f.home.n)} gözünden</small><b>${a.w}G ${a.d}B ${a.l}M</b><span>gol ${a.gf}–${a.ga}</span></div>
        <div><small>2,5 üst biten</small><b>${pct(h.o25)}</b></div><div><small>Karşılıklı gol</small><b>${pct(h.btts)}</b></div></div>
      <div class="yg-h2h">${h.list.slice(0, 5).map(m => `<div><span>${fTarih.format(new Date(m.d))}</span><span class="${m.hid === f.home.id ? 'biz' : ''}">${esc(m.hn)}</span><b>${m.hs}-${m.as}</b><span class="${m.hid === f.home.id ? '' : 'biz'}">${esc(m.an)}</span></div>`).join('')}</div>`, `son ${h.list.length} maç`);
  } else if (b && f.h2h?.length) {
    const w = f.h2h.filter(m => (m.hn === f.home.n) === (m.hs > m.as)).length;
    h2h = ygKutu('Aralarındaki maçlar', `<div class="yg-kare"><div><small>${esc(f.home.n)} gözünden</small><b>${w}G ${f.h2h.length - w}M</b></div></div>
      <div class="yg-h2h">${f.h2h.slice(0, 5).map(m => `<div><span>${fTarih.format(new Date(m.d))}</span><span class="${m.hn === f.home.n ? 'biz' : ''}">${esc(m.hn)}</span><b>${m.hs}-${m.as}</b><span class="${m.hn === f.home.n ? '' : 'biz'}">${esc(m.an)}</span></div>`).join('')}</div>`, `son ${f.h2h.length} maç`);
  }
  // eksikler
  let eksik = '';
  if (!b && !f.lite && LIG[f.lg]?.absAt && f.abs) {
    const ek2 = (t, xs) => `<div><h4>${esc(t.n)} <small>${xs.length} oyuncu</small></h4>${xs.length ? `<p>${xs.slice(0, 6).map(x => `<span>${esc(x.n)}</span>`).join('')}${xs.length > 6 ? `<span>+${xs.length - 6}</span>` : ''}</p>` : '<p class="yok">Bildirilen eksik yok</p>'}</div>`;
    eksik = ygKutu('Eksikler', `<div class="yg-eksik">${ek2(f.home, f.abs.h || [])}${ek2(f.away, f.abs.a || [])}</div>`, 'Transfermarkt');
  }
  const zayif = f.kupon === false ? `<p class="yg-uyari"><b>Bu ligde model zayıf.</b> Geçmiş maçlarda tabandan daha iyi sonuç vermedi; olasılıkları temkinli oku.</p>` : '';
  return `<article class="yg" id="ygKok" data-fid="${esc(f.id)}" data-idd="${esc(f.id)}" style="--yev:${re};--ydep:${rd};--yev2:${ygAcik(re)};--ydep2:${ygAcik(rd)}">
      ${sahne}${olasHtml}${zayif}
      <div class="yg-tam">${profilHtml(f)}</div>
      <div class="yg-ic">
        <div class="yg-sol">${secim}${hukum}${digerHtml}${notlar}</div>
        <div class="yg-sag">${aynaHtml}${piyasa}${ek}${h2h}${eksik}</div>
      </div>
      <div class="yg-tam">${marketHtml(f)}</div>
      <a class="yg-paylas" href="#/mac/${esc(f.id)}/tablo">Bu analizi Instagram ve X için görsele çevir ›</a>
    </article>`;
}
// ---- analiz sekmesi: tercih profilleri ve bütün marketler ---------------------------------
const L1 = x => String(x).replace('.', ',');
// maçın bütün tekli tercihleri: { pl (kupon yükü), g (market grubu) }
function ygAdaylar(f) {
  const out = [];
  if (basket(f)) {
    for (const gr of f.mk || []) for (const x of gr.items) out.push({ g: gr.id, pl: payload(f, `b:${x.k}`, bEtiket(gr, x), { t: 'b', k: x.k, p: x.p }, x.p) });
    return out;
  }
  const pr = probsOf(f);
  const ad = k => labelOf(k).replace(/^Ev [Ss]ahibi/, f.home.n).replace(/^Deplasman(?= \d| iki)/, f.away.n);
  for (const gr of GROUPS) for (const k of gr.keys) if (pr[k] != null) out.push({ g: gr.id, pl: payload(f, `s:${k}`, ad(k), { t: 's', k }, pr[k]) });
  if (f.cnt) for (const [stn, ad, ls, c] of [['cor', 'Korner', COR_LINES, f.cnt.cor], ['card', 'Kart', CARD_LINES, f.cnt.card]]) {
    const m = c.h + c.a;
    for (const l of ls) { const p = countOver(m, c.phi, l); out.push({ g: stn, pl: payload(f, `c:${stn}:u:${l}`, `${ad} ${L1(l)} Üst`, { t: 'i', p }, p) }, { g: stn, pl: payload(f, `c:${stn}:a:${l}`, `${ad} ${L1(l)} Alt`, { t: 'i', p: 1 - p }, 1 - p) }); }
  }
  if (f.pl) for (const [side, xs, lam] of [['h', f.pl.h || [], f.m.lh], ['a', f.pl.a || [], f.m.la]]) for (const x of xs) {
    const p = 1 - Math.exp(-lam * x.q); out.push({ g: 'oyuncu', pl: payload(f, `p:${x.id}:gol`, `${x.n} gol atar`, { t: 'pg', side, q: x.q }, p) });
  }
  return out;
}
// her market grubundan en çok bir tercih: liste çeşitli olsun
function cesitli(xs, n) { const kul = new Set(), out = []; for (const x of xs) { if (kul.has(x.g)) continue; kul.add(x.g); out.push(x); if (out.length === n) break; } return out; }
const ygSatir = (pl, sag = '') => `<button type="button" class="yg-sr${inSlip(pl.key) ? ' secili' : ''}" ${selAttr(pl)}><span class="ad">${esc(pl.label)}</span><b class="${pcls(pl.p)}">${pct(pl.p)}</b><small>${oran(pl.p)}${sag}</small></button>`;
const PROFIL = [
  ['banko', 'Banko', 'Tutma olasılığı yüksek, oranı düşük', x => x.pl.p >= 0.72 && x.pl.p <= 0.93, (a, b) => b.pl.p - a.pl.p],
  ['dengeli', 'Dengeli', 'Olasılık ve oran ortada', x => x.pl.p >= 0.52 && x.pl.p < 0.72, (a, b) => b.pl.p - a.pl.p],
  ['surpriz', 'Yüksek oran', 'Tutarsa iyi öder, risk yüksek', x => x.pl.p >= 0.17 && x.pl.p < 0.4, (a, b) => b.pl.p - a.pl.p],
];
function profilHtml(f) {
  const xs = ygAdaylar(f).filter(x => x.g !== 'oyuncu' || x.pl.p < 0.6);
  const kart = (id, ad, ack, ic) => `<div class="yg-pk ${id}"><h4>${ad}<small>${ack}</small></h4>${ic}</div>`;
  return `<section class="yg-kutu yg-profil-k"><h3>Tercih profilleri <small>Her listede farklı marketlerden en iyi seçenekler · dokun: kupona ekle</small></h3><div class="yg-profil">
    ${PROFIL.map(([id, ad, ack, fl, so]) => { const l = cesitli(xs.filter(fl).sort(so), 4); return kart(id, ad, ack, l.length ? l.map(x => ygSatir(x.pl, ygOdd(iddKey(x.pl), x.pl.p))).join('') : '<p class="yg-bos">Bu maçta bu profile uyan tercih yok.</p>'); }).join('')}
    ${kart('deger', 'Değerli', 'iddaa oranı modelin adil oranından yüksek', '<div id="ygDeger"><p class="yg-bos">iddaa bülteni bekleniyor…</p></div>')}
  </div></section>`;
}
// iddaa oranı gelince "Değerli" listesi doldurulur
function degerDoldur(f) {
  const el = $('#ygDeger'); if (!el) return;
  const I = iddaaHazir()?.m[f.id]?.o;
  if (!I) { el.innerHTML = '<p class="yg-bos">Bu maç için iddaa oranı bulunamadı.</p>'; return; }
  const xs = ygAdaylar(f).map(x => ({ ...x, o: I[iddKey(x.pl)] })).filter(x => x.o && x.pl.p >= 0.25 && x.o * x.pl.p > 1.04).sort((a, b) => b.o * b.pl.p - a.o * a.pl.p);
  const l = cesitli(xs, 4);
  el.innerHTML = l.length ? l.map(x => ygSatir(x.pl, `<em class="yg-o deger">${tr(x.o)}</em> <span class="yg-fark">+%${Math.round((x.o * x.pl.p - 1) * 100)}</span>`)).join('') : '<p class="yg-bos">Bültende modelin değerli bulduğu oran yok.</p>';
}
// bütün marketler: kısa kutucuklar, dokununca kupona girer
const ygCip = (pl, ad = pl.label) => `<button type="button" class="yg-cp${inSlip(pl.key) ? ' secili' : ''}" ${selAttr(pl)}><span>${esc(ad)}</span><b class="${pcls(pl.p)}">${pct(pl.p)}</b><small>${oran(pl.p)}${ygOdd(iddKey(pl), pl.p)}</small></button>`;
function marketHtml(f) {
  const xs = ygAdaylar(f), grup = id => xs.filter(x => x.g === id);
  const blok = (ad, l, alt = '') => l.length ? `<div class="yg-mk"><h4>${esc(ad)}${alt ? ` <small>${esc(alt)}</small>` : ''}</h4><div class="yg-cipler">${l.map(x => ygCip(x.pl, x.ad)).join('')}</div></div>` : '';
  let ic = '';
  if (basket(f)) {
    ic = (f.mk || []).map(gr => blok(gr.name, grup(gr.id), gr.note || '')).join('');
  } else {
    const kisa = (l, ev, dep) => l.map(x => ({ ...x, ad: x.pl.label.replace('Ev Sahibi', ev).replace('Deplasman', dep) }));
    const ust = (g) => grup(g).sort((a, b) => b.pl.p - a.pl.p);
    ic = [
      blok('Maç sonucu ve çifte şans', [...grup('ms'), ...grup('cs')]),
      blok('Handikap', grup('hnd')),
      blok('İlk yarı', [...grup('iy'), ...grup('iyau'), ...grup('iykg')]),
      blok('İkinci yarı', [...grup('2y'), ...grup('2yau')]),
      blok('İY / MS', ust('iyms').slice(0, 6), 'en olası 6'),
      blok('Takım golleri', kisa([...grup('evau'), ...grup('depau')].filter(x => /Üst/.test(x.pl.label)), f.home.n, f.away.n)),
      blok('Gol zamanı ve tek/çift', [...grup('yarigol'), ...grup('cokgol'), ...grup('tc')]),
      blok('Korner', grup('cor'), f.cnt ? `beklenen ${tr(f.cnt.cor.h + f.cnt.cor.a, 1)}` : ''),
      blok('Kart', grup('card'), f.cnt ? `beklenen ${tr(f.cnt.card.h + f.cnt.card.a, 1)}${f.ref ? ' · hakem ' + f.ref : ''}` : ''),
      blok('Gol atar', ust('oyuncu').slice(0, 8), 'oyuncu sahaya çıkarsa'),
    ].join('');
    const pr = probsOf(f);
    if ((f.smc || []).length) ic += `<div class="yg-mk genis"><h4>Aynı maç kombineleri <small>birlikte gerçekleşme olasılığı</small></h4><div class="yg-komb">${f.smc.map(s => { const legs = s.legs.map(l => pickPayload(f, { ...l, p: l.t === 's' ? pr[l.k] : undefined })); return `<div><span class="bacak">${s.legs.map(l => esc(l.label)).join(' <i>+</i> ')}</span><b class="${pcls(s.p)}">${pct(s.p)}</b><small>${oran(s.p)}</small>${multiBtn(legs, 'Ekle', 'yg-kekle')}</div>`; }).join('')}</div></div>`;
  }
  return `<section class="yg-kutu yg-market"><h3>Bütün tercihler <small>Yüzde: modelin olasılığı · adil oran · iddaa</small></h3><div class="yg-mkler">${ic}</div></section>`;
}
// sahne renkleri: logodan çıkan ya da bilinen takım rengi gelince güncellenir
async function analizRenk() {
  const kok = $('#ygKok'); if (!kok) return;
  const f = (await load('fikstur')).fixtures.find(x => x.id === kok.dataset.fid); if (!f) return;
  const [re, rd] = await paylasRenk(f);
  // iddaa bülteni gelince Değerli listesi (en çok 5 sn bekle)
  const d = await load('fikstur');
  (iddaaHazir() ? Promise.resolve() : Promise.race([iddaaYukle(d.fixtures, kadinLig).catch(() => {}), new Promise(r => setTimeout(r, 5000))])).then(() => { if (kok.isConnected) degerDoldur(f); });
  for (const [v, c] of [['--yev', ygKoyu(re)], ['--ydep', ygKoyu(rd)], ['--yev2', ygAcik(ygKoyu(re))], ['--ydep2', ygAcik(ygKoyu(rd))]]) kok.style.setProperty(v, c);
}
// paylaşım görseli ve analiz sahnesi için takım renkleri
async function paylasRenk(f) {
  // sitede çok açık renkler griye çekilir (beyaz kartta kaybolmasın); şeritte Türk takımları kendi rengiyle görünsün
  const BILINEN = [[/fenerbah/i, '#14284b'], [/galatasaray/i, '#a90432'], [/be[sş]ikta[sş]/i, '#111111'], [/trabzon/i, '#7a1e3a'], [/anadolu efes/i, '#0c2b5e'], [/t[uü]rk telekom/i, '#0a3d8f'], [/bah[cç]e[sş]ehir/i, '#0e5aa7'], [/karş?[iı]yaka/i, '#0e7a3b'], [/tofa[sş]/i, '#0f4c9c']];
  const renk = async t => { const r = takimRenk(t) || (t.logo ? await logoRengi(t.logo) : null), bil = BILINEN.find(([re]) => re.test(t.n)); return bil && (!r || r === '#c3c9d4' || f.lg !== 'tur.1') && !hexOk(t.c) ? bil[1] : r; };
  let [re, rd] = await Promise.all([renk(f.home), renk(f.away)]);
  re ||= '#2f54ff'; rd ||= '#0f1320';
  const fark = (p, q) => { const n = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); const [a, c] = [n(p), n(q)]; return Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]); };
  if (fark(re, rd) < 60) rd = fark(re, '#0f1320') < 60 ? '#8a93a6' : '#0f1320'; // iki takım aynı renkteyse ayırt edilsin
  return [re, rd];
}
// ---- paylaşım tablosu: maçın analizini görsel olarak çizmek için gereken veri ------------
const tabloGovde = f => `<section class="kart tb-kok" id="tabloKok" data-fid="${esc(f.id)}"><p class="soluk">Görsel hazırlanıyor…</p></section><p class="soluk" style="font-size:13px">Bu sekme maçın analizini Instagram ve X'te paylaşılacak bir görsele çevirir: beklenen skor, olasılıklar, Başkan'ın seçimi ve hükmü, iddaa oranları.</p>`;
async function tabloSekme() {
  const kok = $('#tabloKok'); if (!kok) return;
  const d = await load('fikstur'), f = d.fixtures.find(x => x.id === kok.dataset.fid);
  // iddaa oranları görselde de olsun: bülten henüz gelmediyse en çok 4 sn bekle
  if (f && !iddaaHazir()) await Promise.race([iddaaYukle(d.fixtures, kadinLig).catch(() => {}), new Promise(r => setTimeout(r, 4000))]);
  if (f && kok.isConnected) tabloKur(kok, await tabloVeri(f));
}
async function tabloVeri(f) {
  const b = basket(f), I = iddaaHazir()?.m[f.id]?.o || {};
  const [re, rd] = await paylasRenk(f);
  const t = (x, fm, alt, c) => ({ n: x.n, logo: x.logo, renk: c, form: fm, alt });
  const secimler = f.top.map(x => { const pl = pickPayload(f, x), k = iddKey(pl); return { tag: x.tag, label: x.label, p: x.p, idd: k ? I[k] : null }; });
  const v = { lig: LIG[f.lg]?.name || lgAd(f.lg), tarih: `${fGun.format(new Date(f.date))} · ${fSaat.format(new Date(f.date))}`, hukum: f.hukum || '', secimler, notlar: f.notes || [], uyari: f.kupon === false };
  if (b) {
    const fav = f.b.m >= 0 ? f.home : f.away, kisa = x => x.s && x.n.length > 12 ? x.s : x.n;
    Object.assign(v, {
      ev: t(f.home, f.form?.h, f.rec?.h || '', re), dep: t(f.away, f.form?.a, f.rec?.a || '', rd),
      bek: { h: tr(f.b.eh, 0), a: tr(f.b.ea, 0), ad: 'beklenen sayı' },
      olas: [{ ad: `${f.home.n} kazanır`, p: f.pr.ms1, renk: re, idd: I.ms1 }, { ad: `${f.away.n} kazanır`, p: f.pr.ms2, renk: rd, idd: I.ms2 }],
      sayilar: [['Beklenen toplam', tr(f.b.t, 1), 'sayı'], ['Beklenen fark', tr(Math.abs(f.b.m), 1), kisa(fav)], ['Model çizgisi', isaretli(f.b.line), kisa(fav)], f.odds?.ou != null ? ['Piyasa toplamı', tr(f.odds.ou, 1)] : f.h2h?.length ? ['Aralarında', `${f.h2h.filter(m => (m.hn === f.home.n) === (m.hs > m.as)).length}-${f.h2h.filter(m => (m.hn === f.home.n) !== (m.hs > m.as)).length}`, `son ${f.h2h.length} maç`] : null],
    });
  } else {
    const pr = probsOf(f), al = f.sur && ALARM[f.sur.lvl];
    Object.assign(v, {
      ev: t(f.home, f.form?.h, f.rank?.h ? f.rank.h + '. sıra' : '', re), dep: t(f.away, f.form?.a, f.rank?.a ? f.rank.a + '. sıra' : '', rd),
      bek: { h: tr(f.m.lh, 1), a: tr(f.m.la, 1), ad: 'beklenen gol' },
      olas: [{ ad: 'MS 1', p: pr.ms1, renk: re, idd: I.ms1 }, { ad: 'Beraberlik', p: pr.msx, renk: '#d5dae3', idd: I.msx }, { ad: 'MS 2', p: pr.ms2, renk: rd, idd: I.ms2 }],
      rozet: al && f.sur.lvl !== 'dengeli' ? [al[0], { kirmizi: '#e0383c', altin: '#2f54ff', yesil: '#0c9a58' }[al[1]] || '#384052', { kirmizi: 'rgba(224,56,60,.11)', altin: 'rgba(47,84,255,.11)', yesil: 'rgba(12,154,88,.12)' }[al[1]] || '#f3f5f9'] : null,
      sayilar: [['2,5 Üst', pct(pr.ust25)], ['KG Var', pct(pr.kgvar)], ...(f.cnt ? [['Korner', tr(f.cnt.cor.h + f.cnt.cor.a, 1), 'beklenen'], ['Kart', tr(f.cnt.card.h + f.cnt.card.a, 1), 'beklenen']] : [['İY 0,5 Üst', pct(pr.iyust5)], ['Toplam gol', tr(f.m.lh + f.m.la, 1), 'beklenen']])],
    });
  }
  const xs = ygAdaylar(f).filter(x => x.g !== 'oyuncu' || x.pl.p < 0.6);
  v.profiller = PROFIL.map(([id, ad, , fl, so]) => ({ id, ad, xs: cesitli(xs.filter(fl).sort(so), 3).map(x => ({ label: x.pl.label, p: x.pl.p, idd: I[iddKey(x.pl)] || null })) })).filter(q => q.xs.length);
  v.ayna = ygAynaVeri(f).map(([ad, p, q, d]) => [ad, p, q, tr(p, d), tr(q, d)]);
  v.skorlar = b ? [] : scoreTable(statesOf(f), 6);
  return v;
}

// ---- hüküm, sürpriz, aralarındaki maçlar, piyasa --------------------------------------
const ALARM = { 'yüksek': ['Sürpriz alarmı: yüksek', 'kirmizi'], orta: ['Sürpriz alarmı: orta', 'altin'], 'düşük': ['Sürpriz alarmı: düşük', 'yesil'], dengeli: ['Favori yok', 'mavi'] };
const para = v => '£' + Math.round(v).toLocaleString('tr-TR');
const basladi = f => Date.now() >= +new Date(f.date);
function hukumHtml(f) {
  const s = f.sur, al = ALARM[s.lvl] || ALARM.dengeli, dog = s.dog === 'h' ? f.home : f.away, fav = s.dog === 'h' ? f.away : f.home;
  const od = f.odds, mo = od && (s.dog === 'h' ? od.h : od.a);
  const show = s.lvl === 'yüksek' || s.lvl === 'orta';
  return `<section class="kart grup genis hukum"><h3>Başkanın hükmü <span class="etiket ${al[1]}">${al[0]}</span></h3>
    <p class="hukum-yazi">${esc(f.hukum)}</p>
    ${show ? `<div class="izgara iki">${secBtn(payload(f, `s:${s.k}`, `${dog.n} kazanır (${s.label})`, { t: 's', k: s.k }, s.pS), 'sürpriz')}${secBtn(payload(f, `s:${s.kDc}`, `${dog.n} kaybetmez (${s.labelDc})`, { t: 's', k: s.kDc }, s.pNot))}</div>
      ${mo ? `<p class="piyasa" style="margin-top:10px">${esc(dog.n)} için piyasa oranı <b>${tr(mo)}</b>, modelin adil oranı <b>${oran(s.pS)}</b>. ${mo > 1 / s.pS ? 'Piyasa oranı adil oranın üstünde: modele göre değerli.' : 'Piyasa oranı adil oranın altında: modele göre bu oranda değer yok.'}</p>` : ''}` : ''}
    ${s.pro.length || s.con.length ? `<div class="neden">${s.pro.length ? `<div><h4>${esc(dog.n)} lehine</h4><ul>${s.pro.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}${s.con.length ? `<div><h4>${esc(fav.n)} lehine</h4><ul>${s.con.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}</div>` : ''}
    ${(f.nots || []).map(n => `<p class="bnot"><b>Not · ${esc(n.ad)}:</b> ${esc(n.not)}</p>`).join('')}
  </section>`;
}
function h2hHtml(f) {
  const h = f.h2h; if (!h || !h.list.length) return '';
  const rec = (o, ad) => o.n ? `<div class="kutu"><b>${o.w}G ${o.d}B ${o.l}M</b><span>${ad} · ${o.n} maç · gol ${o.gf}–${o.ga}</span></div>` : '';
  let fark = '';
  if (h.here.n >= 2 && h.there.n >= 2) {
    const a = (3 * h.here.w + h.here.d) / h.here.n, b = (3 * h.there.w + h.there.d) / h.there.n;
    fark = Math.abs(a - b) >= 0.75 ? `${f.home.n} bu eşleşmede ${a > b ? 'kendi sahasında' : 'deplasmanda'} belirgin biçimde daha iyi: maç başı ${tr(a, 1)} puana karşı ${tr(b, 1)} puan.` : `Saha değişince tablo pek değişmiyor: ${f.home.n} evinde maç başı ${tr(a, 1)}, deplasmanda ${tr(b, 1)} puan almış.`;
  }
  return `<section class="kart grup genis"><h3>Aralarındaki maçlar <small>${esc(f.home.n)} gözünden · son ${h.list.length} maç</small></h3>
    <div class="kutular uc">${rec(h.all, 'Toplam')}${rec(h.here, `${esc(f.home.n)} evindeyken`)}${rec(h.there, `${esc(f.away.n)} evindeyken`)}</div>
    ${fark ? `<p class="piyasa" style="margin-top:10px">${esc(fark)}</p>` : ''}
    <p class="soluk" style="font-size:13px;margin:8px 0">2,5 üst biten: ${pct(h.o25)} · karşılıklı gol: ${pct(h.btts)}</p>
    <div class="h2h">${h.list.map(m => `<div class="h2-satir"><span class="soluk">${fTarih.format(new Date(m.d))}</span><span class="${m.hid === f.home.id ? 'biz' : ''}">${esc(m.hn)}</span><b>${m.hs}-${m.as}</b><span class="${m.hid === f.home.id ? '' : 'biz'}">${esc(m.an)}</span></div>`).join('')}</div>
  </section>`;
}
function piyasaHtml(f, pr) {
  const od = f.odds, pm = f.para?.ms, pa = f.para?.au;
  if (!od?.h && !pm) return '';
  const ok = (a, b) => !a || !b || Math.abs(a - b) < 0.005 ? '' : b < a ? ' <span class="dus">▼</span>' : ' <span class="yuk">▲</span>';
  const ad = ['MS 1', 'X', 'MS 2'];
  const hareket = od?.h && od.oh ? `<div class="oranlar">${[[od.oh, od.h], [od.od, od.d], [od.oa, od.a]].map(([a, b], i) => `<div><span>${ad[i]}</span><b>${tr(b)}${ok(a, b)}</b><small>açılış ${tr(a)}</small></div>`).join('')}</div>` : od?.h ? `<div class="oranlar">${[od.h, od.d, od.a].map((b, i) => `<div><span>${ad[i]}</span><b>${tr(b)}</b></div>`).join('')}</div>` : '';
  const akis = (p, adlar) => `<div class="akis">${adlar.map((n, i) => `<div class="ak"><span>${n}</span><div class="iz"><i style="width:${Math.round(p.pct[i] * 100)}%"></i></div><b>${pct(p.pct[i])}</b><small>${para(p.v[i])}</small></div>`).join('')}</div>`;
  let yorum = '';
  if (pm && pm.tot >= 3000) {
    const imp = pm.n.map(o => o ? 1 / o : 0), s = imp[0] + imp[1] + imp[2] || 1, taraf = [f.home.n, 'beraberlik', f.away.n];
    const i = [0, 1, 2].sort((a, b) => (pm.pct[b] - imp[b] / s) - (pm.pct[a] - imp[a] / s))[0];
    if (pm.pct[i] - imp[i] / s >= 0.1) yorum = `Para ağırlıkla ${taraf[i]} tarafına gitmiş: hacmin ${pct(pm.pct[i])} kadarı, oranın ima ettiği pay ise ${pct(imp[i] / s)}.`;
  }
  return `<section class="kart grup genis"><h3>Piyasa ve para akışı</h3>
    ${hareket ? `<h4 class="alt-bas">Piyasa oranı${od.oh ? ' · ▼ düşen oran o tarafa para girdiğini gösterir' : ''}</h4>${hareket}<p class="soluk" style="font-size:13px;margin:8px 0 0">Modelin adil oranı: ${oran(pr.ms1)} / ${oran(pr.msx)} / ${oran(pr.ms2)}</p>` : ''}
    ${pm ? `<h4 class="alt-bas">Maç sonucuna yatan para <small>Betfair borsasında eşleşen toplam ${para(pm.tot)}</small></h4>${akis(pm, ad)}${yorum ? `<p class="piyasa" style="margin-top:10px">${esc(yorum)}</p>` : pm.tot < 3000 ? '<p class="soluk" style="font-size:13px;margin:10px 0 0">Hacim henüz çok düşük; bu dağılım yön göstermez.</p>' : ''}` : ''}
    ${pa && pa.tot >= 200 ? `<h4 class="alt-bas">2,5 alt / üst <small>toplam ${para(pa.tot)}</small></h4>${akis(pa, ['2,5 Alt', '2,5 Üst'])}` : ''}
    ${pm ? `<p class="soluk" style="font-size:12.5px;margin:10px 0 0">Kaynak: Betfair borsası hacimleri (arbworld.net), ${fKisa.format(new Date(pm.at))}. Yalnızca bu borsadaki eşleşen bahisleri gösterir; bahis sitelerine yatan toplam parayı değil. Hacim maç saatine yaklaştıkça büyür.</p>` : '<p class="soluk" style="font-size:12.5px;margin:10px 0 0">Bu maç için para akışı verisi henüz yok.</p>'}
  </section>`;
}

// ---- canlı --------------------------------------------------------------------------
const GENEL = { lh: 1.45, la: 1.2, s: 0.44, sot: { h: 4.6, a: 3.9 }, cor: { h: 5.3, a: 4.4 }, card: { h: 2, a: 2.3 } };
// ESPN günü ABD doğu saatine göre keser; gece yarısı civarında Türkiye günü ile ikisi birden sorulur
const gunStr = tz => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()).replace(/-/g, '');
let canliVeri = null, canliT = null, canliAt = 0, canliKat = 'hepsi', canliTum = false;
const ESPN = ['site.web.api.espn.com', 'site.api.espn.com']; let espnI = 0;
// bazı reklam engelleyiciler site.api adresini keser; aynı veriyi veren ikinci adres yedek olarak denenir
async function espnAl(yol) { let son; for (const i of [espnI, 1 - espnI]) { try { const r = await fetch(`https://${ESPN[i]}/apis/site/v2/sports/${yol}`); if (r.ok) { espnI = i; return await r.json(); } son = r.status; } catch (e) { son = e; } } throw son; }
// Küçük futbol ligleri ile EuroLeague, Arjantin ve Uruguay basketbolu: 365scores açık skor akışı (tek istek)
const sinir = (x, a, b) => Math.max(a, Math.min(b, x));
const ATILAN = new Set(['fc', 'cf', 'sc', 'cd', 'ud', 'sd', 'ac', 'fk', 'sk', 'club', 'de', 'al', 'the', 'w']);
const adParca = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(x => x && !ATILAN.has(x));
function benzer(a, b) { const x = adParca(a), y = adParca(b); if (!x.length || !y.length) return 0; let n = 0; for (const t of x) if (y.some(u => u === t || (t.length >= 4 && u.length >= 4 && (u.startsWith(t.slice(0, 4)) || t.startsWith(u.slice(0, 4)))))) n++; return n / Math.min(x.length, y.length); }
const gunTR = kay => { const p = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(Date.now() + kay * 86400e3)); return p; };
function parse365(g, lg, adaylar) {
  const state = g.statusGroup === 2 ? 'pre' : g.statusGroup === 3 ? 'in' : 'post', st = String(g.statusText || ''), H = g.homeCompetitor || {}, A = g.awayCompetitor || {};
  if (state === 'post' && !/end|final|after|pen/i.test(st)) return null; // ertelenen, yarıda kalan
  const t = +new Date(g.startTime);
  // kendi maç listemizle eşleştir: aynı lig, aynı saat, en benzer takım adları
  let f = null, en = 0; const ys = adaylar.filter(x => x.lg === lg.id && Math.abs(+new Date(x.date) - t) <= 25 * 60e3);
  for (const x of ys) { const p = benzer(H.name, x.home.n) + benzer(A.name, x.away.n) + 0.6 * (benzer(H.longName, x.home.n) + benzer(A.longName, x.away.n)); if (p > en) { en = p; f = x; } }
  if (en < 0.9 && ys.length !== 1) f = en >= 0.5 ? f : null;
  const yan = (c, ft) => ({ id: ft?.id || 'x' + String(c.id ?? '').replace(/[^A-Za-z0-9_-]/g, ''), n: ft?.n || c.name, logo: ft?.logo || null, score: Math.max(0, +c.score || 0) });
  const h = yan(H, f?.home), a = yan(A, f?.away), ht = state === 'in' && /half ?time|break/i.test(st);
  const taban = { id: f?.id || 'x' + String(g.id ?? '').replace(/[^A-Za-z0-9_-]/g, ''), lg: lg.id, date: new Date(t).toISOString(), state, done: state === 'post', ht, dis: true };
  if (lg.sp === 'b') {
    const q = /Q(\d)/i.exec(st), ot = state === 'in' && /ot|over|extra/i.test(st), per = q ? +q[1] : ht ? 2 : /2nd/i.test(st) ? 3 : 1;
    const m = /^(\d+):(\d+)$/.exec(g.gameTimeDisplay || ''), kal = m ? sinir(+m[1] + +m[2] / 60, 0, 10) : 5;
    const rem = state === 'post' ? 0 : state === 'pre' ? 40 : ht ? 20 : ot ? Math.min(5, kal) : (4 - per) * 10 + kal;
    return { ...taban, sp: 'b', period: ot ? 5 : per, ot, rem, reg: 40, clock: state === 'post' ? 'Bitti' : state === 'pre' ? '' : ot ? 'Uzatma' : ht ? 'Devre' : `${per}. çeyrek${m ? ' ' + g.gameTimeDisplay : ''}`, h: { ...h, q: [] }, a: { ...a, q: [] } };
  }
  const period = state !== 'in' ? 0 : /1st/i.test(st) || ht ? 1 : 2;
  const min = ht ? 45 : state !== 'in' ? 0 : period === 1 ? sinir(+g.gameTime || 1, 1, 46) : /2nd/i.test(st) ? sinir(+g.gameTime || 46, 46, 94) : 94;
  for (const x of [h, a]) Object.assign(x, { sh: null, sot: null, cor: null, pos: null, fc: null, yc: null, rc: 0 });
  return { ...taban, period, min, clock: ht ? 'Devre' : state === 'post' ? 'Bitti' : state === 'pre' ? '' : min + "'", h, a, goals: [] };
}
async function disAl(Ls, adaylar) {
  const harita = {}; for (const l of Ls) for (const c of l.c365 || []) harita[c] = l;
  const ids = Object.keys(harita); if (!ids.length) return [];
  // gün Türkiye saatine göre; gece yarısından sonraki ilk saatlerde dünün maçları da istenir
  const bas = gunTR(+fSaatNo.format(new Date()) < 4 ? -1 : 0), son = gunTR(0);
  const r = await fetch(`https://webws.365scores.com/web/games/allscores/?appTypeId=5&langId=1&timezoneName=Europe/Istanbul&userCountryId=1&showOdds=false&onlyLiveGames=false&startDate=${bas}&endDate=${son}&competitions=${ids.join(',')}`);
  if (!r.ok) throw r.status;
  return ((await r.json()).games || []).map(g => harita[g.competitionId] ? parse365(g, harita[g.competitionId], adaylar) : null).filter(Boolean);
}
const canliYok = lg => { const l = LIG[lg]; return !!l && !!l.lite && !(l.c365 || []).length; }; // canlı skoru hiçbir kaynaktan gelmeyen ligler
async function canliCek(d) {
  const gunler = [...new Set([gunStr('America/New_York'), gunStr(TZ)])], Ls = Object.values(LIG), isler = [];
  for (const id of CANLI_LG) for (const g of gunler) isler.push(espnAl(`soccer/${id}/scoreboard?dates=${g}`).then(j => (j.events || []).map(e => ({ lg: id, ...parseEvent(e) }))));
  for (const l of Ls.filter(l => l.sp === 'b' && l.espn)) for (const g of gunler) isler.push(espnAl(`basketball/${l.espn}/scoreboard?dates=${g}&limit=500${l.groups ? '&groups=' + l.groups : ''}`).then(j => (j.events || []).map(e => ({ lg: l.id, ...parseEventB(e, l.q || 10) }))));
  isler.push(disAl(Ls, [...d.fixtures, ...(d.canli || [])]));
  const rs = await Promise.allSettled(isler);
  const out = [], seen = new Set(); let ok = 0;
  for (const r of rs) { if (r.status !== 'fulfilled') continue; ok++; for (const s of r.value) { if (!s || seen.has(s.id)) continue; seen.add(s.id); out.push(s); } }
  if (!ok) throw new Error('canlı veri');
  canliVeri = out.sort((a, b) => a.date.localeCompare(b.date)); canliAt = Date.now();
  return canliVeri;
}
function onceki(d, s) {
  const f = d.fixtures.find(x => x.id === s.id) || (d.canli || []).find(x => x.id === s.id);
  if (s.sp === 'b') {
    const names = { h: f?.home.n || s.h.n, a: f?.away.n || s.a.n };
    if (f?.b) return { f, pre: { m: f.b.m, t: f.b.t, sm: f.b.sm, st: f.b.st }, names };
    const av = LIG[s.lg]?.avg || { pts: 80, H: 3, sm: 13, st: 18 };
    return { pre: { m: av.H, t: 2 * av.pts, sm: av.sm, st: av.st }, genel: true, names };
  }
  if (!f) return { pre: GENEL, genel: true, names: { h: s.h.n, a: s.a.n } };
  return { f, pre: { lh: f.m.lh, la: f.m.la, s: f.m.s, sot: f.cnt?.sot, cor: f.cnt?.cor, card: f.cnt?.card }, names: { h: f.home.n, a: f.away.n } };
}
const GUVEN = { 'yüksek': ['Yüksek güven', 'yesil'], orta: ['Orta güven', 'altin'], 'düşük': ['Düşük güven · yüksek oran', 'kirmizi'] };
const hesap = (o, s) => s.sp === 'b' ? onerilerB(o.pre, s, o.names) : oneriler(o.pre, s, o.names);
function canliKart(d, s) {
  const o = onceki(d, s), r = hesap(o, s), en = r.tiers['yüksek'][0] || r.tiers.orta[0], risk = r.tiers['düşük'][0], b = s.sp === 'b';
  return `<a class="kart ck" href="#/canli/${esc(s.id)}">
    <div class="mk-ust"><span class="etiket lig">${esc(lgAd(s.lg))}</span><span class="dk canli">${esc(s.clock)}</span></div>
    <div class="ck-skor"><span class="ad">${esc(o.names.h)}</span><b>${s.h.score} – ${s.a.score}</b><span class="ad sag">${esc(o.names.a)}</span></div>
    <div class="cubuk">${b ? `<span class="c1" style="flex:${r.pr.p1}">${pct(r.pr.p1)}</span><span class="c2" style="flex:${r.pr.p2}">${pct(r.pr.p2)}</span>` : `<span class="c1" style="flex:${r.pr.p1}">${pct(r.pr.p1)}</span><span class="cx" style="flex:${r.pr.px}">${pct(r.pr.px)}</span><span class="c2" style="flex:${r.pr.p2}">${pct(r.pr.p2)}</span>`}</div>
    <div class="ck-on">${en ? `<span><i class="etiket ${GUVEN[en.tier][1]}">${en.tier}</i> ${esc(en.label)} <b>${pct(en.p)}</b></span>` : ''}${risk ? `<span><i class="etiket kirmizi">riskli</i> ${esc(risk.label)} <b>${oran(risk.p)}</b></span>` : ''}</div>
  </a>`;
}
const CKAT = [['hepsi', 'Tümü'], ['futbol', 'Futbol'], ['basket', 'Basketbol']];
function canliListe(d, tum) {
  const uy = (s, k) => k === 'hepsi' || (k === 'basket') === (s.sp === 'b');
  const list = tum.filter(s => uy(s, canliKat));
  const inn = list.filter(s => s.state === 'in'), pre = list.filter(s => s.state === 'pre'), post = list.filter(s => s.state === 'post').reverse();
  const satir = s => { const o = onceki(d, s); return `<a class="cs" href="${s.state === 'pre' && o.f ? '#/mac/' + esc(s.id) : '#/canli/' + esc(s.id)}"><span class="soluk">${s.state === 'pre' ? fSaat.format(new Date(s.date)) : 'Bitti'}</span><span>${esc(o.names.h)}</span><b>${s.state === 'pre' ? '–' : s.h.score + ' – ' + s.a.score}</b><span>${esc(o.names.a)}</span><span class="etiket">${esc(KISA[s.lg] || '')}</span></a>`; };
  const skorsuz = canliKat === 'basket' ? [] : d.fixtures.filter(f => canliYok(f.lg) && basladi(f) && Date.now() - +new Date(f.date) < 2.25 * 3600e3);
  const N = 25, kes = xs => canliTum ? xs : xs.slice(0, N), fazla = Math.max(0, pre.length - N) + Math.max(0, post.length - N);
  return `<div class="cipler">${CKAT.map(([id, n]) => `<button type="button" class="cip${canliKat === id ? ' aktif' : ''}" data-ckat="${esc(id)}">${n} <small>${tum.filter(s => s.state === 'in' && uy(s, id)).length} canlı</small></button>`).join('')}</div>
    ${inn.length ? `<div class="maclar">${inn.map(s => canliKart(d, s)).join('')}</div>` : `<div class="kart grup"><p style="margin:0">Şu an oynanan maç yok.${pre.length ? ` Sıradaki maç ${fSaat.format(new Date(pre[0].date))}'te.` : ''}</p></div>`}
    ${skorsuz.length ? `<h3 class="gun-bas">Başladı · canlı skoru gelmeyen ligler</h3><div class="kart grup cs-liste">${skorsuz.map(f => `<a class="cs" href="#/mac/${esc(f.id)}"><span class="soluk">${fSaat.format(new Date(f.date))}</span><span>${esc(f.home.n)}</span><b>–</b><span>${esc(f.away.n)}</span><span class="etiket">${esc(KISA[f.lg] || '')}</span></a>`).join('')}</div>` : ''}
    ${pre.length ? `<h3 class="gun-bas">Bugün başlayacak · ${pre.length}</h3><div class="kart grup cs-liste">${kes(pre).map(satir).join('')}</div>` : ''}
    ${post.length ? `<h3 class="gun-bas">Bugün biten · ${post.length}</h3><div class="kart grup cs-liste">${kes(post).map(satir).join('')}</div>` : ''}
    ${fazla && !canliTum ? `<button type="button" class="tam" id="canliTum" style="margin-top:14px">Hepsini göster · ${fazla} maç daha</button>` : ''}
    <p class="soluk" style="font-size:12.5px">Son yenileme ${fSaat.format(new Date(canliAt))} · sayfa açıkken 45 saniyede bir yenilenir. Skorlar yaklaşık bir dakika gecikmeli gelir. Büyük futbol liglerinde canlı istatistik, küçük liglerde ve basketbolda yalnız skor ve süre gelir. Tercera Federación ve İngiltere Gelişim Ligi için canlı skor kaynağı yok; o maçlar başlayınca ayrı listede görünür.</p>`;
}
const oneriBlok = (r, t) => { const xs = r.tiers[t]; return `<section class="kart grup"><h3><span class="etiket ${GUVEN[t][1]}">${GUVEN[t][0]}</span></h3>${xs.length ? xs.map(x => `<div class="on"><span class="s">${esc(x.label)}</span><span class="y ${pcls(x.p)}">${pct(x.p)}</span><small>canlı oran ${oran(x.p)} üstündeyse oynanır</small></div>`).join('') : '<p class="soluk" style="margin:0">Bu düzeyde öneri yok.</p>'}</section>`; };
function canliMacB(d, s) {
  const o = onceki(d, s), r = hesap(o, s), k = r.k, bitti = s.state === 'post', once = s.state === 'pre';
  const q = (s.h.q || []).map((x, i) => [x, (s.a.q || [])[i] ?? 0]), ad = i => i < 4 ? `${i + 1}.Ç` : `U${i - 3}`;
  return `<section class="kart mac-bas">
      <div class="ust2"><span class="etiket">${esc(lgAd(s.lg))}</span><span class="dk ${bitti || once ? '' : 'canli'}">${once ? fSaat.format(new Date(s.date)) : esc(s.clock)}</span></div>
      <div class="karsi"><div class="t">${arma({ logo: o.f?.home.logo || s.h.logo, n: o.names.h }, 'b')}<span class="ad">${esc(o.names.h)}</span></div>
        <div class="orta"><span class="bek">${s.h.score} – ${s.a.score}</span><small>${once ? 'başlamadı' : bitti ? 'maç sonu' : 'canlı'}</small></div>
        <div class="t">${arma({ logo: o.f?.away.logo || s.a.logo, n: o.names.a }, 'b')}<span class="ad">${esc(o.names.a)}</span></div></div>
      ${bitti || once ? '' : `<div class="cubuk" style="margin-bottom:6px"><span class="c1" style="flex:${r.pr.p1}">${pct(r.pr.p1)}</span><span class="c2" style="flex:${r.pr.p2}">${pct(r.pr.p2)}</span></div><div class="cubuk-ack" style="margin:0"><span>${esc(o.names.h)} kazanır</span><span>${esc(o.names.a)} kazanır</span></div>`}
    </section>
    ${q.length ? `<section class="kart grup"><h3>Çeyrek skorları</h3><div class="tablo-sar"><table><thead><tr><th class="sabit">Takım</th>${q.map((_, i) => `<th>${ad(i)}</th>`).join('')}<th>Toplam</th></tr></thead><tbody>
      <tr><td class="sabit">${esc(o.names.h)}</td>${q.map(x => `<td>${x[0]}</td>`).join('')}<td><b>${s.h.score}</b></td></tr><tr><td class="sabit">${esc(o.names.a)}</td>${q.map(x => `<td>${x[1]}</td>`).join('')}<td><b>${s.a.score}</b></td></tr></tbody></table></div></section>` : ''}
    ${bitti ? '<p class="soluk">Maç bitti; canlı öneri yok.</p>' : once ? `<p class="soluk">Maç henüz başlamadı.${o.f ? ` <a href="#/mac/${esc(s.id)}"><u>Maç öncesi analiz ›</u></a>` : ''}</p>` : `
    <section class="kart grup"><h3>Maç sonu için beklenti</h3><div class="beklenti"><span class="l">${tr((k.et + k.em) / 2, 0)}</span><span class="o">Sayı</span><span class="r">${tr((k.et - k.em) / 2, 0)}</span></div>
      <p class="soluk" style="font-size:13px;margin:10px 0 0">Beklenen maç sonu toplamı ${tr(k.et, 1)} · fark ${esc(k.em >= 0 ? o.names.h : o.names.a)} ${tr(Math.abs(k.em), 1)} sayı.</p>
      ${k.why.length ? `<ul class="notlar" style="margin-top:10px">${k.why.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      ${o.genel ? '<p class="soluk" style="font-size:13px;margin:10px 0 0">Bu maç için maç öncesi tahminimiz yok; lig ortalamalarıyla hesaplandı, güveni daha düşük say.</p>' : `<p class="soluk" style="font-size:13px;margin:10px 0 0">Maç öncesi beklenti: toplam ${tr(o.pre.t, 1)}, fark ${esc(o.pre.m >= 0 ? o.names.h : o.names.a)} ${tr(Math.abs(o.pre.m), 1)} sayı.</p>`}</section>
    ${oneriBlok(r, 'yüksek')}${oneriBlok(r, 'orta')}${oneriBlok(r, 'düşük')}
    <p class="soluk" style="font-size:12.5px">Son yenileme ${fSaat.format(new Date(canliAt))} · 45 saniyede bir yenilenir. Öneriler skor farkı, kalan süre ve o ana kadarki tempoya göre hesaplanır; faul durumunu, molaları, sakatlığı ve oyuncu değişikliğini bilmez. Son dakikalarda taktik fauller toplam sayıyı beklenenden yukarı çekebilir. Canlı oranlar saniyeler içinde değişir: yanında yazan adil oranın altındaki oranı alma. 1,16'nın altında adil oranı olan seçimler önerilmez.</p>`}`;
}
function canliMac(d, s) {
  if (s.sp === 'b') return canliMacB(d, s);
  const o = onceki(d, s), r = hesap(o, s), k = r.k;
  const st = (ad, a, b, yuzde) => a == null || b == null ? '' : `<div class="ist"><b>${yuzde ? Math.round(a) : a}</b><div class="iz2"><i style="flex:${a || 0.001}"></i><u style="flex:${b || 0.001}"></u></div><b>${yuzde ? Math.round(b) : b}</b><span>${ad}</span></div>`;
  const bitti = s.state === 'post', once = s.state === 'pre';
  return `<section class="kart mac-bas">
      <div class="ust2"><span class="etiket">${esc(lgAd(s.lg))}</span><span class="dk ${bitti || once ? '' : 'canli'}">${once ? fSaat.format(new Date(s.date)) : esc(s.clock)}</span></div>
      <div class="karsi"><div class="t">${arma({ logo: o.f?.home.logo || s.h.logo, n: o.names.h }, 'b')}<span class="ad">${esc(o.names.h)}</span></div>
        <div class="orta"><span class="bek">${s.h.score} – ${s.a.score}</span><small>${once ? 'başlamadı' : bitti ? 'maç sonu' : 'canlı'}</small></div>
        <div class="t">${arma({ logo: o.f?.away.logo || s.a.logo, n: o.names.a }, 'b')}<span class="ad">${esc(o.names.a)}</span></div></div>
      ${s.goals.length ? `<p class="goller">${s.goals.map(g => `${esc(g.min)} ${esc(g.pl)}${g.pen ? ' (p)' : ''}${g.og ? ' (k.k.)' : ''} · ${g.side === 'h' ? esc(o.names.h) : esc(o.names.a)}`).join('<br>')}</p>` : ''}
      ${bitti ? '' : `<div class="cubuk" style="margin-bottom:6px"><span class="c1" style="flex:${r.pr.p1}">${pct(r.pr.p1)}</span><span class="cx" style="flex:${r.pr.px}">${pct(r.pr.px)}</span><span class="c2" style="flex:${r.pr.p2}">${pct(r.pr.p2)}</span></div><div class="cubuk-ack" style="margin:0"><span>MS 1</span><span>Beraberlik</span><span>MS 2</span></div>`}
    </section>
    ${once ? '' : s.dis ? `<p class="kart grup" style="margin-top:12px;font-size:14px">Bu ligde canlı şut, korner ve kart bilgisi gelmiyor; öneriler yalnızca skor ve dakikaya göre hesaplanır. Kırmızı kart çıktıysa model bunu bilmez.</p>` : `<section class="kart grup"><h3>Maç istatistikleri</h3>${st('Şut', s.h.sh, s.a.sh)}${st('İsabetli şut', s.h.sot, s.a.sot)}${st('Korner', s.h.cor, s.a.cor)}${st('Sarı kart', s.h.yc, s.a.yc)}${st('Kırmızı kart', s.h.rc, s.a.rc)}${st('Topla oynama %', s.h.pos, s.a.pos, true)}${st('Faul', s.h.fc, s.a.fc)}</section>`}
    ${bitti ? '<p class="soluk">Maç bitti; canlı öneri yok.</p>' : `
    <section class="kart grup"><h3>Kalan süre için beklenti</h3><div class="beklenti"><span class="l">${tr(k.lh)}</span><span class="o">Gol</span><span class="r">${tr(k.la)}</span></div>
      ${k.why.length ? `<ul class="notlar" style="margin-top:10px">${k.why.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      ${o.genel ? '<p class="soluk" style="font-size:13px;margin:10px 0 0">Bu maç için maç öncesi tahminimiz yok; lig ortalamalarıyla hesaplandı, güveni daha düşük say.</p>' : `<p class="soluk" style="font-size:13px;margin:10px 0 0">Maç öncesi beklenti: ${tr(o.pre.lh)} – ${tr(o.pre.la)} gol.</p>`}</section>
    ${oneriBlok(r, 'yüksek')}${oneriBlok(r, 'orta')}${oneriBlok(r, 'düşük')}
    <p class="soluk" style="font-size:12.5px">Son yenileme ${fSaat.format(new Date(canliAt))} · 45 saniyede bir yenilenir. Öneriler skor, dakika, kırmızı kart ve isabetli şut dengesine göre hesaplanır; oyuncu değişikliği ve sakatlığı bilmez. Canlı oranlar saniyeler içinde değişir: yanında yazan adil oranın altındaki oranı alma. 1,16'nın altında adil oranı olan seçimler önerilmez.</p>`}`;
}
let canliCiz = null;
async function pageLive(id) {
  const d = await load('fikstur');
  let list; try { list = await canliCek(d); } catch { return `<h1>Canlı</h1><p class="soluk">Canlı veri şu an alınamıyor. Biraz sonra yeniden dene.</p>`; }
  const ciz = () => { if (!id) return canliListe(d, canliVeri); const s = canliVeri.find(x => x.id === id); return s ? canliMac(d, s) : '<p class="soluk">Bu maç bugünün canlı listesinde yok (bitmiş ya da henüz yayına girmemiş olabilir).</p>'; };
  canliCiz = () => { const el = $('#canliKap'); if (el) el.innerHTML = ciz(); };
  canliT = setInterval(async () => { if (document.hidden) return; try { await canliCek(d); canliCiz(); } catch { /* bir sonraki turda yeniden dener */ } }, 45000);
  return `${id ? '<a class="geri" href="#/canli">‹ Canlı maçlar</a>' : '<h1>Canlı</h1><p class="soluk" style="margin:6px 0 14px">Maç oynanırken skora ve istatistiklere göre güncellenen öneriler. Futbol ve basketbol, bütün ligler.</p>'}<div id="canliKap">${ciz()}</div>`;
}

// ---- kupon analizi: kullanıcının başka yerde yaptığı kuponu girip olasılığını görmesi -------
let anMac = null, anGrup = null, anQ = '', anSon = null;
const anOranAl = () => { try { return localStorage.getItem('bb-oran') || ''; } catch { return ''; } };
const sayiOku = s => { const v = parseFloat(String(s ?? '').trim().replace(',', '.')); return isFinite(v) ? v : null; };
const yz = p => p > 0 && p < 0.1 ? '%' + tr(p * 100, 1) : pct(p);
const anNorm = s => adParca(String(s || '').replace(/[ıİ]/g, 'i'));
function anBul(d, q) {
  const t = anNorm(q); if (!t.length) return [];
  return d.fixtures.filter(f => { const ad = anNorm(f.home.n + ' ' + f.away.n + ' ' + lgAd(f.lg)); return t.every(x => ad.some(u => u.startsWith(x))); }).slice(0, 12);
}
const anSonucHtml = (d, q) => {
  if (!q.trim()) return '';
  const xs = anBul(d, q);
  if (!xs.length) return `<p class="kupon-not">Bu adla maç bulunamadı. Takım adları çoğunlukla İngilizce yazılışıyla kayıtlı (örneğin “Bayern Munich”). Lig sistemde yoksa ya da maç bitmişse o seçimi değerlendiremeyiz.</p>`;
  return `<div class="an-liste">${xs.map(f => `<button type="button" class="an-mac" data-anmac="${esc(f.id)}"><b>${esc(f.home.n)} – ${esc(f.away.n)}</b><small>${esc(lgAd(f.lg))} · ${fKisa.format(new Date(f.date))}${basladi(f) ? ' · başladı' : ''}</small></button>`).join('')}</div>`;
};
function anMarketler(f) {
  if (basket(f)) return [['Basketbol', f.mk.map(g => [g.id, g.name])]];
  const TAB = [['mac', 'Maç sonucu'], ['gol', 'Gol'], ['yari', 'Yarılar']];
  const out = TAB.map(([t, n]) => [n, GROUPS.filter(g => g.tab === t).map(g => [g.id, g.name])]);
  out[0][1].push(['skor', 'Kesin skor']);
  if (!f.lite && f.cnt) out.push(['Korner · Kart', [['korner', 'Toplam korner'], ['kart', 'Toplam kart']]]);
  if (!f.lite && f.pl) out.push(['Oyuncu', [['golcu', 'Oyuncu gol atar']]]);
  return out;
}
const bItem = (f, x, label) => secBtn(payload(f, `b:${x.k}`, label || x.label, { t: 'b', k: x.k, p: x.p }, x.p));
function anCizgiHtml(f, tur, v) {
  if (v == null) return '';
  const b = f.b, r3 = x => Math.round(x * 1000) / 1000, S = x => String(x).replace('.', ',');
  if (tur === 'bhnd') {
    if (!(v > 0 && v <= 60)) return `<p class="kupon-not">Handikap için 0,5 ile 60 arasında bir sayı yaz.</p>`;
    const ust = l => r3(1 - cdf((-l - b.m) / b.sm)); // ev sahibi l handikapla kazanır
    return [[`h:${-v}:1`, `${f.home.n} −${S(v)}`, ust(-v)], [`h:${-v}:2`, `${f.away.n} +${S(v)}`, 1 - ust(-v)], [`h:${v}:1`, `${f.home.n} +${S(v)}`, ust(v)], [`h:${v}:2`, `${f.away.n} −${S(v)}`, 1 - ust(v)]].map(([k, label, p]) => bItem(f, { k, p }, label)).join('');
  }
  if (!(v >= 60 && v <= 400)) return `<p class="kupon-not">Toplam sayı için 60 ile 400 arasında bir sayı yaz.</p>`;
  const p = r3(1 - cdf((v - b.t) / b.st));
  return bItem(f, { k: `t:${v}:u`, p }, `Toplam ${S(v)} Üst`) + bItem(f, { k: `t:${v}:a`, p: 1 - p }, `Toplam ${S(v)} Alt`);
}
function anSecimHtml(f, gid) {
  if (basket(f)) {
    const g = f.mk.find(x => x.id === gid) || f.mk[0];
    return `<div class="izgara ${g.items.length === 3 ? 'uc' : 'iki'}">${g.items.map(x => bItem(f, x, bEtiket(g, x))).join('')}</div>${g.note ? `<p class="kupon-not">${esc(g.note)}</p>` : ''}` +
      (g.id === 'bhnd' || g.id === 'btot' ? `<div class="an-cizgi"><label for="anCizgi">Kuponundaki çizgi listede yoksa buraya yaz</label><input class="an-girdi" id="anCizgi" data-tur="${g.id}" inputmode="decimal" autocomplete="off" placeholder="${g.id === 'bhnd' ? 'örnek: 6,5' : 'örnek: 221,5'}"><div class="izgara iki" id="anCizgiSonuc"></div></div>` : '');
  }
  const pr = probsOf(f), st = statesOf(f);
  const sBtn = k => secBtn(payload(f, `s:${k}`, labelOf(k), { t: 's', k }, pr[k]));
  if (gid === 'skor') return `<div class="izgara">${scoreTable(st, 12).map(s => secBtn(payload(f, `s:skor${s.k}`, `Skor ${s.k}`, { t: 's', k: `skor${s.k}` }, s.p))).join('')}</div><p class="kupon-not">En olası 12 skor (ev sahibi – deplasman).</p>`;
  if (gid === 'korner' || gid === 'kart') {
    const kor = gid === 'korner', c = kor ? f.cnt.cor : f.cnt.card, mean = c.h + c.a, stn = kor ? 'cor' : 'card', ad = kor ? 'Korner' : 'Kart';
    return `<div class="izgara iki">${(kor ? COR_LINES : CARD_LINES).map(l => { const p = countOver(mean, c.phi, l), S = String(l).replace('.', ','); return secBtn(payload(f, `c:${stn}:u:${l}`, `${ad} ${S} Üst`, { t: 'i', p }, p)) + secBtn(payload(f, `c:${stn}:a:${l}`, `${ad} ${S} Alt`, { t: 'i', p: 1 - p }, 1 - p)); }).join('')}</div><p class="kupon-not">Beklenen toplam: ${tr(mean, 1)}.</p>`;
  }
  if (gid === 'golcu') {
    const xs = [...f.pl.h.map(x => ({ x, side: 'h', lam: f.m.lh })), ...f.pl.a.map(x => ({ x, side: 'a', lam: f.m.la }))].map(o => ({ ...o, p: 1 - Math.exp(-o.lam * o.x.q) })).filter(o => o.p >= 0.05).sort((a, b) => b.p - a.p).slice(0, 16);
    return `<div class="izgara iki">${xs.map(o => secBtn(payload(f, `p:${o.x.id}:gol`, `${o.x.n} gol atar`, { t: 'pg', side: o.side, q: o.x.q }, o.p))).join('')}</div><p class="kupon-not">Oyuncu sahaya çıkarsa geçerli olasılık. Asist, şut ve kart seçimleri <a class="altin-link" href="#/mac/${esc(f.id)}/oyuncu">maç sayfasının Oyuncular sekmesinde</a>.</p>`;
  }
  const g = GROUPS.find(x => x.id === gid) || GROUPS[0];
  return `<div class="izgara ${g.id === 'iyms' || g.keys.length === 3 ? 'uc' : 'iki'}">${g.keys.map(sBtn).join('')}</div>`;
}
function anMarketHtml(d) {
  const f = anMac && d.fixtures.find(x => x.id === anMac);
  if (!f) return '';
  const ms = anMarketler(f), hepsi = ms.flatMap(m => m[1].map(x => x[0]));
  if (!hepsi.includes(anGrup)) anGrup = hepsi[0];
  return `<div class="an-secili"><div><b>${esc(f.home.n)} – ${esc(f.away.n)}</b><small>${esc(lgAd(f.lg))} · ${fKisa.format(new Date(f.date))}</small></div><button type="button" class="an-degis" data-andegis="1">Başka maç</button></div>
    ${basladi(f) ? `<p class="kupon-not uyari">Bu maç başladı; aşağıdaki olasılıklar maç öncesine aittir.</p>` : ''}
    ${f.kupon === false ? `<p class="kupon-not"><b class="altin-yazi">Bu ligde model zayıf.</b> Geçmiş maçlarda tabandan daha iyi sonuç vermedi; olasılığı temkinli oku.</p>` : ''}
    <label class="lig-sec"><span>Bahis türü</span><select id="anGrupSec" aria-label="Bahis türü seç">${ms.map(([n, xs]) => `<optgroup label="${esc(n)}">${xs.map(([id, ad]) => `<option value="${esc(id)}"${id === anGrup ? ' selected' : ''}>${esc(ad)}</option>`).join('')}</optgroup>`).join('')}</select></label>
    <div id="anSecim">${anSecimHtml(f, anGrup)}</div>
    <p class="kupon-not">Kuponundaki seçime dokun; “Kuponun” bölümüne eklenir. Aynı maçtan birden çok seçim ekleyebilirsin. <a class="altin-link" href="#/mac/${esc(f.id)}">Maçın tüm analizi ›</a></p>`;
}
async function pageAnaliz() {
  const d = await load('fikstur');
  if (anMac && !d.fixtures.some(x => x.id === anMac)) anMac = null;
  return `<a class="geri" href="#/kuponlar">‹ Kuponlar</a>
    <h1>Kuponunu test et</h1>
    <p class="soluk" style="margin:6px 0 14px;max-width:70ch">Başka yerde yaptığın kuponu buraya gir: her seçimin ve kuponun tamamının tutma olasılığını modelin hesabıyla görürsün. Toplam oranını da yazarsan, o oranın bu olasılığı karşılayıp karşılamadığını söyleriz.</p>
    <div class="an-duzen">
      <section class="kart grup"><h3>Seçim ekle</h3>
        <div id="anArama"${anMac ? ' hidden' : ''}>
          <input class="an-girdi" type="search" id="anAra" placeholder="Takım ya da lig adı yaz" autocomplete="off" enterkeyhint="search" aria-label="Takım ya da lig adıyla maç ara" value="${esc(anQ)}">
          <div id="anSonuc">${anSonucHtml(d, anQ)}</div>
          <p class="kupon-not">Listede yalnız sistemdeki liglerin önümüzdeki maçları çıkar. Bulunmayan maç değerlendirilemez; o seçimi dışarıda bırak, toplam orana da katma.</p>
        </div>
        <div id="anMarket">${anMarketHtml(d)}</div>
      </section>
      <section class="kart grup"><h3>Kuponun</h3><div id="anKupon"><p class="soluk" style="margin:0">Hesaplanıyor…</p></div></section>
    </div>`;
}
// kupondaki seçimlerin olasılığını güncel veriyle yeniler (seçim günler önce eklenmiş olabilir)
function anTazele(fx) {
  let degisti = false;
  for (const l of slip) {
    const f = fx.find(x => x.id === l.fid); if (!f) continue; let p = null;
    if (l.leg.t === 's' && !basket(f)) p = l.leg.k.startsWith('skor') ? jointProb(statesOf(f), [l.leg]) : probsOf(f)[l.leg.k];
    else if (l.leg.t === 'b' && basket(f)) {
      const k = l.leg.k, it = f.mk.flatMap(g => g.items).find(x => x.k === k), a = k.split(':');
      if (it) p = it.p; else if (a[0] === 'h') { const u = 1 - cdf((-a[1] - f.b.m) / f.b.sm); p = a[2] === '1' ? u : 1 - u; } else if (a[0] === 't') { const u = 1 - cdf((+a[1] - f.b.t) / f.b.st); p = a[2] === 'u' ? u : 1 - u; }
    }
    if (p != null && isFinite(p) && Math.abs(p - l.p) > 0.0005) { l.p = p; if (l.leg.t === 'b') l.leg.p = p; degisti = true; }
  }
  if (degisti) saveSlip();
  return degisti;
}
// geçmiş isabete göre düzeltme: futbolda model yüksek yüzdelerde biraz iyimser (karne.bins)
function anDuzelt(c, k) {
  if (!k?.bins?.length) return null;
  let p = 1, uygulandi = false;
  for (const x of c.parca) {
    let v = x.p;
    if (x.f && !basket(x.f) && x.legs.every(l => l.leg.t === 's')) { const b = [...k.bins].reverse().find(b => v * 100 >= b.lo); if (b && b.n >= 200 && b.pred > 0) { v *= Math.min(1, b.hit / b.pred); uygulandi = true; } }
    p *= v;
  }
  return uygulandi ? p : null;
}
async function analizKupon() {
  const el = $('#anKupon'); if (!el) return;
  const [d, k] = await Promise.all([load('fikstur'), load('karne').catch(() => null)]);
  if (!$('#anKupon')) return;
  if (!slip.length) { anSon = null; el.innerHTML = `<p class="soluk" style="margin:0">Henüz seçim yok. Önce maçını bul, kuponundaki seçime dokun; burada birikir ve olasılığı hesaplanır.</p>`; return; }
  if (anTazele(d.fixtures)) { renderSlip(); return; }
  const c = slipCalc(d.fixtures), pt = anDuzelt(c, k), n = slip.length;
  anSon = { p: c.p, pt, supheli: c.stale || slip.some(l => d.fixtures.find(x => x.id === l.fid)?.kupon === false) };
  let zayif = null;
  if (n >= 2 && !c.conflict) for (let i = 0; i < n; i++) { const q = slipCalc(d.fixtures, slip.filter((_, j) => j !== i)).p; if (!zayif || q > zayif.q) zayif = { i, q }; }
  const satir = (l, i) => { const f = d.fixtures.find(x => x.id === l.fid);
    return `<div class="kl"><span class="m">${f ? esc(lgAd(f.lg)) + ' · ' : ''}${esc(l.match)} · ${fKisa.format(new Date(l.date))}${!f ? ' <span class="etiket kirmizi">listede yok</span>' : ''}${f && basladi(f) ? ' <span class="etiket kirmizi">başladı</span>' : ''}${f?.kupon === false ? ' <span class="etiket altin">model zayıf</span>' : ''}</span><span class="s">${esc(l.label)}</span><span class="y ${pcls(l.p)}">${pct(l.p)}</span><button type="button" data-sil="${i}" aria-label="Seçimi kaldır">×</button></div>`; };
  const kac = c.p >= 0.5 ? `Böyle 10 kupondan yaklaşık ${Math.round(c.p * 10)} tanesi tutar.` : c.p >= 0.002 ? `Böyle ${Math.round(1 / c.p).toLocaleString('tr-TR')} kupondan yaklaşık 1 tanesi tutar.` : 'Tutması çok düşük bir ihtimal.';
  const notlar = [];
  if (c.conflict) notlar.push(['uyari', 'Aynı maçtaki bazı seçimler birlikte gerçekleşemiyor; kuponunu kontrol et.']);
  if (c.joint && !c.conflict) notlar.push(['', 'Aynı maçtaki seçimler birbirine bağlı olduğu için çarpılmadı; birlikte gerçekleşme olasılığı hesaplandı.']);
  if (c.karisik) notlar.push(['', 'Basketbolda aynı maçtan farklı türde seçimler birbirinden bağımsız sayıldı; gerçekte az da olsa bağlıdırlar.']);
  if (c.stale) notlar.push(['', '“Listede yok” yazan maçlar başlamış ya da bitmiş olabilir; son bilinen olasılıkla sayıldı.']);
  if (slip.some(l => d.fixtures.find(x => x.id === l.fid)?.kupon === false)) notlar.push(['', '“Model zayıf” yazan liglerde olasılıklar güvenilir değil; o seçimleri gerçekte olduğundan iyimser gösterebilir.']);
  if (slip.some(l => { const f = d.fixtures.find(x => x.id === l.fid); return f && basket(f); })) notlar.push(['', 'Basketbol modeli yalnız skorlara bakar; sakat ve dinlendirilen oyuncuyu bilmez.']);
  el.innerHTML = slip.map(satir).join('') +
    `<div class="an-sonuc"><span>Bu kuponun tutma olasılığı</span><b class="${pcls(c.p)}">${yz(c.p)}</b><p>${kac}</p>
      <div class="an-iki"><div><span>Adil oran</span><b class="altin-yazi">${oran(c.p)}</b></div>${pt != null ? `<div><span>Geçmiş isabete göre düzeltilmiş</span><b>${yz(pt)}</b></div>` : `<div><span>Seçim · maç</span><b>${n} · ${c.matches}</b></div>`}</div></div>` +
    (zayif && slip[zayif.i] ? `<p class="an-zayif"><b>En zayıf halka:</b> ${esc(slip[zayif.i].match)} · ${esc(slip[zayif.i].label)} (${pct(slip[zayif.i].p)}). Bu seçim olmadan kupon ${yz(zayif.q)} ihtimalle tutar.</p>` : '') +
    `<div class="an-oran"><label for="anOran">Kuponundaki toplam oran</label><input class="an-girdi" id="anOran" inputmode="decimal" autocomplete="off" placeholder="örnek: 8,45" value="${esc(anOranAl())}"></div><div id="anHukum"></div>` +
    notlar.map(([cls, t]) => `<p class="kupon-not ${cls}">${t}</p>`).join('') +
    (pt != null ? `<p class="kupon-not">Düzeltilmiş değer: model futbolda yüksek yüzdelerde biraz iyimser kalıyor (geçmişte %80–90 dediği seçimlerde tutma oranı ${pct(k.bins.find(b => b.lo === 80)?.hit)} oldu). Bu satır o farkı düşer. <a class="altin-link" href="#/karne">Karne ›</a></p>` : '') +
    `<p class="kupon-not">Olasılıklar istatistik modelinin tahminidir; kesinlik taşımaz, kazanç garantisi vermez.</p>
    <div class="kupon-eylem"><button type="button" class="tam" id="kuponKopya">Metin olarak kopyala</button><button type="button" class="tam" id="kuponTemizle">Temizle</button></div>`;
  anHukumCiz();
}
function anHukumCiz() {
  const el = $('#anHukum'); if (!el || !anSon) return;
  const ham = $('#anOran')?.value || '', o = sayiOku(ham);
  if (!ham.trim()) { el.innerHTML = `<p class="kupon-not">Toplam oranı yazarsan, o oranın bu olasılığı karşılayıp karşılamadığını da görürsün.</p>`; return; }
  if (!o || o <= 1 || o > 100000) { el.innerHTML = `<p class="kupon-not uyari">Oran 1'den büyük bir sayı olmalı (örnek: 8,45).</p>`; return; }
  const p = anSon.pt ?? anSon.p, ev = p * o - 1, gerek = 1 / o;
  const [bas, cls] = ev >= 0.05 ? ['Oran bu olasılığı karşılıyor', 'yesil'] : ev > -0.05 ? ['Oran adil orana yakın', 'altin'] : ['Oran düşük kalıyor', 'kirmizi'];
  el.innerHTML = `<div class="an-hukum ${cls}"><b>${bas}</b>
    <p>${tr(o)} oran, kuponun ${yz(gerek)} ihtimalle tutmasını gerektirir; ${anSon.pt != null ? 'düzeltilmiş hesap' : 'modelin hesabı'} ${yz(p)}. Adil oran ${oran(p)}.</p>
    <p>Aynı kuponu çok kez oynadığını düşün: her 100 TL için uzun vadede beklenen sonuç <b>${ev >= 0 ? '+' : '−'}${tr(Math.abs(ev) * 100, 0)} TL</b>.${ev >= 0.05 ? ' Yine de tek bir kuponun tutma ihtimali yukarıdaki yüzdedir.' : ''}</p>${ev >= 0.3 ? '<p>Fark bu kadar büyükse çoğu zaman modelin bilmediği bir şey vardır: sakatlık, kadro tercihi, motivasyon. Oranı değil olasılığı esas al.</p>' : ''}${anSon.supheli ? '<p>Kuponda “model zayıf” ya da “listede yok” yazan seçim var; bu değerlendirme o seçimlerin olasılığı doğruysa geçerlidir.</p>' : ''}</div>`;
}
const anGiris = `<a class="kart an-giris" href="#/analiz"><span><b>Kuponunu test et</b><small>Başka yerde yaptığın kuponu gir, tutma olasılığını gör.</small></span><i aria-hidden="true">›</i></a>`;

async function pageCoupons() {
  const d = await load('fikstur');
  const legPl = l => pickPayload(d.fixtures.find(x => x.id === l.fid), l);
  return `${anGiris}<h1 style="margin-top:18px">Hazır kuponlar</h1><p class="soluk" style="margin:6px 0 0">Model seçimlerinden otomatik derlenir. Tek tek adil oranı 1,35'in altında kalan seçim kupona girmez. Düşük güvenli kuponlar yüksek oran içindir; tutma ihtimali yanında yazar. Farklı maçlar birbirinden bağımsız kabul edilir.</p>
    <section class="bolum"><div class="kuponlar">${d.coupons.map(c => `<article class="kart kp"><div class="kp-bas"><div><h3>${esc(c.name)} ${c.guven ? `<span class="etiket ${c.guven === 'yüksek' ? 'yesil' : c.guven === 'orta' ? 'altin' : 'kirmizi'}">${c.guven} güven</span>` : ''}</h3><p>${esc(c.desc)}</p></div><div class="kp-oran"><b>${oran(c.p)}</b><small>adil oran · ${pct(c.p)}</small></div></div>
      <div class="bacaklar">${c.legs.map(l => `<div class="bc"><span class="m">${esc(lgAd(l.lg))} · ${esc(l.match)} · ${fKisa.format(new Date(l.date))}</span><span class="s">${esc(l.label)}</span><span class="y ${pcls(l.p)}">${pct(l.p)}</span></div>`).join('')}</div>
      ${multiBtn(c.legs.map(legPl))}</article>`).join('')}</div></section>
    ${d.macIci.length ? `<section class="bolum"><div class="bolum-bas"><h2>Aynı maç kombineleri</h2><span class="soluk">Ortak olasılık</span></div><div class="kuponlar">${d.macIci.map(c => { const f = d.fixtures.find(x => x.id === c.fid); return `<article class="kart kp"><div class="kp-bas"><div><h3>${esc(c.match)}</h3><p>${esc(lgAd(c.lg))} · ${fKisa.format(new Date(c.date))}</p></div><div class="kp-oran"><b>${oran(c.p)}</b><small>adil oran · ${pct(c.p)}</small></div></div>
      <div class="bacaklar">${c.legs.map(l => `<div class="bc"><span class="s">${esc(l.label)}</span></div>`).join('')}</div>${multiBtn(c.legs.map(l => pickPayload(f, { ...l, p: l.t === 's' ? probsOf(f)[l.k] : undefined })))}</article>`; }).join('')}</div></section>` : ''}`;
}

async function pageLeagues() {
  const meta = await load('meta');
  const kart = l => `<a class="kart lig-kart" href="#/lig/${esc(l.id)}"><span class="ulke">${esc(l.country || '')}</span><b>${esc(l.name)}</b><span class="soluk">${l.teams?.length || 0} takım · ${l.fixtures ? l.fixtures + ' maç tahmini' : 'yakında maç yok'}${l.ok === false ? ' · model zayıf' : ''}</span></a>`;
  const bol = (ad, acik, list) => list.length ? `<section class="bolum"><h2 class="lig-bas">${ad}</h2><p class="soluk lig-acik">${acik}</p><div class="lig-izgara">${list.map(kart).join('')}</div></section>` : '';
  const L = meta.leagues;
  return `<h1>Ligler ve kupalar</h1>
    ${bol('Futbol', 'Tam veri: şut, korner, kart ve oyuncu istatistikleriyle', L.filter(l => !l.sp && !l.lite))}
    ${bol('Futbol · yalnız skor', 'Maç sonucu, gol ve ilk yarı marketleri', L.filter(l => !l.sp && l.lite))}
    ${bol('Basketbol', 'Kazanan, handikap, toplam sayı, ilk yarı', L.filter(l => l.sp === 'b'))}`;
}
async function pageLeague(id, grp) {
  let lg; try { lg = await load('lig/' + id); } catch { return `<a class="geri" href="#/lig">‹ Ligler</a><p class="soluk">Lig bulunamadı.</p>`; }
  const geri = `<a class="geri" href="#/lig">‹ Ligler ve kupalar</a>`;
  const takim = t => `<td class="sabit"><a class="tk" href="#/takim/${esc(t.id)}">${arma({ logo: t.logo, n: t.n }, 'k')}<span class="ad">${esc(t.n)}</span></a></td>`;
  if (lg.sp === 'b') {
    return `${geri}<section class="kart grup"><h3>${esc(lg.name)} <small>Maç başı takım sayısı ${tr(lg.avg.pts, 1)} · ev avantajı ${tr(lg.avg.H, 1)} sayı</small></h3>
    <div class="tablo-sar"><table><thead><tr><th>#</th><th class="sabit">Takım</th><th>O</th><th>G</th><th>M</th><th title="Maç başı attığı sayı">Attığı</th><th title="Maç başı yediği sayı">Yediği</th><th>Form</th><th title="Hücum gücü: lig ortalamasına göre maç başı sayı">Hücum</th><th title="Savunma gücü: artı değer iyi savunma">Savunma</th><th title="Net güç">Net</th></tr></thead>
    <tbody>${lg.table.map(t => `<tr data-git="#/takim/${esc(t.id)}"><td>${t.rank}</td>${takim(t)}<td>${t.p}</td><td>${t.w}</td><td>${t.l}</td><td>${tr(t.pf, 1)}</td><td>${tr(t.pa, 1)}</td><td>${formHtml(t.form)}</td><td>${isaretli(t.off)}</td><td>${isaretli(t.def)}</td><td><b>${isaretli(t.net)}</b></td></tr>`).join('')}</tbody></table></div></section>
    <p class="soluk" style="font-size:13px">${lg.guc ? 'Bu ligde yüzlerce takım olduğu için yalnızca modelin net gücüne göre ilk 100 takım listelenir; sıra resmi sıralama değil, model sırasıdır. ' : 'Sıralama galibiyet yüzdesine göredir. '}Hücum ve savunma, rakiplerin gücüne göre düzeltilmiş maç başı sayı farkıdır (lig ortalaması 0). Takım adına dokununca son maçları açılır.</p>`;
  }
  const lite = !!lg.lite, gruplar = lg.grp ? [...new Set(lg.table.map(t => t.grp))].sort((a, b) => a - b) : null;
  const g = gruplar ? (gruplar.includes(+grp) ? +grp : gruplar[0]) : null, rows = g == null ? lg.table : lg.table.filter(t => t.grp === g);
  return `${geri}
    ${gruplar ? `<label class="lig-sec"><span>Grup</span><select id="grupSec" aria-label="Grup seç">${gruplar.map(x => `<option value="#/lig/${esc(id)}/${esc(x)}"${x === g ? ' selected' : ''}>Grup ${x}</option>`).join('')}</select></label>` : ''}
    <section class="kart grup"><h3>${esc(lg.name)}${g != null ? ` · Grup ${g}` : ''} <small>Maç başı gol: ev ${tr(lg.avg.h)} · deplasman ${tr(lg.avg.a)}${lite ? '' : ` · korner ${tr(lg.avg.cor, 1)} · kart ${tr(lg.avg.cards, 1)}`}</small></h3>
    <div class="tablo-sar"><table><thead><tr><th>#</th><th class="sabit">Takım</th><th>O</th><th>G</th><th>B</th><th>M</th><th>A:Y</th><th>P</th><th>Form</th><th title="Son 20 maç, maç başı">Gol</th><th title="Son 20 maç, maç başı">Yediği</th><th>2,5 Ü</th><th>KG</th><th>İY 0,5 Ü</th>${lite ? '' : '<th>Korner</th><th>Kart</th>'}<th title="Model hücum gücü (1 = ortalama)">Hücum</th><th title="Model savunma katsayısı (düşük = iyi)">Savunma</th></tr></thead>
    <tbody>${rows.map(t => `<tr data-git="#/takim/${esc(t.id)}"><td>${t.rank}</td>${takim(t)}<td>${t.p}</td><td>${t.w}</td><td>${t.d}</td><td>${t.l}</td><td>${t.gf}:${t.ga}</td><td><b>${t.pts}</b></td><td>${formHtml(t.form)}</td><td>${tr(t.gfA)}</td><td>${tr(t.gaA)}</td><td>${pct(t.o25)}</td><td>${pct(t.btts)}</td><td>${pct(t.h05)}</td>${lite ? '' : `<td>${tr(t.cor, 1)}</td><td>${tr(t.cards, 1)}</td>`}<td>${tr(t.att)}</td><td>${tr(t.def)}</td></tr>`).join('')}</tbody></table></div></section>
    ${lg.ok === false ? '<p class="kart grup uyari-kutu"><b>Bu ligde model zayıf.</b> Geçmiş maçlarda tabandan daha iyi sonuç vermedi; seçimleri hazır kuponlara alınmıyor.</p>' : ''}
    <p class="soluk" style="font-size:13px">${lg.euro ? 'Sıralama lig aşamasına göredir. Gol, 2,5 Ü, KG, korner ve kart sütunları takımın son 20 maçına (kendi ligi + Avrupa) göredir; hücum ve savunma katsayıları bütün Avrupa takımlarının ortak modelinden gelir.' : lite ? 'Puan durumu elimizdeki bu sezon maçlarından hesaplanır; ceza puanı ve averaj kuralları yansımayabilir. Bu ligde yalnızca skor ve devre skoru verisi var.' : 'Gol, 2,5 Ü, KG, korner ve kart sütunları takımın son 20 lig maçına göredir.'} Takım adına dokununca maç maç döküm${lite ? '' : ' ve oyuncu istatistikleri'} açılır.</p>`;
}

let oySirala = 'min';
function oyuncuTablo(t) {
  const per = (p, k) => p.min ? p[k] / p.min * 90 : 0;
  const cols = [['apps', 'Maç'], ['st', 'İlk 11'], ['min', 'Dk'], ['g', 'Gol'], ['a', 'Asist'], ['sh', 'Şut'], ['sot', 'İsb.'], ['yc', 'Sarı'], ['rc', 'Kır.'], ['fc', 'Faul'], ['g90', 'Gol/90'], ['sh90', 'Şut/90']];
  const val = (p, k) => k === 'g90' ? per(p, 'g') : k === 'sh90' ? per(p, 'sh') : p[k];
  const list = [...t.players].sort((a, b) => val(b, oySirala) - val(a, oySirala));
  return `<div class="tablo-sar"><table><thead><tr><th class="sabit">Oyuncu</th>${cols.map(([k, n]) => `<th data-sirala="${esc(k)}" class="${oySirala === k ? 'sirali' : ''}">${n}</th>`).join('')}<th>Son 5 (dk)</th></tr></thead><tbody>${list.map(p => `<tr><td class="sabit"><b>${esc(p.n)}</b><br><span class="soluk">${{ G: 'Kaleci', D: 'Defans', M: 'Orta saha', F: 'Forvet' }[p.pos]}${p.age ? ' · ' + p.age : ''}</span></td>${cols.map(([k]) => `<td>${k === 'g90' || k === 'sh90' ? tr(val(p, k)) : val(p, k)}</td>`).join('')}<td class="soluk">${p.l5.join(' · ')}</td></tr>`).join('')}</tbody></table></div>`;
}
function pageTeamB(t, d) {
  const a = t.agg, st = t.st;
  const kutu = (b, s) => `<div class="kutu"><b>${b}</b><span>${s}</span></div>`;
  return `<a class="geri" href="#/lig/${esc(t.lg)}">‹ ${esc(lgAd(t.lg))}</a>
    <section class="kart takim-bas">${arma(t, 'b')}<div class="bilgi"><h1>${esc(t.n)}</h1><p>${st ? `${st.rank ? st.rank + '. sıra · ' : ''}${st.w} galibiyet ${st.l} mağlubiyet<br>` : ''}Son ${a.n} maç ${formHtml(a.form)}</p></div></section>
    <section class="bolum"><div class="kutular">
      ${kutu(`${a.w}-${a.l}`, `Son ${a.n} maç: galibiyet-mağlubiyet`)}${kutu(tr(a.pf, 1), 'Maç başı attığı sayı')}${kutu(tr(a.pa, 1), 'Maç başı yediği sayı')}${kutu(tr(a.pf + a.pa, 1), 'Maçlarında toplam sayı')}
      ${t.aggH?.n ? kutu(`${t.aggH.w}-${t.aggH.l}`, `İç saha · ${tr(t.aggH.pf, 1)} – ${tr(t.aggH.pa, 1)}`) : ''}${t.aggA?.n ? kutu(`${t.aggA.w}-${t.aggA.l}`, `Deplasman · ${tr(t.aggA.pf, 1)} – ${tr(t.aggA.pa, 1)}`) : ''}
      ${t.off != null ? kutu(isaretli(t.off), 'Hücum gücü (lig ort. göre sayı)') + kutu(isaretli(t.def), 'Savunma gücü (artı = iyi)') : ''}
    </div></section>
    ${t.next?.length ? `<section class="bolum"><div class="bolum-bas"><h2>Sıradaki maçlar</h2></div><div class="cipler" style="margin-bottom:0">${t.next.map(n => { const has = d.fixtures.some(x => x.id === n.id); return `<a class="cip" ${has ? `href="#/mac/${esc(n.id)}"` : ''}>${fKisa.format(new Date(n.d))} · ${n.ha === 'E' ? 'Ev' : 'Dep'} · ${esc(n.on)}${has ? ' ›' : ''}</a>`; }).join('')}</div></section>` : ''}
    <section class="bolum"><div class="bolum-bas"><h2>Son ${t.rows.length} maç</h2><span class="soluk">En yeni üstte</span></div><div class="kart grup"><div class="tablo-sar"><table><thead><tr><th class="sabit">Rakip</th><th>Tarih</th><th>Skor</th><th></th><th>İlk yarı</th><th>Toplam</th><th>Fark</th></tr></thead>
      <tbody>${t.rows.map(r => `<tr><td class="sabit"><span class="soluk">${r.ha === 'E' ? 'Ev' : r.ha === 'D' ? 'Dep' : 'Tar'}</span> ${esc(r.on)}</td><td>${fTarih.format(new Date(r.d))}</td><td><b>${r.pf}-${r.pa}</b>${r.ot ? ' <span class="soluk">uz.</span>' : ''}</td><td><span class="sonuc ${r.r}">${r.r}</span></td><td>${r.h1 ? r.h1[0] + '-' + r.h1[1] : '–'}</td><td>${r.pf + r.pa}</td><td>${isaretli(r.pf - r.pa)}</td></tr>`).join('')}</tbody></table></div></div></section>
    <p class="soluk" style="font-size:13px">Basketbolda oyuncu istatistiği ve sakatlık listesi tutulmuyor; model yalnızca skorlarla çalışır.</p>`;
}
async function pageTeam(id) {
  let t; try { t = await load('takim/' + id); } catch { return `<p class="soluk">Takım bulunamadı.</p>`; }
  const a = t.agg, d = await load('fikstur');
  if (t.sp === 'b') return pageTeamB(t, d);
  const lite = !!t.lite, abs = t.abs || [];
  const out = abs.filter(x => x.k !== 'sınırda'), risk = abs.filter(x => x.k === 'sınırda');
  const mac = t.euro ? 'maç' : 'lig maçı', eu = t.stEu, geri = LG[t.lg] ? t.lg : eu?.lg;
  const sira = (s, ad) => s ? `${ad ? esc(ad) + ' ' : ''}${s.rank}. sıra · ${s.pts} puan · ${s.w}G ${s.d}B ${s.l}M` : '';
  return `${geri ? `<a class="geri" href="#/lig/${esc(geri)}">‹ ${esc(lgAd(geri))}</a>` : ''}
    <section class="kart takim-bas">${arma(t, 'b')}<div class="bilgi"><h1>${esc(t.n)}</h1><p>${[t.st && eu?.lg !== t.lg ? sira(t.st, eu ? lgAd(t.lg) : '') : '', eu ? sira(eu, lgAd(eu.lg)) : ''].filter(Boolean).join('<br>')}${t.st || eu ? '<br>' : ''}Son ${a.n} ${mac} ${formHtml(a.form)}</p></div></section>
    <section class="bolum"><div class="kutular">
      ${[[`${a.w}-${a.d}-${a.l}`, 'Galibiyet-beraberlik-mağlubiyet'], [tr(a.gf), 'Maç başı attığı gol'], [tr(a.ga), 'Maç başı yediği gol'], [pct(a.o25), '2,5 üst biten maç'], [pct(a.btts), 'Karşılıklı gol'], [pct(a.h05), 'İlk yarıda gol olan maç'], [`${tr(a.hf)} / ${tr(a.s2f)}`, 'Attığı gol: 1. / 2. yarı'], [`${tr(a.hg)} / ${tr(a.s2g)}`, 'Yediği gol: 1. / 2. yarı'], ...(lite ? [[pct(a.o15), '1,5 üst biten maç'], [pct(a.fts), 'Gol atamadığı maç']] : [[`${tr(a.sh, 1)} / ${tr(a.sot, 1)}`, 'Şut / isabetli şut'], [`${tr(a.cor, 1)} – ${tr(a.ocor, 1)}`, 'Korner: kullandığı – rakip'], [tr(a.cards, 1), 'Maç başı kart']]), [pct(a.cs), 'Gol yemediği maç']].map(([b, s]) => `<div class="kutu"><b>${b}</b><span>${s}</span></div>`).join('')}
    </div></section>
    ${t.next.length ? `<section class="bolum"><div class="bolum-bas"><h2>Sıradaki maçlar</h2></div><div class="cipler" style="margin-bottom:0">${t.next.map(n => { const has = d.fixtures.some(x => x.id === n.id); return `<a class="cip" ${has ? `href="#/mac/${esc(n.id)}"` : ''}>${fKisa.format(new Date(n.d))} · ${n.ha === 'E' ? 'Ev' : 'Dep'} · ${esc(n.on)}${has ? ' ›' : ''}</a>`; }).join('')}</div></section>` : ''}
    ${lite || !LIG[t.lg]?.absAt && !abs.length ? '' : `<section class="bolum"><div class="bolum-bas"><h2>Sakat ve cezalılar</h2><span class="soluk">Transfermarkt</span></div><div class="kart grup"><div class="eksik-liste">
      ${out.length ? out.map(x => `<div class="eksik"><span class="etiket kirmizi">${x.k === 'sakat' ? 'Sakat' : 'Cezalı'}</span><span><span class="n">${esc(x.n)}</span> <span class="a">${esc(x.pos || '')} · ${esc(x.why)}${x.until ? ' · dönüş: ' + esc(x.until) : ''}${x.c ? ' · yalnızca ' + esc(lgAd(x.c)) : ''}</span></span></div>`).join('') : '<span class="soluk">Bildirilen eksik yok.</span>'}
      ${risk.length ? `<div class="eksik"><span class="etiket altin">Kart sınırı</span><span class="a">${risk.map(x => esc(x.n)).join(', ')}</span></div>` : ''}</div></div></section>`}
    <section class="bolum"><div class="bolum-bas"><h2>Son ${t.rows.length} ${mac}</h2><span class="soluk">${t.euro ? 'Lig + Avrupa · en' : 'En'} yeni üstte</span></div><div class="kart grup"><div class="tablo-sar"><table><thead><tr><th class="sabit">Rakip</th><th>Tarih</th><th>Skor</th><th>İY</th><th></th>${lite ? '' : '<th title="Şut (isabetli)">Şut</th><th title="Rakibin şutu (isabetli)">R. şut</th><th>Korner</th><th>Kart</th><th>Top %</th><th class="sol">Goller</th>'}</tr></thead>
      <tbody>${t.rows.map(r => `<tr><td class="sabit">${t.euro ? `<span class="tur${r.c?.startsWith('uefa') ? ' av' : ''}" title="${esc(lgAd(r.c))}">${KISA[r.c] || 'Lig'}</span> ` : ''}<span class="soluk">${r.ha === 'E' ? 'Ev' : 'Dep'}</span> ${esc(r.on)}</td><td>${fTarih.format(new Date(r.d))}</td><td><b>${r.gf}-${r.ga}</b></td><td>${r.hf ?? '–'}-${r.hg ?? '–'}</td><td><span class="sonuc ${r.r}">${r.r}</span></td>${lite ? '' : `<td>${r.sh ?? '–'} (${r.sot ?? '–'})</td><td>${r.osh ?? '–'} (${r.osot ?? '–'})</td><td>${r.cor ?? '–'}-${r.ocor ?? '–'}</td><td>${r.yc == null ? '–' : r.yc + (r.rc || 0)}-${r.oyc == null ? '–' : r.oyc + (r.orc || 0)}</td><td>${r.pos == null ? '–' : Math.round(r.pos)}</td><td class="sol soluk">${esc(r.sc)}</td>`}</tr>`).join('')}</tbody></table></div></div>
      ${t.rows.length < 20 ? `<p class="soluk" style="font-size:13px">${t.euro ? `Bu takımın elimizde yalnızca ${t.rows.length} maçı var.` : `Bu takım ligde yeni olduğu için yalnızca ${t.rows.length} lig maçı var.`}</p>` : ''}</section>
    ${lite || !(t.players || []).length ? '<p class="soluk" style="font-size:13px">Bu ligde oyuncu istatistiği ve sakatlık listesi yok; yalnızca skor ve devre skoru tutuluyor.</p>' : `<section class="bolum"><div class="bolum-bas"><h2>Oyuncu istatistikleri</h2><span class="soluk">Son ${t.rows.length} ${mac} · başlığa dokun, sırala</span></div><div class="kart grup" id="oyTablo">${oyuncuTablo(t)}</div></section>`}`;
}

// ---- karne: her seçimin gerekçesi ---------------------------------------------------
// Geçmişe kaydedilen maç öncesi beklentilerden (gol, korner, kart, sayı) Başkan'ın ağzından
// seçimin neden yapıldığını ve maçta ne olduğunu yazar. Takım adlarına ek getirilmez
// (Türkçe ünlü uyumu ada göre değişir); "X tarafı" kalıbı kullanılır.
function gerekce(h, pk) {
  const E = h.h, D = h.a, lv = h.live || {}, pr = h.pr || {};
  const P = x => pct(x), g1 = x => tr(x, 1), g2 = x => tr(x, 2);
  const [sa, sb] = (h.score || '').split('-').map(Number), [ha, hb] = (h.ht || '').split('-').map(Number);
  const skorVar = Number.isFinite(sa) && Number.isFinite(sb), iyVar = Number.isFinite(ha) && Number.isFinite(hb);
  const ustMu = /ust|:u$/.test(pk.k || '') || pk.dir === 'u';
  const gerek = (l, ust, ne) => ust ? `en az ${Math.ceil(l)} ${ne}` : `en çok ${Math.floor(l)} ${ne}`;
  let neden = '', olan = '';

  if (pk.t === 'b') {
    const b = lv.b; if (!b) return null;
    const fark = Math.abs(b.m), on = b.m >= 0 ? E : D, x = pk.k.split(':');
    if (skorVar) olan = `Maç ${sa}-${sb} bitti: ${sa === sb ? 'beraberlik' : `${sa > sb ? E : D} ${Math.abs(sa - sb)} sayı farkla kazandı`}, toplam ${sa + sb} sayı.`;
    if (pk.k === 'ms1' || pk.k === 'ms2') {
      const ben = pk.k === 'ms1' ? E : D;
      neden = ben === on
        ? `${ben} tarafını hücum ve savunma dengesinde daha güçlü buldum; yaklaşık ${g1(fark)} sayı farkla kazanmasını bekliyordum.`
        : `${ben} kâğıt üstünde geride, ama beklediğim fark yalnızca ${g1(fark)} sayıydı. Bu kadar yakın maçta altta kalan taraf da ${P(pk.p)} ihtimalle kazanır.`;
    } else if (x[0] === 'h') {
      const l = +x[1], ben = x[2] === '1' ? E : D, c = x[2] === '1' ? l : -l;
      neden = `Beklediğim fark ${on} lehine ${g1(fark)} sayıydı. ${ben} ${c < 0 ? `bu seçimde en az ${Math.ceil(-c)} sayı farkla kazanmalı` : `${g1(c)} sayı avansla başlıyor, ${Math.floor(c)} sayıya kadar farkla kaybetse de tutar`}; bunu ${P(pk.p)} gördüm.`;
    } else if (x[0] === 't' || x[0] === 'tth' || x[0] === 'tta') {
      const bek = x[0] === 't' ? b.t : x[0] === 'tth' ? b.eh : b.ea, kim = x[0] === 't' ? 'maçta toplam' : `${x[0] === 'tth' ? E : D} için`;
      neden = `${kim[0].toUpperCase() + kim.slice(1)} ${g1(bek)} sayı bekliyordum; ${g1(+x[1])} ${ustMu ? 'üstü' : 'altı'} için ${gerek(+x[1], ustMu, 'sayı')} gerekiyordu.`;
    } else if (x[0] === 'iy' || x[0] === 'iyt') {
      neden = `Takımlar arasındaki güç farkını (${on} lehine ${g1(fark)} sayı) ilk yarıya da yansıttım; bu seçimi ${P(pk.p)} gördüm.`;
    }
    return { neden, olan };
  }

  const m = lv.m, c = lv.cnt;
  const top = m ? m.lh + m.la : 0, iy = m ? top * m.s : 0, y2 = top - iy;
  const gol = skorVar ? sa + sb : null;
  if (pk.t === 'c') {
    if (!c) return null;
    const kor = pk.st === 'cor', o = kor ? c.cor : c.card, t = o.h + o.a, ne = kor ? 'korner' : 'kart';
    neden = kor
      ? `${E} maç başına yaklaşık ${g1(o.h)}, ${D} ${g1(o.a)} korner kullanıyor; toplamda ${g1(t)} korner bekliyordum. ${g1(pk.line)} ${ustMu ? 'üstü' : 'altı'} için ${gerek(pk.line, ustMu, 'korner')} gerekiyordu.`
      : `İki takımın kart ortalamasından ${g1(t)} kart bekliyordum (${E} ${g1(o.h)}, ${D} ${g1(o.a)}).${o.refF && o.refF !== 1 ? ` Hakem lig ortalamasından ${o.refF > 1 ? 'daha çok' : 'daha az'} kart gösteren biri.` : ''} ${g1(pk.line)} ${ustMu ? 'üstü' : 'altı'} için ${gerek(pk.line, ustMu, 'kart')} gerekiyordu.`;
    if (pk.won != null) olan = `${ne[0].toUpperCase() + ne.slice(1)} sayısı ${g1(pk.line)} çizgisinin ${(pk.won === ustMu) ? 'üstüne çıktı' : 'altında kaldı'} (maç ${h.score}).`;
    return { neden, olan };
  }
  if (pk.t === 'p') {
    const sh = c?.sh?.[pk.side], tk = pk.side === 'h' ? E : D, sut = pk.kind === 'sut2' || pk.kind === 'isb1';
    neden = `Oyuncunun son maçlarda 90 dakikada ürettiği ${sut ? 'şut' : 'gol ve asist'} sayısına ve bu maçta sahada kalacağı süreye baktım.${sh ? ` ${tk} tarafından bu maçta ${g1(sh)} şut bekleniyordu; oyuncunun payı buradan geldi.` : ''}`;
    if (skorVar) olan = `Maç ${h.score} bitti.`;
    return { neden, olan };
  }
  if (!m) return null;

  const gr = sel(pk.k)?.g, cizgi = +(pk.k.match(/(\d+)$/)?.[1] || 0) / 10;
  const sonucCumle = skorVar ? `Maç ${E} ${sa}-${sb} ${D} bitti.` : '';
  switch (gr) {
    case 'ms': case 'hnd': {
      const bir = /1$/.test(pk.k), ben = bir ? E : D, benL = bir ? m.lh : m.la, karsiL = bir ? m.la : m.lh;
      if (pk.k === 'msx') neden = `İki takımı birbirine çok yakın gördüm: gol beklentisi ${g1(m.lh)} – ${g1(m.la)}, aradaki fark yalnızca ${g1(Math.abs(m.lh - m.la))}. Böyle maçlarda beraberlik ${P(pk.p)} ile ciddi bir ihtimal.`;
      else if (pk.tag === 'sürpriz') neden = `${bir ? D : E} favori görünüyordu ama bu maçı tuzak gördüm. Saf güç hesabı ${ben} galibiyetine ${P(pr[pk.k])} veriyordu; geçmiş maçlarda sınayıp işe yaradığını gördüğüm sürpriz işaretleri (iç/dış saha karnesi, maç yoğunluğu gibi) eklenince ihtimal ${P(pk.p)} oldu. Adil oranı ${tr(1 / pk.p, 2)}: bundan yüksek oran verilirse oynamaya değer.`;
      else if (benL > karsiL) neden = `${ben} tarafını daha güçlü buldum: gol beklentisi ${g1(benL)}, rakibinki ${g1(karsiL)}. Kazanma ihtimalini ${P(pr[pk.k.replace('hnd', 'ms')] ?? pk.p)} hesapladım${pk.k.startsWith('hnd') ? `; handikapta en az iki farklı galibiyet gerekiyordu (${P(pk.p)})` : ''}.`;
      else neden = `${ben} kâğıt üstünde biraz geride (gol beklentisi ${g1(benL)} – ${g1(karsiL)}), ama fark sürpriz için yeterince dar. Bu sonuca ${P(pk.p)} verdim.`;
      olan = sonucCumle;
      break;
    }
    case 'cs': {
      const [ad, a1, a2] = { cs1x: [`${E} kazanır ya da berabere biter`, pr.ms1, pr.msx], csx2: [`${D} kazanır ya da berabere biter`, pr.ms2, pr.msx], cs12: ['iki takımdan biri kazanır', pr.ms1, pr.ms2] }[pk.k];
      neden = `Tek bir sonuca bağlanmak yerine iki sonucu birlikte aldım: ${ad}. ${pk.k === 'cs12' ? `İki galibiyet ihtimali ${P(a1)} ve ${P(a2)}` : `Galibiyet ${P(a1)}, beraberlik ${P(a2)}`}; toplamı ${P(pk.p)}. Oranı düşük ama güvenli bir seçim.`;
      olan = sonucCumle;
      break;
    }
    case 'au':
      neden = `Bu maçta toplam ${g2(top)} gol bekliyordum (${E} ${g1(m.lh)}, ${D} ${g1(m.la)}). ${tr(cizgi, 1)} ${ustMu ? 'üstü' : 'altı'} için ${gerek(cizgi, ustMu, 'gol')} gerekiyordu; bunu ${P(pk.p)} gördüm.`;
      if (skorVar) olan = `Maç ${h.score} bitti, ${gol} gol çıktı${pk.won === false ? ` — beklediğimden ${gol > top ? 'golcü' : 'kısır'} geçti` : ''}.`;
      break;
    case 'evau': case 'depau': {
      const ev = gr === 'evau', tk = ev ? E : D, l = ev ? m.lh : m.la, n = ev ? sa : sb;
      neden = `${tk} için ${g2(l)} gol bekliyordum. ${tr(cizgi, 1)} ${ustMu ? 'üstü' : 'altı'} için ${gerek(cizgi, ustMu, 'gol')} atması ${ustMu ? 'gerekiyordu' : 'yeterliydi'}.`;
      if (skorVar) olan = `${tk} ${n} gol attı (maç ${h.score}).`;
      break;
    }
    case 'kg': {
      const a1 = 1 - Math.exp(-m.lh), a2 = 1 - Math.exp(-m.la);
      neden = pk.k === 'kgvar'
        ? `İki takımın da gol bulacağını düşündüm: ${E} yaklaşık ${P(a1)}, ${D} ${P(a2)} ihtimalle gol atar.`
        : `En az bir takımın gol bulamayacağını düşündüm: ${a1 < a2 ? E : D} tarafının gol atma ihtimali yalnızca ${P(Math.min(a1, a2))}.`;
      if (skorVar) olan = `Maç ${h.score} bitti; ${sa > 0 && sb > 0 ? 'iki takım da gol attı' : 'en az bir takım gol atamadı'}.`;
      break;
    }
    case 'iy': case 'iyau': case 'iykg': {
      neden = `Gollerin ${P(m.s)} kadarını ilk yarıda bekliyordum, yani ilk yarıya ${g2(iy)} gol düşüyordu.${gr === 'iyau' ? ` ${tr(cizgi, 1)} ${ustMu ? 'üstü' : 'altı'} için ilk yarıda ${gerek(cizgi, ustMu, 'gol')} gerekiyordu.` : ` Bu seçime ${P(pk.p)} verdim.`}`;
      if (iyVar) olan = `İlk yarı ${h.ht} bitti (${ha + hb} gol).`;
      break;
    }
    case '2y': case '2yau': {
      neden = `Gollerin ${P(1 - m.s)} kadarını ikinci yarıda bekliyordum: ikinci yarıya ${g2(y2)} gol.${gr === '2yau' ? ` ${tr(cizgi, 1)} ${ustMu ? 'üstü' : 'altı'} için ikinci yarıda ${gerek(cizgi, ustMu, 'gol')} gerekiyordu.` : ` Bu seçime ${P(pk.p)} verdim.`}`;
      if (iyVar && skorVar) olan = `İkinci yarı ${sa - ha}-${sb - hb} oynandı (${gol - ha - hb} gol).`;
      break;
    }
    case 'cokgol': case 'yarigol':
      neden = `İlk yarıya ${g2(iy)}, ikinci yarıya ${g2(y2)} gol bekliyordum. Bu seçime ${P(pk.p)} verdim.`;
      if (iyVar && skorVar) olan = `İlk yarı ${ha + hb}, ikinci yarı ${gol - ha - hb} gol.`;
      break;
    default:
      neden = `Gol beklentisi ${E} ${g1(m.lh)} – ${g1(m.la)} ${D}; bu seçime ${P(pk.p)} verdim.`;
      olan = sonucCumle;
  }
  return { neden, olan };
}
function gerekceTablo(h) {
  const lv = h.live || {}, pr = h.pr || {}, ok = [];
  if (lv.b) {
    ok.push(`<span>Beklenen skor <b>${Math.round(lv.b.eh)} – ${Math.round(lv.b.ea)}</b></span>`, `<span>Toplam <b>${tr(lv.b.t, 1)}</b></span>`);
    if (pr.ms1 != null) ok.push(`<span>Kazanma <b>${pct(pr.ms1)}</b> · <b>${pct(pr.ms2)}</b></span>`);
  } else if (lv.m) {
    ok.push(`<span>Beklenen gol <b>${tr(lv.m.lh, 1)} – ${tr(lv.m.la, 1)}</b></span>`);
    if (pr.ms1 != null) ok.push(`<span>1 <b>${pct(pr.ms1)}</b> X <b>${pct(pr.msx)}</b> 2 <b>${pct(pr.ms2)}</b></span>`);
    if (lv.cnt?.cor) ok.push(`<span>Korner <b>${tr(lv.cnt.cor.h + lv.cnt.cor.a, 1)}</b></span>`);
    if (lv.cnt?.card) ok.push(`<span>Kart <b>${tr(lv.cnt.card.h + lv.cnt.card.a, 1)}</b></span>`);
  }
  return ok.length ? `<div class="gk-tablo"><small>Maç öncesi beklentim</small>${ok.join('')}</div>` : '';
}
const gerekceHtml = h => {
  const sat = h.picks.map(p => {
    const r = gerekce(h, p); if (!r?.neden) return '';
    const dur = p.won == null ? ['bos', '– Sonuçlanmadı'] : p.won ? ['ok', '✓ Tuttu'] : ['no', '✗ Tutmadı'];
    return `<li class="gk ${dur[0]}"><div class="gk-bas"><span class="gk-rozet">${dur[1]}</span><b>${esc(p.label)}</b><span class="gk-yz">${pct(p.p)}</span></div><p>${esc(r.neden)}</p>${r.olan ? `<p class="gk-olan">${esc(r.olan)}</p>` : ''}</li>`;
  }).join('');
  if (!sat && !h.hukum) return '';
  return `<details class="gerekce-ac"><summary>Neden böyle düşündüm</summary><div class="gk-govde">${gerekceTablo(h)}${h.hukum ? `<blockquote class="gk-hukum">${esc(h.hukum)}</blockquote>` : ''}${sat ? `<ul>${sat}</ul>` : ''}</div></details>`;
};

async function pageKarne() {
  const [k, g] = await Promise.all([load('karne'), load('gecmis')]);
  const t = k.total;
  return `<h1>Karne</h1><p class="soluk" style="margin:6px 0 0">Modelin geçmiş maçlardaki başarısı. Her maç, yalnızca o maçtan önceki verilerle tahmin edilerek sınandı.</p>
    <section class="bolum"><div class="kutular">
      <div class="kutu"><b>${t.n.toLocaleString('tr-TR')}</b><span>Sınanan maç</span></div>
      <div class="kutu"><b>${pct(t.acc)}</b><span>Maç sonucu isabeti (3 seçenek)</span></div>
      <div class="kutu"><b>${pct(Math.max(...t.base))}</b><span>Hep ev sahibi diyen taban</span></div>
      <div class="kutu"><b>${tr(t.ll, 3)} <small class="soluk" style="font-size:13px">/ ${tr(t.llBase, 3)}</small></b><span>Log kayıp: model / taban (düşük iyi)</span></div>
    </div></section>
    <section class="bolum"><div class="bolum-bas"><h2>Yüzdeler tutuyor mu?</h2></div><div class="kart grup"><div class="kalib">
      ${k.bins.filter(b => b.n >= 20).map(b => `<div class="kb"><span>%${b.lo}–${b.lo + 10}</span><div class="iz"><i style="width:${Math.round(b.hit * 100)}%"></i><u style="left:${Math.round(b.pred * 100)}%"></u></div><span class="sag2">${pct(b.hit)} · ${b.n.toLocaleString('tr-TR')}</span></div>`).join('')}
      </div><p class="soluk" style="font-size:13px;margin:12px 0 0">Model bir seçime verdiği olasılık aralığına göre gruplandı. Yeşil çubuk gerçekte tutma oranı, altın çizgi modelin söylediği ortalama olasılık. İkisi üst üsteyse yüzdeler güvenilir demektir.</p></div></section>
    <section class="bolum"><div class="bolum-bas"><h2>Market bazında isabet</h2><span class="soluk">Modelin olası gördüğü taraf</span></div><div class="kart grup"><div class="tablo-sar"><table><thead><tr><th class="sabit">Market</th><th>Maç</th><th>İsabet</th></tr></thead><tbody>${k.markets.map(m => `<tr><td class="sabit">${esc(m.name)}</td><td>${m.n.toLocaleString('tr-TR')}</td><td><b class="${pcls(m.hit)}">${pct(m.hit)}</b></td></tr>`).join('')}</tbody></table></div></div></section>
    <section class="bolum"><div class="bolum-bas"><h2>Lig bazında</h2></div><div class="kart grup"><div class="tablo-sar"><table><thead><tr><th class="sabit">Lig</th><th>Maç</th><th>MS isabeti</th><th>Log kayıp</th><th>Taban</th><th>Kupon</th></tr></thead><tbody>${Object.values(k.leagues).map(l => `<tr><td class="sabit">${esc(l.name)}</td><td>${l.n}</td><td><b>${pct(l.acc)}</b></td><td>${tr(l.ll, 3)}</td><td>${tr(l.llBase, 3)}</td><td>${l.ok === false ? '<span class="y-dus">girmez</span>' : 'girer'}</td></tr>`).join('')}</tbody></table></div><p class="soluk" style="font-size:13px;margin:12px 0 0">Log kaybı tabandan düşük olmayan ya da 40'tan az maçla sınanan ligde model işe yaramıyor demektir; o ligin seçimleri hazır kuponlara ve “en güvenilir seçimler” listesine alınmaz.</p></div></section>
    ${k.basket ? `<section class="bolum"><div class="bolum-bas"><h2>Basketbol karnesi</h2><span class="soluk">${k.basket.leagues.reduce((a, l) => a + l.n, 0).toLocaleString('tr-TR')} maç</span></div><div class="kart grup">
      <div class="tablo-sar"><table><thead><tr><th class="sabit">Lig</th><th>Maç</th><th>Kazanan isabeti</th><th>Log kayıp</th><th>Taban</th><th title="Sayı farkı tahmininin ortalama hatası">Fark hatası</th><th title="Toplam sayı tahmininin ortalama hatası">Toplam hatası</th><th title="Handikap seçimleri: model dedi / tuttu">Handikap</th><th title="Toplam sayı seçimleri: model dedi / tuttu">Alt/üst</th><th>Kupon</th></tr></thead><tbody>${k.basket.leagues.map(l => `<tr><td class="sabit">${esc(l.name)}</td><td>${l.n}</td><td><b>${pct(l.acc)}</b></td><td>${tr(l.ll, 3)}</td><td>${tr(l.llBase, 3)}</td><td>${tr(l.maeM, 1)}</td><td>${tr(l.maeT, 1)}</td><td>${pct(l.hnd.exp)} / <b>${pct(l.hnd.hit)}</b></td><td>${pct(l.tot.exp)} / <b>${pct(l.tot.hit)}</b></td><td>${l.ok ? 'girer' : '<span class="y-dus">girmez</span>'}</td></tr>`).join('')}</tbody></table></div>
      <h4 class="alt-bas" style="margin-top:18px">Kazanan yüzdeleri tutuyor mu?</h4>
      <div class="kalib">${k.basket.bins.filter(b => b.n >= 20).map(b => `<div class="kb"><span>%${b.lo}–${b.lo + 10}</span><div class="iz"><i style="width:${Math.round(b.hit * 100)}%"></i><u style="left:${Math.round(b.pred * 100)}%"></u></div><span class="sag2">${pct(b.hit)} · ${b.n.toLocaleString('tr-TR')}</span></div>`).join('')}</div>
      <p class="soluk" style="font-size:13px;margin:12px 0 0">Her maç yalnızca kendinden önceki maçlarla tahmin edildi. “Handikap” ve “Alt/üst” sütunlarında ilk sayı modelin o seçimlere verdiği ortalama olasılık, ikincisi gerçekte tutma oranıdır. Fark ve toplam hatası sayı cinsindendir. Arjantin ve Uruguay'da sınanan maç sayısı az; oradaki yüzdeler kaba bir göstergedir.</p>
      ${k.basket.canli?.length ? `<h4 class="alt-bas" style="margin-top:18px">Basketbol canlı öneri karnesi <small>1., 2. ve 3. çeyrek sonu</small></h4><div class="tablo-sar"><table><thead><tr><th class="sabit">Güven</th><th>Öneri</th><th>Model dedi</th><th>Tuttu</th></tr></thead><tbody>${k.basket.canli.map(t => `<tr><td class="sabit">${esc(t.k)}</td><td>${t.n.toLocaleString('tr-TR')}</td><td>${pct(t.exp)}</td><td><b>${pct(t.hit)}</b></td></tr>`).join('')}</tbody></table></div><p class="soluk" style="font-size:13px;margin:12px 0 0">Geçmiş maçlar çeyrek sonlarındaki skorla yeniden oynatıldı; kazanan, handikap ve toplam sayı önerileri maç sonucuyla karşılaştırıldı. Çeyrek ortasındaki anlar bu sınamada yok.</p>` : ''}</div></section>` : ''}
    ${k.surpriz ? `<section class="bolum"><div class="bolum-bas"><h2>Sürpriz karnesi</h2><span class="soluk">Favorisi belli ${k.surpriz.n.toLocaleString('tr-TR')} maç</span></div><div class="kart grup">
      <div class="tablo-sar"><table><thead><tr><th class="sabit">Alarm</th><th>Maç</th><th>Model dedi</th><th>Sürpriz oldu</th><th>Favori kazanamadı</th></tr></thead><tbody>${k.surpriz.levels.map(l => `<tr><td class="sabit">${esc(l.k)}</td><td>${l.n}</td><td>${pct(l.exp)}</td><td><b>${pct(l.hit)}</b></td><td>${pct(l.fail)}</td></tr>`).join('')}</tbody></table></div>
      <p class="soluk" style="font-size:13px;margin:12px 0 0">“Sürpriz oldu”: favori olmayan taraf kazandı. Alarm düzeyi, modelin o tarafa verdiği kazanma olasılığıdır (yüksek: %25 ve üstü).</p>
      <h4 class="alt-bas" style="margin-top:18px">Hangi işaret gerçekten işe yarıyor?</h4>
      <div class="isaretler">${k.surpriz.signals.map(x => `<div><span>${{ saha: 'Takıma özgü iç/dış saha farkı', moral: 'Son 5 maçtaki form (moral)', dinlenme: 'Dinlenme günü farkı', yogunluk: 'Son 15 gündeki maç yoğunluğu', sonraki: 'Favorinin 4 gün içinde başka maçı olması', ev: 'Sürpriz tarafın ev sahibi olması', h2h: 'Aralarındaki son maçlar' }[x.k] || x.k}</span><b>${x.d <= -2 ? '<i class="y-yuk">katkı var</i>' : x.d < 0 ? 'çok zayıf' : 'katkı yok'}</b></div>`).join('')}</div>
      <p class="soluk" style="font-size:13px;margin:12px 0 0">Her işaret, modelin kendi olasılığının üstüne eklenip geçmiş maçlarda sınandı. Model genel ev avantajını ve takım gücünü zaten hesaba kattığı için bu işaretlerin çoğu ek bilgi taşımıyor. ${k.surpriz.used.length ? '' : 'Bu yüzden hiçbiri olasılığı değiştirmiyor; maç sayfasında yalnızca gerekçe olarak gösteriliyor.'}</p></div></section>
    <section class="bolum"><div class="bolum-bas"><h2>Son sürprizler</h2><span class="soluk">Modelin %25 ve altı verdiği galibiyetler</span></div><div class="kart grup">${k.surpriz.son.map(x => `<div class="sur-satir"><span><b>${esc(x.h)} ${esc(x.score)} ${esc(x.a)}</b> <span class="soluk">${fTarih.format(new Date(x.date))} · ${esc(lgAd(x.lg))}</span></span><span>${esc(x.dog)} için model: <b>${pct(x.p)}</b> (adil oran ${oran(x.p)})</span><span class="n">${x.why.length ? 'Maç öncesi işaretler: ' + x.why.map(esc).join(' ') : 'Maç öncesinde sayılarda belirgin bir işaret yoktu.'}</span></div>`).join('')}</div></section>` : ''}
    ${k.canli ? `<section class="bolum"><div class="bolum-bas"><h2>Canlı öneri karnesi</h2><span class="soluk">30., 60. ve 75. dakikalar</span></div><div class="kart grup"><div class="tablo-sar"><table><thead><tr><th class="sabit">Güven</th><th>Öneri</th><th>Model dedi</th><th>Tuttu</th></tr></thead><tbody>${k.canli.tiers.map(t => `<tr><td class="sabit">${esc(t.k)}</td><td>${t.n.toLocaleString('tr-TR')}</td><td>${pct(t.exp)}</td><td><b>${pct(t.hit)}</b></td></tr>`).join('')}</tbody></table></div>
      <p class="soluk" style="font-size:13px;margin:12px 0 0">Geçmiş maçlar 30., 60. ve 75. dakikadaki skor ve kırmızı kartlarla yeniden oynatıldı; maç içi modelin gol ve sonuç önerileri gerçek sonuçla karşılaştırıldı. Canlı şut verisi ve korner/kart önerileri bu sınamaya dahil değil.</p></div></section>` : ''}
    <section class="bolum"><div class="bolum-bas"><h2>Canlı tahmin geçmişi</h2><span class="soluk">Site açıldıktan sonraki seçimler</span></div><div class="kart grup">
      ${g.n ? `<p style="margin:0 0 10px"><b>${g.won} / ${g.picks}</b> seçim tuttu <span class="soluk">(modelin beklediği: ${tr(g.expected, 1)})</span></p>${g.list.map(h => `<div class="gecmis-satir"><span><b>${esc(h.h)} ${esc(h.score)} ${esc(h.a)}</b> <span class="soluk">${h.ht ? 'İY ' + esc(h.ht) + ' · ' : ''}${fTarih.format(new Date(h.date))}</span></span><span class="soluk">${esc(lgAd(h.lg))}</span><div class="p">${h.picks.map(p => `<span class="etiket ${p.won == null ? '' : p.won ? 'yesil' : 'kirmizi'}">${p.won == null ? '–' : p.won ? '✓' : '✗'} ${esc(p.label)} ${pct(p.p)}</span>`).join('')}</div>${gerekceHtml(h)}</div>`).join('')}` : `<p class="soluk" style="margin:0">Henüz sonuçlanan tahmin yok. Maçlar oynandıkça “Başkanın seçimleri” burada tuttu / tutmadı diye işaretlenir.</p>`}
    </div></section>`;
}

async function pageMethod() {
  const meta = await load('meta');
  return `<h1>Yöntem</h1>
    <section class="bolum"><div class="kart grup aciklama">
      <h3>Veri</h3>
      <ul><li>Süper Lig, Premier Lig, La Liga ve Serie A'da bu sezonun ve geçen sezonun bütün lig maçları: skor, devre skoru, gol dakikaları, şut, isabetli şut, korner, kart, faul, topla oynama.</li>
      <li>Serie B ve İspanya Liga F (kadınlar) aynı kapsamda; yalnız sakat–cezalı listesi Liga F için yok.</li>
      <li>Şampiyonlar Ligi, Avrupa Ligi ve Konferans Ligi maçları; ayrıca bu kupalarda oynayan her takımın kendi ligindeki maçları (Almanya, Fransa, Portekiz, Hollanda ve diğerleri).</li>
      <li>Her maçta sahaya çıkan her oyuncunun süresi, golü, asisti, şutu, kartı.</li>
      <li>Güncel kadrolar, puan durumu, fikstür, hakem ataması ve açılış oranları (varsa).</li>
      <li>Sakat, cezalı, kadro dışı ve kart sınırındaki oyuncular.</li></ul>
      <p>Takım sayfalarında son 20 lig maçı gösterilir; ligde yeni olan takımlarda bu sayı daha azdır. Avrupa'da oynayan takımlarda son 20 maç, lig ve Avrupa maçları birlikte sayılır. Şu an ${meta.counts.matches.toLocaleString('tr-TR')} maç ve ${meta.counts.players.toLocaleString('tr-TR')} oyuncu işleniyor; veriler günde birkaç kez yenilenir.</p>
      <h3>Yalnız skor verisi olan ligler</h3>
      <ul><li>UEFA Gençlik Ligi, İngiltere Profesyonel Gelişim Ligi, Portekiz Liga Next Gen U23, İspanya Tercera Federación (18 grup), Karadağ 1. CFL, Suudi Arabistan 1. Lig, Lübnan, Uganda, Endonezya ve Jamaika liglerinde yalnızca maç skoru ve devre skoru bulunuyor.</li>
      <li>Bu liglerde aynı gol modeli çalışır: maç sonucu, alt/üst, karşılıklı gol, ilk yarı, İY/MS ve skor olasılıkları hesaplanır. Korner, kart, şut ve oyuncu marketleri ile sakat listesi yoktur. Canlı ekranda yalnızca skor ve dakika gelir, öneriler bunlara göre hesaplanır; Tercera Federación ve İngiltere Gelişim Ligi için canlı skor kaynağı yoktur.</li>
      <li>Puan durumu elimizdeki maçlardan hesaplanır. Suudi Arabistan'da eklenen lig ikinci kademe olan 1. Lig'dir (Pro Lig değil).</li></ul>
      <h3>Basketbol</h3>
      <ul><li>NBA, EuroLeague, NCAA Kadınlar, Arjantin LNB ve Uruguay ligi. Veri: maç skorları ve çeyrek skorları.</li>
      <li>Her takımın hücum ve savunma gücü, rakiplerine göre düzeltilmiş maç başı sayı farkı olarak hesaplanır; yeni maçlar daha ağır sayılır. Sayı farkı ve toplam sayı için beklenti ile belirsizlik geçmiş maçlardan ölçülür.</li>
      <li>Kazanan, handikap, toplam sayı, takım toplamları ve ilk yarı olasılıkları bu dağılımdan çıkar. Model geçmişte toplam sayıda fazla emin çıktığı için belirsizlik payı geriye dönük teste göre genişletildi.</li>
      <li>Piyasa handikap ve toplam çizgisi bulunan maçlarda model beklentisi bu çizgiyle harmanlanır (ağırlık: %40 model, %60 piyasa). Piyasa sakatlık ve kadro bilgisini içerir, model içermez.</li>
      <li>Canlıda: maç öncesi fark ve toplam beklentisi kalan süreye indirilir, o ana kadarki skor ve tempoyla harmanlanır. Geçmiş çeyrek skorlarıyla sınandı; sonuç Karne sayfasında.</li>
      <li>Basketbolda oyuncu marketi ve sakatlık listesi yok.</li></ul>
      <h3>Zayıf kalan ligler</h3>
      <ul><li>Her ligde model geriye dönük sınanır. Tabandan (hep aynı dağılımı söyleyen basit tahmin) iyi sonuç vermeyen ligde seçimler gösterilir ama “model zayıf” uyarısıyla; hazır kuponlara ve en güvenilir seçimlere girmez. Hangi liglerin bu durumda olduğu Karne sayfasında yazar.</li></ul>
      <h3>Model</h3>
      <ul><li>Her takım için hücum ve savunma gücü, rakiplerin gücüne göre düzeltilerek hesaplanır. Yeni maçlar daha ağır sayılır (yarı ömür ${meta.params.halfLife} gün).</li>
      <li>Gol sayısına ek olarak isabetli şut da hesaba katılır; böylece şansla gelen skorların etkisi azalır.</li>
      <li>Maçın gol beklentisi ilk ve ikinci yarıya bölünür; maç sonucu, alt/üst, karşılıklı gol, ilk yarı, İY/MS ve skor olasılıklarının tamamı aynı dağılımdan çıkar. Bu yüzden aynı maçtaki seçimlerin birlikte gerçekleşme olasılığı da doğru hesaplanabilir.</li>
      <li>Korner ve kart için ayrı sayım modeli çalışır; kartta hakemin ortalaması da etkiler.</li>
      <li>Oyuncu olasılıkları, oyuncunun 90 dakika başına üretimi, beklenen süresi ve takımının o maçtaki gol/şut beklentisinden hesaplanır.</li>
      <li>Son maçlarda düzenli oynayan bir oyuncu eksikse takımının gol beklentisi, o oyuncunun gol ve asist payı kadar düşürülür.</li>
      <li>Takımlar arasındaki güç farkı, geçmiş maçlarda en iyi sonucu veren ölçüde keskinleştirilir; aksi halde model favorilere fazla temkinli yaklaşıyordu.</li></ul>
      <h3>Hüküm ve sürpriz alarmı</h3>
      <ul><li>Her maç için kısa bir hüküm yazılır: favori kim, sürpriz ihtimali ne, oran oynamaya değer mi.</li>
      <li>Sürpriz alarmı, favori olmayan tarafın kazanma olasılığına göre verilir. Yanında gerekçeler listelenir: iç/dış saha karnesi, form, dinlenme süresi, fikstür yoğunluğu, eksikler, aralarındaki maçlar, kupalarda puan durumu baskısı ve para akışı.</li>
      <li>Bu gerekçelerin her biri geçmiş maçlarda sınandı. Çoğu, modelin zaten bildiğinin üstüne ek bilgi taşımıyor; o yüzden olasılığı değiştirmezler, yalnızca bağlam verirler. Sonuçlar Karne sayfasında.</li>
      <li>Saha zemini, hava durumu, soyunma odası, sosyal medya baskısı ve sözleşme primleri gibi bilgiler için düzenli bir veri kaynağı yok. Bunlar yalnızca elle not olarak girilebilir; not girilen oyuncu, oyuncu seçimlerinde öne alınır.</li></ul>
      <h3>Piyasa ve para akışı</h3>
      <ul><li>Bahis sitesi oranının açılıştan bugüne hareketi ve Betfair borsasında maç sonucuna eşleşen bahis hacmi, verisi olan maçlarda gösterilir.</li>
      <li>Hacim yalnızca o borsayı kapsar; bütün piyasaya yatan parayı göstermez. Tahmine katılmaz, bilgi olarak sunulur.</li></ul>
      <h3>Canlı</h3>
      <ul><li>Maç oynanırken skor, dakika, kırmızı kart ve isabetli şut dengesine göre kalan süre için gol beklentisi yeniden hesaplanır.</li>
      <li>Öneriler üç düzeyde verilir: yüksek güven (%70–86), orta güven (%55–70), düşük güven ve yüksek oran (%30–55). Adil oranı 1,16'nın altında kalan seçimler önerilmez.</li>
      <li>Yanında yazan adil orandan düşük bir canlı oran, modele göre değersizdir.</li>
      <li>Büyük futbol liglerinde ve NBA ile NCAA Kadınlar'da canlı veri ESPN'den gelir. Küçük liglerde, EuroLeague'de, Arjantin ve Uruguay basketbolunda canlı skor 365Scores açık akışından okunur: yalnız skor ve süre gelir, kırmızı kart ve çeyrek skoru gelmez.</li></ul>
      <h3>Kuponlar</h3>
      <ul><li>Tek tek adil oranı 1,35'in altında kalan seçimler önerilmez ve kuponlara girmez.</li>
      <li>Bir kupona aynı ligden birden fazla seçim ancak başka ligde uygun seçim kalmadığında girer. Gece Kuponu Türkiye saatiyle 00:00–08:00 arasında başlayan maçlardan, Basketbol Kuponu yalnız basketbol maçlarından derlenir.</li>
      <li>Kasa Kuponu en güvenilir iki seçimden, riskli kuponlar %22–42 olasılıklı yüksek oranlı seçimlerden oluşur. Her kuponun tutma ihtimali yanında yazar.</li></ul>
      <h3>Kupon testi</h3>
      <ul><li><a class="altin-link" href="#/analiz">Kuponunu test et</a> sayfasında başka yerde yaptığın kuponu girersin: maçı bulur, kuponundaki seçimi işaretlersin. Her seçimin ve kuponun tamamının tutma olasılığı hesaplanır.</li>
      <li>Farklı maçlar birbirinden bağımsız sayılıp çarpılır. Aynı maçtaki seçimler çarpılmaz; birlikte gerçekleşme olasılığı aynı skor dağılımından hesaplanır.</li>
      <li>Toplam oranını yazarsan beklenen değer gösterilir: olasılık × oran − 1. Sıfırın altındaysa o oran, modelin olasılığını karşılamıyor demektir.</li>
      <li>“Geçmiş isabete göre düzeltilmiş” satırı, futbol seçimlerinin olasılığını Karne sayfasındaki ölçüme göre aşağı çeker: model yüksek yüzdelerde biraz iyimser kalıyor. Değerlendirme bu düzeltilmiş değerle yapılır.</li>
      <li>Yalnız sistemdeki liglerin önümüzdeki maçları ve sitedeki bahis türleri girilebilir. Basketbolda handikap ve toplam sayı için kendi çizgini yazabilirsin; futbolda listedeki çizgiler geçerlidir.</li></ul>
      <h3>Sınırlar</h3>
      <ul><li>Küçük liglerde ve alt yaş liglerinde kadrolar haftadan haftaya çok değişir; oradaki olasılıklar büyük liglere göre daha az güvenilirdir.</li>
      <li>Model yalnızca sayılara bakar: teknik direktör değişikliği, rotasyon, motivasyon, hava gibi etkenleri bilmez.</li>
      <li>İlk 11'ler maçtan önce bilinmediği için oyuncu seçimleri tahmini sürelere dayanır.</li>
      <li>Avrupa kupalarında farklı liglerin takımları karşılaşır. Model lig farklarını yalnızca Avrupa maçlarından öğrenebildiği için bu maçlarda belirsizlik lig maçlarına göre daha yüksektir; özellikle büyük favorilerde model piyasadan daha temkinli kalır.</li>
      <li>Bahis sitelerinin oranlarında marj vardır. Burada gösterilen “adil oran” marjsızdır; yüksek olasılık, kazanç garantisi değildir.</li>
      <li>Geriye dönük testte model maç sonucunda tabandan belirgin iyi; ancak piyasa oranlarını düzenli olarak yenebildiğine dair bir kanıt yok. Karne sayfası bunu açıkça gösterir.</li></ul>
      <p class="soluk">Bu site bahis oynatmaz, bahis sitesi reklamı yapmaz, yatırım tavsiyesi vermez. 18 yaşından küçükler için değildir. Bahis bağımlılık yapabilir; kaybetmeyi göze alamayacağın parayla oynama.</p>
    </div></section>`;
}

// ---- üst menüde maç araması ----------------------------------------------------------
// Her sayfada görünür. Yazdıkça ilk 8 maç açılır listede çıkar; Enter tüm sonuçları ana sayfadaki listede gösterir.
const ustAra = { kok: $('.ust'), gir: $('#ustAraGir'), liste: $('#ustAraListe'), ac: $('#ustAraAc'), t: 0 };
let araKaydir = false;
function ustAraKapat(tam) {
  ustAra.liste.hidden = true; ustAra.liste.innerHTML = '';
  if (tam) { ustAra.kok.classList.remove('ara-acik'); ustAra.ac.setAttribute('aria-expanded', 'false'); ustAra.gir.value = ''; ustAra.gir.blur(); }
}
function ustAraCiz() {
  const q = ustAra.gir.value.trim();
  if (!q) { ustAraKapat(); return; }
  load('fikstur').then(d => {
    if (ustAra.gir.value.trim() !== q) return;
    const xs = d.fixtures.filter(f => araEslesir(f, q)).sort((a, b) => a.date.localeCompare(b.date));
    ustAra.liste.innerHTML = xs.length
      ? xs.slice(0, 8).map(f => `<a class="ua-mac" href="#/mac/${esc(f.id)}"><span class="ua-tk">${arma(f.home, 'k')}<b>${esc(f.home.n)}</b></span><span class="ua-tk">${arma(f.away, 'k')}<b>${esc(f.away.n)}</b></span><small>${esc(lgAd(f.lg))} · ${basladi(f) ? 'başladı' : fKisa.format(new Date(f.date))}</small></a>`).join('')
        + (xs.length > 8 ? `<button type="button" class="ua-tum" data-uatum>${xs.length} maçın hepsini listede gör ›</button>` : '')
      : `<p class="ua-bos">“${esc(q)}” için maç bulunamadı.<span>Takımın kısa adını dene (ör. “Fener”, “Lakers”). Bitmiş maçlar listede yer almaz.</span></p>`;
    ustAra.liste.hidden = false;
  });
}
function ustAraTumu() {
  const q = ustAra.gir.value.trim(); if (!q) return;
  araQ = q; bransFiltre = 'hepsi'; ligFiltre = 'hepsi'; geceFiltre = false; macLimit = 30;
  ustAraKapat(true);
  if ($('#macListe')) {
    load('fikstur').then(d => { macYenile(d, true); const i = $('#macAra'); if (i) i.value = araQ; $('.ara-sil')?.removeAttribute('hidden'); $('#maclar')?.scrollIntoView(); });
  } else { araKaydir = true; location.hash = '#/'; }
}
ustAra.ac.addEventListener('click', () => { ustAra.kok.classList.add('ara-acik'); ustAra.ac.setAttribute('aria-expanded', 'true'); ustAra.gir.focus(); });
$('#ustAraKapat').addEventListener('click', () => ustAraKapat(true));
$('#ustAraForm').addEventListener('submit', e => { e.preventDefault(); ustAraTumu(); });
ustAra.gir.addEventListener('input', () => { clearTimeout(ustAra.t); ustAra.t = setTimeout(ustAraCiz, 100); });
ustAra.gir.addEventListener('focus', () => { if (ustAra.gir.value.trim()) ustAraCiz(); });
ustAra.liste.addEventListener('click', e => { if (e.target.closest('[data-uatum]')) ustAraTumu(); else if (e.target.closest('a')) ustAraKapat(true); });
$('.ust-ara').addEventListener('keydown', e => {
  if (e.key === 'Escape') { ustAraKapat(true); ustAra.ac.offsetParent && ustAra.ac.focus(); return; }
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const ogeler = [ustAra.gir, ...ustAra.liste.querySelectorAll('a, button')]; if (ogeler.length < 2) return;
  e.preventDefault(); const i = ogeler.indexOf(document.activeElement);
  ogeler[(i + (e.key === 'ArrowDown' ? 1 : -1) + ogeler.length) % ogeler.length].focus();
});
document.addEventListener('pointerdown', e => { if (!e.target.closest('.ust-ara')) ustAraKapat(!ustAra.gir.value.trim()); });

// ---- yönlendirme ------------------------------------------------------------------
const main = $('#sayfa');
let lastPath = '';
async function route() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(x => { try { return decodeURIComponent(x); } catch { return ''; } });
  if (parts.some(x => !guvenliAd(x))) { location.replace('#/'); return; }
  const [p, a, b] = parts; reg.clear(); regMulti.clear(); clearInterval(canliT);
  const nav = p === 'mac' || !p ? 'mac' : p === 'takim' ? 'lig' : p === 'analiz' ? 'kuponlar' : p;
  for (const el of document.querySelectorAll('[data-nav]')) el.classList.toggle('aktif', el.dataset.nav === nav);
  try {
    const html = !p ? await pageHome() : p === 'mac' ? await pageMatch(a, b) : p === 'kuponlar' ? await pageCoupons() : p === 'lig' ? await (a ? pageLeague(a, b) : pageLeagues()) : p === 'takim' ? await pageTeam(a) : p === 'karne' ? await pageKarne() : p === 'yontem' ? await pageMethod() : p === 'canli' ? await pageLive(a) : p === 'analiz' ? await pageAnaliz() : await pageHome();
    main.innerHTML = html; if (p === 'analiz') analizKupon();
    if (p === 'mac' && b === 'analiz') analizRenk().catch(e => console.error('analiz:', e));
    if (p === 'mac' && b === 'tablo') tabloSekme().catch(e => console.error('tablo:', e));
    iddaaBaslat(); renkDoldur(main);
  } catch (e) { console.error(e); main.innerHTML = `<p class="soluk">Veri yüklenemedi. Sayfayı yenilemeyi dene.</p>`; }
  const akt = $('.sekme.aktif'); if (akt) akt.parentElement.scrollLeft = akt.offsetLeft - 16;
  const base = parts.slice(0, 2).join('/');
  if (base !== lastPath) scrollTo(0, 0);
  lastPath = base;
  if (araKaydir) { araKaydir = false; $('#maclar')?.scrollIntoView(); }
}
addEventListener('hashchange', route);

document.addEventListener('click', e => {
  const s = e.target.closest('[data-sel]'); if (s) { e.preventDefault(); const pl = reg.get(s.dataset.sel); if (pl) toggle(pl); return; }
  const k = e.target.closest('[data-kupon]'); if (k) {
    const legs = regMulti.get(k.dataset.kupon) || []; const all = legs.every(l => inSlip(l.key));
    if (all) slip = slip.filter(l => !legs.some(x => x.key === l.key)); else for (const l of legs) if (!inSlip(l.key)) slip.push(l);
    saveSlip(); renderSlip(); syncSel(); toast(all ? 'Kupondan çıkarıldı' : `${legs.length} seçim kupona eklendi`); return;
  }
  const br = e.target.closest('[data-brans]'); if (br) { bransFiltre = br.dataset.brans; if (ligFiltre !== 'hepsi' && !bransUygun({ sp: LIG[ligFiltre]?.sp }, bransFiltre)) ligFiltre = 'hepsi'; macLimit = 30; load('fikstur').then(d => macYenile(d, true)); return; }
  if (e.target.closest('[data-gece]')) { geceFiltre = !geceFiltre; macLimit = 30; load('fikstur').then(d => macYenile(d, true)); return; }
  if (e.target.closest('[data-aratemizle]')) { araQ = ''; const i = $('#macAra'); if (i) { i.value = ''; i.focus(); } $('.ara-sil')?.setAttribute('hidden', ''); macLimit = 30; load('fikstur').then(d => macYenile(d)); return; }
  const ck = e.target.closest('[data-ckat]'); if (ck) { canliKat = ck.dataset.ckat; canliTum = false; canliCiz?.(); return; }
  if (e.target.closest('#canliTum')) { canliTum = true; canliCiz?.(); return; }
  if (e.target.closest('#dahaFazla')) { macLimit += 30; load('fikstur').then(d => macYenile(d)); return; }
  const th = e.target.closest('[data-sirala]'); if (th) { oySirala = th.dataset.sirala; const id = location.hash.split('/')[2]; load('takim/' + id).then(t => { $('#oyTablo').innerHTML = oyuncuTablo(t); }); return; }
  const row = e.target.closest('tr[data-git]'); if (row && !e.target.closest('a')) { location.hash = row.dataset.git; return; }
  const sil = e.target.closest('[data-sil]'); if (sil) { slip.splice(+sil.dataset.sil, 1); saveSlip(); renderSlip(); syncSel(); return; }
  const am = e.target.closest('[data-anmac]'); if (am) { anMac = am.dataset.anmac; anGrup = null; load('fikstur').then(d => { reg.clear(); $('#anArama').hidden = true; $('#anMarket').innerHTML = anMarketHtml(d); $('#anMarket').scrollIntoView({ block: 'nearest' }); }); return; }
  if (e.target.closest('[data-andegis]')) { anMac = null; anQ = ''; $('#anMarket').innerHTML = ''; $('#anArama').hidden = false; $('#anAra').value = ''; $('#anSonuc').innerHTML = ''; $('#anAra').focus(); return; }
  if (e.target.closest('#kuponAnaliz, #kuponAnalizBos')) { e.preventDefault(); const acik = !$('#kupon').hidden; closeSlip(true); if (acik && history.state?.kupon) { history.replaceState(null, '', '#/analiz'); route(); } else location.hash = '#/analiz'; return; }
  if (e.target.closest('#kuponAc, #kuponAc2')) { openSlip(); return; }
  if (e.target.closest('#kuponKapat, #perde')) { closeSlip(); return; }
  if (e.target.closest('#kuponTemizle')) { slip = []; saveSlip(); renderSlip(); syncSel(); return; }
  if (e.target.closest('#kuponKopya')) {
    load('fikstur').then(d => {
      const c = slipCalc(d.fixtures);
      const txt = 'Bahis Başkanı kuponu\n' + slip.map(l => `• ${l.match}: ${l.label} (${pct(l.p)})`).join('\n') + `\nToplam olasılık ${pct(c.p)} · adil oran ${oran(c.p)}`;
      (navigator.clipboard?.writeText(txt) || Promise.reject()).then(() => toast('Kupon kopyalandı'), () => toast('Kopyalanamadı'));
    });
  }
});

let araT;
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'macAra') { araQ = t.value; macLimit = 30; $('.ara-sil')?.toggleAttribute('hidden', !araQ); clearTimeout(araT); araT = setTimeout(() => load('fikstur').then(d => macYenile(d)), 120); return; }
  if (t.id === 'anAra') { anQ = t.value; load('fikstur').then(d => { $('#anSonuc').innerHTML = anSonucHtml(d, anQ); }); }
  else if (t.id === 'anOran') { try { localStorage.setItem('bb-oran', t.value); } catch { /* özel sekme */ } anHukumCiz(); }
  else if (t.id === 'anCizgi') load('fikstur').then(d => { const f = d.fixtures.find(x => x.id === anMac); if (f) $('#anCizgiSonuc').innerHTML = anCizgiHtml(f, t.dataset.tur, t.value.trim() ? sayiOku(t.value) ?? NaN : null); });
});
document.addEventListener('change', e => { if (e.target.id === 'anGrupSec') { anGrup = e.target.value; load('fikstur').then(d => { const f = d.fixtures.find(x => x.id === anMac); if (f) $('#anSecim').innerHTML = anSecimHtml(f, anGrup); }); } else if (e.target.id === 'ligSec') { ligFiltre = e.target.value; macLimit = 30; load('fikstur').then(d => macYenile(d)); } else if (e.target.id === 'grupSec') location.hash = e.target.value; });

// lig adları ve türleri meta'dan gelir; ilk çizimden önce yüklenir
load('meta').then(m => {
  for (const l of m.leagues) { LG[l.id] = l.name; KISA[l.id] ??= l.short; LIG[l.id] = l; }
  CANLI_LG = m.leagues.filter(l => !l.lite && !l.sp).map(l => l.id);
  $('#guncelleme').textContent = 'Son güncelleme: ' + fKisa.format(new Date(m.updatedAt));
  // kendi alan adındaki kopya GitHub'daki paketten beslenir; veri bayatladıysa eşitlemeyi dürt
  if (location.protocol === 'https:' && !/(^|\.)github\.io$/.test(location.hostname) && Date.now() - +new Date(m.updatedAt) > 5 * 3600e3) fetch('guncelle.php').catch(() => {});
}).catch(() => {}).finally(() => { renderSlip(); route(); });
