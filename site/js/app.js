// Bahis Başkanı — arayüz
import { parseEvent, oneriler } from './canli.js';
import { buildStates, allProbs, jointProb, scoreTable, GROUPS, labelOf, countOver, poisAtLeast, COR_LINES, CARD_LINES } from './model.js';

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
const load = name => (cache[name] ??= fetch(`data/${name}.json`).then(r => { if (!r.ok) throw new Error(name); return r.json(); }));
const stCache = new Map();
const statesOf = f => { if (!stCache.has(f.id)) stCache.set(f.id, buildStates(f.m)); return stCache.get(f.id); };
const prCache = new Map();
const probsOf = f => { if (!prCache.has(f.id)) prCache.set(f.id, allProbs(statesOf(f))); return prCache.get(f.id); };

const arma = (t, cls = '') => t.logo
  ? `<img class="arma ${cls}" src="${esc(t.logo)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">`
  : `<span class="arma arma-yok ${cls}">${esc((t.n || '?').slice(0, 2).toUpperCase())}</span>`;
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
function selAttr(pl) { const id = 'r' + (++regN); reg.set(id, pl); return `data-sel="${id}" aria-pressed="${inSlip(pl.key)}"`; }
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
function slipCalc(fx) {
  const byF = new Map(); for (const l of slip) { if (!byF.has(l.fid)) byF.set(l.fid, []); byF.get(l.fid).push(l); }
  let p = 1, joint = false, stale = false, conflict = false, karisik = false;
  for (const [fid, legs] of byF) {
    const f = fx.find(x => x.id === fid);
    if (!f) { stale = true; for (const l of legs) p *= l.p; continue; }
    if (legs.length === 1) { p *= legs[0].p; continue; }
    if (basket(f)) { const b = basketJoint(legs); joint = true; if (b.karisik) karisik = true; if (b.p < 1e-6) conflict = true; p *= b.p; continue; }
    const j = jointProb(statesOf(f), legs.map(l => l.leg)); joint = true;
    if (j < 1e-6) conflict = true; p *= j;
  }
  return { p, joint, stale, conflict, karisik, matches: byF.size };
}
async function renderSlip() {
  const n = slip.length;
  for (const id of ['kuponSayi', 'kuponSayi2']) { const el = $('#' + id); el.textContent = n; el.dataset.n = n; }
  const g = $('#kuponGovde');
  if (!n) { g.innerHTML = `<div class="kupon-bos">Kuponun boş.<br>Maç sayfalarında bir seçime dokun, buraya eklensin; toplam olasılık ve adil oran kendiliğinden hesaplanır.</div>`; return; }
  const { fixtures } = await load('fikstur');
  const c = slipCalc(fixtures);
  g.innerHTML = slip.map((l, i) => `<div class="kl"><span class="m">${esc(l.match)} · ${fKisa.format(new Date(l.date))}</span><span class="s">${esc(l.label)}</span><span class="y ${pcls(l.p)}">${pct(l.p)}</span><button type="button" data-sil="${i}" aria-label="Seçimi kaldır">×</button></div>`).join('') +
    `<div class="ozet"><div><span>Toplam olasılık</span><b class="${pcls(c.p)}">${c.p < 0.01 && c.p > 0 ? '%' + tr(c.p * 100, 1) : pct(c.p)}</b></div><div><span>Adil oran (${n} seçim, ${c.matches} maç)</span><b class="altin">${oran(c.p)}</b></div></div>` +
    (c.conflict ? `<p class="kupon-not uyari">Aynı maçtaki bazı seçimler birlikte gerçekleşemiyor; birini kaldır.</p>` : '') +
    (c.joint ? `<p class="kupon-not">Aynı maçtaki seçimler birbirine bağlı olduğu için çarpılmadı, birlikte gerçekleşme olasılığı hesaplandı.</p>` : '') +
    (c.karisik ? `<p class="kupon-not">Basketbolda aynı maçtan farklı türde seçimler (örneğin kazanan ile toplam sayı) birbirinden bağımsız sayıldı; gerçekte az da olsa bağlıdırlar.</p>` : '') +
    (c.stale ? `<p class="kupon-not">Bazı maçlar listeden çıktı (başlamış ya da bitmiş olabilir); eski olasılıkla sayıldı.</p>` : '') +
    `<p class="kupon-not">Adil oran, modele göre marjsız orandır. Bir bahis sitesindeki toplam oran bunun altındaysa beklenen değer eksidir.</p>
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
const multiBtn = (legs, yazi = 'Kuponuma ekle', cls = 'tam') => { const id = 'm' + (++regN); regMulti.set(id, legs); const all = legs.every(l => inSlip(l.key)); return `<button type="button" class="${cls}${all ? ' dolu' : ''}" data-kupon="${id}" data-yazi="${esc(yazi)}">${all ? 'Kuponda ✓' : esc(yazi)}</button>`; };
let toastT; function toast(m) { const el = $('#bildirim'); el.textContent = m; el.classList.add('acik'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('acik'), 1700); }

function openSlip() { $('#kupon').hidden = false; $('#perde').hidden = false; document.body.style.overflow = 'hidden'; history.pushState({ kupon: 1 }, ''); $('#kuponKapat').focus(); }
function closeSlip(fromPop) { if ($('#kupon').hidden) return; $('#kupon').hidden = true; $('#perde').hidden = true; document.body.style.overflow = ''; if (!fromPop && history.state?.kupon) history.back(); }
addEventListener('popstate', () => closeSlip(true));
addEventListener('keydown', e => { if (e.key === 'Escape') closeSlip(); });

// ---- sayfalar ---------------------------------------------------------------------
let ligFiltre = 'hepsi', katFiltre = 'hepsi', macLimit = 30;
const fSaatNo = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' });
const geceMi = f => +fSaatNo.format(new Date(f.date)) < 8;
const katUygun = (f, k) => k === 'hepsi' || (k === 'gece' ? geceMi(f) : k === 'basket' ? basket(f) : !basket(f));
const KATLAR = [['hepsi', 'Tümü'], ['gece', 'Gece maçları'], ['futbol', 'Futbol'], ['basket', 'Basketbol']];
function macKart(f) {
  const xs = f.top.slice(0, 3), b = basket(f), bas = basladi(f), canliVar = !b && !f.lite;
  const bek = b ? [tr(f.b.eh, 1), tr(f.b.ea, 1), 'Beklenen sayı'] : [tr(f.m.lh), tr(f.m.la), 'Beklenen gol'];
  const cubuk = b
    ? `<div class="cubuk" role="img" aria-label="Kazanma olasılıkları: ${esc(f.home.n)} ${pct(f.pr.ms1)}, ${esc(f.away.n)} ${pct(f.pr.ms2)}"><span class="c1" style="flex:${f.pr.ms1}">${pct(f.pr.ms1)}</span><span class="c2" style="flex:${f.pr.ms2}">${pct(f.pr.ms2)}</span></div>
      <div class="cubuk-ack"><span>${f.neutral ? '1. takım' : 'Ev sahibi'}</span><span>${f.neutral ? '2. takım' : 'Deplasman'}</span></div>`
    : `<div class="cubuk" role="img" aria-label="Maç sonucu olasılıkları: ev ${pct(f.pr.ms1)}, beraberlik ${pct(f.pr.msx)}, deplasman ${pct(f.pr.ms2)}">
        <span class="c1" style="flex:${f.pr.ms1}">${pct(f.pr.ms1)}</span><span class="cx" style="flex:${f.pr.msx}">${pct(f.pr.msx)}</span><span class="c2" style="flex:${f.pr.ms2}">${pct(f.pr.ms2)}</span>
      </div>
      <div class="cubuk-ack"><span>MS 1</span><span>X</span><span>MS 2</span></div>`;
  const alt = b ? (f.rec?.h && f.rec?.a ? `${esc(f.home.s || '')} ${f.rec.h} · ${esc(f.away.s || '')} ${f.rec.a}` : '') : f.rank.h && f.rank.a ? `${f.rank.h}. – ${f.rank.a}. sıra` : '';
  return `<article class="kart mk">
    <a href="#/mac/${f.id}" aria-label="${esc(f.home.n)} – ${esc(f.away.n)} analizi">
      <div class="mk-ust"><span class="etiket lig">${esc(lgAd(f.lg))}</span>${f.kupon === false ? '<span class="etiket">model zayıf</span>' : f.sur?.lvl === 'yüksek' ? '<span class="etiket kirmizi">Sürpriz alarmı</span>' : ''}<span class="saat${bas ? ' canli' : ''}">${bas ? 'Başladı' : fSaat.format(new Date(f.date))}</span></div>
      <div class="takimlar">
        <div class="tk">${arma(f.home)}<span class="ad">${esc(f.home.n)}</span>${formHtml(f.form.h)}<span class="xg" title="${bek[2]}">${bek[0]}</span></div>
        <div class="tk">${arma(f.away)}<span class="ad">${esc(f.away.n)}</span>${formHtml(f.form.a)}<span class="xg" title="${bek[2]}">${bek[1]}</span></div>
      </div>
      ${cubuk}
    </a>
    <div class="secimler">${bas ? (canliVar ? `<a class="sc" href="#/canli/${f.id}">Canlı ekran ve maç içi öneriler ›</a>` : `<span class="sc pasif">Maç başladı; bu ligde canlı ekran yok</span>`) : xs.map(x => { const pl = pickPayload(f, x); return `<button type="button" class="sc${inSlip(pl.key) ? ' secili' : ''}" ${selAttr(pl)}>${esc(x.label)} <b class="${pcls(x.p)}">${pct(x.p)}</b></button>`; }).join('')}</div>
    <div class="mk-alt"><span>${alt}</span><a href="#/mac/${f.id}">Tüm marketler ›</a></div>
  </article>`;
}
const suzulen = fixtures => fixtures.filter(f => katUygun(f, katFiltre) && (ligFiltre === 'hepsi' || f.lg === ligFiltre));
function fixtureList(fixtures) {
  const fs = suzulen(fixtures);
  if (!fs.length) return `<p class="soluk">Bu seçimde önümüzdeki günlerde maç görünmüyor.</p>`;
  const days = new Map();
  for (const f of fs.slice(0, macLimit)) { const k = fGun.format(new Date(f.date)); if (!days.has(k)) days.set(k, []); days.get(k).push(f); }
  return [...days].map(([d, list]) => `<h3 class="gun-bas">${esc(d)}</h3><div class="maclar">${list.map(macKart).join('')}</div>`).join('') +
    (fs.length > macLimit ? `<button type="button" class="tam" id="dahaFazla" style="margin-top:18px">Daha fazla göster · ${fs.length - macLimit} maç daha</button>` : '');
}
function ligSecHtml(fixtures) {
  const say = new Map(); for (const f of fixtures) if (katUygun(f, katFiltre)) say.set(f.lg, (say.get(f.lg) || 0) + 1);
  const ops = ids => ids.filter(id => say.has(id)).map(id => `<option value="${id}"${ligFiltre === id ? ' selected' : ''}>${esc(lgAd(id))} (${say.get(id)})</option>`).join('');
  const ids = Object.keys(LIG), fut = ops(ids.filter(id => !LIG[id].sp)), bas = ops(ids.filter(id => LIG[id].sp === 'b'));
  return `<option value="hepsi">Tüm ligler (${[...say.values()].reduce((a, b) => a + b, 0)})</option>${fut ? `<optgroup label="Futbol">${fut}</optgroup>` : ''}${bas ? `<optgroup label="Basketbol">${bas}</optgroup>` : ''}`;
}
const katCipHtml = fixtures => KATLAR.map(([id, n]) => `<button type="button" class="cip${katFiltre === id ? ' aktif' : ''}" data-kat="${id}">${n} <small>${fixtures.filter(f => katUygun(f, id)).length}</small></button>`).join('');
function macYenile(d, hepsi) { if (hepsi) { $('#katCip').innerHTML = katCipHtml(d.fixtures); $('#ligSec').innerHTML = ligSecHtml(d.fixtures); } $('#macListe').innerHTML = fixtureList(d.fixtures); }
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
    ${d.bankolar.length ? `<section class="bolum"><div class="bolum-bas"><h2>En güvenilir seçimler</h2><a class="soluk" href="#/kuponlar">Hazır kuponlar ›</a></div>
      <div class="serit">${d.bankolar.map(l => { const f = d.fixtures.find(x => x.id === l.fid); if (!f) return ''; const pl = pickPayload(f, l); return `<div class="kart banko"><a class="mac" href="#/mac/${f.id}">${esc(l.match)} ›</a><span class="secim">${esc(l.label)}</span><div class="satir"><span class="yuzde ${pcls(l.p)}">${pct(l.p)}</span><button type="button" class="ekle${inSlip(pl.key) ? ' secili' : ''}" ${selAttr(pl)}>Kupona ekle</button></div></div>`; }).join('')}</div></section>` : ''}
    ${(d.surprizler || []).length ? `<section class="bolum"><div class="bolum-bas"><h2>Sürpriz adayları</h2><a class="soluk" href="#/karne">Sürpriz karnesi ›</a></div>
      <div class="serit">${d.surprizler.map(l => { const f = d.fixtures.find(x => x.id === l.fid); if (!f) return ''; const dog = f.sur.dog === 'h' ? f.home : f.away; const pl = payload(f, `s:${l.k}`, `${dog.n} kazanır (${l.label})`, { t: 's', k: l.k }, l.p); return `<div class="kart banko sur"><a class="mac" href="#/mac/${f.id}">${esc(l.match)} ›</a><span class="secim">${esc(dog.n)} kazanır</span><span class="neden-kisa">${esc(l.why || 'Favori sanıldığı kadar önde değil.')}</span><div class="satir"><span class="yuzde y-dus">${pct(l.p)} <small>oran ${oran(l.p)}</small></span><button type="button" class="ekle${inSlip(pl.key) ? ' secili' : ''}" ${selAttr(pl)}>Kupona ekle</button></div></div>`; }).join('')}</div></section>` : ''}
    <section class="bolum"><div class="bolum-bas"><h2>Maçlar</h2><span class="soluk">Saatler Türkiye saatiyle</span></div>
      <div class="cipler" id="katCip">${katCipHtml(d.fixtures)}</div>
      <label class="lig-sec"><span>Lig</span><select id="ligSec" aria-label="Lig seç">${ligSecHtml(d.fixtures)}</select></label>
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
  const TABS = [['ozet', 'Özet'], ['cizgi', 'Handikap · Toplam'], ['takim', 'Takım sayıları'], ['yari', 'İlk yarı']];
  if (!TABS.some(([k]) => k === tab)) tab = 'ozet';
  const g = id => f.mk.find(x => x.id === id), grup = (id, cls) => g(id) ? bGrup(f, g(id), cls) : '';
  const od = f.odds, fav = f.b.m >= 0 ? f.home : f.away;
  let body = '';
  if (tab === 'ozet') {
    body = `<div class="mac-duzen">
      ${zayifNot(f)}
      <section class="kart grup genis hukum"><h3>Başkanın hükmü</h3><p class="hukum-yazi">${esc(f.hukum)}</p></section>
      <section class="kart grup genis"><h3>Başkanın seçimleri <small>Yüzde: modelin olasılığı · sağdaki: adil oran</small></h3><div class="izgara">${f.top.map(x => secBtn(pickPayload(f, x), x.tag)).join('')}</div></section>
      ${grup('bms')}${grup('bpiyasa')}
      <section class="kart grup"><h3>Model beklentisi</h3><div class="beklenti">
        <span class="l">${tr(f.b.eh, 1)}</span><span class="o">Sayı</span><span class="r">${tr(f.b.ea, 1)}</span>
        </div><p class="soluk" style="font-size:13px;margin:10px 0 0">Beklenen fark: ${esc(fav.n)} ${tr(Math.abs(f.b.m), 1)} sayı · beklenen toplam: ${tr(f.b.t, 1)}.${od?.sp != null || od?.ou != null ? ` Piyasa çizgisi: ${od.sp != null ? `${esc(f.home.n)} ${isaretli(od.sp)}` : ''}${od.sp != null && od.ou != null ? ' · ' : ''}${od.ou != null ? `toplam ${tr(od.ou, 1)}` : ''}.` : ''}</p></section>
      <section class="kart grup"><h3>Analiz</h3><ul class="notlar">${f.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul></section>
      ${f.h2h?.length ? `<section class="kart grup genis"><h3>Aralarındaki maçlar <small>Son ${f.h2h.length} maç</small></h3><div class="h2h">${f.h2h.map(m => `<div class="h2-satir"><span class="soluk">${fTarih.format(new Date(m.d))}</span><span class="${m.hn === f.home.n ? 'biz' : ''}">${esc(m.hn)}</span><b>${m.hs}-${m.as}</b><span class="${m.hn === f.home.n ? '' : 'biz'}">${esc(m.an)}</span></div>`).join('')}</div></section>` : ''}
    </div>
    <p class="soluk" style="font-size:13px">Basketbol modeli yalnızca skorlara bakar: sakatlık, dinlendirilen oyuncu ve kadro değişikliğini bilmez. Piyasa çizgisi olan maçlarda beklenti o çizgiyle harmanlanır. Oyuncu marketi ve canlı öneri yoktur.</p>`;
  } else if (tab === 'cizgi') body = `<div class="mac-duzen">${grup('bhnd', 'genis')}${grup('btot', 'genis')}</div><p class="soluk" style="font-size:13px">Handikapta eksi işaret, takımın o farktan fazla kazanması gerektiğini gösterir. Uzatmalar dahildir.</p>`;
  else if (tab === 'takim') body = `<div class="mac-duzen">${grup('btth')}${grup('btta')}</div>`;
  else body = g('biy') || g('biyt') ? `<div class="mac-duzen">${grup('biy')}${grup('biyt')}</div>` : `<p class="soluk">Bu ligde çeyrek skorları olmadığı için ilk yarı tahmini yok.</p>`;
  return `<a class="geri" href="#/">‹ Maçlar</a>
    <section class="kart mac-bas">
      <div class="ust2"><span class="etiket">${esc(lgAd(f.lg))}</span><span>${fGun.format(new Date(f.date))} · ${fSaat.format(new Date(f.date))}</span>${f.venue ? `<span>${esc(f.venue)}</span>` : ''}${f.neutral ? '<span>Tarafsız saha</span>' : ''}</div>
      <div class="karsi">
        <a class="t" href="#/takim/${f.home.id}">${arma(f.home, 'b')}<span class="ad">${esc(f.home.n)}</span><span class="alt2">${f.rec?.h ? esc(f.rec.h) : ''} ${formHtml(f.form.h)}</span></a>
        <div class="orta"><span class="bek">${tr(f.b.eh, 0)} – ${tr(f.b.ea, 0)}</span><small>beklenen sayı</small></div>
        <a class="t" href="#/takim/${f.away.id}">${arma(f.away, 'b')}<span class="ad">${esc(f.away.n)}</span><span class="alt2">${formHtml(f.form.a)} ${f.rec?.a ? esc(f.rec.a) : ''}</span></a>
      </div>
      <div class="cubuk" style="margin-bottom:6px"><span class="c1" style="flex:${f.pr.ms1}">${pct(f.pr.ms1)}</span><span class="c2" style="flex:${f.pr.ms2}">${pct(f.pr.ms2)}</span></div>
      <div class="cubuk-ack" style="margin:0"><span>${esc(f.home.n)} kazanır</span><span>${esc(f.away.n)} kazanır</span></div>
    </section>
    ${basladi(f) ? '<p class="kart grup" style="margin-top:12px">Bu maç başladı. Aşağıdaki olasılıklar maç öncesine aittir.</p>' : ''}
    <div class="sekmeler" role="tablist">${TABS.map(([k, n]) => `<a class="sekme${tab === k ? ' aktif' : ''}" role="tab" aria-selected="${tab === k}" href="#/mac/${f.id}/${k}" data-yerinde="1">${n}</a>`).join('')}</div>
    ${body}`;
}
async function pageMatch(id, tab = 'ozet') {
  const d = await load('fikstur'); const f = d.fixtures.find(x => x.id === id);
  if (!f) return `<a class="geri" href="#/">‹ Maçlar</a><p class="soluk">Bu maç artık listede değil (başlamış ya da bitmiş olabilir).</p>`;
  if (basket(f)) return pageMatchB(f, tab);
  const pr = probsOf(f), st = statesOf(f), lite = !!f.lite;
  const TABS = [['ozet', 'Özet'], ['mac', 'Maç sonucu'], ['gol', 'Gol'], ['yari', 'Yarılar'], ['kk', 'Korner · Kart'], ['oyuncu', 'Oyuncular']].filter(([k]) => !lite || (k !== 'kk' && k !== 'oyuncu'));
  if (!TABS.some(([k]) => k === tab)) tab = 'ozet';
  let body = '';
  if (tab === 'ozet') {
    const od = f.odds;
    body = `<div class="mac-duzen">
      ${basladi(f) ? (lite ? '<p class="kart grup genis">Bu maç başladı. Aşağıdaki olasılıklar maç öncesine aittir.</p>' : `<a class="kart grup genis canli-bant" href="#/canli/${f.id}">Bu maç başladı. <b>Canlı ekran ve maç içi öneriler ›</b></a>`) : ''}
      ${zayifNot(f)}
      ${f.sur ? hukumHtml(f) : ''}
      <section class="kart grup genis"><h3>Başkanın seçimleri <small>Yüzde: modelin olasılığı · sağdaki: adil oran</small></h3><div class="izgara">${f.top.map(x => secBtn(pickPayload(f, x), x.tag)).join('')}</div></section>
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
    <section class="kart mac-bas">
      <div class="ust2"><span class="etiket">${esc(lgAd(f.lg))}</span><span>${fGun.format(new Date(f.date))} · ${fSaat.format(new Date(f.date))}</span>${f.venue ? `<span>${esc(f.venue)}</span>` : ''}</div>
      <div class="karsi">
        <a class="t" href="#/takim/${f.home.id}">${arma(f.home, 'b')}<span class="ad">${esc(f.home.n)}</span><span class="alt2">${f.rank.h ? f.rank.h + '. sıra' : ''} ${formHtml(f.form.h)}</span></a>
        <div class="orta"><span class="bek">${tr(f.m.lh, 1)} – ${tr(f.m.la, 1)}</span><small>beklenen gol</small></div>
        <a class="t" href="#/takim/${f.away.id}">${arma(f.away, 'b')}<span class="ad">${esc(f.away.n)}</span><span class="alt2">${formHtml(f.form.a)} ${f.rank.a ? f.rank.a + '. sıra' : ''}</span></a>
      </div>
      <div class="cubuk" style="margin-bottom:6px"><span class="c1" style="flex:${pr.ms1}">${pct(pr.ms1)}</span><span class="cx" style="flex:${pr.msx}">${pct(pr.msx)}</span><span class="c2" style="flex:${pr.ms2}">${pct(pr.ms2)}</span></div>
      <div class="cubuk-ack" style="margin:0"><span>MS 1</span><span>Beraberlik</span><span>MS 2</span></div>
    </section>
    <div class="sekmeler" role="tablist">${TABS.map(([k, n]) => `<a class="sekme${tab === k ? ' aktif' : ''}" role="tab" aria-selected="${tab === k}" href="#/mac/${f.id}/${k}" data-yerinde="1">${n}</a>`).join('')}</div>
    ${body}`;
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
let canliVeri = null, canliT = null, canliAt = 0;
const ESPN = ['site.web.api.espn.com', 'site.api.espn.com']; let espnI = 0;
async function canliCek() {
  const gunler = [...new Set([gunStr('America/New_York'), gunStr(TZ)])];
  const is = CANLI_LG.flatMap(id => gunler.map(g => [id, g]));
  // bazı reklam engelleyiciler site.api adresini keser; aynı veriyi veren ikinci adres yedek olarak denenir
  const al = async (id, g) => { let son; for (const i of [espnI, 1 - espnI]) { try { const r = await fetch(`https://${ESPN[i]}/apis/site/v2/sports/soccer/${id}/scoreboard?dates=${g}`); if (r.ok) { espnI = i; return await r.json(); } son = r.status; } catch (e) { son = e; } } throw son; };
  const rs = await Promise.allSettled(is.map(([id, g]) => al(id, g)));
  const out = [], seen = new Set(); let ok = 0;
  rs.forEach((r, i) => { if (r.status !== 'fulfilled') return; ok++; for (const e of r.value.events || []) { if (seen.has(e.id)) continue; seen.add(e.id); try { out.push({ lg: is[i][0], ...parseEvent(e) }); } catch { /* bozuk kayıt */ } } });
  if (!ok) throw new Error('canlı veri');
  canliVeri = out.sort((a, b) => a.date.localeCompare(b.date)); canliAt = Date.now();
  return canliVeri;
}
function onceki(d, s) {
  const f = d.fixtures.find(x => x.id === s.id) || (d.canli || []).find(x => x.id === s.id);
  if (!f) return { pre: GENEL, genel: true, names: { h: s.h.n, a: s.a.n } };
  return { f, pre: { lh: f.m.lh, la: f.m.la, s: f.m.s, sot: f.cnt?.sot, cor: f.cnt?.cor, card: f.cnt?.card }, names: { h: f.home.n, a: f.away.n } };
}
const GUVEN = { 'yüksek': ['Yüksek güven', 'yesil'], orta: ['Orta güven', 'altin'], 'düşük': ['Düşük güven · yüksek oran', 'kirmizi'] };
function canliKart(d, s) {
  const o = onceki(d, s), r = oneriler(o.pre, s, o.names), en = r.tiers['yüksek'][0] || r.tiers.orta[0], risk = r.tiers['düşük'][0];
  return `<a class="kart ck" href="#/canli/${s.id}">
    <div class="mk-ust"><span class="etiket">${esc(lgAd(s.lg))}</span><span class="dk canli">${esc(s.clock)}</span></div>
    <div class="ck-skor"><span class="ad">${esc(o.names.h)}</span><b>${s.h.score} – ${s.a.score}</b><span class="ad sag">${esc(o.names.a)}</span></div>
    <div class="cubuk"><span class="c1" style="flex:${r.pr.p1}">${pct(r.pr.p1)}</span><span class="cx" style="flex:${r.pr.px}">${pct(r.pr.px)}</span><span class="c2" style="flex:${r.pr.p2}">${pct(r.pr.p2)}</span></div>
    <div class="ck-on">${en ? `<span><i class="etiket ${GUVEN[en.tier][1]}">${en.tier}</i> ${esc(en.label)} <b>${pct(en.p)}</b></span>` : ''}${risk ? `<span><i class="etiket kirmizi">riskli</i> ${esc(risk.label)} <b>${oran(risk.p)}</b></span>` : ''}</div>
  </a>`;
}
function canliListe(d, list) {
  const inn = list.filter(s => s.state === 'in'), pre = list.filter(s => s.state === 'pre'), post = list.filter(s => s.state === 'post');
  const satir = s => { const o = onceki(d, s); return `<a class="cs" href="${s.state === 'pre' && o.f ? '#/mac/' + s.id : '#/canli/' + s.id}"><span class="soluk">${s.state === 'pre' ? fSaat.format(new Date(s.date)) : 'Bitti'}</span><span>${esc(o.names.h)}</span><b>${s.state === 'pre' ? '–' : s.h.score + ' – ' + s.a.score}</b><span>${esc(o.names.a)}</span><span class="etiket">${KISA[s.lg] || ''}</span></a>`; };
  return `${inn.length ? `<div class="maclar">${inn.map(s => canliKart(d, s)).join('')}</div>` : `<div class="kart grup"><p style="margin:0">Şu an oynanan maç yok.${pre.length ? ` Sıradaki maç ${fSaat.format(new Date(pre[0].date))}'te.` : ''}</p></div>`}
    ${pre.length ? `<h3 class="gun-bas">Bugün başlayacak</h3><div class="kart grup cs-liste">${pre.map(satir).join('')}</div>` : ''}
    ${post.length ? `<h3 class="gun-bas">Bugün biten</h3><div class="kart grup cs-liste">${post.map(satir).join('')}</div>` : ''}
    <p class="soluk" style="font-size:12.5px">Son yenileme ${fSaat.format(new Date(canliAt))} · sayfa açıkken 45 saniyede bir yenilenir. Skor ve istatistikler yaklaşık bir dakika gecikmeli gelir.</p>`;
}
function canliMac(d, s) {
  const o = onceki(d, s), r = oneriler(o.pre, s, o.names), k = r.k;
  const st = (ad, a, b, yuzde) => a == null || b == null ? '' : `<div class="ist"><b>${yuzde ? Math.round(a) : a}</b><div class="iz2"><i style="flex:${a || 0.001}"></i><u style="flex:${b || 0.001}"></u></div><b>${yuzde ? Math.round(b) : b}</b><span>${ad}</span></div>`;
  const oneri = t => { const xs = r.tiers[t]; return `<section class="kart grup"><h3><span class="etiket ${GUVEN[t][1]}">${GUVEN[t][0]}</span></h3>${xs.length ? xs.map(x => `<div class="on"><span class="s">${esc(x.label)}</span><span class="y ${pcls(x.p)}">${pct(x.p)}</span><small>canlı oran ${oran(x.p)} üstündeyse oynanır</small></div>`).join('') : '<p class="soluk" style="margin:0">Bu düzeyde öneri yok.</p>'}</section>`; };
  const bitti = s.state === 'post', once = s.state === 'pre';
  return `<section class="kart mac-bas">
      <div class="ust2"><span class="etiket">${esc(lgAd(s.lg))}</span><span class="dk ${bitti || once ? '' : 'canli'}">${once ? fSaat.format(new Date(s.date)) : esc(s.clock)}</span></div>
      <div class="karsi"><div class="t">${arma({ logo: o.f?.home.logo || s.h.logo, n: o.names.h }, 'b')}<span class="ad">${esc(o.names.h)}</span></div>
        <div class="orta"><span class="bek">${s.h.score} – ${s.a.score}</span><small>${once ? 'başlamadı' : bitti ? 'maç sonu' : 'canlı'}</small></div>
        <div class="t">${arma({ logo: o.f?.away.logo || s.a.logo, n: o.names.a }, 'b')}<span class="ad">${esc(o.names.a)}</span></div></div>
      ${s.goals.length ? `<p class="goller">${s.goals.map(g => `${esc(g.min)} ${esc(g.pl)}${g.pen ? ' (p)' : ''}${g.og ? ' (k.k.)' : ''} · ${g.side === 'h' ? esc(o.names.h) : esc(o.names.a)}`).join('<br>')}</p>` : ''}
      ${bitti ? '' : `<div class="cubuk" style="margin-bottom:6px"><span class="c1" style="flex:${r.pr.p1}">${pct(r.pr.p1)}</span><span class="cx" style="flex:${r.pr.px}">${pct(r.pr.px)}</span><span class="c2" style="flex:${r.pr.p2}">${pct(r.pr.p2)}</span></div><div class="cubuk-ack" style="margin:0"><span>MS 1</span><span>Beraberlik</span><span>MS 2</span></div>`}
    </section>
    ${once ? '' : `<section class="kart grup"><h3>Maç istatistikleri</h3>${st('Şut', s.h.sh, s.a.sh)}${st('İsabetli şut', s.h.sot, s.a.sot)}${st('Korner', s.h.cor, s.a.cor)}${st('Sarı kart', s.h.yc, s.a.yc)}${st('Kırmızı kart', s.h.rc, s.a.rc)}${st('Topla oynama %', s.h.pos, s.a.pos, true)}${st('Faul', s.h.fc, s.a.fc)}</section>`}
    ${bitti ? '<p class="soluk">Maç bitti; canlı öneri yok.</p>' : `
    <section class="kart grup"><h3>Kalan süre için beklenti</h3><div class="beklenti"><span class="l">${tr(k.lh)}</span><span class="o">Gol</span><span class="r">${tr(k.la)}</span></div>
      ${k.why.length ? `<ul class="notlar" style="margin-top:10px">${k.why.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      ${o.genel ? '<p class="soluk" style="font-size:13px;margin:10px 0 0">Bu maç için maç öncesi tahminimiz yok; lig ortalamalarıyla hesaplandı, güveni daha düşük say.</p>' : `<p class="soluk" style="font-size:13px;margin:10px 0 0">Maç öncesi beklenti: ${tr(o.pre.lh)} – ${tr(o.pre.la)} gol.</p>`}</section>
    ${oneri('yüksek')}${oneri('orta')}${oneri('düşük')}
    <p class="soluk" style="font-size:12.5px">Son yenileme ${fSaat.format(new Date(canliAt))} · 45 saniyede bir yenilenir. Öneriler skor, dakika, kırmızı kart ve isabetli şut dengesine göre hesaplanır; oyuncu değişikliği ve sakatlığı bilmez. Canlı oranlar saniyeler içinde değişir: yanında yazan adil oranın altındaki oranı alma. 1,16'nın altında adil oranı olan seçimler önerilmez.</p>`}`;
}
async function pageLive(id) {
  const d = await load('fikstur');
  let list; try { list = await canliCek(); } catch { return `<h1>Canlı</h1><p class="soluk">Canlı veri şu an alınamıyor. Biraz sonra yeniden dene.</p>`; }
  const ciz = () => { if (!id) return canliListe(d, canliVeri); const s = canliVeri.find(x => x.id === id); return s ? canliMac(d, s) : '<p class="soluk">Bu maç bugünün listesinde yok.</p>'; };
  canliT = setInterval(async () => { if (document.hidden) return; try { await canliCek(); const el = $('#canliKap'); if (el) el.innerHTML = ciz(); } catch { /* bir sonraki turda yeniden dener */ } }, 45000);
  return `${id ? '<a class="geri" href="#/canli">‹ Canlı maçlar</a>' : '<h1>Canlı</h1><p class="soluk" style="margin:6px 0 14px">Maç oynanırken skora ve istatistiklere göre güncellenen öneriler.</p>'}<div id="canliKap">${ciz()}</div>`;
}

async function pageCoupons() {
  const d = await load('fikstur');
  const legPl = l => pickPayload(d.fixtures.find(x => x.id === l.fid), l);
  return `<h1>Hazır kuponlar</h1><p class="soluk" style="margin:6px 0 0">Model seçimlerinden otomatik derlenir. Tek tek adil oranı 1,35'in altında kalan seçim kupona girmez. Düşük güvenli kuponlar yüksek oran içindir; tutma ihtimali yanında yazar. Farklı maçlar birbirinden bağımsız kabul edilir.</p>
    <section class="bolum"><div class="kuponlar">${d.coupons.map(c => `<article class="kart kp"><div class="kp-bas"><div><h3>${esc(c.name)} ${c.guven ? `<span class="etiket ${c.guven === 'yüksek' ? 'yesil' : c.guven === 'orta' ? 'altin' : 'kirmizi'}">${c.guven} güven</span>` : ''}</h3><p>${esc(c.desc)}</p></div><div class="kp-oran"><b>${oran(c.p)}</b><small>adil oran · ${pct(c.p)}</small></div></div>
      <div class="bacaklar">${c.legs.map(l => `<div class="bc"><span class="m">${esc(lgAd(l.lg))} · ${esc(l.match)} · ${fKisa.format(new Date(l.date))}</span><span class="s">${esc(l.label)}</span><span class="y ${pcls(l.p)}">${pct(l.p)}</span></div>`).join('')}</div>
      ${multiBtn(c.legs.map(legPl))}</article>`).join('')}</div></section>
    ${d.macIci.length ? `<section class="bolum"><div class="bolum-bas"><h2>Aynı maç kombineleri</h2><span class="soluk">Ortak olasılık</span></div><div class="kuponlar">${d.macIci.map(c => { const f = d.fixtures.find(x => x.id === c.fid); return `<article class="kart kp"><div class="kp-bas"><div><h3>${esc(c.match)}</h3><p>${esc(lgAd(c.lg))} · ${fKisa.format(new Date(c.date))}</p></div><div class="kp-oran"><b>${oran(c.p)}</b><small>adil oran · ${pct(c.p)}</small></div></div>
      <div class="bacaklar">${c.legs.map(l => `<div class="bc"><span class="s">${esc(l.label)}</span></div>`).join('')}</div>${multiBtn(c.legs.map(l => pickPayload(f, { ...l, p: l.t === 's' ? probsOf(f)[l.k] : undefined })))}</article>`; }).join('')}</div></section>` : ''}`;
}

async function pageLeagues() {
  const meta = await load('meta');
  const kart = l => `<a class="kart lig-kart" href="#/lig/${l.id}"><span class="ulke">${esc(l.country || '')}</span><b>${esc(l.name)}</b><span class="soluk">${l.teams?.length || 0} takım · ${l.fixtures ? l.fixtures + ' maç tahmini' : 'yakında maç yok'}${l.ok === false ? ' · model zayıf' : ''}</span></a>`;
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
  const takim = t => `<td class="sabit"><a class="tk" href="#/takim/${t.id}">${arma({ logo: t.logo, n: t.n }, 'k')}<span class="ad">${esc(t.n)}</span></a></td>`;
  if (lg.sp === 'b') {
    return `${geri}<section class="kart grup"><h3>${esc(lg.name)} <small>Maç başı takım sayısı ${tr(lg.avg.pts, 1)} · ev avantajı ${tr(lg.avg.H, 1)} sayı</small></h3>
    <div class="tablo-sar"><table><thead><tr><th>#</th><th class="sabit">Takım</th><th>O</th><th>G</th><th>M</th><th title="Maç başı attığı sayı">Attığı</th><th title="Maç başı yediği sayı">Yediği</th><th>Form</th><th title="Hücum gücü: lig ortalamasına göre maç başı sayı">Hücum</th><th title="Savunma gücü: artı değer iyi savunma">Savunma</th><th title="Net güç">Net</th></tr></thead>
    <tbody>${lg.table.map(t => `<tr data-git="#/takim/${t.id}"><td>${t.rank}</td>${takim(t)}<td>${t.p}</td><td>${t.w}</td><td>${t.l}</td><td>${tr(t.pf, 1)}</td><td>${tr(t.pa, 1)}</td><td>${formHtml(t.form)}</td><td>${isaretli(t.off)}</td><td>${isaretli(t.def)}</td><td><b>${isaretli(t.net)}</b></td></tr>`).join('')}</tbody></table></div></section>
    <p class="soluk" style="font-size:13px">${lg.guc ? 'Bu ligde yüzlerce takım olduğu için yalnızca modelin net gücüne göre ilk 100 takım listelenir; sıra resmi sıralama değil, model sırasıdır. ' : 'Sıralama galibiyet yüzdesine göredir. '}Hücum ve savunma, rakiplerin gücüne göre düzeltilmiş maç başı sayı farkıdır (lig ortalaması 0). Takım adına dokununca son maçları açılır.</p>`;
  }
  const lite = !!lg.lite, gruplar = lg.grp ? [...new Set(lg.table.map(t => t.grp))].sort((a, b) => a - b) : null;
  const g = gruplar ? (gruplar.includes(+grp) ? +grp : gruplar[0]) : null, rows = g == null ? lg.table : lg.table.filter(t => t.grp === g);
  return `${geri}
    ${gruplar ? `<label class="lig-sec"><span>Grup</span><select id="grupSec" aria-label="Grup seç">${gruplar.map(x => `<option value="#/lig/${id}/${x}"${x === g ? ' selected' : ''}>Grup ${x}</option>`).join('')}</select></label>` : ''}
    <section class="kart grup"><h3>${esc(lg.name)}${g != null ? ` · Grup ${g}` : ''} <small>Maç başı gol: ev ${tr(lg.avg.h)} · deplasman ${tr(lg.avg.a)}${lite ? '' : ` · korner ${tr(lg.avg.cor, 1)} · kart ${tr(lg.avg.cards, 1)}`}</small></h3>
    <div class="tablo-sar"><table><thead><tr><th>#</th><th class="sabit">Takım</th><th>O</th><th>G</th><th>B</th><th>M</th><th>A:Y</th><th>P</th><th>Form</th><th title="Son 20 maç, maç başı">Gol</th><th title="Son 20 maç, maç başı">Yediği</th><th>2,5 Ü</th><th>KG</th><th>İY 0,5 Ü</th>${lite ? '' : '<th>Korner</th><th>Kart</th>'}<th title="Model hücum gücü (1 = ortalama)">Hücum</th><th title="Model savunma katsayısı (düşük = iyi)">Savunma</th></tr></thead>
    <tbody>${rows.map(t => `<tr data-git="#/takim/${t.id}"><td>${t.rank}</td>${takim(t)}<td>${t.p}</td><td>${t.w}</td><td>${t.d}</td><td>${t.l}</td><td>${t.gf}:${t.ga}</td><td><b>${t.pts}</b></td><td>${formHtml(t.form)}</td><td>${tr(t.gfA)}</td><td>${tr(t.gaA)}</td><td>${pct(t.o25)}</td><td>${pct(t.btts)}</td><td>${pct(t.h05)}</td>${lite ? '' : `<td>${tr(t.cor, 1)}</td><td>${tr(t.cards, 1)}</td>`}<td>${tr(t.att)}</td><td>${tr(t.def)}</td></tr>`).join('')}</tbody></table></div></section>
    ${lg.ok === false ? '<p class="kart grup uyari-kutu"><b>Bu ligde model zayıf.</b> Geçmiş maçlarda tabandan daha iyi sonuç vermedi; seçimleri hazır kuponlara alınmıyor.</p>' : ''}
    <p class="soluk" style="font-size:13px">${lg.euro ? 'Sıralama lig aşamasına göredir. Gol, 2,5 Ü, KG, korner ve kart sütunları takımın son 20 maçına (kendi ligi + Avrupa) göredir; hücum ve savunma katsayıları bütün Avrupa takımlarının ortak modelinden gelir.' : lite ? 'Puan durumu elimizdeki bu sezon maçlarından hesaplanır; ceza puanı ve averaj kuralları yansımayabilir. Bu ligde yalnızca skor ve devre skoru verisi var.' : 'Gol, 2,5 Ü, KG, korner ve kart sütunları takımın son 20 lig maçına göredir.'} Takım adına dokununca maç maç döküm${lite ? '' : ' ve oyuncu istatistikleri'} açılır.</p>`;
}

let oySirala = 'min';
function oyuncuTablo(t) {
  const per = (p, k) => p.min ? p[k] / p.min * 90 : 0;
  const cols = [['apps', 'Maç'], ['st', 'İlk 11'], ['min', 'Dk'], ['g', 'Gol'], ['a', 'Asist'], ['sh', 'Şut'], ['sot', 'İsb.'], ['yc', 'Sarı'], ['rc', 'Kır.'], ['fc', 'Faul'], ['g90', 'Gol/90'], ['sh90', 'Şut/90']];
  const val = (p, k) => k === 'g90' ? per(p, 'g') : k === 'sh90' ? per(p, 'sh') : p[k];
  const list = [...t.players].sort((a, b) => val(b, oySirala) - val(a, oySirala));
  return `<div class="tablo-sar"><table><thead><tr><th class="sabit">Oyuncu</th>${cols.map(([k, n]) => `<th data-sirala="${k}" class="${oySirala === k ? 'sirali' : ''}">${n}</th>`).join('')}<th>Son 5 (dk)</th></tr></thead><tbody>${list.map(p => `<tr><td class="sabit"><b>${esc(p.n)}</b><br><span class="soluk">${{ G: 'Kaleci', D: 'Defans', M: 'Orta saha', F: 'Forvet' }[p.pos]}${p.age ? ' · ' + p.age : ''}</span></td>${cols.map(([k]) => `<td>${k === 'g90' || k === 'sh90' ? tr(val(p, k)) : val(p, k)}</td>`).join('')}<td class="soluk">${p.l5.join(' · ')}</td></tr>`).join('')}</tbody></table></div>`;
}
function pageTeamB(t, d) {
  const a = t.agg, st = t.st;
  const kutu = (b, s) => `<div class="kutu"><b>${b}</b><span>${s}</span></div>`;
  return `<a class="geri" href="#/lig/${t.lg}">‹ ${esc(lgAd(t.lg))}</a>
    <section class="kart takim-bas">${arma(t, 'b')}<div class="bilgi"><h1>${esc(t.n)}</h1><p>${st ? `${st.rank ? st.rank + '. sıra · ' : ''}${st.w} galibiyet ${st.l} mağlubiyet<br>` : ''}Son ${a.n} maç ${formHtml(a.form)}</p></div></section>
    <section class="bolum"><div class="kutular">
      ${kutu(`${a.w}-${a.l}`, `Son ${a.n} maç: galibiyet-mağlubiyet`)}${kutu(tr(a.pf, 1), 'Maç başı attığı sayı')}${kutu(tr(a.pa, 1), 'Maç başı yediği sayı')}${kutu(tr(a.pf + a.pa, 1), 'Maçlarında toplam sayı')}
      ${t.aggH?.n ? kutu(`${t.aggH.w}-${t.aggH.l}`, `İç saha · ${tr(t.aggH.pf, 1)} – ${tr(t.aggH.pa, 1)}`) : ''}${t.aggA?.n ? kutu(`${t.aggA.w}-${t.aggA.l}`, `Deplasman · ${tr(t.aggA.pf, 1)} – ${tr(t.aggA.pa, 1)}`) : ''}
      ${t.off != null ? kutu(isaretli(t.off), 'Hücum gücü (lig ort. göre sayı)') + kutu(isaretli(t.def), 'Savunma gücü (artı = iyi)') : ''}
    </div></section>
    ${t.next?.length ? `<section class="bolum"><div class="bolum-bas"><h2>Sıradaki maçlar</h2></div><div class="cipler" style="margin-bottom:0">${t.next.map(n => { const has = d.fixtures.some(x => x.id === n.id); return `<a class="cip" ${has ? `href="#/mac/${n.id}"` : ''}>${fKisa.format(new Date(n.d))} · ${n.ha === 'E' ? 'Ev' : 'Dep'} · ${esc(n.on)}${has ? ' ›' : ''}</a>`; }).join('')}</div></section>` : ''}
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
  return `${geri ? `<a class="geri" href="#/lig/${geri}">‹ ${esc(lgAd(geri))}</a>` : ''}
    <section class="kart takim-bas">${arma(t, 'b')}<div class="bilgi"><h1>${esc(t.n)}</h1><p>${[t.st && eu?.lg !== t.lg ? sira(t.st, eu ? lgAd(t.lg) : '') : '', eu ? sira(eu, lgAd(eu.lg)) : ''].filter(Boolean).join('<br>')}${t.st || eu ? '<br>' : ''}Son ${a.n} ${mac} ${formHtml(a.form)}</p></div></section>
    <section class="bolum"><div class="kutular">
      ${[[`${a.w}-${a.d}-${a.l}`, 'Galibiyet-beraberlik-mağlubiyet'], [tr(a.gf), 'Maç başı attığı gol'], [tr(a.ga), 'Maç başı yediği gol'], [pct(a.o25), '2,5 üst biten maç'], [pct(a.btts), 'Karşılıklı gol'], [pct(a.h05), 'İlk yarıda gol olan maç'], [`${tr(a.hf)} / ${tr(a.s2f)}`, 'Attığı gol: 1. / 2. yarı'], [`${tr(a.hg)} / ${tr(a.s2g)}`, 'Yediği gol: 1. / 2. yarı'], ...(lite ? [[pct(a.o15), '1,5 üst biten maç'], [pct(a.fts), 'Gol atamadığı maç']] : [[`${tr(a.sh, 1)} / ${tr(a.sot, 1)}`, 'Şut / isabetli şut'], [`${tr(a.cor, 1)} – ${tr(a.ocor, 1)}`, 'Korner: kullandığı – rakip'], [tr(a.cards, 1), 'Maç başı kart']]), [pct(a.cs), 'Gol yemediği maç']].map(([b, s]) => `<div class="kutu"><b>${b}</b><span>${s}</span></div>`).join('')}
    </div></section>
    ${t.next.length ? `<section class="bolum"><div class="bolum-bas"><h2>Sıradaki maçlar</h2></div><div class="cipler" style="margin-bottom:0">${t.next.map(n => { const has = d.fixtures.some(x => x.id === n.id); return `<a class="cip" ${has ? `href="#/mac/${n.id}"` : ''}>${fKisa.format(new Date(n.d))} · ${n.ha === 'E' ? 'Ev' : 'Dep'} · ${esc(n.on)}${has ? ' ›' : ''}</a>`; }).join('')}</div></section>` : ''}
    ${lite || !LIG[t.lg]?.absAt && !abs.length ? '' : `<section class="bolum"><div class="bolum-bas"><h2>Sakat ve cezalılar</h2><span class="soluk">Transfermarkt</span></div><div class="kart grup"><div class="eksik-liste">
      ${out.length ? out.map(x => `<div class="eksik"><span class="etiket kirmizi">${x.k === 'sakat' ? 'Sakat' : 'Cezalı'}</span><span><span class="n">${esc(x.n)}</span> <span class="a">${esc(x.pos || '')} · ${esc(x.why)}${x.until ? ' · dönüş: ' + esc(x.until) : ''}${x.c ? ' · yalnızca ' + esc(lgAd(x.c)) : ''}</span></span></div>`).join('') : '<span class="soluk">Bildirilen eksik yok.</span>'}
      ${risk.length ? `<div class="eksik"><span class="etiket altin">Kart sınırı</span><span class="a">${risk.map(x => esc(x.n)).join(', ')}</span></div>` : ''}</div></div></section>`}
    <section class="bolum"><div class="bolum-bas"><h2>Son ${t.rows.length} ${mac}</h2><span class="soluk">${t.euro ? 'Lig + Avrupa · en' : 'En'} yeni üstte</span></div><div class="kart grup"><div class="tablo-sar"><table><thead><tr><th class="sabit">Rakip</th><th>Tarih</th><th>Skor</th><th>İY</th><th></th>${lite ? '' : '<th title="Şut (isabetli)">Şut</th><th title="Rakibin şutu (isabetli)">R. şut</th><th>Korner</th><th>Kart</th><th>Top %</th><th class="sol">Goller</th>'}</tr></thead>
      <tbody>${t.rows.map(r => `<tr><td class="sabit">${t.euro ? `<span class="tur${r.c?.startsWith('uefa') ? ' av' : ''}" title="${esc(lgAd(r.c))}">${KISA[r.c] || 'Lig'}</span> ` : ''}<span class="soluk">${r.ha === 'E' ? 'Ev' : 'Dep'}</span> ${esc(r.on)}</td><td>${fTarih.format(new Date(r.d))}</td><td><b>${r.gf}-${r.ga}</b></td><td>${r.hf ?? '–'}-${r.hg ?? '–'}</td><td><span class="sonuc ${r.r}">${r.r}</span></td>${lite ? '' : `<td>${r.sh ?? '–'} (${r.sot ?? '–'})</td><td>${r.osh ?? '–'} (${r.osot ?? '–'})</td><td>${r.cor ?? '–'}-${r.ocor ?? '–'}</td><td>${r.yc == null ? '–' : r.yc + (r.rc || 0)}-${r.oyc == null ? '–' : r.oyc + (r.orc || 0)}</td><td>${r.pos == null ? '–' : Math.round(r.pos)}</td><td class="sol soluk">${esc(r.sc)}</td>`}</tr>`).join('')}</tbody></table></div></div>
      ${t.rows.length < 20 ? `<p class="soluk" style="font-size:13px">${t.euro ? `Bu takımın elimizde yalnızca ${t.rows.length} maçı var.` : `Bu takım ligde yeni olduğu için yalnızca ${t.rows.length} lig maçı var.`}</p>` : ''}</section>
    ${lite || !(t.players || []).length ? '<p class="soluk" style="font-size:13px">Bu ligde oyuncu istatistiği ve sakatlık listesi yok; yalnızca skor ve devre skoru tutuluyor.</p>' : `<section class="bolum"><div class="bolum-bas"><h2>Oyuncu istatistikleri</h2><span class="soluk">Son ${t.rows.length} ${mac} · başlığa dokun, sırala</span></div><div class="kart grup" id="oyTablo">${oyuncuTablo(t)}</div></section>`}`;
}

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
      <p class="soluk" style="font-size:13px;margin:12px 0 0">Her maç yalnızca kendinden önceki maçlarla tahmin edildi. “Handikap” ve “Alt/üst” sütunlarında ilk sayı modelin o seçimlere verdiği ortalama olasılık, ikincisi gerçekte tutma oranıdır. Fark ve toplam hatası sayı cinsindendir. Arjantin ve Uruguay'da sınanan maç sayısı az; oradaki yüzdeler kaba bir göstergedir.</p></div></section>` : ''}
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
      ${g.n ? `<p style="margin:0 0 10px"><b>${g.won} / ${g.picks}</b> seçim tuttu <span class="soluk">(modelin beklediği: ${tr(g.expected, 1)})</span></p>${g.list.map(h => `<div class="gecmis-satir"><span><b>${esc(h.h)} ${esc(h.score)} ${esc(h.a)}</b> <span class="soluk">${h.ht ? 'İY ' + esc(h.ht) + ' · ' : ''}${fTarih.format(new Date(h.date))}</span></span><span class="soluk">${esc(lgAd(h.lg))}</span><div class="p">${h.picks.map(p => `<span class="etiket ${p.won == null ? '' : p.won ? 'yesil' : 'kirmizi'}">${p.won == null ? '–' : p.won ? '✓' : '✗'} ${esc(p.label)} ${pct(p.p)}</span>`).join('')}</div></div>`).join('')}` : `<p class="soluk" style="margin:0">Henüz sonuçlanan tahmin yok. Maçlar oynandıkça “Başkanın seçimleri” burada tuttu / tutmadı diye işaretlenir.</p>`}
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
      <li>Bu liglerde aynı gol modeli çalışır: maç sonucu, alt/üst, karşılıklı gol, ilk yarı, İY/MS ve skor olasılıkları hesaplanır. Korner, kart, şut ve oyuncu marketleri, sakat listesi ve canlı ekran yoktur.</li>
      <li>Puan durumu elimizdeki maçlardan hesaplanır. Suudi Arabistan'da eklenen lig ikinci kademe olan 1. Lig'dir (Pro Lig değil).</li></ul>
      <h3>Basketbol</h3>
      <ul><li>NBA, NCAA Kadınlar, Arjantin LNB ve Uruguay ligi. Veri: maç skorları ve çeyrek skorları.</li>
      <li>Her takımın hücum ve savunma gücü, rakiplerine göre düzeltilmiş maç başı sayı farkı olarak hesaplanır; yeni maçlar daha ağır sayılır. Sayı farkı ve toplam sayı için beklenti ile belirsizlik geçmiş maçlardan ölçülür.</li>
      <li>Kazanan, handikap, toplam sayı, takım toplamları ve ilk yarı olasılıkları bu dağılımdan çıkar. Model geçmişte toplam sayıda fazla emin çıktığı için belirsizlik payı geriye dönük teste göre genişletildi.</li>
      <li>Piyasa handikap ve toplam çizgisi bulunan maçlarda model beklentisi bu çizgiyle harmanlanır (ağırlık: %40 model, %60 piyasa). Piyasa sakatlık ve kadro bilgisini içerir, model içermez.</li>
      <li>Basketbolda oyuncu marketi, sakatlık listesi ve canlı öneri yok.</li></ul>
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
      <li>Yanında yazan adil orandan düşük bir canlı oran, modele göre değersizdir.</li></ul>
      <h3>Kuponlar</h3>
      <ul><li>Tek tek adil oranı 1,35'in altında kalan seçimler önerilmez ve kuponlara girmez.</li>
      <li>Bir kupona aynı ligden birden fazla seçim ancak başka ligde uygun seçim kalmadığında girer. Gece Kuponu Türkiye saatiyle 00:00–08:00 arasında başlayan maçlardan, Basketbol Kuponu yalnız basketbol maçlarından derlenir.</li>
      <li>Kasa Kuponu en güvenilir iki seçimden, riskli kuponlar %22–42 olasılıklı yüksek oranlı seçimlerden oluşur. Her kuponun tutma ihtimali yanında yazar.</li></ul>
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

// ---- yönlendirme ------------------------------------------------------------------
const main = $('#sayfa');
let lastPath = '';
async function route() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const [p, a, b] = parts; reg.clear(); regMulti.clear(); clearInterval(canliT);
  const nav = p === 'mac' || !p ? 'mac' : p === 'takim' ? 'lig' : p;
  for (const el of document.querySelectorAll('[data-nav]')) el.classList.toggle('aktif', el.dataset.nav === nav);
  try {
    const html = !p ? await pageHome() : p === 'mac' ? await pageMatch(a, b) : p === 'kuponlar' ? await pageCoupons() : p === 'lig' ? await (a ? pageLeague(a, b) : pageLeagues()) : p === 'takim' ? await pageTeam(a) : p === 'karne' ? await pageKarne() : p === 'yontem' ? await pageMethod() : p === 'canli' ? await pageLive(a) : await pageHome();
    main.innerHTML = html;
  } catch (e) { console.error(e); main.innerHTML = `<p class="soluk">Veri yüklenemedi. Sayfayı yenilemeyi dene.</p>`; }
  const akt = $('.sekme.aktif'); if (akt) akt.parentElement.scrollLeft = akt.offsetLeft - 16;
  const base = parts.slice(0, 2).join('/');
  if (base !== lastPath) scrollTo(0, 0);
  lastPath = base;
}
addEventListener('hashchange', route);

