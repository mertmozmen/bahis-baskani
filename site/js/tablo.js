// Bahis Başkanı — paylaşım tablosu: maçın analizini Instagram ve X için PNG olarak çizer.
// Görsel tarayıcıda, canvas ile üretilir; sunucuya hiçbir şey gönderilmez.
// Dil sitenin "maç gecesi yayını" teması: koyu üst bant, iki takım rengine bölünen şerit,
// beyaz diskte arma, dar Archivo rakamlar, Schibsted Grotesk yazılar.

const C = {
  zemin: '#eceff4', panel: '#ffffff', panel2: '#f3f5f9', cizgi: '#e1e5ec', yazi: '#0f1320', yazi2: '#384052', soluk: '#667085',
  vurgu: '#2f54ff', acik: '#8aa2ff', yesil: '#0c9a58', sari: '#c27c00', kirmizi: '#e0383c', mavi: '#2f6fe0', murekkep: '#0f1320', cx: '#d5dae3',
};
const FD = '"Schibsted Grotesk", system-ui, sans-serif', FN = 'Archivo, system-ui, sans-serif';
export const BICIMLER = [
  { id: 'gonderi', ad: 'Instagram gönderi', alt: '4:5 · X\'te de tam görünür', w: 1080, h: 1350 },
  { id: 'hikaye', ad: 'Instagram hikâye', alt: '9:16', w: 1080, h: 1920 },
  { id: 'yatay', ad: 'X (Twitter) yatay', alt: '16:9', w: 1600, h: 900 },
];
const ETIKET = { 'güvenli': ['yesil', 'rgba(12,154,88,.12)'], 'öne çıkan': ['vurgu', 'rgba(47,84,255,.11)'], 'riskli': ['kirmizi', 'rgba(224,56,60,.11)'], 'sürpriz': ['kirmizi', 'rgba(224,56,60,.11)'], 'piyasa': ['yazi2', 'rgba(56,64,82,.09)'] };
const KALKAN = new Path2D('M20 2.5l13.5 5v11.2c0 8.3-5.4 14.6-13.5 18.8C11.9 33.3 6.5 27 6.5 18.7V7.5z');
const YILDIZ = new Path2D('M20 9.8l2.5 5.3 5.8.7-4.3 4 1.1 5.7L20 22.7l-5.1 2.8 1.1-5.7-4.3-4 5.8-.7z');
const sayiTR = (x, d = 2) => x == null ? '–' : Number(x).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
const yuzde = p => p == null ? '–' : '%' + Math.round(p * 100);
const adilOran = p => p > 0 ? sayiTR(Math.min(99, 1 / p)) : '–';
const pRenk = p => p >= 0.7 ? C.yesil : p >= 0.55 ? C.sari : C.yazi2;

// ---- yardımcılar ------------------------------------------------------------------------
function yaziTipi(x, agirlik, boy, aile = FD, dar = false) {
  x.font = `${agirlik} ${boy}px ${aile}`;
  if ('fontStretch' in x) x.fontStretch = dar ? 'condensed' : 'normal';
}
function yuvarlak(x, a, b, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath();
}
function satirla(x, metin, en) {
  const out = []; let s = '';
  for (const k of String(metin || '').split(/\s+/).filter(Boolean)) {
    const t = s ? s + ' ' + k : k;
    if (x.measureText(t).width <= en || !s) s = t; else { out.push(s); s = k; }
  }
  if (s) out.push(s);
  return out;
}
// metni en çok n satıra sığdırır: önce cümle sınırında keser, olmazsa son satırı üç noktayla bitirir
function sigdir(x, metin, en, n) {
  const hepsi = satirla(x, metin, en); if (hepsi.length <= n) return hepsi;
  const cumle = String(metin).split(/(?<=[.!?])\s+/); let al = '';
  for (const c of cumle) { const t = al ? al + ' ' + c : c; if (satirla(x, t, en).length <= n) al = t; else break; }
  if (al) return satirla(x, al, en);
  const sat = hepsi.slice(0, n); let son = sat[n - 1];
  while (son && x.measureText(son + '…').width > en) son = son.replace(/\s*\S+$/, '');
  sat[n - 1] = (son || '') + '…'; return sat;
}
function kirp(x, metin, en) { let s = String(metin || ''); if (x.measureText(s).width <= en) return s; while (s && x.measureText(s + '…').width > en) s = s.slice(0, -1); return s.trimEnd() + '…'; }
const parlaklik = hex => { const n = parseInt(hex.slice(1), 16); return (0.2126 * (n >> 16 & 255) + 0.7152 * (n >> 8 & 255) + 0.0722 * (n & 255)) / 255; };
const ustRenk = hex => parlaklik(hex) > 0.62 ? C.yazi : '#ffffff';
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
  const ornek = 'BAHİS BAŞKANI ğüşıöçĞÜŞİÖÇ 0123456789%–·';
  await Promise.race([
    Promise.all(['400', '600', '700', '800'].map(a => document.fonts.load(`${a} 32px "Schibsted Grotesk"`, ornek)).concat(document.fonts.load('700 32px Archivo', ornek))),
    new Promise(r => setTimeout(r, 3000)),
  ]).catch(() => {});
}

