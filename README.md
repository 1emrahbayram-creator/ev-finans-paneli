# Ev Finans Paneli

Ev bütçesini kontrol etmek, yeni bütçe kurmak ve borçlardan çıkış planı yapmak için tek ekranlık panel.
**Sade, telefona uygun ekran.** Beş sekme: Özet, Bilgilerim, Borç planı, Öneriler, Yıllık (telefonda alt menü). Yıllık sekmesinde yıl seçilir (2026, 2027…): yıl toplamları, ay ay grafikler, "paranız nereye gitti" ve her ayın kalem kalem dökümü. Özet ekranında elde kalan para, borç oranı çubuğu, bu ayın ödemeleri (dokununca **Ödendi**; son günü geçenler kırmızı **Gecikti**), öneriler ve hedefler. Sağ üstte canlı dolar, euro ve gram altın; dokununca yenile / elle gir.

> 🔒 **Gizlilik:** Girdiğiniz rakamlar yalnızca kendi tarayıcınızda (`localStorage`) saklanır. Hiçbir sunucuya
> gönderilmez, depoya da yazılmaz. Siteyi GitHub Pages'te yayınlasanız bile linki açan kişi boş/örnek bir panel görür,
> sizin verilerinizi göremez. Dışarı giden tek istek kur fiyatlarını çeken anahtarsız isteklerdir.

## Neler var?

**Bilgilerim sekmesi**
- Gelirler (ad, tutar, yatış günü): ör. Emrah maaş, Nesrin maaş
- Sabit giderler (doğalgaz, elektrik, su, internet, iki telefon faturası, kira/aidat…) ve tahmini değişken giderler
- Kredi kartları: limit, güncel borç, asgari ödeme, son ödeme günü, aylık faiz, planlı aylık ödeme
- Krediler / diğer borçlar: kalan anapara, taksit, kalan ay, faiz
- Birikim (TL, $, €, gram altın), aylık katkı, getiri, birikim hedefi ve hedef tarihi
- Ayarlar: KKDF + BSMV dahil faiz, acil durum fonu süresi, strateji için ekstra ödeme

**Özet, Borç planı, Öneriler, Geçmiş sekmeleri**
- **Aylık özet:** gelir, gider, borç ödemeleri, serbest nakit, toplam borç, net varlık (TL / $ / gram altın),
  "gelir nereye gidiyor" dağılımı, kategori grafiği, yaklaşan ödeme takvimi
- **Borç planı:** her kart için "sadece asgari / planlı ödeme / planlı + ekstra" ile kaç ayda biteceği ve toplam faiz;
  tüm borçlar için **mevcut plan, çığ (önce yüksek faiz), kartopu (önce küçük borç), sadece asgari** karşılaştırması ve
  ay ay borç grafiği; ekstra ödeme kaydırıcısıyla anlık "ya şöyle yaparsam" hesabı
- **Birikim & varlık:** hedefe ulaşma tarihi, hedef tarihe yetişmek için gereken aylık katkı, acil durum fonu,
  birikim/borç/net varlık projeksiyonu
- **Öneriler:** kural tabanlı Türkçe tavsiyeler (önce hangi kart, sadece asgari uyarısı, gider/borç oranları,
  acil durum fonu, "ayda X ₺ fazla öderseniz Y ay erken biter" gibi)
- **Geçmiş:** bu ay her açılışta otomatik kaydedilir; "Bu değerlerle kaydet" ile kesinleştirilir. Geçmiş aylar elle
  de eklenebilir. Tablo + gidişat grafiği (borç, birikim, net varlık)
- **Yedekleme:** JSON olarak indir / geri yükle (başka cihaza taşımak için de)

## Bilgisayarda çalıştırma

Gereken: Node.js 20.19+ ya da 22+.

```bash
npm install
npm run dev
```

Tarayıcıda çıkan adresi açın (ör. `http://localhost:5173`). Üretim derlemesi için `npm run build` (çıktı `dist/`).

## GitHub Pages'te yayınlama

