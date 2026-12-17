// Bahis Başkanı — paylaşım tablosu: maçın analizini Instagram ve X için PNG poster olarak çizer.
// Görsel tarayıcıda, canvas ile üretilir; sunucuya hiçbir şey gönderilmez.
// Kurgu yayın grafiği gibi: koyu zemin, iki takımın renginde çapraz bloklar ve armalar,
// dev dar rakamlar, elektrik mavisi blokta Başkan'ın seçimi, altında hüküm, diğer seçimler ve rakamlar.

const C = { zemin: '#0b0f1a', cizgi: 'rgba(255,255,255,.12)', yazi2: '#c9cfdd', soluk: '#8b93a7', vurgu: '#2f54ff', acik: '#8aa2ff', yesil: '#2fd27f', sari: '#ffc23d', kirmizi: '#ff5a5f', ink: '#0f1320' };
const FD = '"Schibsted Grotesk", system-ui, sans-serif', FN = 'Archivo, "Arial Narrow", system-ui, sans-serif';
export const BICIMLER = [
  { id: 'gonderi', ad: 'Instagram gönderi', alt: '4:5 · X\'te de tam görünür', w: 1080, h: 1350 },
  { id: 'hikaye', ad: 'Instagram hikâye', alt: '9:16', w: 1080, h: 1920 },
  { id: 'yatay', ad: 'X (Twitter)', alt: '16:9', w: 1600, h: 900 },
];
const ETIKET = { 'güvenli': C.yesil, 'öne çıkan': C.acik, 'riskli': C.kirmizi, 'sürpriz': C.kirmizi, 'piyasa': C.yazi2 };
const KALKAN = new Path2D('M20 2.5l13.5 5v11.2c0 8.3-5.4 14.6-13.5 18.8C11.9 33.3 6.5 27 6.5 18.7V7.5z');
const YILDIZ = new Path2D('M20 9.8l2.5 5.3 5.8.7-4.3 4 1.1 5.7L20 22.7l-5.1 2.8 1.1-5.7-4.3-4 5.8-.7z');
const sayiTR = (x, d = 2) => x == null ? '–' : Number(x).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
const yuzde = p => p == null ? '–' : '%' + Math.round(p * 100);
const adilOran = p => p > 0 ? sayiTR(Math.min(99, 1 / p)) : '–';
const pRenk = p => p >= 0.7 ? C.yesil : p >= 0.55 ? C.sari : '#fff';
const BUYUK = s => String(s || '').toLocaleUpperCase('tr');

