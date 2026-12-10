// Bahis Başkanı — basketbol derlemesi: tahminler, takım ve lig dosyaları, geriye dönük test
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { BASKET } from './config.mjs';
import { onerilerB } from '../site/js/canli-b.js';
import { BP, fitB, predictB, pWin, marketsB, gradeB, backtestB, slopeB, scoreB } from './basket.mjs';

const r1 = x => x == null ? null : Math.round(x * 10) / 10;
const r3 = x => x == null ? null : Math.round(x * 1000) / 1000;
const L = x => String(x).replace('.', ',');
const pc = x => '%' + Math.round(x * 100);
const sgn = x => (x > 0 ? '+' : x < 0 ? '−' : '') + L(Math.abs(x));

export async function buildBasket({ ROOT, OUT, NOW, history, meta }) {
  const canli = {};
  const fixtures = [], finished = new Map(), karne = { leagues: [], bins: {}, lad: { h: { n: 0, exp: 0, hit: 0 }, t: { n: 0, exp: 0, hit: 0 } } };
  for (const lg of BASKET) {
    const file = path.join(ROOT, 'cache', `b.${lg.id}.json`); if (!existsSync(file)) continue;
    const c = JSON.parse(await readFile(file, 'utf8'));
    const games = Object.values(c.games).sort((a, b) => a.date.localeCompare(b.date));
    for (const g of games) { g.t = +new Date(g.date); g.lg = lg.id; finished.set(g.id, g); }
    const P = { ...BP, ...(lg.P || {}) };
    const fit = fitB(games, NOW, P);
    // geriye dönük test: keskinlik, sapma ve yanlılık buradan ölçülür
    const bt = backtestB(games, P, lg.minPrior || 60), k = bt.length >= 40 ? slopeB(bt) : 1, sc = scoreB(bt, k);
    const sh = n => n / (n + 80); // az maçta düzeltmeler küçültülür
    let bm = 0, btot = 0; for (const r of bt) { bm += (r.g.home.score - r.g.away.score) - (r.ha + k * (r.p.m - r.ha)); btot += (r.g.home.score + r.g.away.score) - r.p.t; }
    const biasM = bt.length ? bm / bt.length * sh(bt.length) : 0, biasT = bt.length ? btot / bt.length * sh(bt.length) : 0;
    const fM = bt.length >= 40 ? Math.max(1, Math.min(1.35, sc.sdM / fit.sm)) : 1.05, fT = bt.length >= 40 ? Math.max(1, Math.min(1.35, sc.sdT / fit.st)) : 1.05;
    const sc2 = scoreB(bt, k, { bm: biasM, bt: biasT, fm: fM, ft: fT }); // düzeltmelerden sonra çizgi merdiveni
    sc.lad = sc2.lad; sc.maeT = sc2.maeT;
    // maç içi model: 1., 2. ve 3. çeyrek sonundaki skorla yeniden oynatılır
    for (const r of bt) {
      const q = r.g.q; if (!q || q.length < 4) continue;
      const pre = { m: r.ha + k * (r.p.m - r.ha) + biasM, t: r.p.t + biasT, sm: r.p.sm * fM, st: r.p.st * fT }, fin = { h: r.g.home.score, a: r.g.away.score };
      let h = 0, a = 0;
      for (let i = 0; i < 3; i++) {
        h += q[i][0]; a += q[i][1];
        const o = onerilerB(pre, { h: { score: h }, a: { score: a }, rem: (3 - i) / 4, reg: 1 });
        for (const [t, xs] of Object.entries(o.tiers)) for (const x of xs) { const c = (canli[t] ||= { n: 0, exp: 0, hit: 0 }); c.n++; c.exp += x.p; c.hit += x.chk(fin) ? 1 : 0; }
      }
    }
    fit.sm *= fM; fit.sm1 *= fM; fit.st *= fT; fit.st1 *= fT; fit.sh *= (fM + fT) / 2;
    const ok = bt.length >= 40 && sc.ll < sc.llBase; // model yazı-turayı geçiyor mu
    karne.leagues.push({ id: lg.id, name: lg.name, n: sc.n, acc: r3(sc.acc), ll: r3(sc.ll), llBase: r3(sc.llBase), maeM: r1(sc.maeM), maeT: r1(sc.maeT), ok,
      hnd: sc.lad.h.n ? { exp: r3(sc.lad.h.exp / sc.lad.h.n), hit: r3(sc.lad.h.hit / sc.lad.h.n) } : null, tot: sc.lad.t.n ? { exp: r3(sc.lad.t.exp / sc.lad.t.n), hit: r3(sc.lad.t.hit / sc.lad.t.n) } : null });
    for (const [b, o] of Object.entries(sc.bins)) { const x = (karne.bins[b] ||= { n: 0, sp: 0, hit: 0 }); x.n += o.n; x.sp += o.sp; x.hit += o.hit; }
    console.log(`${lg.name}: ${games.length} maç, ort. ${fit.mu.toFixed(1)} sayı, ev avantajı ${fit.H.toFixed(1)}, test ${sc.n} maç isabet %${(sc.acc * 100).toFixed(1)} logloss ${sc.ll.toFixed(3)} (taban ${sc.llBase.toFixed(3)}), eğim ${k.toFixed(2)}, toplam yanlılığı ${biasT.toFixed(1)}`);

    const T = new Map(c.teams.map(t => [t.id, t]));
    const cur = games.filter(g => !g.prev);
    const rowsOf = tid => cur.filter(g => g.home.id === tid || g.away.id === tid).sort((a, b) => b.t - a.t).slice(0, 20).map(g => {
      const home = g.home.id === tid, me = home ? g.home : g.away, op = home ? g.away : g.home;
      return { id: g.id, d: g.date, ha: g.neutral ? 'T' : home ? 'E' : 'D', opp: op.id, on: op.name, pf: me.score, pa: op.score, r: me.score > op.score ? 'G' : 'M', ot: g.ot || undefined, h1: g.q ? [g.q[0][home ? 0 : 1] + g.q[1][home ? 0 : 1], g.q[0][home ? 1 : 0] + g.q[1][home ? 1 : 0]] : null };
    });
    const agg = rows => { const n = rows.length; if (!n) return { n: 0 }; const a = k2 => rows.reduce((s, r) => s + r[k2], 0) / n; return { n, w: rows.filter(r => r.r === 'G').length, l: rows.filter(r => r.r === 'M').length, pf: r1(a('pf')), pa: r1(a('pa')), form: rows.slice(0, 5).map(r => r.r).join('') }; };
    const td = new Map();
    for (const t of c.teams) { const rows = rowsOf(t.id); td.set(t.id, { rows, agg: agg(rows), aggH: agg(rows.filter(r => r.ha === 'E')), aggA: agg(rows.filter(r => r.ha === 'D')), st: c.standings.find(s => s.id === t.id) || null }); }

    // fikstür
    let nfx = 0;
    for (const f of (c.fixtures || []).sort((a, b) => a.date.localeCompare(b.date))) {
      const ft = +new Date(f.date); if (ft < NOW - 2 * 3600e3) continue;
      const H = T.get(f.home), A = T.get(f.away); if (!H || !A) continue;
      if ((fit.cnt[f.home] || 0) < 4 || (fit.cnt[f.away] || 0) < 4) continue; // yeterli maçı olmayan takım
      const p = predictB(fit, f.home, f.away, f.neutral, k); if (!p) continue;
      p.m += biasM; p.eh += biasM / 2 + biasT / 2; p.ea += -biasM / 2 + biasT / 2; p.t += biasT;
      // piyasa çizgisi varsa model onunla harmanlanır: piyasa sakatlık ve kadro bilgisini içerir, model içermez
      const raw = { m: p.m, t: p.t }, W = 0.4;
      if (f.odds?.sp != null) { const d = (1 - W) * (-f.odds.sp - p.m); p.m += d; p.eh += d / 2; p.ea -= d / 2; }
      if (f.odds?.ou != null) { const d = (1 - W) * (f.odds.ou - p.t); p.t += d; p.eh += d / 2; p.ea += d / 2; }
      const mk = marketsB(p, H.name, A.name, f.odds).map(g => ({ ...g, items: g.items.map(x => ({ ...x, p: r3(x.p) })) }));
      const ph = pWin(p), favH = ph >= 0.5, pF = favH ? ph : 1 - ph, fav = favH ? H : A, dog = favH ? A : H;
      const item = kk => mk.flatMap(g => g.items.map(x => ({ ...x, g: g.id }))).find(x => x.k === kk);
      const top = [], add = (x, tag) => { if (x && !top.some(y => y.k === x.k)) top.push({ t: 'b', k: x.k, g: x.g, label: x.label, p: x.p, lift: 0, tag }); };
      const hnd = mk.find(g => g.id === 'bhnd').items.filter(x => x.k.endsWith(favH ? ':1' : ':2'));
      if (pF >= 0.6 && pF <= 0.74) add(item(favH ? 'ms1' : 'ms2'), 'güvenli');
      else if (pF > 0.74) add(hnd.filter(x => x.p >= 0.6 && x.p <= 0.74).sort((a, b) => Math.abs(a.p - 0.67) - Math.abs(b.p - 0.67)).map(x => ({ ...x, g: 'bhnd' }))[0], 'güvenli');
      else add(item(favH ? 'ms1' : 'ms2'), 'öne çıkan');
      const pz = mk.find(g => g.id === 'bpiyasa');
      if (pz) for (const x of pz.items) if (x.p >= 0.56 && x.p <= 0.74) add({ ...x, g: 'bpiyasa' }, 'piyasa');
      const iy = mk.find(g => g.id === 'biy')?.items.find(x => x.k === (favH ? 'iy:1' : 'iy:2'));
      if (iy && iy.p >= 0.58 && iy.p <= 0.74) add({ ...iy, g: 'biy' }, 'öne çıkan');
      if (1 - pF >= 0.22 && 1 - pF <= 0.42) add(item(favH ? 'ms2' : 'ms1'), 'riskli');

      // hüküm ve notlar
      const h0 = Math.round(-p.m - 0.5) + 0.5, favLine = favH ? h0 : -h0;
      let hukum;
      if (pF >= 0.74) hukum = `${fav.name} net favori (${pc(pF)}). Adil oranı ${L((1 / pF).toFixed(2))}; tek başına oynamaya değmez. Model farkı ${L(Math.abs(p.m).toFixed(1))} sayı görüyor: handikaba bak.`;
      else if (pF >= 0.6) hukum = `${fav.name} favori (${pc(pF)}). Model ${L(Math.abs(p.m).toFixed(1))} sayı fark, toplamda ${L(p.t.toFixed(1))} sayı bekliyor.`;
      else hukum = `Dengeli maç. ${fav.name} yarım adım önde (${pc(pF)}); model farkı yalnızca ${L(Math.abs(p.m).toFixed(1))} sayı. Kazanan yerine toplam sayıya bak: model ${L(p.t.toFixed(1))}.`;
      if (f.odds?.sp != null) { const d = raw.m + f.odds.sp; if (Math.abs(d) >= 3) hukum += ` Piyasa çizgisi ${H.name} ${sgn(f.odds.sp)}; yalnız skorlara bakan model ${L(Math.abs(d).toFixed(1))} sayı ${d > 0 ? H.name : A.name} lehine ayrışıyor.`; }
      if (f.odds?.ou != null) { const d = raw.t - f.odds.ou; if (Math.abs(d) >= 5) hukum += ` Piyasa toplamı ${L(f.odds.ou)}, yalnız skorlara bakan model ${L(raw.t.toFixed(1))}: ${d > 0 ? 'üst' : 'alt'} yönünde ayrışıyor.`; }
      if (f.odds?.sp != null || f.odds?.ou != null) hukum += ' Yukarıdaki beklentiler piyasa çizgisiyle harmanlandı; piyasa sakatlık ve kadro bilgisini içerir.';
      if (!ok) hukum += ' Uyarı: bu ligde model geçmiş maçlarda taban tahmini geçemedi; sayılara temkinli bak.';
      const hd = td.get(f.home), ad = td.get(f.away), notes = [];
      const fm = a => `${a.w}G ${a.l}M`;
      notes.push(`${H.name} — son ${hd.agg.n} maç: ${fm(hd.agg)}, maç başı ${L(hd.agg.pf)} attı, ${L(hd.agg.pa)} yedi.${hd.aggH.n ? ` İç sahada ${fm(hd.aggH)}.` : ''}`);
      notes.push(`${A.name} — son ${ad.agg.n} maç: ${fm(ad.agg)}, maç başı ${L(ad.agg.pf)} attı, ${L(ad.agg.pa)} yedi.${ad.aggA.n ? ` Deplasmanda ${fm(ad.aggA)}.` : ''}`);
      notes.push(`Güç farkı: ${H.name} hücum ${sgn(r1(fit.off[f.home]))}, savunma ${sgn(r1(-fit.def[f.home]))}; ${A.name} hücum ${sgn(r1(fit.off[f.away]))}, savunma ${sgn(r1(-fit.def[f.away]))} (lig ortalamasına göre maç başı sayı).${f.neutral ? ' Tarafsız saha: ev avantajı sayılmadı.' : ` Ev avantajı ${L(fit.H.toFixed(1))} sayı.`}`);
      for (const [t, d2] of [[H, hd], [A, ad]]) { const last = d2.rows[0]; if (last && ft - +new Date(last.d) < 30 * 3600e3) notes.push(`${t.name} bir gün önce de oynadı (arka arkaya maç). Bu etki modele katılmadı.`); }
      const prev = cur.filter(g => (g.home.id === f.home && g.away.id === f.away) || (g.home.id === f.away && g.away.id === f.home)).sort((a, b) => b.t - a.t).slice(0, 6);
      const fx = {
        id: f.id, sp: 'b', lg: lg.id, date: f.date, venue: f.venue || null, neutral: f.neutral || undefined,
        home: { id: H.id, n: H.name, s: H.abbr, logo: H.logo, c: H.color || undefined }, away: { id: A.id, n: A.name, s: A.abbr, logo: A.logo, c: A.color || undefined },
        b: { eh: r1(p.eh + p.otAdd / 2), ea: r1(p.ea + p.otAdd / 2), m: r1(p.m), t: r1(p.t), sm: r1(p.sm), st: r1(p.st), line: favLine },
        pr: { ms1: r3(ph), ms2: r3(1 - ph) }, odds: f.odds || null, mk, top, hukum, notes, kupon: ok ? undefined : false,
        form: { h: hd.agg.form, a: ad.agg.form }, rank: { h: hd.st?.rank ?? null, a: ad.st?.rank ?? null }, rec: { h: hd.st ? `${hd.st.w}-${hd.st.l}` : null, a: ad.st ? `${ad.st.w}-${ad.st.l}` : null },
        h2h: prev.map(g => ({ d: g.date, hn: g.home.name, an: g.away.name, hs: g.home.score, as: g.away.score })),
      };
      fixtures.push(fx); nfx++;
      history[f.id] = { id: f.id, sp: 'b', lg: lg.id, date: f.date, h: H.name, a: A.name, hid: H.id, aid: A.id, at: new Date(NOW).toISOString(), pr: fx.pr, live: { sp: 'b', home: fx.home, away: fx.away, venue: fx.venue, b: fx.b, pr: fx.pr }, hukum, picks: top.slice(0, 4).map(x => ({ t: 'b', k: x.k, label: x.label, p: x.p, tag: x.tag })) };
    }

    // lig ve takım dosyaları
    const net = id => (fit.off[id] ?? 0) - (fit.def[id] ?? 0);
    let table = c.standings.map(s => { const t = T.get(s.id), d = td.get(s.id); return { id: s.id, rank: s.rank, p: s.p, w: s.w, l: s.l, pf: r1(s.pf / s.p), pa: r1(s.pa / s.p), n: t?.name, logo: t?.logo, form: d?.agg.form, off: r1(fit.off[s.id]), def: r1(fit.def[s.id] == null ? null : -fit.def[s.id]), net: r1(net(s.id)) }; });
    const big = table.length > 60;
    if (big) { table = table.filter(s => s.p >= 5).sort((a, b) => b.net - a.net).slice(0, 100); table.forEach((s, i) => { s.rank = i + 1; }); }
    await writeFile(path.join(OUT, 'lig', `${lg.id}.json`), JSON.stringify({ id: lg.id, name: lg.name, country: lg.country, sp: 'b', guc: big || undefined, avg: { pts: r1(fit.mu), H: r1(fit.H), sm: r1(fit.sm), st: r1(fit.st), s1: r3(fit.s1) }, table }));
    for (const t of c.teams) {
      const d = td.get(t.id); if (!d.rows.length && !(c.allFixtures || []).some(f => f.home === t.id || f.away === t.id)) continue;
      const next = (c.allFixtures || []).filter(f => (f.home === t.id || f.away === t.id) && +new Date(f.date) > NOW).slice(0, 3).map(f => ({ id: f.id, d: f.date, ha: f.home === t.id ? 'E' : 'D', on: T.get(f.home === t.id ? f.away : f.home)?.name, pred: fixtures.some(x => x.id === f.id) }));
      await writeFile(path.join(OUT, 'takim', `${t.id}.json`), JSON.stringify({ id: t.id, n: t.name, logo: t.logo, lg: lg.id, sp: 'b', st: d.st, agg: d.agg, aggH: d.aggH, aggA: d.aggA, rows: d.rows, next, off: r1(fit.off[t.id]), def: r1(fit.def[t.id] == null ? null : -fit.def[t.id]) }));
    }
    meta.counts.matches += games.length; meta.counts.teams += big ? table.length : c.teams.length;
    meta.leagues.push({ id: lg.id, name: lg.name, country: lg.country, short: lg.short, sp: 'b', espn: lg.espn, groups: lg.groups, q: lg.id === 'nba' ? 12 : 10, c365: lg.c365, avg: { pts: r1(fit.mu), H: r1(fit.H), sm: r1(fit.sm), st: r1(fit.st) }, teams: (big ? table.map(s => ({ id: s.id, n: s.n, logo: s.logo })) : c.teams.map(t => ({ id: t.id, n: t.name, logo: t.logo }))).sort((a, b) => a.n.localeCompare(b.n, 'tr')), fixtures: nfx, fetchedAt: c.fetchedAt });
  }
  karne.bins = Object.entries(karne.bins).map(([b, v]) => ({ lo: b * 10, n: v.n, pred: r3(v.sp / v.n), hit: r3(v.hit / v.n) })).sort((a, b) => a.lo - b.lo);
  delete karne.lad;
  karne.canli = ['yüksek', 'orta', 'düşük'].filter(t => canli[t]).map(t => ({ k: t, n: canli[t].n, exp: r3(canli[t].exp / canli[t].n), hit: r3(canli[t].hit / canli[t].n) }));
  console.log('Basketbol maç içi:', karne.canli.map(t => `${t.k}: ${t.n} öneri, beklenen %${(t.exp * 100).toFixed(1)} → gerçek %${(t.hit * 100).toFixed(1)}`).join(' | '));
  return { fixtures, finished, karne, grade: gradeB };
}