1. GitHub'da yeni bir depo açın (ör. `ev-finans-paneli`). Ücretsiz hesapta Pages için deponun **Public** olması gerekir.
   Kod herkese açık olur ama verileriniz depoda olmadığı için sorun değildir.
2. Bu klasörü depoya gönderin:
   ```bash
   git remote add origin https://github.com/KULLANICI_ADINIZ/ev-finans-paneli.git
   git push -u origin main
   ```
3. Depoda **Settings → Pages → Build and deployment → Source: GitHub Actions** seçin.
4. `main` dalına her gönderimde `.github/workflows/deploy.yml` siteyi derleyip yayınlar. Birkaç dakika sonra adres
   `https://KULLANICI_ADINIZ.github.io/ev-finans-paneli/` olur (Actions sekmesinde görünür).

`vite.config.ts` içinde `base: './'` olduğu için depo adı ne olursa olsun ek ayar gerekmez.

> Not: Veriler tarayıcıya ve adrese bağlıdır. Yerelde (localhost) girdiğiniz veriler yayınlanan sitede görünmez.
> Taşımak için yerelde **Yedeği indir**, yayınlanan sitede **Yedekten yükle** kullanın. Telefon ve bilgisayar arasında
> da aynı yöntemle aktarabilirsiniz. Tarayıcı verisini temizlemeden önce yedek almayı unutmayın.

## Kur kaynakları

1. **Truncgil Finans** (`finans.truncgil.com/v4/today.json`): USD, EUR ve gram altın satış fiyatı (TL)
2. Yedek: **ExchangeRate-API** (`open.er-api.com`) + **gold-api.com** (ons altın → gram TL'ye çevrilir)
3. İkisi de çalışmazsa son başarılı kur ya da yaklaşık değer kullanılır. Sağ üstteki **Elle gir** ile kuru kendiniz
   yazabilirsiniz. Kurlar 10 dakikada bir yenilenir.

## Hesaplama varsayımları

- **Kart faizi:** aylık akdi faiz × 1,30 (KKDF %15 + BSMV %15, ayarlardan kapatılabilir). Ödeme sonrası kalan
  bakiyeye faiz işletilir.
- **Asgari ödeme:** girilen asgari ÷ borç oranı korunur; asgari girilmemişse BDDK kuralı (limit ≤ 50.000 ₺ → %20,
  üstü → %40), en az 100 ₺.
- **Planlı ödeme** asgariden düşükse hesapta asgari kullanılır ve uyarı verilir.
- **Krediler:** kalan anaparaya aylık faiz eklenir, taksit düşülür; kalan ay sonunda kredi kapanır.
- **Çığ / kartopu:** aylık borç bütçesi = planlı kart ödemeleri + kredi taksitleri + ekstra tutar. Önce tüm
  asgariler/taksitler ödenir, kalan para sıradaki borca yatırılır, biten borcun parası bir sonrakine aktarılır.
- **Birikim projeksiyonu:** TL birikime yıllık getiri / 12 aylık bileşik getiri; döviz ve altın bugünkü kurla sabit
  tutulur (kur tahmini yapılmaz). İsteğe bağlı olarak biten ya da azalan borç ödemelerinden boşalan para birikime eklenir.
- Öneriler genel bilgilendirme amaçlıdır; yatırım ya da kredi tavsiyesi değildir.

## Proje yapısı

```
src/
  types.ts            veri modeli
  defaults.ts         ilk açılıştaki örnek (uydurma) değerler
  finance.ts          özet, borç simülasyonu, stratejiler, projeksiyon, öneriler, ödeme takvimi
  veri.ts             localStorage, JSON yedek, kur API'leri
  format.ts           TL / tarih biçimlendirme
  components/
    Girdiler.tsx      Bilgilerim sekmesi
    Raporlar.tsx      Özet / Borç planı / Öneriler / Geçmiş ekranları
    KurPaneli.tsx     üst çubuktaki kurlar
.github/workflows/deploy.yml   GitHub Pages yayını
```

Teknolojiler: Vite, React, TypeScript, Recharts. Sunucu yoktur; site tamamen statiktir.