// ---- parçalar -------------------------------------------------------------------------
function ustBant(x, v, a, b, w, h, k, cy = b + h / 2) {
  x.fillStyle = C.murekkep; x.fillRect(a, b, w, h);
  const p = 48 * k, s = 46 * k / 40;
  x.save(); x.translate(a + p, cy - 20 * s); x.scale(s, s);
  x.fillStyle = '#1b2131'; x.fill(KALKAN); x.strokeStyle = C.acik; x.lineWidth = 2.2; x.lineJoin = 'round'; x.stroke(KALKAN);
  x.fillStyle = C.acik; x.fill(YILDIZ); x.beginPath(); x.moveTo(13.5, 29.2); x.lineTo(26.5, 29.2); x.lineWidth = 2; x.lineCap = 'round'; x.stroke();
  x.restore();
  x.textBaseline = 'middle'; yaziTipi(x, 800, 27 * k);
  const mx = a + p + 58 * k; x.fillStyle = '#fff'; x.fillText('BAHİS', mx, cy + 1);
  x.fillStyle = C.acik; x.fillText('BAŞKANI', mx + x.measureText('BAHİS ').width, cy + 1);
  x.textAlign = 'right';
  yaziTipi(x, 650, 24 * k); x.fillStyle = '#fff'; x.fillText(kirp(x, v.lig, w * 0.42), a + w - p, cy - 15 * k);
  yaziTipi(x, 500, 21 * k); x.fillStyle = '#a3acc0'; x.fillText(v.tarih, a + w - p, cy + 16 * k);
  x.textAlign = 'left'; x.textBaseline = 'alphabetic';
}