document.addEventListener('click', e => {
  const s = e.target.closest('[data-sel]'); if (s) { e.preventDefault(); const pl = reg.get(s.dataset.sel); if (pl) toggle(pl); return; }
  const k = e.target.closest('[data-kupon]'); if (k) {
    const legs = regMulti.get(k.dataset.kupon) || []; const all = legs.every(l => inSlip(l.key));
    if (all) slip = slip.filter(l => !legs.some(x => x.key === l.key)); else for (const l of legs) if (!inSlip(l.key)) slip.push(l);
    saveSlip(); renderSlip(); syncSel(); toast(all ? 'Kupondan çıkarıldı' : `${legs.length} seçim kupona eklendi`); return;
  }
  const kt = e.target.closest('[data-kat]'); if (kt) { katFiltre = kt.dataset.kat; ligFiltre = 'hepsi'; macLimit = 30; load('fikstur').then(d => macYenile(d, true)); return; }
  if (e.target.closest('#dahaFazla')) { macLimit += 30; load('fikstur').then(d => macYenile(d)); return; }
  const th = e.target.closest('[data-sirala]'); if (th) { oySirala = th.dataset.sirala; const id = location.hash.split('/')[2]; load('takim/' + id).then(t => { $('#oyTablo').innerHTML = oyuncuTablo(t); }); return; }
  const row = e.target.closest('tr[data-git]'); if (row && !e.target.closest('a')) { location.hash = row.dataset.git; return; }
  const sil = e.target.closest('[data-sil]'); if (sil) { slip.splice(+sil.dataset.sil, 1); saveSlip(); renderSlip(); syncSel(); return; }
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

document.addEventListener('change', e => { if (e.target.id === 'ligSec') { ligFiltre = e.target.value; macLimit = 30; load('fikstur').then(d => macYenile(d)); } else if (e.target.id === 'grupSec') location.hash = e.target.value; });

// lig adları ve türleri meta'dan gelir; ilk çizimden önce yüklenir
load('meta').then(m => {
  for (const l of m.leagues) { LG[l.id] = l.name; KISA[l.id] ??= l.short; LIG[l.id] = l; }
  CANLI_LG = m.leagues.filter(l => !l.lite && !l.sp).map(l => l.id);
  $('#guncelleme').textContent = 'Son güncelleme: ' + fKisa.format(new Date(m.updatedAt));
}).catch(() => {}).finally(() => { renderSlip(); route(); });
