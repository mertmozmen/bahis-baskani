// Bahis Başkanı — ortak ayarlar
export const LEAGUES = [
  { id: 'tur.1', name: 'Süper Lig', country: 'Türkiye', short: 'TR', tmSlug: 'super-lig', tmCode: 'TR1' },
  { id: 'eng.1', name: 'Premier Lig', country: 'İngiltere', short: 'EN', tmSlug: 'premier-league', tmCode: 'GB1' },
  { id: 'esp.1', name: 'La Liga', country: 'İspanya', short: 'ES', tmSlug: 'laliga', tmCode: 'ES1' },
  { id: 'ita.1', name: 'Serie A', country: 'İtalya', short: 'IT', tmSlug: 'serie-a', tmCode: 'IT1' },
  { id: 'ita.2', name: 'Serie B', country: 'İtalya', short: 'IT2', tmSlug: 'serie-b', tmCode: 'IT2' },
  { id: 'esp.w.1', name: 'İspanya Liga F (Kadınlar)', country: 'İspanya', short: 'ESK' },
];

// Yalnızca skor ve devre skoru bulunan futbol ligleri (kaynak: Flashscore sonuç sayfaları).
// Bu liglerde korner, kart, şut ve oyuncu verisi yoktur; model yalnızca gol marketlerini hesaplar.
const tercera = Array.from({ length: 18 }, (_, i) => `football/spain/tercera-rfef-group-${i + 1}`);
export const SKOR = [
  { id: 'genc.uefa', name: 'UEFA Gençlik Ligi', country: 'Avrupa', short: 'GNÇ', fs: ['football/europe/uefa-youth-league'], c365: [6297] },
  { id: 'eng.pdl', name: 'İngiltere Profesyonel Gelişim Ligi', country: 'İngiltere', short: 'PDL', fs: ['football/england/professional-development-league'] },
  { id: 'por.u23', name: 'Portekiz Liga Next Gen U23', country: 'Portekiz', short: 'U23', fs: ['football/portugal/liga-revelacao-u23'], c365: [7260] },
  { id: 'esp.5', name: 'İspanya Tercera Federación', country: 'İspanya', short: '3F', fs: tercera, prev: false, grp: true },
  { id: 'mne.1', name: 'Karadağ 1. CFL', country: 'Karadağ', short: 'KRD', fs: ['football/montenegro/prva-crnogorska-liga'], c365: [5565] },
  { id: 'ksa.2', name: 'Suudi Arabistan 1. Lig', country: 'Suudi Arabistan', short: 'SUU', fs: ['football/saudi-arabia/division-1'], c365: [5502] },
  { id: 'lbn.1', name: 'Lübnan Premier Lig', country: 'Lübnan', short: 'LÜB', fs: ['football/lebanon/premier-league'], c365: [566] },
  { id: 'uga.1', name: 'Uganda Premier Lig', country: 'Uganda', short: 'UGA', fs: ['football/uganda/premier-league'], c365: [6995] },
  { id: 'idn.1', name: 'Endonezya Süper Lig', country: 'Endonezya', short: 'END', fs: ['football/indonesia/super-league'], c365: [5431] },
  { id: 'jam.1', name: 'Jamaika Premier Lig', country: 'Jamaika', short: 'JAM', fs: ['football/jamaica/premier-league'], c365: [5798] },
].map(l => ({ ...l, lite: true }));

// Basketbol: skor ve çeyrek skorları. NBA ve NCAA ESPN'den, diğerleri Flashscore'dan.
export const BASKET = [
  { id: 'nba', name: 'NBA', country: 'ABD', short: 'NBA', espn: 'nba', start: '10-15', P: { prior: 7 } },
  { id: 'ncaaw', name: 'NCAA Kadınlar', country: 'ABD', short: 'NCAA', espn: 'womens-college-basketball', groups: 50, start: '11-01', minPrior: 300, P: { prior: 1.5, H: 5.5 } }, // ev avantajı sabit: güçlü takımlar zayıfları evinde ağırladığı için veriden ölçülemiyor
  { id: 'euroleague', name: 'EuroLeague', country: 'Avrupa', short: 'EL', fs: ['basketball/europe/euroleague'], c365: [569], P: { prevW: 0.5 } },
  { id: 'arg.lnb', name: 'Arjantin LNB', country: 'Arjantin', short: 'ARJ', fs: ['basketball/argentina/liga-a'], c365: [403], P: { prevW: 0.6 } },
  { id: 'uru.lub', name: 'Uruguay Basketbol Ligi', country: 'Uruguay', short: 'URU', fs: ['basketball/uruguay/liga-uruguaya'], c365: [5470], P: { prevW: 0.6, halfLife: 120 } },
].map(l => ({ ...l, sp: 'b' }));
export const BASKET_DAYS = 3;      // basketbolda kaç gün ilerideki maçlar tahminlenir

// ESPN adları Türkçe karakter içermiyor; Süper Lig için düzeltme tablosu.
export const TR_NAMES = {
  'Besiktas': 'Beşiktaş',
  'Fenerbahce': 'Fenerbahçe',
  'Caykur Rizespor': 'Çaykur Rizespor',
  'Eyupspor': 'Eyüpspor',
  'Genclerbirligi': 'Gençlerbirliği',
  'Goztepe': 'Göztepe',
  'Istanbul Basaksehir': 'Başakşehir',
  'Kasimpasa': 'Kasımpaşa',
  'Erzurum BB': 'Erzurumspor FK',
  'Çorum FK': 'Çorum FK',
  'Amed SFK': 'Amed SK',
};

// Transfermarkt kulüp adı → ESPN takım kimliği (otomatik eşleşmeyenler için elle).
export const TM_TEAM_OVERRIDES = {
  // 'transfermarkt adı (küçük, sade)': 'ESPN takım adı'
  'espanyol barcelona': 'Espanyol',
  'deportivo a coruna': 'Deportivo',
  'deportivo de la coruna': 'Deportivo',
  'red bull salzburg': 'RB Salzburg',
  'olympiakos': 'Olympiacos',
  'olympiakos piraus': 'Olympiacos',
  'hapoel beer sheva': "Hapoel Be'er",
  'fc kopenhag': 'F.C. København',
  'vv st truiden': 'Sint-Truidense',
  'fk kizilyildiz': 'Red Star Belgrade',
  'aarhus gf': 'AGF',
  'kuopion palloseura': 'KuPS Kuopio',
};

// Avrupa kupaları: takımların kendi lig maçları da çekilir, tek ortak modelde değerlendirilir.
export const EURO = [
  { id: 'uefa.champions', name: 'Şampiyonlar Ligi', country: 'Avrupa', short: 'ŞL', euro: true, tmSlug: 'uefa-champions-league', tmCode: 'CL', tmKind: 'pokalwettbewerb' },
  { id: 'uefa.europa', name: 'Avrupa Ligi', country: 'Avrupa', short: 'AL', euro: true, tmSlug: 'europa-league', tmCode: 'EL', tmKind: 'pokalwettbewerb' },
  { id: 'uefa.europa.conf', name: 'Konferans Ligi', country: 'Avrupa', short: 'KL', euro: true, tmSlug: 'uefa-europa-conference-league', tmCode: 'UCOL', tmKind: 'pokalwettbewerb' },
];

export const LAST_N = 20;          // takım başına gösterilen son maç sayısı
export const FIXTURE_DAYS = 9;     // kaç gün ilerideki maçlar tahminlenir
export const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
export const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