// iki takım rengine 110 derece açıyla bölünen şerit + disklerde armalar + adlar + beklenen skor
function karsilasma(x, v, a, b, w, k, armalar) {
  const dar = w < 900, bh = (dar ? 150 : 148) * k, r = (dar ? 60 : 70) * k, cx1 = a + w * 0.22, cx2 = a + w * 0.78, cy = b + bh, kay = bh * Math.tan(20 * Math.PI / 180) / 2;
  x.save(); x.beginPath(); x.rect(a, b, w, bh); x.clip();
  x.fillStyle = v.ev.renk; x.fillRect(a, b, w, bh);
  x.fillStyle = v.dep.renk; x.beginPath(); x.moveTo(a + w / 2 + kay, b); x.lineTo(a + w, b); x.lineTo(a + w, b + bh); x.lineTo(a + w / 2 - kay, b + bh); x.closePath(); x.fill();
  x.restore();
  // diskler
  for (const [cx, t, im] of [[cx1, v.ev, armalar[0]], [cx2, v.dep, armalar[1]]]) {
    x.save(); x.shadowColor = 'rgba(15,19,32,.22)'; x.shadowBlur = 22 * k; x.shadowOffsetY = 6 * k;
    x.beginPath(); x.arc(cx, cy, r + 6 * k, 0, Math.PI * 2); x.fillStyle = '#fff'; x.fill(); x.restore();
    if (im) {
      const m = r * 1.22, o = Math.min(m / im.naturalWidth, m / im.naturalHeight), iw = im.naturalWidth * o, ih = im.naturalHeight * o;
      x.drawImage(im, cx - iw / 2, cy - ih / 2, iw, ih);
    } else {
      yaziTipi(x, 800, 44 * k); x.fillStyle = C.yazi2; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText((t.n || '?').slice(0, 2).toUpperCase(), cx, cy + 2); x.textAlign = 'left'; x.textBaseline = 'alphabetic';
    }
  }
  // adlar, sıra/rekor, form
  const adEn = w * (dar ? 0.34 : 0.38); let enAlt = cy + r;
  for (const [cx, t] of [[cx1, v.ev], [cx2, v.dep]]) {
    yaziTipi(x, 700, (dar ? 30 : 36) * k); x.fillStyle = C.yazi; x.textAlign = 'center';
    const sat = sigdir(x, t.n, adEn, 2); let y = cy + r + 48 * k;
    for (const s of sat) { x.fillText(s, cx, y); y += 40 * k; }
    y += 2 * k;
    const fm = [...(t.form || '')].slice(0, 5), d = 15 * k, ara = 7 * k;
    yaziTipi(x, 500, 22 * k); x.fillStyle = C.soluk;
    const alt = t.alt || '', aw = alt ? x.measureText(alt).width + 14 * k : 0, fw = fm.length ? fm.length * d + (fm.length - 1) * ara : 0;
    let sx = cx - (aw + fw) / 2;
    if (alt) { x.textAlign = 'left'; x.fillText(alt, sx, y); sx += aw; }
    for (const c of fm) { x.beginPath(); x.arc(sx + d / 2, y - 8 * k, d / 2, 0, Math.PI * 2); x.fillStyle = c === 'G' ? C.yesil : c === 'M' ? C.kirmizi : '#94a59a'; x.fill(); sx += d + ara; }
    x.textAlign = 'left'; enAlt = Math.max(enAlt, y + 8 * k);
  }
  // ortada beklenen skor
  const ox = a + w / 2, oy = cy + (dar ? 44 : 60) * k;
  yaziTipi(x, 700, (dar ? 66 : 92) * k, FN, true); x.fillStyle = C.yazi; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(`${v.bek.h}–${v.bek.a}`, ox, oy);
  yaziTipi(x, 500, 21 * k); x.fillStyle = C.soluk; x.textBaseline = 'alphabetic'; x.fillText(v.bek.ad, ox, oy + (dar ? 50 : 64) * k);
  x.textAlign = 'left';
  return enAlt;
}

// olasılık çubuğu: her parça kendi takımının renginde, altında ad ve iddaa oranı
function olasilikCubugu(x, v, a, b, w, k) {
  const h = 58 * k, ara = 4 * k, n = v.olas.length, enAz = 92 * k;
  const top = v.olas.reduce((s, o) => s + o.p, 0) || 1;
  let ws = v.olas.map(o => Math.max(enAz, (w - ara * (n - 1)) * o.p / top));
  const fazla = ws.reduce((s, q) => s + q, 0) + ara * (n - 1) - w; if (fazla > 0) { const ac = ws.map(q => Math.max(0, q - enAz)), ta = ac.reduce((s, q) => s + q, 0) || 1; ws = ws.map((q, i) => q - fazla * ac[i] / ta); }
  let sx = a; const en = Math.max(...v.olas.map(o => o.p));
  x.save(); yuvarlak(x, a, b, w, h, 14 * k); x.clip();
  v.olas.forEach((o, i) => {
    x.fillStyle = o.renk; x.fillRect(sx, b, ws[i], h);
    yaziTipi(x, 700, 34 * k, FN, true); x.fillStyle = ustRenk(o.renk); x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(yuzde(o.p), sx + ws[i] / 2, b + h / 2 + 1); sx += ws[i] + ara;
  });
  x.restore();
  sx = a; let y = b + h + 34 * k;
  v.olas.forEach((o, i) => {
    const mx = sx + ws[i] / 2; x.textAlign = i === 0 ? 'left' : i === n - 1 ? 'right' : 'center';
    const tx = i === 0 ? sx : i === n - 1 ? sx + ws[i] : mx;
    // ad ve iddaa oranı tek satırda: "MS 1  iddaa 1,75"
    yaziTipi(x, 500, 20 * k); const it = o.idd ? `iddaa ${sayiTR(o.idd)}` : '', iw = it ? x.measureText(it).width + 12 * k : 0;
    yaziTipi(x, o.p === en ? 650 : 500, 22 * k); x.fillStyle = o.p === en ? C.yazi : C.yazi2; x.textBaseline = 'alphabetic';
    const ad = kirp(x, o.ad, w / n - 12 * k - iw), aw = x.measureText(ad).width, sol = x.textAlign === 'left' ? tx : x.textAlign === 'right' ? tx - aw - iw : tx - (aw + iw) / 2;
    x.textAlign = 'left'; x.fillText(ad, sol, y);
    if (it) { yaziTipi(x, 500, 20 * k); x.fillStyle = C.soluk; x.fillText(it, sol + aw + 12 * k, y); }
    sx += ws[i] + ara;
  });
  x.textAlign = 'left';
  return b + h + 42 * k;
}

