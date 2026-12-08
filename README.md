# Bahis Başkanı

Süper Lig, Premier Lig, La Liga, Serie A ve Avrupa kupaları (Şampiyonlar Ligi, Avrupa Ligi, Konferans Ligi) için istatistiğe dayalı maç analizi ve tahmin sitesi.

- **Veri:** her takımın bu ve geçen sezonki bütün lig maçları (skor, devre, şut, korner, kart, gol dakikaları), maç maç oyuncu istatistikleri, kadrolar, fikstür, açılış oranları (ESPN açık akışı) ve sakat / cezalı listeleri (Transfermarkt). Avrupa kupalarında oynayan takımların kendi liglerindeki maçları da indirilir; bütün Avrupa takımları tek ortak modelde değerlendirilir.
- **Model:** zaman ağırlıklı, rakip gücüne göre düzeltilmiş Poisson gol modeli. Maç; ilk yarı / ikinci yarı, ev / deplasman golleri olarak tek bir dağılıma açılır, bütün marketler ve aynı maç kombineleri bu dağılımdan hesaplanır. Korner ve kart için ayrı sayım modeli, oyuncular için 90 dakika başına üretim modeli çalışır.
- **Hüküm ve sürpriz alarmı:** her maça açık bir karar metni yazılır; favorinin yenilme ihtimali yüksekse alarm verilir. Saha, form, dinlenme, yoğunluk ve aralarındaki maçlar gibi işaretler geçmiş maçlarda sınanır, sonuç Karne sayfasında yayımlanır (`scripts/surpriz.mjs`).
- **Piyasa:** açılış ve güncel oran farkı ile Betfair borsasında eşleşen hacimler (`cache/para.json`, yalnızca `node scripts/fetch.mjs --lig=para` ile de yenilenir).
- **Canlı:** maç oynanırken tarayıcı skor tablosunu 45 saniyede bir okur; kalan süre için yüksek / orta / düşük güvenli öneriler çıkarır (`site/js/canli.js`, derlemede geçmiş maçlarla sınanır).
- **Elle notlar:** `veri/notlar.json` — sözleşme primi, baskı, saha durumu gibi otomatik kaynağı olmayan bilgiler buraya yazılır; notu olan oyuncu, oyuncu seçimlerinde öne alınır.
- **Site:** derleme adımı olmayan düz HTML + JS (`site/`). Kupon hesabı tarayıcıda yapılır.

## Çalıştırma

```bash
npm run guncelle          # veriyi çek + tahminleri üret (site/data)
python3 -m http.server 8795 --directory site
```

Ayar taraması ve geriye dönük test: `node scripts/backtest.mjs`

## Yayın

`.github/workflows/guncelle.yml` 4 saatte bir veriyi yeniler, tahminleri üretir ve GitHub Pages'e yayınlar. Maç önbelleği ve tahmin geçmişi `veri` dalında tek commit olarak tutulur.

## Not

Site bahis oynatmaz, bahis sitesine yönlendirmez. Gösterilen yüzdeler istatistiksel olasılıktır; kazanç garantisi değildir. 18+.
