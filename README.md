# Bahis Başkanı

Futbolda 19 lig ve kupa, basketbolda 4 lig için istatistiğe dayalı maç analizi ve tahmin sitesi.

- **Tam veri (ESPN):** Süper Lig, Premier Lig, La Liga, Serie A, Serie B, İspanya Liga F, Şampiyonlar Ligi, Avrupa Ligi, Konferans Ligi.
- **Yalnız skor (Flashscore, `scripts/fetch-ek.mjs`):** UEFA Gençlik Ligi, İngiltere Profesyonel Gelişim Ligi, Portekiz Liga Next Gen U23, İspanya Tercera Federación (18 grup), Karadağ 1. CFL, Suudi Arabistan 1. Lig, Lübnan, Uganda, Endonezya, Jamaika. Maç sonucu, gol ve ilk yarı marketleri; korner, kart ve oyuncu marketi yok. Canlı skor 365Scores açık akışından (`c365` kimlikleri `scripts/config.mjs` içinde); Tercera Federación ve İngiltere PDL için canlı kaynak yok.
- **Basketbol (`scripts/basket.mjs`, `scripts/build-basket.mjs`):** NBA ve NCAA Kadınlar (ESPN), Arjantin LNB ve Uruguay ligi (Flashscore). Kazanan, handikap, toplam sayı, takım toplamları, ilk yarı. Piyasa çizgisi olan maçta model o çizgiyle harmanlanır.
- **Zayıf lig kuralı:** geriye dönük testte tabanı geçemeyen ligin seçimleri “model zayıf” uyarısıyla gösterilir, kuponlara girmez.

Ayrıntılar:

- **Veri:** her takımın bu ve geçen sezonki bütün lig maçları (skor, devre, şut, korner, kart, gol dakikaları), maç maç oyuncu istatistikleri, kadrolar, fikstür, açılış oranları (ESPN açık akışı) ve sakat / cezalı listeleri (Transfermarkt). Avrupa kupalarında oynayan takımların kendi liglerindeki maçları da indirilir; bütün Avrupa takımları tek ortak modelde değerlendirilir.
- **Model:** zaman ağırlıklı, rakip gücüne göre düzeltilmiş Poisson gol modeli. Maç; ilk yarı / ikinci yarı, ev / deplasman golleri olarak tek bir dağılıma açılır, bütün marketler ve aynı maç kombineleri bu dağılımdan hesaplanır. Korner ve kart için ayrı sayım modeli, oyuncular için 90 dakika başına üretim modeli çalışır.
- **Hüküm ve sürpriz alarmı:** her maça açık bir karar metni yazılır; favorinin yenilme ihtimali yüksekse alarm verilir. Saha, form, dinlenme, yoğunluk ve aralarındaki maçlar gibi işaretler geçmiş maçlarda sınanır, sonuç Karne sayfasında yayımlanır (`scripts/surpriz.mjs`).
- **Piyasa:** açılış ve güncel oran farkı ile Betfair borsasında eşleşen hacimler (`cache/para.json`, yalnızca `node scripts/fetch.mjs --lig=para` ile de yenilenir).
- **Canlı:** maç oynanırken tarayıcı skor tablosunu 45 saniyede bir okur; kalan süre için yüksek / orta / düşük güvenli öneriler çıkarır (`site/js/canli.js`, derlemede geçmiş maçlarla sınanır). Basketbolda maç içi model `site/js/canli-b.js`; ayarları `node scripts/ayar-canli-b.mjs` ile geçmiş çeyrek skorlarından seçilir.
- **Kupon testi (`#/analiz`):** kullanıcı başka yerde yaptığı kuponu girer; seçimlerin ve kuponun tutma olasılığı, adil oran ve girilen toplam orana göre beklenen değer tarayıcıda hesaplanır.
- **Elle notlar:** `veri/notlar.json` — sözleşme primi, baskı, saha durumu gibi otomatik kaynağı olmayan bilgiler buraya yazılır; notu olan oyuncu, oyuncu seçimlerinde öne alınır.
- **Kendi alan adı:** https://algowai.shop Hostinger'da duran bir kopyadır. Her derlemede `site/paket.zip` üretilir; sunucudaki `guncelle.php` (kaynağı `sunucu/`) bu paketi GitHub Pages'ten çekip açar. Yayın işi bittiğinde bu adresi çağırır; site de verisi 5 saatten eskiyse kendisi çağırır.
- **Site:** derleme adımı olmayan düz HTML + JS (`site/`). Kupon hesabı tarayıcıda yapılır.

## Çalıştırma

```bash
npm run guncelle          # veriyi çek (ESPN + küçük ligler + basketbol) + tahminleri üret (site/data)
node scripts/fetch-ek.mjs --lig=nba   # tek ligi yenile
python3 -m http.server 8795 --directory site
```

Ayar taraması ve geriye dönük test: `node scripts/backtest.mjs`

## Yayın

`.github/workflows/guncelle.yml` 4 saatte bir veriyi yeniler, tahminleri üretir ve GitHub Pages'e yayınlar. Maç önbelleği ve tahmin geçmişi `veri` dalında tek commit olarak tutulur.

## Not

Site bahis oynatmaz, bahis sitesine yönlendirmez. Gösterilen yüzdeler istatistiksel olasılıktır; kazanç garantisi değildir. 18+.
