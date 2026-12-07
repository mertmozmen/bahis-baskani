// Bahis Başkanı — arayüz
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
  if (x.t === 's') return payload(f, `s:${x.k}`, x.label, { t: 's', k: x.k }, x.p);
  if (x.t === 'c') return payload(f, `c:${x.st}:${x.dir}:${x.line}`, x.label, { t: 'i', p: x.p }, x.p);
  if (x.t === 'pg' || (x.t === 'p' && x.kind === 'gol')) return payload(f, `p:${x.pid}:gol`, x.label, { t: 'pg', side: x.side, q: x.q }, x.p ?? (1 - Math.exp(-(x.side === 'h' ? f.m.lh : f.m.la) * x.q)));
  return payload(f, `p:${x.pid}:${x.kind}`, x.label, { t: 'i', p: x.p }, x.p);
}
function selAttr(pl) { const id = 'r' + (++regN); reg.set(id, pl); return `data-sel="${id}" aria-pressed="${inSlip(pl.key)}"`; }
const secBtn = (pl, etiket) => `<button type="button" class="sec ${pcls(pl.p)}${inSlip(pl.key) ? ' secili' : ''}" ${selAttr(pl)}>
  <span class="ad">${etiket ? `<span class="etiket ${etiket === 'güvenli' ? 'yesil' : etiket === 'oyuncu' ? 'mavi' : 'altin'}">${esc(etiket)}</span> ` : ''}${esc(pl.label)}</span>
  <span class="alt3"><span class="yz">${pct(pl.p)}</span><span class="oran" title="Adil oran">${oran(pl.p)}</span></span><i class="dolgu" style="width:${Math.round(pl.p * 100)}%"></i></button>`;