// ---- yardımcılar ------------------------------------------------------------------------
// dar: true → condensed, 'x' → extra-condensed (Archivo'nun genişlik ekseni)
function yt(x, agirlik, boy, aile = FD, dar = false) {
  x.font = `${agirlik} ${boy}px ${aile}`;
  const g = dar === 'x' ? 'extra-condensed' : dar ? 'condensed' : 'normal';
  if ('fontStretch' in x) x.fontStretch = g; else if (dar) x.font = `${g} ${agirlik} ${boy}px ${aile}`;
}
// metin genişliğe sığana kadar puntoyu küçültür; kullanılan puntoyu döner
function sigBoy(x, metin, en, agirlik, boy, enAz, aile = FN, dar = true) {
  let b = boy; yt(x, agirlik, b, aile, dar);
  while (b > enAz && x.measureText(metin).width > en) { b -= 2; yt(x, agirlik, b, aile, dar); }
  return b;
}
function yuvarlak(x, a, b, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath();
}
function satirla(x, metin, en) {
  const out = []; let s = '';
  for (const k of String(metin || '').split(/\s+/).filter(Boolean)) { const t = s ? s + ' ' + k : k; if (x.measureText(t).width <= en || !s) s = t; else { out.push(s); s = k; } }
  if (s) out.push(s); return out;
}
function kirp(x, metin, en) { let s = String(metin || ''); if (x.measureText(s).width <= en) return s; while (s && x.measureText(s + '…').width > en) s = s.slice(0, -1); return s.trimEnd() + '…'; }
// en çok n satır: önce cümle sınırında keser, olmazsa son satır üç noktayla biter
function sigdir(x, metin, en, n) {
  const hepsi = satirla(x, metin, en); if (hepsi.length <= n) return hepsi;
  const cumle = String(metin).split(/(?<=[.!?])\s+/); let al = '';
  for (const c of cumle) { const t = al ? al + ' ' + c : c; if (satirla(x, t, en).length <= n) al = t; else break; }
  if (al) return satirla(x, al, en);
  const sat = hepsi.slice(0, n); sat[n - 1] = kirp(x, hepsi.slice(n - 1).join(' '), en); return sat;
}
const rgb = hex => { const n = parseInt(String(hex).slice(1, 7), 16) || 0; return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const parlaklik = hex => { const [r, g, b] = rgb(hex); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
const ustRenk = hex => parlaklik(hex) > 0.6 ? C.ink : '#fff';
const saydam = (hex, a) => `rgba(${rgb(hex).join(',')},${a})`;
// koyu zeminde kaybolan çok koyu takım rengi (siyah forma) açık griye döner
const blokRengi = hex => parlaklik(hex) < 0.09 ? '#e6e9ef' : hex;
function resimAl(url) {
  if (!url) return Promise.resolve(null);
  return new Promise(res => {
    const im = new Image(); im.crossOrigin = 'anonymous'; im.decoding = 'async';
    const t = setTimeout(() => res(null), 6000);
    im.onload = () => { clearTimeout(t); res(im); }; im.onerror = () => { clearTimeout(t); res(null); };
    im.src = url;
  });
}
async function yaziHazir() {
  if (!document.fonts?.load) return;
  const o = 'BAHİS BAŞKANI ğüşıöçĞÜŞİÖÇ 0123456789%–·';
  await Promise.race([Promise.all([...['500', '600', '700', '800'].map(a => document.fonts.load(`${a} 32px "Schibsted Grotesk"`, o)), document.fonts.load('800 32px Archivo', o), document.fonts.load('700 32px Archivo', o)]), new Promise(r => setTimeout(r, 3000))]).catch(() => {});
}
// yayın grafiği dokusu: ince çapraz çizgiler
function doku(x, a, b, w, h, bas = 0, alfa = 0.055) {
  x.save(); x.beginPath(); x.rect(a, b, w, h); x.clip(); x.lineWidth = 2; x.strokeStyle = `rgba(255,255,255,${alfa})`;
  for (let i = bas - h; i < w + h; i += 22) { x.beginPath(); x.moveTo(a + i, b + h); x.lineTo(a + i + h * 0.36, b); x.stroke(); }
  x.restore();
}

// ---- parçalar -------------------------------------------------------------------------
function marka(x, a, cy, s) {
  x.save(); x.translate(a, cy - s / 2); x.scale(s / 40, s / 40);
  x.fillStyle = '#1b2131'; x.fill(KALKAN); x.strokeStyle = C.acik; x.lineWidth = 2.2; x.lineJoin = 'round'; x.stroke(KALKAN);
  x.fillStyle = C.acik; x.fill(YILDIZ); x.beginPath(); x.moveTo(13.5, 29.2); x.lineTo(26.5, 29.2); x.lineWidth = 2; x.lineCap = 'round'; x.stroke();
  x.restore();
  x.textBaseline = 'middle'; yt(x, 800, Math.round(s * 0.56)); const mx = a + s * 1.2;
  x.fillStyle = '#fff'; x.fillText('BAHİS', mx, cy + 1); x.fillStyle = C.acik; x.fillText('BAŞKANI', mx + x.measureText('BAHİS ').width, cy + 1);
  x.textBaseline = 'alphabetic';
}
function ust(x, v, w, cy) {
  marka(x, 48, cy, 48);
  x.textAlign = 'right'; x.textBaseline = 'middle'; yt(x, 700, 21);
  x.fillStyle = C.yazi2; x.fillText(kirp(x, BUYUK(`${v.lig}  ·  ${v.tarih}`), w * 0.56), w - 48, cy + 1);
  x.textAlign = 'left'; x.textBaseline = 'alphabetic';
}

// iki takımın çapraz blokları, armalar, adlar; ortada beklenen skor rozeti
function sahne(x, v, a, b, w, h, armalar) {
  const re = blokRengi(v.ev.renk), rd = blokRengi(v.dep.renk), kay = h * 0.16;
  x.save(); x.beginPath(); x.rect(a, b, w, h); x.clip();
  x.fillStyle = re; x.fillRect(a, b, w, h);
  x.fillStyle = rd; x.beginPath(); x.moveTo(a + w / 2 + kay, b); x.lineTo(a + w, b); x.lineTo(a + w, b + h); x.lineTo(a + w / 2 - kay, b + h); x.closePath(); x.fill();
  // alttan koyuya inen gölge: adlar her renkte okunsun
  const g = x.createLinearGradient(0, b + h * 0.45, 0, b + h); g.addColorStop(0, 'rgba(11,15,26,0)'); g.addColorStop(1, 'rgba(11,15,26,.55)');
  x.fillStyle = g; x.fillRect(a, b, w, h);
  x.restore();
  doku(x, a, b, w, h);
  x.strokeStyle = C.zemin; x.lineWidth = 10; x.beginPath(); x.moveTo(a + w / 2 + kay, b - 2); x.lineTo(a + w / 2 - kay, b + h + 2); x.stroke();
  const r = Math.min(h * 0.23, w * 0.12), cy = b + h * (w < h ? 0.4 : 0.36);
  [[a + w * 0.24, v.ev, armalar[0]], [a + w * 0.76, v.dep, armalar[1]]].forEach(([cx, t, im]) => {
    x.save(); x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowBlur = 30; x.shadowOffsetY = 10;
    x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fillStyle = '#fff'; x.fill(); x.restore();
    if (im) { const m = r * 1.3, o = Math.min(m / im.naturalWidth, m / im.naturalHeight); x.drawImage(im, cx - im.naturalWidth * o / 2, cy - im.naturalHeight * o / 2, im.naturalWidth * o, im.naturalHeight * o); }
    else { yt(x, 800, Math.round(r * 0.7), FN, true); x.fillStyle = C.ink; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(BUYUK(t.n).slice(0, 3), cx, cy + 2); x.textBaseline = 'alphabetic'; }
    const ad = BUYUK(t.n), boy = sigBoy(x, ad, w * 0.42, 800, Math.min(Math.round(h * 0.135), Math.round(w * 0.075)), 28, FN, true);
    const ny = cy + r + boy * 0.92 + h * 0.035;
    x.save(); x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowBlur = 12; x.fillStyle = '#fff'; x.textAlign = 'center'; x.fillText(ad, cx, ny); x.restore();
    // sıra/rekor ve form noktaları
    const fm = [...(t.form || '')].slice(0, 5), d = Math.round(Math.min(h * 0.034, w * 0.017)), ara = d * 0.5;
    yt(x, 700, Math.round(Math.min(h * 0.046, w * 0.022))); const alt = t.alt || '', aw = alt ? x.measureText(alt).width + d * 0.8 : 0, fw = fm.length ? fm.length * (d + ara) - ara : 0;
    let sx = cx - (aw + fw) / 2; const fy = ny + Math.min(h * 0.08, w * 0.04);
    x.textAlign = 'left'; x.fillStyle = 'rgba(255,255,255,.9)'; if (alt) { x.fillText(alt, sx, fy); sx += aw; }
    for (const c of fm) { x.beginPath(); x.arc(sx + d / 2, fy - d * 0.4, d / 2, 0, Math.PI * 2); x.fillStyle = c === 'G' ? '#22c06d' : c === 'M' ? '#f0474c' : '#aab2c0'; x.fill(); x.lineWidth = 2.5; x.strokeStyle = 'rgba(255,255,255,.85)'; x.stroke(); sx += d + ara; }
  });
  // skor rozeti: iki armanın arasındaki boşluğa sığar
  const skor = `${v.bek.h}–${v.bek.a}`, bosluk = w * 0.52 - 2 * r - 36;
  const sb = sigBoy(x, skor, bosluk - 48, 800, Math.round(h * 0.26), 40, FN, 'x'), sw = Math.min(bosluk, x.measureText(skor).width + 56), lb = Math.max(14, Math.round(sb * 0.16)), shh = sb * 1.2 + lb + 18;
  const sx0 = a + w / 2 - sw / 2, sy0 = cy - shh * 0.5;
  x.save(); x.shadowColor = 'rgba(0,0,0,.4)'; x.shadowBlur = 28; x.shadowOffsetY = 10; yuvarlak(x, sx0, sy0, sw, shh, 16); x.fillStyle = C.zemin; x.fill(); x.restore();
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; yt(x, 800, sb, FN, 'x'); x.fillText(skor, a + w / 2, sy0 + 10 + sb * 0.5);
  yt(x, 700, lb); x.fillStyle = C.acik; x.fillText(BUYUK(v.bek.ad), a + w / 2, sy0 + shh - 10 - lb * 0.5);
  x.textAlign = 'left'; x.textBaseline = 'alphabetic';
}

// bloklar: { yuk(en) → yükseklik, ciz(a, b, en, h), tam? } — tam olanlar kenardan kenara uzanır
function olasilikBlok(x, v) {
  const n = v.olas.length, enY = Math.max(...v.olas.map(q => q.p));
  return {
    yuk: () => 176,
    ciz(a, b, en) {
      const sut = en / n;
      v.olas.forEach((o, i) => {
        const tx = i === 0 ? a : i === n - 1 ? a + en : a + sut * i + sut / 2, ilk = o.p === enY;
        x.textAlign = i === 0 ? 'left' : i === n - 1 ? 'right' : 'center';
        yt(x, 800, 104, FN, 'x'); x.fillStyle = ilk ? '#fff' : '#7d859a'; x.fillText(yuzde(o.p), tx, b + 92);
        yt(x, 700, 21); x.fillStyle = ilk ? '#fff' : C.soluk; x.fillText(kirp(x, BUYUK(o.ad), sut - 16), tx, b + 128);
        if (o.idd) { yt(x, 600, 20); x.fillStyle = C.soluk; x.fillText(`iddaa ${sayiTR(o.idd)}`, tx, b + 156); }
      });
      // oran şeridi, takım renklerinde
      const top = v.olas.reduce((s, o) => s + o.p, 0) || 1, ara = 4; let sx = a;
      v.olas.forEach(o => { const wd = (en - ara * (n - 1)) * o.p / top; yuvarlak(x, sx, b + 166, Math.max(wd, 6), 10, 5); x.fillStyle = o.renk === '#d5dae3' ? '#4b5367' : blokRengi(o.renk); x.fill(); sx += wd + ara; });
      x.textAlign = 'left';
    },
  };
}
// Başkan'ın seçimi: elektrik mavisi blok, dev yazı ve dev yüzde
function anaSecimBlok(x, v) {
  const s = v.secimler[0]; if (!s) return null; let sat, boy, pw;
  return {
    tam: true,
    yuk(en) {
      yt(x, 800, 124, FN, 'x'); pw = x.measureText(yuzde(s.p)).width;
      const ic = en - 96 - pw - 40, metin = BUYUK(s.label);
      for (boy = 86; ; boy -= 4) { yt(x, 800, boy, FN, true); sat = satirla(x, metin, ic); if ((sat.length <= 2 && sat.every(t => x.measureText(t).width <= ic)) || boy <= 50) break; }
      if (sat.length > 2) sat = [sat[0], kirp(x, sat.slice(1).join(' '), ic)];
      return 96 + sat.length * boy * 0.96 + 40;
    },
    ciz(a, b, en, h) {
      x.fillStyle = C.vurgu; x.fillRect(a, b, en, h); doku(x, a, b, en, h, en * 0.55, 0.08);
      const p = 48; yt(x, 800, 21); x.fillStyle = 'rgba(255,255,255,.82)'; x.fillText('BAŞKANIN SEÇİMİ', a + p, b + 56);
      if (s.tag) { const tx = a + p + x.measureText('BAŞKANIN SEÇİMİ').width + 16, t = BUYUK(s.tag); yt(x, 800, 17); const tw = x.measureText(t).width + 22; yuvarlak(x, tx, b + 34, tw, 30, 7); x.fillStyle = '#fff'; x.fill(); x.fillStyle = C.vurgu; x.fillText(t, tx + 11, b + 55); }
      yt(x, 800, boy, FN, true); x.fillStyle = '#fff'; let y = b + 96 + boy * 0.78;
      for (const t of sat) { x.fillText(t, a + p, y); y += boy * 0.96; }
      x.textAlign = 'right'; const sag = a + en - p, my = b + 40 + (h - 40) / 2;
      yt(x, 800, 124, FN, 'x'); x.fillText(yuzde(s.p), sag, my + 26);
      yt(x, 600, 21); x.fillStyle = 'rgba(255,255,255,.88)';
      x.fillText(`adil oran ${adilOran(s.p)}${s.idd ? `  ·  iddaa ${sayiTR(s.idd)}` : ''}`, sag, my + 64);
      x.textAlign = 'left';
    },
  };
}
function hukumBlok(x, v, maxSat) {
  let sat;
  return {
    yuk(en) { yt(x, 500, 29); sat = sigdir(x, v.hukum, en, maxSat); return sat.length ? 46 + sat.length * 41 : 0; },
    ciz(a, b) {
      x.fillStyle = C.vurgu; x.fillRect(a, b + 2, 6, 20);
      yt(x, 800, 21); x.fillStyle = '#fff'; x.fillText('BAŞKANIN HÜKMÜ', a + 18, b + 20);
      if (v.rozet) { const [rt, rr] = v.rozet, tx = a + 18 + x.measureText('BAŞKANIN HÜKMÜ').width + 16, t = BUYUK(rt); yt(x, 800, 16); const tw = x.measureText(t).width + 20; yuvarlak(x, tx, b - 1, tw, 28, 7); x.fillStyle = rr === '#2f54ff' ? C.vurgu : rr === '#0c9a58' ? '#14955a' : '#e0383c'; x.fill(); x.fillStyle = '#fff'; x.fillText(t, tx + 10, b + 19); }
      yt(x, 500, 29); x.fillStyle = C.yazi2; let y = b + 46 + 30;
      for (const s of sat) { x.fillText(s, a, y); y += 41; }
    },
  };
}
function digerSecimBlok(x, v, n) {
  const xs = v.secimler.slice(1, 1 + n); if (!xs.length) return null; const rh = 74;
  return {
    yuk: () => xs.length * rh,
    ciz(a, b, en) {
      xs.forEach((s, i) => {
        const y = b + i * rh, my = y + rh / 2; x.fillStyle = C.cizgi; x.fillRect(a, y, en, 2);
        x.textBaseline = 'middle'; x.textAlign = 'right'; let sag = a + en;
        if (s.idd) { yt(x, 600, 20); const t = `iddaa ${sayiTR(s.idd)}`; x.fillStyle = C.soluk; x.fillText(t, sag, my + 2); sag -= x.measureText(t).width + 18; }
        yt(x, 600, 20); x.fillStyle = C.soluk; const ad = `adil ${adilOran(s.p)}`; x.fillText(ad, sag, my + 2); sag -= x.measureText(ad).width + 20;
        yt(x, 800, 54, FN, 'x'); x.fillStyle = pRenk(s.p); x.fillText(yuzde(s.p), sag, my + 3); sag -= x.measureText(yuzde(s.p)).width + 26;
        x.textAlign = 'left'; let lx = a;
        if (s.tag) { const r = ETIKET[s.tag] || C.yazi2, t = BUYUK(s.tag); yt(x, 800, 15); const tw = x.measureText(t).width + 18; yuvarlak(x, lx, my - 14, tw, 28, 7); x.fillStyle = saydam(r, 0.16); x.fill(); x.fillStyle = r; x.fillText(t, lx + 9, my + 1); lx += tw + 16; }
        yt(x, 650, 29); x.fillStyle = '#fff'; x.fillText(kirp(x, s.label, sag - lx), lx, my + 1);
        x.textBaseline = 'alphabetic';
      });
    },
  };
}
function sayiBlok(x, v) {
  const xs = v.sayilar.filter(s => s && s[1] != null).slice(0, 4); if (!xs.length) return null;
  return {
    yuk: () => 124,
    ciz(a, b, en) {
      x.fillStyle = C.cizgi; x.fillRect(a, b, en, 2);
      const kw = en / xs.length;
      xs.forEach(([ad, deger, alt], i) => {
        const kx = a + i * kw + (i ? 26 : 0), ken = kw - (i ? 26 : 0) - 12;
        if (i) { x.fillStyle = C.cizgi; x.fillRect(a + i * kw, b + 28, 2, 80); }
        yt(x, 700, 19); x.fillStyle = C.soluk; x.fillText(kirp(x, BUYUK(ad), ken), kx, b + 52);
        sigBoy(x, deger, ken, 800, 64, 34, FN, 'x'); x.fillStyle = '#fff'; x.fillText(deger, kx, b + 112);
        if (alt) { const dw = x.measureText(deger).width; yt(x, 600, 18); x.fillStyle = C.soluk; const t = kirp(x, alt, ken - dw - 10); if (t.length > 2) x.fillText(t, kx + dw + 10, b + 112); }
      });
    },
  };
}
function notBlok(x, v, n) {
  const xs = v.notlar.slice(0, n); if (!xs.length) return null; let sat;
  return {
    yuk(en) { yt(x, 500, 25); sat = xs.map(t => sigdir(x, t, en - 26, 2)); return 46 + sat.reduce((s, l) => s + l.length * 35 + 12, 0); },
    ciz(a, b) {
      x.fillStyle = C.vurgu; x.fillRect(a, b + 2, 6, 20);
      yt(x, 800, 21); x.fillStyle = '#fff'; x.fillText('ANALİZ', a + 18, b + 20);
      yt(x, 500, 25); let y = b + 46 + 28;
      for (const l of sat) { x.fillStyle = C.acik; x.fillRect(a, y - 17, 8, 8); x.fillStyle = C.yazi2; for (const s of l) { x.fillText(s, a + 26, y); y += 35; } y += 12; }
    },
  };
}
// ---- ek bloklar: tercih profilleri, karşılaştırma, en olası skorlar -----------------------
const PRENK = { banko: C.yesil, dengeli: C.acik, surpriz: C.kirmizi };
// koyu zeminde takım rengi: çok koyuysa beyaza doğru açılır
function acikRenk(hex) {
  let [r, g, b] = rgb(blokRengi(hex));
  for (let i = 0; i < 12 && (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 < 0.3; i++) { r += (255 - r) * 0.18; g += (255 - g) * 0.18; b += (255 - b) * 0.18; }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}
function baslik(x, a, b, metin) { x.fillStyle = C.vurgu; x.fillRect(a, b + 2, 6, 20); yt(x, 800, 21); x.fillStyle = '#fff'; x.fillText(metin, a + 18, b + 20); }
function profilBlok(x, v, n = 3) {
  const ps = (v.profiller || []).slice(0, 3); if (!ps.length) return null;
  const sat = Math.min(n, Math.max(...ps.map(q => q.xs.length))), rh = 58, bas = 54;
  return {
    yuk: () => bas + sat * rh + 8,
    ciz(a, b, en, h) {
      const ara = 14, kw = (en - ara * (ps.length - 1)) / ps.length;
      ps.forEach((q, i) => {
        const kx = a + i * (kw + ara), r = PRENK[q.id] || C.acik, ic = kw - 36;
        yuvarlak(x, kx, b, kw, h, 12); x.fillStyle = 'rgba(255,255,255,.045)'; x.fill();
        x.save(); yuvarlak(x, kx, b, kw, h, 12); x.clip(); x.fillStyle = r; x.fillRect(kx, b, kw, 5); x.restore();
        yt(x, 800, 25, FN, true); x.fillStyle = r; x.fillText(BUYUK(q.ad), kx + 18, b + 40);
        q.xs.slice(0, sat).forEach((s, j) => {
          const y = b + bas + j * rh, my = y + rh / 2;
          if (j) { x.fillStyle = C.cizgi; x.fillRect(kx + 18, y, ic, 1.5); }
          x.textBaseline = 'middle'; x.textAlign = 'right'; yt(x, 800, 42, FN, 'x'); x.fillStyle = pRenk(s.p);
          const pt = yuzde(s.p); x.fillText(pt, kx + kw - 18, my + 2); const lw = ic - x.measureText(pt).width - 12;
          x.textAlign = 'left'; sigBoy(x, s.label, lw, 650, 22, 17, FD, false); x.fillStyle = '#fff'; x.fillText(kirp(x, s.label, lw), kx + 18, my - 10);
          yt(x, 500, 16); x.fillStyle = C.soluk; x.fillText(kirp(x, `adil ${adilOran(s.p)}${s.idd ? '  ·  iddaa ' + sayiTR(s.idd) : ''}`, lw), kx + 18, my + 15);
          x.textBaseline = 'alphabetic';
        });
      });
    },
  };
}
function aynaBlok(x, v, n = 6) {
  const xs = (v.ayna || []).slice(0, n); if (!xs.length) return null; const rh = 50, bas = 46;
  return {
    yuk: () => bas + xs.length * rh,
    ciz(a, b, en) {
      baslik(x, a, b, 'KARŞILAŞTIRMA');
      const re = acikRenk(v.ev.renk), rd = acikRenk(v.dep.renk);
      x.textAlign = 'right'; yt(x, 800, 17); const dw = x.measureText(BUYUK(v.dep.n)).width;
      x.fillStyle = rd; x.fillText(kirp(x, BUYUK(v.dep.n), en * 0.3), a + en, b + 19); x.fillStyle = re; x.fillText(kirp(x, BUYUK(v.ev.n), en * 0.3) + '  ·', a + en - Math.min(dw, en * 0.3) - 10, b + 19);
      xs.forEach(([ad, p, q, ps, qs], i) => {
        const y = b + bas + i * rh, vw = 84, bx = a + vw, bw = en - 2 * vw, t = (p + q) || 1, by = y + 33;
        x.textAlign = 'center'; yt(x, 600, 16); x.fillStyle = C.soluk; x.fillText(ad, a + en / 2, y + 18);
        yt(x, 800, 36, FN, 'x'); x.fillStyle = '#fff'; x.textAlign = 'left'; x.fillText(ps, a, by + 12); x.textAlign = 'right'; x.fillText(qs, a + en, by + 12);
        const w1 = Math.max(6, (bw - 4) * p / t);
        yuvarlak(x, bx, by - 6, w1, 12, 6); x.fillStyle = re; x.fill();
        yuvarlak(x, bx + w1 + 4, by - 6, Math.max(6, bw - 4 - w1), 12, 6); x.fillStyle = rd; x.fill();
        x.textAlign = 'left';
      });
    },
  };
}
function skorBlok(x, v) {
  const xs = (v.skorlar || []).slice(0, 6); if (!xs.length) return null; const bas = 46, kh = 96, ara = 10;
  return {
    yuk: () => bas + Math.ceil(xs.length / 3) * (kh + ara) - ara,
    ciz(a, b, en) {
      baslik(x, a, b, 'EN OLASI SKORLAR');
      const kw = (en - 2 * ara) / 3;
      xs.forEach((s, i) => {
        const kx = a + (i % 3) * (kw + ara), ky = b + bas + Math.floor(i / 3) * (kh + ara);
        yuvarlak(x, kx, ky, kw, kh, 10); x.fillStyle = i ? 'rgba(255,255,255,.045)' : saydam(C.vurgu, 0.3); x.fill();
        if (!i) { x.lineWidth = 2; x.strokeStyle = C.vurgu; x.stroke(); }
        x.textAlign = 'center'; yt(x, 800, 50, FN, 'x'); x.fillStyle = '#fff'; x.fillText(s.k.replace('-', '–'), kx + kw / 2, ky + 56);
        yt(x, 600, 18); x.fillStyle = i ? C.soluk : C.acik; x.fillText(yuzde(s.p), kx + kw / 2, ky + 82); x.textAlign = 'left';
      });
    },
  };
}
// iki bloğu yan yana dizer; biri yoksa öteki tek başına tam genişlik alır
function ikiliBlok(sol, sag, oran = 0.58, ara = 32) {
  if (!sol || !sag) return sol || sag;
  let w1, w2;
  return {
    yuk(en) { w1 = (en - ara) * oran; w2 = en - ara - w1; return Math.max(sol.yuk(w1), sag.yuk(w2)); },
    ciz(a, b, en, h) { sol.ciz(a, b, w1, h); sag.ciz(a + w1 + ara, b, w2, h); },
  };
}
function alt(x, v, w, b, h, cy) {
  x.fillStyle = '#060912'; x.fillRect(0, b, w, h);
  x.textBaseline = 'middle'; yt(x, 800, 25); x.fillStyle = '#fff'; x.fillText('ALGOWAI.SHOP', 48, cy);
  x.textAlign = 'right'; yt(x, 500, 19); x.fillStyle = C.soluk;
  x.fillText(kirp(x, v.uyari ? '18+ · Bu ligde model zayıf; olasılıklar kaba göstergedir.' : '18+ · Olasılıklar istatistik modelidir, kazanç garantisi değildir.', w * 0.62), w - 48, cy);
  x.textAlign = 'left'; x.textBaseline = 'alphabetic';
}
// blokları dikey dizer: öncelik sırasıyla sığanı alır, sığmayanı atlar; kalan boşluğu aralara paylaştırır.
// aynı grup adını taşıyanlar aynı bloğun kısa/uzun halleridir: en çok biri alınır
function yerlestir(bloklar, a, b, en, yer, ara, tamA, tamEn) {
  const xs = bloklar.filter(s => s && s[0]).map(([s, o, g]) => ({ s, o, g, h: s.yuk(s.tam ? tamEn : en) })).filter(q => q.h > 0);
  const al = new Set(), gr = new Set(); let top = 0;
  for (const q of [...xs].sort((p, r) => r.o - p.o)) { const ek = q.h + (al.size ? ara : 0); if ((!q.g || !gr.has(q.g)) && top + ek <= yer) { top += ek; al.add(q); if (q.g) gr.add(q.g); } }
  const ss = xs.filter(q => al.has(q)), ek = Math.min(Math.max(0, yer - top) / (ss.length + 1), ara * 1.5);
  let y = b + ek; for (const q of ss) { q.s.ciz(q.s.tam ? tamA : a, y, q.s.tam ? tamEn : en, q.h); y += q.h + ara + ek; }
}

export async function tabloCiz(v, bicim) {
  const B = BICIMLER.find(b => b.id === bicim) || BICIMLER[0];
  await yaziHazir();
  const armalar = await Promise.all([resimAl(v.ev.logo), resimAl(v.dep.logo)]);
  const cv = document.createElement('canvas'); cv.width = B.w; cv.height = B.h;
  const x = cv.getContext('2d'); x.fillStyle = C.zemin; x.fillRect(0, 0, B.w, B.h);
  if (B.id === 'yatay') {
    // solda sahne ve altında karşılaştırma; sağda olasılıklar, seçim, profiller
    const ustH = 84, altH = 72, solW = 760, govde = B.h - ustH - altH, ay = aynaBlok(x, v, 5), ayH = ay ? ay.yuk(solW - 96) : 0;
    ust(x, v, B.w, ustH / 2);
    sahne(x, v, 0, ustH, solW, govde - (ay ? ayH + 48 : 0), armalar);
    if (ay) ay.ciz(48, ustH + govde - ayH - 22, solW - 96, ayH);
    yerlestir([[olasilikBlok(x, v), 8], [anaSecimBlok(x, v), 9], [profilBlok(x, v, 3), 7, 'p'], [profilBlok(x, v, 2), 6.9, 'p'], [hukumBlok(x, v, 2), 5], [skorBlok(x, v), 4], [sayiBlok(x, v), 3], [digerSecimBlok(x, v, 2), 2]], solW + 48, ustH + 6, B.w - solW - 96, govde - 12, 18, solW, B.w - solW);
    alt(x, v, B.w, B.h - altH, altH, B.h - altH / 2);
  } else {
    // hikâyede Instagram'ın üst (profil) ve alt (yanıt) arayüzü yaklaşık 220 pikseli örter: marka ve alt yazı o bölgenin dışında
    const hik = B.id === 'hikaye', ustH = hik ? 220 : 92, altH = hik ? 204 : 78, sahneH = hik ? 400 : 330;
    ust(x, v, B.w, hik ? ustH - 58 : ustH / 2);
    sahne(x, v, 0, ustH, B.w, sahneH, armalar);
    const bas = ustH + sahneH + 16;
    yerlestir([
      [olasilikBlok(x, v), 8], [anaSecimBlok(x, v), 9], [profilBlok(x, v, 3), 7, 'p'], [profilBlok(x, v, 2), 6.9, 'p'],
      [ikiliBlok(aynaBlok(x, v, hik ? 6 : 5), skorBlok(x, v)), 6, 'a'], [ikiliBlok(aynaBlok(x, v, 3), skorBlok(x, v)), 5.9, 'a'], [hukumBlok(x, v, hik ? 3 : 2), 5],
      [sayiBlok(x, v), 3], [digerSecimBlok(x, v, 2), 2], hik ? [notBlok(x, v, 2), 1] : null,
    ], 48, bas, B.w - 96, B.h - altH - bas - 10, 22, 0, B.w);
    alt(x, v, B.w, B.h - altH, altH, hik ? B.h - altH + 58 : B.h - altH / 2);
  }
  return cv;
}

// ---- sekme: biçim seçimi, önizleme, indir ve paylaş -----------------------------------------
const dosyaAdi = (v, b) => `bahis-baskani-${[v.ev.n, v.dep.n].map(s => s.toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')).join('-')}-${b}.png`;
export function tabloKur(kok, v) {
  let b = 'gonderi'; try { b = localStorage.getItem('bb-tablo') || b; } catch { /* özel sekme */ }
  if (!BICIMLER.some(q => q.id === b)) b = 'gonderi';
  kok.innerHTML = `<div class="tb-onizleme yukleniyor" aria-live="polite"><p class="soluk">Görsel hazırlanıyor…</p></div>
    <div class="tb-yan">
      <h3>Biçim</h3>
      <div class="tb-bicim" role="radiogroup" aria-label="Görsel biçimi">${BICIMLER.map(q => `<button type="button" role="radio" aria-checked="false" data-bicim="${q.id}"><b>${q.ad}</b><small>${q.alt} · ${q.w}×${q.h}</small></button>`).join('')}</div>
      <div class="tb-eylem"><button type="button" class="tb-paylas" data-tpaylas hidden>Paylaş</button><a class="tb-indir" data-tindir aria-disabled="true">PNG indir</a></div>
      <p class="soluk tb-not">Görsel bu cihazda oluşturulur. Telefonda “Paylaş” ile doğrudan Instagram'a ya da X'e gönderebilirsin; bilgisayarda indirip yükle. iddaa oranları sayfa açıldığı andaki bültenden gelir.</p>
    </div>`;
  const durum = { url: null, dosya: null, sira: 0 };
  async function ciz(bicim) {
    const no = ++durum.sira; try { localStorage.setItem('bb-tablo', bicim); } catch { /* özel sekme */ }
    for (const q of kok.querySelectorAll('[data-bicim]')) q.setAttribute('aria-checked', String(q.dataset.bicim === bicim));
    const on = kok.querySelector('.tb-onizleme'), ind = kok.querySelector('[data-tindir]'), pay = kok.querySelector('[data-tpaylas]');
    on.classList.add('yukleniyor'); ind.setAttribute('aria-disabled', 'true');
    const cv = await tabloCiz(v, bicim); if (no !== durum.sira || !kok.isConnected) return;
    cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', `${v.ev.n} – ${v.dep.n} paylaşım tablosu`);
    on.replaceChildren(cv); on.classList.remove('yukleniyor'); on.dataset.bicim = bicim;
    const blob = await new Promise(r => cv.toBlob(r, 'image/png')); if (!blob || no !== durum.sira) return;
    if (durum.url) URL.revokeObjectURL(durum.url);
    durum.url = URL.createObjectURL(blob); durum.dosya = new File([blob], dosyaAdi(v, bicim), { type: 'image/png' });
    ind.href = durum.url; ind.download = durum.dosya.name; ind.removeAttribute('aria-disabled');
    pay.hidden = !(navigator.canShare && navigator.canShare({ files: [durum.dosya] }));
  }
  kok.addEventListener('click', e => {
    const q = e.target.closest('[data-bicim]'); if (q) { ciz(q.dataset.bicim); return; }
    if (e.target.closest('[data-tpaylas]') && durum.dosya) navigator.share({ files: [durum.dosya], title: `${v.ev.n} – ${v.dep.n} · Bahis Başkanı` }).catch(() => {});
  });
  ciz(b);
}
