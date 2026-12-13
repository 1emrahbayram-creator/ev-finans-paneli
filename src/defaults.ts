import type { AppState, Ayarlar, Birikim } from './types'
import { ayEkle } from './format'

// Örnek (uydurma) değerler: ilk açılışta formu doldurmak için. Kendi rakamlarınızla değiştirin.

export const varsayilanBirikim: Birikim = {
  tl: 45000,
  usd: 1500,
  eur: 0,
  altinGram: 20,
  aylikKatki: 10000,
  getiriYillik: 38,
  hedefAd: 'Acil durum fonu + ev peşinatı',
  hedefTutar: 400000,
  hedefTarih: ayEkle(18),
}

export const varsayilanAyarlar: Ayarlar = {
  vergiDahil: true,
  acilFonAy: 6,
  ekstraBorcOdeme: 5000,
  borcBitinceBirikime: true,
}

export function ornekVeri(): AppState {
  return {
    surum: 1,
    gelirler: [
      { id: 'g1', ad: 'Emrah maaş', tutar: 85000, gun: 15 },
      { id: 'g2', ad: 'Nesrin maaş', tutar: 65000, gun: 1 },
    ],
    giderler: [
      { id: 'e1', ad: 'Kira / aidat', tutar: 25000, gun: 5, kategori: 'Konut', degisken: false },
      { id: 'e2', ad: 'Doğalgaz faturası', tutar: 3500, gun: 20, kategori: 'Fatura', degisken: false },
      { id: 'e3', ad: 'Elektrik faturası', tutar: 1800, gun: 18, kategori: 'Fatura', degisken: false },
      { id: 'e4', ad: 'Su faturası', tutar: 650, gun: 22, kategori: 'Fatura', degisken: false },
      { id: 'e5', ad: 'İnternet', tutar: 750, gun: 10, kategori: 'İletişim', degisken: false },
      { id: 'e6', ad: 'Emrah telefon faturası', tutar: 900, gun: 12, kategori: 'İletişim', degisken: false },
      { id: 'e7', ad: 'Nesrin telefon faturası', tutar: 850, gun: 14, kategori: 'İletişim', degisken: false },
      { id: 'e8', ad: 'Market / mutfak', tutar: 22000, gun: 1, kategori: 'Mutfak', degisken: true },
      { id: 'e9', ad: 'Yakıt / ulaşım', tutar: 7000, gun: 1, kategori: 'Ulaşım', degisken: true },
      { id: 'e10', ad: 'Dijital abonelikler', tutar: 600, gun: 7, kategori: 'Abonelik', degisken: false },
    ],
    kartlar: [
      {
        id: 'k1',
        ad: 'Maaş kartı',
        limit: 100000,
        borc: 62000,
        asgari: 24800,
        sonOdemeGunu: 8,
        faizAylik: 3.75,
        planliOdeme: 24800,
      },
      {
        id: 'k2',
        ad: 'Alışveriş kartı',
        limit: 40000,
        borc: 18500,
        asgari: 3700,
        sonOdemeGunu: 25,
        faizAylik: 3.75,
        planliOdeme: 6000,
      },
    ],
    krediler: [
      {
        id: 'c1',
        ad: 'İhtiyaç kredisi',
        kalanAnapara: 180000,
        taksit: 12650,
        kalanAy: 20,
        faizAylik: 3.49,
        odemeGunu: 3,
      },
    ],
    birikim: { ...varsayilanBirikim },
    ayarlar: { ...varsayilanAyarlar },
    gecmis: [],
    manuelKur: null,
    odenenler: {},
  }
}