function kart(x, a, b, w, h, k) {
  x.save(); x.shadowColor = 'rgba(15,19,32,.06)'; x.shadowBlur = 10 * k; x.shadowOffsetY = 2 * k;
  yuvarlak(x, a, b, w, h, 22 * k); x.fillStyle = C.panel; x.fill(); x.restore();
}
function baslik(x, metin, a, y, k, rozet) {
  yaziTipi(x, 700, 27 * k); x.fillStyle = C.yazi; x.fillText(metin, a, y);
  if (rozet) {
    const bx = a + x.measureText(metin).width + 14 * k; yaziTipi(x, 650, 19 * k);
    const rw = x.measureText(rozet[0]).width + 22 * k; yuvarlak(x, bx, y - 24 * k, rw, 32 * k, 9 * k);
    x.fillStyle = rozet[2]; x.fill(); x.fillStyle = rozet[1]; x.fillText(rozet[0], bx + 11 * k, y - 2 * k);
  }
}

// bölümler: her biri { yuk(en) → yükseklik, ciz(a, b, en) } ; yer yetmezse önemsizler atılır
function hukumBolum(x, v, k, maxSat) {
  const p = 28 * k; let sat;
  return {
    yuk(en) { yaziTipi(x, 450, 27 * k); sat = sigdir(x, v.hukum, en - 2 * p, maxSat); return p + 30 * k + 16 * k + sat.length * 38 * k + p - 8 * k; },
    ciz(a, b, en, h) {
      kart(x, a, b, en, h, k); baslik(x, 'Başkanın hükmü', a + p, b + p + 22 * k, k, v.rozet);
      yaziTipi(x, 450, 27 * k); x.fillStyle = C.yazi2; let y = b + p + 30 * k + 16 * k + 26 * k;
      for (const s of sat) { x.fillText(s, a + p, y); y += 38 * k; }
    },
  };
}
function secimBolum(x, v, k, n) {
  const p = 28 * k, rh = 66 * k, xs = v.secimler.slice(0, n);
  if (!xs.length) return null;
  return {
    yuk: () => p + 30 * k + 12 * k + xs.length * rh + p - 14 * k,
    ciz(a, b, en, h) {
      kart(x, a, b, en, h, k);
      baslik(x, 'Başkanın seçimleri', a + p, b + p + 22 * k, k);
      yaziTipi(x, 500, 19 * k); x.fillStyle = C.soluk; x.textAlign = 'right'; x.fillText('model · adil oran' + (xs.some(s => s.idd) ? ' · iddaa' : ''), a + en - p, b + p + 20 * k); x.textAlign = 'left';
      let y = b + p + 30 * k + 12 * k;
      xs.forEach((s, i) => {
        if (i) { x.fillStyle = C.cizgi; x.fillRect(a + p, y, en - 2 * p, 2 * k); }
        const my = y + rh / 2, [rk, zem] = ETIKET[s.tag] || ETIKET['piyasa'];
        // sağ: yüzde, adil oran, iddaa
        let sag = a + en - p; x.textAlign = 'right'; x.textBaseline = 'middle';
        if (s.idd) {
          const deger = s.p > 0 && s.idd * s.p > 1.03; yaziTipi(x, 700, 24 * k, FN, true);
          const t = sayiTR(s.idd), tw = x.measureText(t).width + 20 * k;
          yuvarlak(x, sag - tw, my - 19 * k, tw, 38 * k, 10 * k); x.fillStyle = deger ? 'rgba(12,154,88,.12)' : C.panel2; x.fill();
          x.fillStyle = deger ? C.yesil : C.yazi; x.fillText(t, sag - 10 * k, my + 1); sag -= tw + 18 * k;
        }
        yaziTipi(x, 500, 22 * k); x.fillStyle = C.soluk; x.fillText(adilOran(s.p), sag, my + 2 * k); sag -= x.measureText(adilOran(s.p)).width + 16 * k;
        yaziTipi(x, 700, 42 * k, FN, true); x.fillStyle = pRenk(s.p); x.fillText(yuzde(s.p), sag, my + 1); sag -= x.measureText(yuzde(s.p)).width + 22 * k;
        // sol: etiket + seçim adı
        x.textAlign = 'left'; yaziTipi(x, 650, 18 * k);
        const ew = x.measureText(s.tag || '').width + 18 * k;
        if (s.tag) { yuvarlak(x, a + p, my - 15 * k, ew, 30 * k, 8 * k); x.fillStyle = zem; x.fill(); x.fillStyle = C[rk]; x.fillText(s.tag, a + p + 9 * k, my + 1); }
        const lx = a + p + (s.tag ? ew + 14 * k : 0);
        yaziTipi(x, 650, 27 * k); x.fillStyle = C.yazi; x.fillText(kirp(x, s.label, sag - lx), lx, my + 1);
        x.textBaseline = 'alphabetic'; y += rh;
      });
    },
  };
}
function sayiBolum(x, v, k) {
  const xs = v.sayilar.filter(s => s && s[1] != null).slice(0, 4); if (!xs.length) return null;
  const h = 112 * k;
  return {
    yuk: () => h,
    ciz(a, b, en) {
      const ara = 14 * k, kw = (en - ara * (xs.length - 1)) / xs.length;
      xs.forEach(([ad, deger, alt], i) => {
        const kx = a + i * (kw + ara); kart(x, kx, b, kw, h, k);
        yaziTipi(x, 500, 20 * k); x.fillStyle = C.soluk; x.fillText(kirp(x, ad, kw - 40 * k), kx + 20 * k, b + 36 * k);
        yaziTipi(x, 700, 44 * k, FN, true); x.fillStyle = C.yazi; x.fillText(kirp(x, deger, kw - 40 * k), kx + 20 * k, b + 84 * k);
        if (alt) { const dw = x.measureText(deger).width; yaziTipi(x, 500, 19 * k); x.fillStyle = C.soluk; x.fillText(kirp(x, alt, kw - 52 * k - dw), kx + 30 * k + dw, b + 84 * k); }
      });
    },
  };
}
function notBolum(x, v, k, n) {
  const p = 30 * k, xs = v.notlar.slice(0, n); if (!xs.length) return null; let sat;
  return {
    yuk(en) { yaziTipi(x, 450, 24 * k); sat = xs.map(t => sigdir(x, t, en - 2 * p - 22 * k, 2)); return p + 30 * k + 14 * k + sat.reduce((s, l) => s + l.length * 34 * k + 14 * k, 0) + p - 18 * k; },
    ciz(a, b, en, h) {
      kart(x, a, b, en, h, k); baslik(x, 'Analiz', a + p, b + p + 22 * k, k);
      yaziTipi(x, 450, 24 * k); let y = b + p + 30 * k + 14 * k + 24 * k;
      for (const l of sat) {
        x.fillStyle = C.vurgu; x.beginPath(); x.arc(a + p + 5 * k, y - 8 * k, 4.5 * k, 0, Math.PI * 2); x.fill();
        x.fillStyle = C.yazi2; for (const s of l) { x.fillText(s, a + p + 22 * k, y); y += 34 * k; } y += 14 * k;
      }
    },
  };
}
function altBilgi(x, v, a, b, w, h, k, cy = b + h / 2) {
  x.fillStyle = C.murekkep; x.fillRect(a, b, w, h);
  const p = 48 * k; x.textBaseline = 'middle';
  yaziTipi(x, 750, 25 * k); x.fillStyle = '#fff'; x.fillText('algowai.shop', a + p, cy + 1);
  x.textAlign = 'right'; yaziTipi(x, 500, 19 * k); x.fillStyle = '#a3acc0';
  x.fillText(kirp(x, v.uyari ? '18+ · Bu ligde model zayıf; olasılıklar kaba göstergedir.' : '18+ · Olasılıklar istatistik modelidir, kazanç garantisi değildir.', w * 0.66), a + w - p, cy + 1);
  x.textAlign = 'left'; x.textBaseline = 'alphabetic';
}

