const tlFmt = new Intl.NumberFormat('tr-TR', {
  style: 'currency',
  currency: 'TRY',
  maximumFractionDigits: 0,
})
const tlFmt2 = new Intl.NumberFormat('tr-TR', {
  style: 'currency',
  currency: 'TRY',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})
const usdFmt = new Intl.NumberFormat('tr-TR', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
})
const sayiFmt = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 })

export const tl = (n: number) => tlFmt.format(Math.round(n || 0))
export const tl2 = (n: number) => tlFmt2.format(n || 0)
export const usd = (n: number) => usdFmt.format(n || 0)
export const sayi = (n: number) => sayiFmt.format(n || 0)
export const gram = (n: number) => `${sayiFmt.format(n || 0)} gr`
export const yuzde = (n: number) => `%${sayiFmt.format(n || 0)}`

/** Kısa TL gösterimi (grafik eksenleri için): 12,5 B ₺ / 1,2 Mn ₺ */
export function tlKisa(n: number): string {
  const a = Math.abs(n)
  if (a >= 1_000_000) return `${sayiFmt.format(n / 1_000_000)} Mn ₺`
  if (a >= 1_000) return `${sayiFmt.format(n / 1_000)} B ₺`
  return `${Math.round(n)} ₺`
}

const AYLAR = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
]
const AYLAR_KISA = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara']

export function buAy(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** Bugünden n ay sonrasının "YYYY-MM" anahtarı */
export function ayEkle(n: number, d = new Date()): string {
  const t = new Date(d.getFullYear(), d.getMonth() + n, 1)
  return buAy(t)
}

export function ayAdi(key: string): string {
  const [y, m] = key.split('-').map(Number)
  return `${AYLAR[m - 1]} ${y}`
}

export function ayKisa(key: string): string {
  const [y, m] = key.split('-').map(Number)
  return `${AYLAR_KISA[m - 1]} ${String(y).slice(2)}`
}

/** "YYYY-MM" iki anahtar arasındaki ay farkı (b - a) */
export function ayFarki(a: string, b: string): number {
  const [ya, ma] = a.split('-').map(Number)
  const [yb, mb] = b.split('-').map(Number)
  return (yb - ya) * 12 + (mb - ma)
}

/** "X ay" → "1 yıl 3 ay" gibi okunur süre */
export function sure(ay: number): string {
  if (!Number.isFinite(ay)) return 'bitmiyor'
  if (ay <= 0) return 'bu ay'
  const y = Math.floor(ay / 12)
  const m = ay % 12
  if (y === 0) return `${m} ay`
  if (m === 0) return `${y} yıl`
  return `${y} yıl ${m} ay`
}

export function tarihSaat(iso: string): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('tr-TR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export const uid = () => Math.random().toString(36).slice(2, 10)
