<?php
// Bahis Başkanı — algowai.shop kopyasını günceller.
// Derlenmiş siteyi GitHub Pages'teki paketten (paket.zip) çeker ve bu klasöre açar.
// Şifre gerekmez: yalnız sabit adresten okur, yalnız site dosyalarını yazar, en çok 2 dakikada bir dener.
declare(strict_types=1);
header('Content-Type: text/plain; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('X-Robots-Tag: noindex');
if (!in_array($_SERVER['REQUEST_METHOD'] ?? 'GET', ['GET', 'HEAD'], true)) { http_response_code(405); header('Allow: GET, HEAD'); exit("yalnizca GET\n"); }
set_time_limit(150);

const KAYNAK = 'https://mertmozmen.github.io/bahis-baskani/paket.zip';
const TEK_DOSYA_EN_COK = 40 * 1024 * 1024;   // açılmış tek dosya
const TOPLAM_EN_COK = 400 * 1024 * 1024;     // açılmış paketin tamamı (zip bombasına karşı)
const IZINLI = '~^(index\.html|(css|js|img|data)/[A-Za-z0-9._/-]+\.(html|css|js|json|svg|png|webp|jpg|ico))$~';
$kok = __DIR__;
$durum = dirname(__DIR__) . '/.guncelle'; // web kökünün dışında
if (!is_dir($durum)) { mkdir($durum, 0700, true); }

$kilit = fopen("$durum/kilit", 'c');
if (!$kilit || !flock($kilit, LOCK_EX | LOCK_NB)) { exit("mesgul\n"); }
$sonDeneme = @filemtime("$durum/deneme") ?: 0;
if (time() - $sonDeneme < 120) { exit("bekle: son deneme " . (time() - $sonDeneme) . " sn once\n"); }
touch("$durum/deneme");

$etiket = trim((string) @file_get_contents("$durum/etag"));
$tmp = "$durum/paket.zip.tmp";
$fp = fopen($tmp, 'w');
$yeniEtiket = '';
$ch = curl_init(KAYNAK);
curl_setopt_array($ch, [
    CURLOPT_FILE => $fp, CURLOPT_FOLLOWLOCATION => true, CURLOPT_MAXREDIRS => 3,
    CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_REDIR_PROTOCOLS => CURLPROTO_HTTPS,
    CURLOPT_CONNECTTIMEOUT => 15, CURLOPT_TIMEOUT => 90, CURLOPT_USERAGENT => 'bahis-baskani-esitleme',
    CURLOPT_HTTPHEADER => $etiket !== '' ? ["If-None-Match: $etiket"] : [],
    CURLOPT_HEADERFUNCTION => function ($c, $satir) use (&$yeniEtiket) {
        if (stripos($satir, 'etag:') === 0) { $yeniEtiket = trim(substr($satir, 5)); }
        return strlen($satir);
    },
]);
$ok = curl_exec($ch);
$kod = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
$hata = curl_error($ch);
curl_close($ch);
fclose($fp);

if ($kod === 304) { @unlink($tmp); exit("degisiklik yok\n"); }
if (!$ok || $kod !== 200) { @unlink($tmp); http_response_code(502); exit("indirilemedi: $kod $hata\n"); }
if (filesize($tmp) > 120 * 1024 * 1024) { @unlink($tmp); http_response_code(502); exit("paket cok buyuk\n"); }

$zip = new ZipArchive();
if ($zip->open($tmp) !== true) { @unlink($tmp); http_response_code(502); exit("paket acilamadi\n"); }
if ($zip->locateName('index.html') === false || $zip->locateName('data/meta.json') === false) { $zip->close(); @unlink($tmp); http_response_code(502); exit("paket eksik\n"); }
$meta = json_decode((string) $zip->getFromName('data/meta.json'), true);
if (!is_array($meta) || empty($meta['updatedAt'])) { $zip->close(); @unlink($tmp); http_response_code(502); exit("meta okunamadi\n"); }

$yaz = function (string $ad) use ($zip, $kok): bool {
    $hedef = "$kok/$ad";
    $klasor = dirname($hedef);
    if (!is_dir($klasor) && !mkdir($klasor, 0755, true)) { return false; }
    $kaynak = $zip->getStream($ad);
    if (!$kaynak) { return false; }
    $gecici = "$hedef.yeni";
    $cikis = fopen($gecici, 'w');
    if (!$cikis) { fclose($kaynak); return false; }
    stream_copy_to_stream($kaynak, $cikis);
    fclose($kaynak); fclose($cikis);
    chmod($gecici, 0644);
    return rename($gecici, $hedef); // dosya başına atomik
};

$adlar = []; $toplam = 0;
for ($i = 0; $i < $zip->numFiles; $i++) {
    $st = $zip->statIndex($i) ?: [];
    $ad = $st['name'] ?? false;
    if ($ad === false || str_ends_with($ad, '/')) { continue; }
    if (str_contains($ad, '..') || str_contains($ad, "\0") || str_starts_with($ad, '/') || !preg_match(IZINLI, $ad)) { continue; }
    $boy = (int) ($st['size'] ?? 0);
    if ($boy > TEK_DOSYA_EN_COK) { continue; }
    $toplam += $boy;
    $adlar[] = $ad;
}
if ($toplam > TOPLAM_EN_COK) { $zip->close(); @unlink($tmp); http_response_code(502); exit("paket acilinca cok buyuk\n"); }
// meta.json ve index.html en sona: yarım güncellemede eski sayfa eski veriyle kalır
usort($adlar, fn($a, $b) => (int) in_array($a, ['data/meta.json', 'index.html'], true) <=> (int) in_array($b, ['data/meta.json', 'index.html'], true));
$n = 0; $basarisiz = 0;
foreach ($adlar as $ad) { if ($yaz($ad)) { $n++; } else { $basarisiz++; } }
$zip->close();
@unlink($tmp);

if ($basarisiz === 0 && $yeniEtiket !== '') { file_put_contents("$durum/etag", $yeniEtiket); }
if ($basarisiz > 0) { http_response_code(500); }
echo "tamam: $n dosya" . ($basarisiz ? ", $basarisiz yazilamadi" : '') . ", veri {$meta['updatedAt']}\n";
