export const KATEGORILER = [
  'Fatura',
  'Konut',
  'İletişim',
  'Mutfak',
  'Ulaşım',
  'Eğitim',
  'Sağlık',
  'Abonelik',
  'Sigorta',
  'Diğer',
] as const
export type Kategori = (typeof KATEGORILER)[number]

export interface Gider {
  id: string
  ad: string
  tutar: number
  gun: number // ayın kaçında ödenir
  kategori: Kategori
  degisken: boolean // true = tahmini/değişken gider (market, yakıt...)
}

export interface Gelir {
  id: string
  ad: string
  tutar: number
  gun: number
}

export interface Kart {
  id: string
  ad: string
  limit: number
  borc: number // güncel borç
  asgari: number // bu ayın asgari ödeme tutarı
  sonOdemeGunu: number
  faizAylik: number // aylık akdi faiz %
  planliOdeme: number // her ay ödemeyi planladığınız tutar
}

export interface Kredi {
  id: string
  ad: string
  kalanAnapara: number
  taksit: number
  kalanAy: number
  faizAylik: number
  odemeGunu: number
}

export interface Birikim {
  tl: number
  usd: number
  eur: number
  altinGram: number
  aylikKatki: number // her ay birikime ayrılacak tutar
  getiriYillik: number // TL birikimin yıllık getirisi % (mevduat vb.)
  hedefAd: string
  hedefTutar: number
  hedefTarih: string // YYYY-MM
}

export interface Ayarlar {
  vergiDahil: boolean // kart faizine KKDF + BSMV (%30) ekle
  acilFonAy: number
  ekstraBorcOdeme: number // strateji simülasyonunda borca ayrılacak ekstra aylık tutar
  borcBitinceBirikime: boolean // biten borcun taksiti birikime aktarılsın
}

export interface Kurlar {
  usd: number
  eur: number
  gramAltin: number
  kaynak: string
  guncelleme: string // ISO
  manuel: boolean
}

/** Bir aya ait tek satır: maaş, fatura, kart ödemesi, birikim… */
export interface Kalem {
  ad: string
  tur: 'gelir' | 'gider' | 'kart' | 'kredi' | 'birikim'
  tutar: number
  odendi?: boolean
  not?: string
}

export interface Snapshot {
  ay: string // YYYY-MM
  tarih: string // ISO
  otomatik: boolean
  gelir: number
  gider: number
  borcOdemesi: number
  serbestNakit: number
  kartBorcu: number
  krediBorcu: number
  toplamBorc: number
  birikimTL: number
  netVarlikTL: number
  netVarlikUSD: number
  netVarlikAltin: number
  kurlar: { usd: number; eur: number; gramAltin: number }
  not?: string
  /** O ay birikime ayrılan TL */
  birikim?: number
  /** O ayın kalem kalem dökümü */
  kalemler?: Kalem[]
}

export interface AppState {
  surum: 1
  giderler: Gider[]
  gelirler: Gelir[]
  kartlar: Kart[]
  krediler: Kredi[]
  birikim: Birikim
  ayarlar: Ayarlar
  gecmis: Snapshot[]
  manuelKur: Kurlar | null
  /** "YYYY-MM" → o ay ödendi olarak işaretlenen kalem id'leri */
  odenenler: Record<string, string[]>
}