function slipCalc(fx) {
  const byF = new Map(); for (const l of slip) { if (!byF.has(l.fid)) byF.set(l.fid, []); byF.get(l.fid).push(l); }
  let p = 1, joint = false, stale = false, conflict = false;
  for (const [fid, legs] of byF) {
    const f = fx.find(x => x.id === fid);
    if (!f) { stale = true; for (const l of legs) p *= l.p; continue; }
    if (legs.length === 1) { p *= legs[0].p; continue; }
    const j = jointProb(statesOf(f), legs.map(l => l.leg)); joint = true;
    if (j < 1e-6) conflict = true; p *= j;
  }
  return { p, joint, stale, conflict, matches: byF.size };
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
let ligFiltre = 'hepsi';
function macKart(f) {
  const xs = f.top.slice(0, 3);
  return `<article class="kart mk">
    <a href="#/mac/${f.id}" aria-label="${esc(f.home.n)} – ${esc(f.away.n)} analizi">
      <div class="mk-ust"><span class="etiket">${esc(lgAd(f.lg))}</span><span class="saat">${fSaat.format(new Date(f.date))}</span></div>
      <div class="takimlar">
        <div class="tk">${arma(f.home)}<span class="ad">${esc(f.home.n)}</span>${formHtml(f.form.h)}<span class="xg" title="Beklenen gol">${tr(f.m.lh)}</span></div>
        <div class="tk">${arma(f.away)}<span class="ad">${esc(f.away.n)}</span>${formHtml(f.form.a)}<span class="xg" title="Beklenen gol">${tr(f.m.la)}</span></div>
      </div>
      <div class="cubuk" role="img" aria-label="Maç sonucu olasılıkları: ev ${pct(f.pr.ms1)}, beraberlik ${pct(f.pr.msx)}, deplasman ${pct(f.pr.ms2)}">
        <span class="c1" style="flex:${f.pr.ms1}">${pct(f.pr.ms1)}</span><span class="cx" style="flex:${f.pr.msx}">${pct(f.pr.msx)}</span><span class="c2" style="flex:${f.pr.ms2}">${pct(f.pr.ms2)}</span>
      </div>
      <div class="cubuk-ack"><span>MS 1</span><span>X</span><span>MS 2</span></div>
    </a>
    <div class="secimler">${xs.map(x => { const pl = pickPayload(f, x); return `<button type="button" class="sc${inSlip(pl.key) ? ' secili' : ''}" ${selAttr(pl)}>${esc(x.label)} <b class="${pcls(x.p)}">${pct(x.p)}</b></button>`; }).join('')}</div>
    <div class="mk-alt"><span>${f.rank.h && f.rank.a ? `${f.rank.h}. – ${f.rank.a}. sıra` : ''}</span><a href="#/mac/${f.id}">Tüm marketler ›</a></div>
  </article>`;
}
function fixtureList(fixtures) {
  const fs = fixtures.filter(f => ligFiltre === 'hepsi' || f.lg === ligFiltre);
  if (!fs.length) return `<p class="soluk">Bu ligde önümüzdeki günlerde maç görünmüyor.</p>`;
  const days = new Map();
  for (const f of fs) { const k = fGun.format(new Date(f.date)); if (!days.has(k)) days.set(k, []); days.get(k).push(f); }
  return [...days].map(([d, list]) => `<h3 class="gun-bas">${esc(d)}</h3><div class="maclar">${list.map(macKart).join('')}</div>`).join('');
}
async function pageHome() {
  const [d, meta] = await Promise.all([load('fikstur'), load('meta')]);
  const cips = [['hepsi', 'Tümü'], ...meta.leagues.map(l => [l.id, l.name])];
  return `<section class="giris">
      <div><h1>Bu haftanın maçları, olasılıklarıyla</h1>
      <p>Dört lig ve üç Avrupa kupasında her takımın son 20 maçı, oyuncu istatistikleri ve sakat–cezalı listeleriyle çalışan istatistik modeli; maç sonucundan alt/üste, ilk yarıdan korner, kart ve oyuncu seçimlerine kadar her şeyin olasılığını hesaplar.</p></div>
      <div class="sayilar">
        <div class="sayi"><b>${meta.counts.fixtures}</b><span>maç tahmini</span></div>
        <div class="sayi"><b>${meta.counts.matches.toLocaleString('tr-TR')}</b><span>işlenen maç</span></div>
        <div class="sayi"><b>${meta.counts.players.toLocaleString('tr-TR')}</b><span>oyuncu</span></div>
        <div class="sayi"><b>${meta.counts.absences}</b><span>sakat / cezalı</span></div>
      </div>
    </section>
    ${d.bankolar.length ? `<section class="bolum"><div class="bolum-bas"><h2>Olasılığı en yüksek seçimler</h2><a class="soluk" href="#/kuponlar">Hazır kuponlar ›</a></div>
      <div class="serit">${d.bankolar.map(l => { const f = d.fixtures.find(x => x.id === l.fid); const pl = pickPayload(f, l); return `<div class="kart banko"><span class="mac">${esc(l.match)}</span><span class="secim">${esc(l.label)}</span><div class="satir"><span class="yuzde ${pcls(l.p)}">${pct(l.p)}</span><button type="button" class="ekle${inSlip(pl.key) ? ' secili' : ''}" ${selAttr(pl)}>Kupona ekle</button></div></div>`; }).join('')}</div></section>` : ''}
    <section class="bolum"><div class="bolum-bas"><h2>Maçlar</h2><span class="soluk">Saatler Türkiye saatiyle</span></div>
      <div class="cipler" id="ligCip">${cips.map(([id, n]) => `<button type="button" class="cip${ligFiltre === id ? ' aktif' : ''}" data-lig="${id}">${esc(n)}</button>`).join('')}</div>
      <div id="macListe">${fixtureList(d.fixtures)}</div>
    </section>`;
}

const grupHtml = (f, pr, g, cls = '') => `<section class="kart grup"><h3>${esc(g.name)}</h3><div class="izgara ${cls || (g.keys.length === 3 ? 'uc' : g.keys.length === 2 ? 'iki' : '')}">${g.keys.map(k => secBtn(payload(f, `s:${k}`, labelOf(k), { t: 's', k }, pr[k]))).join('')}</div></section>`;
function eksikHtml(t, list) {
  const lbl = { sakat: ['Sakat', 'kirmizi'], 'cezalı': ['Cezalı', 'kirmizi'], 'sınırda': ['Kart sınırı', 'altin'], 'dönüyor': ['Dönüyor', 'yesil'] };
  return `<div><h3 class="sol-h">${arma(t, 'k')} ${esc(t.n)}</h3><div class="eksik-liste">${list.length ? list.map(a => `<div class="eksik"><span class="etiket ${lbl[a.k]?.[1] || ''}">${lbl[a.k]?.[0] || esc(a.k)}</span><span><span class="n">${esc(a.n)}</span> <span class="a">${esc(a.pos || '')}${a.why && a.k !== 'sınırda' ? ' · ' + esc(a.why) : a.k === 'sınırda' ? ' · ' + esc(a.why.replace('Sarı kart sınırında ', '')) : ''}${a.until ? ' · dönüş: ' + esc(a.until) : ''}${a.note ? ' · ' + esc(a.note) : ''}</span></span></div>`).join('') : '<span class="soluk">Bildirilen eksik yok.</span>'}</div></div>`;
}
async function pageMatch(id, tab = 'ozet') {
  const d = await load('fikstur'); const f = d.fixtures.find(x => x.id === id);
  if (!f) return `<a class="geri" href="#/">‹ Maçlar</a><p class="soluk">Bu maç artık listede değil (başlamış ya da bitmiş olabilir).</p>`;
  const pr = probsOf(f), st = statesOf(f);
  const TABS = [['ozet', 'Özet'], ['mac', 'Maç sonucu'], ['gol', 'Gol'], ['yari', 'Yarılar'], ['kk', 'Korner · Kart'], ['oyuncu', 'Oyuncular']];
  let body = '';
  if (tab === 'ozet') {
    const od = f.odds;
    body = `<div class="mac-duzen">
      <section class="kart grup genis"><h3>Başkanın seçimleri <small>Yüzde: modelin olasılığı · sağdaki: adil oran</small></h3><div class="izgara">${f.top.map(x => secBtn(pickPayload(f, x), x.tag)).join('')}</div></section>
      <section class="kart grup"><h3>Analiz</h3><ul class="notlar">${f.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul></section>
      <section class="kart grup"><h3>Model beklentisi</h3><div class="beklenti">
        ${[['Gol', f.m.lh, f.m.la], ['Şut', f.cnt.sh.h, f.cnt.sh.a], ['İsabetli şut', f.cnt.sot.h, f.cnt.sot.a], ['Korner', f.cnt.cor.h, f.cnt.cor.a], ['Kart', f.cnt.card.h, f.cnt.card.a]].map(([n, a, b]) => `<span class="l">${tr(a, 1)}</span><span class="o">${n}</span><span class="r">${tr(b, 1)}</span>`).join('')}
        </div>${od?.h ? `<p class="piyasa">Açılış oranı (${esc(od.src || 'piyasa')}): <b>${tr(od.h)} / ${tr(od.d)} / ${tr(od.a)}</b><br>Model adil oranı: <b>${oran(pr.ms1)} / ${oran(pr.msx)} / ${oran(pr.ms2)}</b></p>` : ''}</section>
      ${f.smc.length ? `<section class="kart grup genis"><h3>Aynı maç kombineleri <small>Birlikte gerçekleşme olasılığı</small></h3>${f.smc.map(s => { const legs = s.legs.map(l => pickPayload(f, { ...l, p: l.t === 's' ? pr[l.k] : undefined })); return `<div class="komb"><div class="bacak">${s.legs.map(l => `<span>${esc(l.label)}</span>`).join('')}</div><div class="sag"><span class="yuzde ${pcls(s.p)}" style="font-size:18px">${pct(s.p)}</span><small>adil oran ${oran(s.p)}</small></div>${multiBtn(legs, 'Ekle', 'ekle')}</div>`; }).join('')}</section>` : ''}
      <section class="kart grup genis"><h3>Eksikler <small>Kaynak: Transfermarkt</small></h3><div class="eksikler">${eksikHtml(f.home, f.abs.h)}${eksikHtml(f.away, f.abs.a)}</div></section>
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
      return `<tr><td class="sabit"><b>${esc(x.n)}</b><br><span class="soluk">${{ G: 'Kaleci', D: 'Defans', M: 'Orta saha', F: 'Forvet' }[x.pos]} · ${x.g}G ${x.a}A</span></td><td>${x.min}'</td>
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

async function pageCoupons() {
  const d = await load('fikstur');
  const legPl = l => pickPayload(d.fixtures.find(x => x.id === l.fid), l);
  return `<h1>Hazır kuponlar</h1><p class="soluk" style="margin:6px 0 0">Model seçimlerinden otomatik derlenir. Farklı maçlar birbirinden bağımsız kabul edilir; toplam olasılık seçimlerin çarpımıdır.</p>
    <section class="bolum"><div class="kuponlar">${d.coupons.map(c => `<article class="kart kp"><div class="kp-bas"><div><h3>${esc(c.name)}</h3><p>${esc(c.desc)}</p></div><div class="kp-oran"><b>${oran(c.p)}</b><small>adil oran · ${pct(c.p)}</small></div></div>
      <div class="bacaklar">${c.legs.map(l => `<div class="bc"><span class="m">${esc(lgAd(l.lg))} · ${esc(l.match)} · ${fKisa.format(new Date(l.date))}</span><span class="s">${esc(l.label)}</span><span class="y ${pcls(l.p)}">${pct(l.p)}</span></div>`).join('')}</div>
      ${multiBtn(c.legs.map(legPl))}</article>`).join('')}</div></section>
    ${d.macIci.length ? `<section class="bolum"><div class="bolum-bas"><h2>Aynı maç kombineleri</h2><span class="soluk">Ortak olasılık</span></div><div class="kuponlar">${d.macIci.map(c => { const f = d.fixtures.find(x => x.id === c.fid); return `<article class="kart kp"><div class="kp-bas"><div><h3>${esc(c.match)}</h3><p>${esc(lgAd(c.lg))} · ${fKisa.format(new Date(c.date))}</p></div><div class="kp-oran"><b>${oran(c.p)}</b><small>adil oran · ${pct(c.p)}</small></div></div>
      <div class="bacaklar">${c.legs.map(l => `<div class="bc"><span class="s">${esc(l.label)}</span></div>`).join('')}</div>${multiBtn(c.legs.map(l => pickPayload(f, { ...l, p: l.t === 's' ? probsOf(f)[l.k] : undefined })))}</article>`; }).join('')}</div></section>` : ''}`;
}

async function pageLeague(id) {
  const [meta, lg] = await Promise.all([load('meta'), load('lig/' + id)]);
  return `<h1>Ligler ve kupalar</h1>
    <div class="cipler" style="margin-top:14px">${meta.leagues.map(l => `<a class="cip${l.id === id ? ' aktif' : ''}" href="#/lig/${l.id}">${esc(l.name)}</a>`).join('')}</div>
    <section class="kart grup"><h3>${esc(lg.name)} <small>Maç başı gol: ev ${tr(lg.avg.h)} · deplasman ${tr(lg.avg.a)} · korner ${tr(lg.avg.cor, 1)} · kart ${tr(lg.avg.cards, 1)}</small></h3>
    <div class="tablo-sar"><table><thead><tr><th>#</th><th class="sabit">Takım</th><th>O</th><th>G</th><th>B</th><th>M</th><th>A:Y</th><th>P</th><th>Form</th><th title="Son 20 maç, maç başı">Gol</th><th title="Son 20 maç, maç başı">Yediği</th><th>2,5 Ü</th><th>KG</th><th>İY 0,5 Ü</th><th>Korner</th><th>Kart</th><th title="Model hücum gücü (1 = ortalama)">Hücum</th><th title="Model savunma katsayısı (düşük = iyi)">Savunma</th></tr></thead>
    <tbody>${lg.table.map(t => `<tr data-git="#/takim/${t.id}"><td>${t.rank}</td><td class="sabit"><a class="tk" href="#/takim/${t.id}">${arma({ logo: t.logo, n: t.n }, 'k')}<span class="ad">${esc(t.n)}</span></a></td><td>${t.p}</td><td>${t.w}</td><td>${t.d}</td><td>${t.l}</td><td>${t.gf}:${t.ga}</td><td><b>${t.pts}</b></td><td>${formHtml(t.form)}</td><td>${tr(t.gfA)}</td><td>${tr(t.gaA)}</td><td>${pct(t.o25)}</td><td>${pct(t.btts)}</td><td>${pct(t.h05)}</td><td>${tr(t.cor, 1)}</td><td>${tr(t.cards, 1)}</td><td>${tr(t.att)}</td><td>${tr(t.def)}</td></tr>`).join('')}</tbody></table></div></section>
    <p class="soluk" style="font-size:13px">${lg.euro ? 'Sıralama lig aşamasına göredir. Gol, 2,5 Ü, KG, korner ve kart sütunları takımın son 20 maçına (kendi ligi + Avrupa) göredir; hücum ve savunma katsayıları bütün Avrupa takımlarının ortak modelinden gelir.' : 'Gol, 2,5 Ü, KG, korner ve kart sütunları takımın son 20 lig maçına göredir.'} Takım adına dokununca maç maç döküm ve oyuncu istatistikleri açılır.</p>`;
}

let oySirala = 'min';
function oyuncuTablo(t) {
  const per = (p, k) => p.min ? p[k] / p.min * 90 : 0;
  const cols = [['apps', 'Maç'], ['st', 'İlk 11'], ['min', 'Dk'], ['g', 'Gol'], ['a', 'Asist'], ['sh', 'Şut'], ['sot', 'İsb.'], ['yc', 'Sarı'], ['rc', 'Kır.'], ['fc', 'Faul'], ['g90', 'Gol/90'], ['sh90', 'Şut/90']];
  const val = (p, k) => k === 'g90' ? per(p, 'g') : k === 'sh90' ? per(p, 'sh') : p[k];
  const list = [...t.players].sort((a, b) => val(b, oySirala) - val(a, oySirala));
  return `<div class="tablo-sar"><table><thead><tr><th class="sabit">Oyuncu</th>${cols.map(([k, n]) => `<th data-sirala="${k}" class="${oySirala === k ? 'sirali' : ''}">${n}</th>`).join('')}<th>Son 5 (dk)</th></tr></thead><tbody>${list.map(p => `<tr><td class="sabit"><b>${esc(p.n)}</b><br><span class="soluk">${{ G: 'Kaleci', D: 'Defans', M: 'Orta saha', F: 'Forvet' }[p.pos]}${p.age ? ' · ' + p.age : ''}</span></td>${cols.map(([k]) => `<td>${k === 'g90' || k === 'sh90' ? tr(val(p, k)) : val(p, k)}</td>`).join('')}<td class="soluk">${p.l5.join(' · ')}</td></tr>`).join('')}</tbody></table></div>`;
}
async function pageTeam(id) {
  let t; try { t = await load('takim/' + id); } catch { return `<p class="soluk">Takım bulunamadı.</p>`; }
  const a = t.agg, d = await load('fikstur');
  const out = t.abs.filter(x => x.k !== 'sınırda'), risk = t.abs.filter(x => x.k === 'sınırda');
  const mac = t.euro ? 'maç' : 'lig maçı', eu = t.stEu, geri = LG[t.lg] ? t.lg : eu?.lg;
  const sira = (s, ad) => s ? `${ad ? esc(ad) + ' ' : ''}${s.rank}. sıra · ${s.pts} puan · ${s.w}G ${s.d}B ${s.l}M` : '';
  return `${geri ? `<a class="geri" href="#/lig/${geri}">‹ ${esc(lgAd(geri))}</a>` : ''}
    <section class="kart takim-bas">${arma(t, 'b')}<div class="bilgi"><h1>${esc(t.n)}</h1><p>${[t.st && eu?.lg !== t.lg ? sira(t.st, eu ? lgAd(t.lg) : '') : '', eu ? sira(eu, lgAd(eu.lg)) : ''].filter(Boolean).join('<br>')}${t.st || eu ? '<br>' : ''}Son ${a.n} ${mac} ${formHtml(a.form)}</p></div></section>
    <section class="bolum"><div class="kutular">
      ${[[`${a.w}-${a.d}-${a.l}`, 'Galibiyet-beraberlik-mağlubiyet'], [tr(a.gf), 'Maç başı attığı gol'], [tr(a.ga), 'Maç başı yediği gol'], [pct(a.o25), '2,5 üst biten maç'], [pct(a.btts), 'Karşılıklı gol'], [pct(a.h05), 'İlk yarıda gol olan maç'], [`${tr(a.hf)} / ${tr(a.s2f)}`, 'Attığı gol: 1. / 2. yarı'], [`${tr(a.hg)} / ${tr(a.s2g)}`, 'Yediği gol: 1. / 2. yarı'], [`${tr(a.sh, 1)} / ${tr(a.sot, 1)}`, 'Şut / isabetli şut'], [`${tr(a.cor, 1)} – ${tr(a.ocor, 1)}`, 'Korner: kullandığı – rakip'], [tr(a.cards, 1), 'Maç başı kart'], [pct(a.cs), 'Gol yemediği maç']].map(([b, s]) => `<div class="kutu"><b>${b}</b><span>${s}</span></div>`).join('')}
    </div></section>
    ${t.next.length ? `<section class="bolum"><div class="bolum-bas"><h2>Sıradaki maçlar</h2></div><div class="cipler" style="margin-bottom:0">${t.next.map(n => { const has = d.fixtures.some(x => x.id === n.id); return `<a class="cip" ${has ? `href="#/mac/${n.id}"` : ''}>${fKisa.format(new Date(n.d))} · ${n.ha === 'E' ? 'Ev' : 'Dep'} · ${esc(n.on)}${has ? ' ›' : ''}</a>`; }).join('')}</div></section>` : ''}
    <section class="bolum"><div class="bolum-bas"><h2>Sakat ve cezalılar</h2><span class="soluk">Transfermarkt</span></div><div class="kart grup"><div class="eksik-liste">
      ${out.length ? out.map(x => `<div class="eksik"><span class="etiket kirmizi">${x.k === 'sakat' ? 'Sakat' : 'Cezalı'}</span><span><span class="n">${esc(x.n)}</span> <span class="a">${esc(x.pos || '')} · ${esc(x.why)}${x.until ? ' · dönüş: ' + esc(x.until) : ''}${x.c ? ' · yalnızca ' + esc(lgAd(x.c)) : ''}</span></span></div>`).join('') : '<span class="soluk">Bildirilen eksik yok.</span>'}
      ${risk.length ? `<div class="eksik"><span class="etiket altin">Kart sınırı</span><span class="a">${risk.map(x => esc(x.n)).join(', ')}</span></div>` : ''}</div></div></section>
    <section class="bolum"><div class="bolum-bas"><h2>Son ${t.rows.length} ${mac}</h2><span class="soluk">${t.euro ? 'Lig + Avrupa · en' : 'En'} yeni üstte</span></div><div class="kart grup"><div class="tablo-sar"><table><thead><tr><th class="sabit">Rakip</th><th>Tarih</th><th>Skor</th><th>İY</th><th></th><th title="Şut (isabetli)">Şut</th><th title="Rakibin şutu (isabetli)">R. şut</th><th>Korner</th><th>Kart</th><th>Top %</th><th class="sol">Goller</th></tr></thead>
      <tbody>${t.rows.map(r => `<tr><td class="sabit">${t.euro ? `<span class="tur${r.c?.startsWith('uefa') ? ' av' : ''}" title="${esc(lgAd(r.c))}">${KISA[r.c] || 'Lig'}</span> ` : ''}<span class="soluk">${r.ha === 'E' ? 'Ev' : 'Dep'}</span> ${esc(r.on)}</td><td>${fTarih.format(new Date(r.d))}</td><td><b>${r.gf}-${r.ga}</b></td><td>${r.hf ?? '–'}-${r.hg ?? '–'}</td><td><span class="sonuc ${r.r}">${r.r}</span></td><td>${r.sh ?? '–'} (${r.sot ?? '–'})</td><td>${r.osh ?? '–'} (${r.osot ?? '–'})</td><td>${r.cor ?? '–'}-${r.ocor ?? '–'}</td><td>${r.yc == null ? '–' : r.yc + (r.rc || 0)}-${r.oyc == null ? '–' : r.oyc + (r.orc || 0)}</td><td>${r.pos == null ? '–' : Math.round(r.pos)}</td><td class="sol soluk">${esc(r.sc)}</td></tr>`).join('')}</tbody></table></div></div>
      ${t.rows.length < 20 ? `<p class="soluk" style="font-size:13px">${t.euro ? `Bu takımın elimizde yalnızca ${t.rows.length} maçı var.` : `Bu takım ligde yeni olduğu için yalnızca ${t.rows.length} lig maçı var.`}</p>` : ''}</section>
    <section class="bolum"><div class="bolum-bas"><h2>Oyuncu istatistikleri</h2><span class="soluk">Son ${t.rows.length} ${mac} · başlığa dokun, sırala</span></div><div class="kart grup" id="oyTablo">${oyuncuTablo(t)}</div></section>`;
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
    <section class="bolum"><div class="bolum-bas"><h2>Lig bazında</h2></div><div class="kart grup"><div class="tablo-sar"><table><thead><tr><th class="sabit">Lig</th><th>Maç</th><th>MS isabeti</th><th>Log kayıp</th><th>Taban</th></tr></thead><tbody>${Object.values(k.leagues).map(l => `<tr><td class="sabit">${esc(l.name)}</td><td>${l.n}</td><td><b>${pct(l.acc)}</b></td><td>${tr(l.ll, 3)}</td><td>${tr(l.llBase, 3)}</td></tr>`).join('')}</tbody></table></div></div></section>
    <section class="bolum"><div class="bolum-bas"><h2>Canlı tahmin geçmişi</h2><span class="soluk">Site açıldıktan sonraki seçimler</span></div><div class="kart grup">
      ${g.n ? `<p style="margin:0 0 10px"><b>${g.won} / ${g.picks}</b> seçim tuttu <span class="soluk">(modelin beklediği: ${tr(g.expected, 1)})</span></p>${g.list.map(h => `<div class="gecmis-satir"><span><b>${esc(h.h)} ${esc(h.score)} ${esc(h.a)}</b> <span class="soluk">İY ${esc(h.ht)} · ${fTarih.format(new Date(h.date))}</span></span><span class="soluk">${esc(lgAd(h.lg))}</span><div class="p">${h.picks.map(p => `<span class="etiket ${p.won == null ? '' : p.won ? 'yesil' : 'kirmizi'}">${p.won == null ? '–' : p.won ? '✓' : '✗'} ${esc(p.label)} ${pct(p.p)}</span>`).join('')}</div></div>`).join('')}` : `<p class="soluk" style="margin:0">Henüz sonuçlanan tahmin yok. Maçlar oynandıkça “Başkanın seçimleri” burada tuttu / tutmadı diye işaretlenir.</p>`}
    </div></section>`;
}

async function pageMethod() {
  const meta = await load('meta');
  return `<h1>Yöntem</h1>
    <section class="bolum"><div class="kart grup aciklama">
      <h3>Veri</h3>
      <ul><li>Süper Lig, Premier Lig, La Liga ve Serie A'da bu sezonun ve geçen sezonun bütün lig maçları: skor, devre skoru, gol dakikaları, şut, isabetli şut, korner, kart, faul, topla oynama.</li>
      <li>Şampiyonlar Ligi, Avrupa Ligi ve Konferans Ligi maçları; ayrıca bu kupalarda oynayan her takımın kendi ligindeki maçları (Almanya, Fransa, Portekiz, Hollanda ve diğerleri).</li>
      <li>Her maçta sahaya çıkan her oyuncunun süresi, golü, asisti, şutu, kartı.</li>
      <li>Güncel kadrolar, puan durumu, fikstür, hakem ataması ve açılış oranları (varsa).</li>
      <li>Sakat, cezalı, kadro dışı ve kart sınırındaki oyuncular.</li></ul>
      <p>Takım sayfalarında son 20 lig maçı gösterilir; ligde yeni olan takımlarda bu sayı daha azdır. Avrupa'da oynayan takımlarda son 20 maç, lig ve Avrupa maçları birlikte sayılır. Şu an ${meta.counts.matches.toLocaleString('tr-TR')} maç ve ${meta.counts.players.toLocaleString('tr-TR')} oyuncu işleniyor; veriler günde birkaç kez yenilenir.</p>
      <h3>Model</h3>
      <ul><li>Her takım için hücum ve savunma gücü, rakiplerin gücüne göre düzeltilerek hesaplanır. Yeni maçlar daha ağır sayılır (yarı ömür ${meta.params.halfLife} gün).</li>
      <li>Gol sayısına ek olarak isabetli şut da hesaba katılır; böylece şansla gelen skorların etkisi azalır.</li>
      <li>Maçın gol beklentisi ilk ve ikinci yarıya bölünür; maç sonucu, alt/üst, karşılıklı gol, ilk yarı, İY/MS ve skor olasılıklarının tamamı aynı dağılımdan çıkar. Bu yüzden aynı maçtaki seçimlerin birlikte gerçekleşme olasılığı da doğru hesaplanabilir.</li>
      <li>Korner ve kart için ayrı sayım modeli çalışır; kartta hakemin ortalaması da etkiler.</li>
      <li>Oyuncu olasılıkları, oyuncunun 90 dakika başına üretimi, beklenen süresi ve takımının o maçtaki gol/şut beklentisinden hesaplanır.</li>
      <li>Son maçlarda düzenli oynayan bir oyuncu eksikse takımının gol beklentisi, o oyuncunun gol ve asist payı kadar düşürülür.</li></ul>
      <h3>Sınırlar</h3>
      <ul><li>Model yalnızca sayılara bakar: teknik direktör değişikliği, rotasyon, motivasyon, hava gibi etkenleri bilmez.</li>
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
  const [p, a, b] = parts; reg.clear(); regMulti.clear();
  const nav = p === 'mac' || !p ? 'mac' : p === 'takim' ? 'lig' : p;
  for (const el of document.querySelectorAll('[data-nav]')) el.classList.toggle('aktif', el.dataset.nav === nav);
  try {
    const html = !p ? await pageHome() : p === 'mac' ? await pageMatch(a, b) : p === 'kuponlar' ? await pageCoupons() : p === 'lig' ? await pageLeague(a || 'tur.1') : p === 'takim' ? await pageTeam(a) : p === 'karne' ? await pageKarne() : p === 'yontem' ? await pageMethod() : await pageHome();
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
  const lg = e.target.closest('[data-lig]'); if (lg) { ligFiltre = lg.dataset.lig; for (const c of document.querySelectorAll('[data-lig]')) c.classList.toggle('aktif', c === lg); load('fikstur').then(d => { $('#macListe').innerHTML = fixtureList(d.fixtures); }); return; }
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

load('meta').then(m => { $('#guncelleme').textContent = 'Son güncelleme: ' + fKisa.format(new Date(m.updatedAt)); }).catch(() => {});
renderSlip();
route();