// sıra: [bölüm, öncelik]; yer yetmezse en düşük öncelikli olan atılır, kalan boşluk araya dağıtılır
function yerlestir(bolumler, a, b, en, yer, ara, serbest = false) {
  let xs = bolumler.filter(s => s && s[0]);
  for (;;) {
    const hs = xs.map(([s]) => s.yuk(en)), top = hs.reduce((s, h) => s + h, 0) + ara * (xs.length - 1);
    if (top <= yer || xs.length <= 1) {
      const bos = Math.max(0, yer - top), ek = serbest ? bos / (xs.length + 1) : Math.min(bos / Math.max(1, xs.length + 1), ara * 1.4);
      let y = b + ek; xs.forEach(([s], i) => { s.ciz(a, y, en, hs[i]); y += hs[i] + ara + ek; });
      return;
    }
    const enDusuk = Math.min(...xs.map(([, o]) => o)), at = xs.findIndex(([, o]) => o === enDusuk); xs = xs.filter((_, i) => i !== at);
  }
}

export async function tabloCiz(v, bicim) {
  const B = BICIMLER.find(b => b.id === bicim) || BICIMLER[0];
  await yaziHazir();
  const armalar = await Promise.all([resimAl(v.ev.logo), resimAl(v.dep.logo)]);
  const cv = document.createElement('canvas'); cv.width = B.w; cv.height = B.h;
  const x = cv.getContext('2d'); x.fillStyle = B.id === 'yatay' ? C.zemin : C.panel; x.fillRect(0, 0, B.w, B.h);
  // hikâyede Instagram'ın üst (profil) ve alt (yanıt kutusu) arayüzü ~250 piksel örter: marka ve alt yazı güvenli bölgede durur
  const hik = B.id === 'hikaye', k = hik ? 1.06 : 1, ustH = hik ? 228 : 104, altH = hik ? 204 : 84, p = 48 * k;
  ustBant(x, v, 0, 0, B.w, ustH, k, hik ? ustH - 62 : undefined);
  if (B.id === 'yatay') {
    // sol sütun: karşılaşma ve olasılıklar; sağ sütun: hüküm, seçimler, sayılar
    const solW = 700;
    x.fillStyle = C.panel; x.fillRect(0, ustH, solW, B.h - ustH - altH);
    const y1 = karsilasma(x, v, 0, ustH, solW, k, armalar);
    olasilikCubugu(x, v, p, Math.max(y1 + 26 * k, B.h - altH - 150 * k), solW - 2 * p, k);
    yerlestir([[hukumBolum(x, v, k, 4), 3], [secimBolum(x, v, k, 3), 4], [sayiBolum(x, v, k), 1]], solW + 36 * k, ustH + 28 * k, B.w - solW - 36 * k - p, B.h - ustH - altH - 56 * k, 18 * k);
  } else {
    const y1 = karsilasma(x, v, 0, ustH, B.w, k, armalar);
    // karşılaşma bölümünün beyaz zemini, şeridin altından olasılık çubuğuna kadar
    const y2 = olasilikCubugu(x, v, p, y1 + 30 * k, B.w - 2 * p, k);
    x.fillStyle = C.zemin; x.fillRect(0, y2 + 14 * k, B.w, B.h - altH - y2 - 14 * k);
    const bas = y2 + 30 * k, yer = B.h - altH - 30 * k - bas;
    yerlestir([
      [hukumBolum(x, v, k, hik ? 6 : 3), 5],
      [secimBolum(x, v, k, hik ? 5 : 3), 6],
      [sayiBolum(x, v, k), 2],
      hik ? [notBolum(x, v, k, 2), 1] : null,
    ], p, bas, B.w - 2 * p, yer, 22 * k, hik);
  }
  altBilgi(x, v, 0, B.h - altH, B.w, altH, k, hik ? B.h - altH + 58 : undefined);
  return cv;
}

