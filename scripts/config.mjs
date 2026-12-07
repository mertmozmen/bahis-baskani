// Bahis Başkanı — ortak ayarlar
export const LEAGUES = [
  { id: 'tur.1', name: 'Süper Lig', country: 'Türkiye', short: 'TR', tmSlug: 'super-lig', tmCode: 'TR1' },
  { id: 'eng.1', name: 'Premier Lig', country: 'İngiltere', short: 'EN', tmSlug: 'premier-league', tmCode: 'GB1' },
  { id: 'esp.1', name: 'La Liga', country: 'İspanya', short: 'ES', tmSlug: 'laliga', tmCode: 'ES1' },
  { id: 'ita.1', name: 'Serie A', country: 'İtalya', short: 'IT', tmSlug: 'serie-a', tmCode: 'IT1' },
];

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