// ---- pencere ----------------------------------------------------------------------------
let dlg = null, son = null;
const dosyaAdi = (v, b) => `bahis-baskani-${[v.ev.n, v.dep.n].map(s => s.toLocaleLowerCase('tr').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')).join('-')}-${b}.png`;
function pencere() {
  if (dlg) return dlg;
  dlg = document.createElement('dialog'); dlg.className = 'tablo-dlg'; dlg.setAttribute('aria-labelledby', 'tabloBaslik');
  dlg.innerHTML = `<div class="td-bas"><h2 id="tabloBaslik">Paylaşım tablosu</h2><button type="button" class="td-kapat" data-tkapat aria-label="Kapat">×</button></div>
    <div class="td-bicim" role="radiogroup" aria-label="Görsel biçimi">${BICIMLER.map(b => `<button type="button" role="radio" data-bicim="${b.id}"><b>${b.ad}</b><small>${b.alt} · ${b.w}×${b.h}</small></button>`).join('')}</div>
    <div class="td-onizleme" aria-live="polite"><p class="soluk">Hazırlanıyor…</p></div>
    <div class="td-eylem"><button type="button" class="td-paylas" data-tpaylas hidden>Paylaş</button><a class="td-indir" data-tindir download aria-disabled="true">PNG indir</a></div>
    <p class="soluk td-not">Görsel bu cihazda oluşturulur. Telefonda “Paylaş” ile doğrudan Instagram'a ya da X'e gönderebilirsin; bilgisayarda indirip yükle. iddaa oranları sayfa açıldığı andaki bültenden gelir.</p>`;
  document.body.append(dlg);
  dlg.addEventListener('click', e => {
    if (e.target === dlg || e.target.closest('[data-tkapat]')) { dlg.close(); return; }
    const b = e.target.closest('[data-bicim]'); if (b && son) { ciz(son.v, b.dataset.bicim); return; }
    if (e.target.closest('[data-tpaylas]') && son?.dosya) navigator.share({ files: [son.dosya], title: son.baslik }).catch(() => {});
  });
  dlg.addEventListener('close', () => { if (son?.url) URL.revokeObjectURL(son.url); son = null; });
  return dlg;
}
async function ciz(v, bicim) {
  try { localStorage.setItem('bb-tablo', bicim); } catch { /* özel sekme */ }
  for (const b of dlg.querySelectorAll('[data-bicim]')) b.setAttribute('aria-checked', String(b.dataset.bicim === bicim));
  const on = dlg.querySelector('.td-onizleme'), ind = dlg.querySelector('[data-tindir]'), pay = dlg.querySelector('[data-tpaylas]');
  on.classList.add('yukleniyor'); ind.setAttribute('aria-disabled', 'true');
  const cv = await tabloCiz(v, bicim);
  if (!son || son.v !== v) return;
  cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', `${v.ev.n} – ${v.dep.n} paylaşım tablosu`);
  on.replaceChildren(cv); on.classList.remove('yukleniyor'); on.dataset.bicim = bicim;
  const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
  if (!blob || !son || son.v !== v) return;
  if (son.url) URL.revokeObjectURL(son.url);
  son.url = URL.createObjectURL(blob); son.dosya = new File([blob], dosyaAdi(v, bicim), { type: 'image/png' });
  ind.href = son.url; ind.download = son.dosya.name; ind.removeAttribute('aria-disabled');
  pay.hidden = !(navigator.canShare && navigator.canShare({ files: [son.dosya] }));
}
export function tabloAc(v) {
  pencere(); son = { v, baslik: `${v.ev.n} – ${v.dep.n} · Bahis Başkanı` };
  let b = 'gonderi'; try { b = localStorage.getItem('bb-tablo') || b; } catch { /* özel sekme */ }
  if (!BICIMLER.some(x => x.id === b)) b = 'gonderi';
  dlg.showModal(); ciz(v, b);
}
