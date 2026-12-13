import type { AppState, Kurlar } from './types'
import { ornekVeri, varsayilanAyarlar, varsayilanBirikim } from './defaults'

const ANAHTAR = 'ev-finans-paneli:v1'
const KUR_ANAHTAR = 'ev-finans-paneli:kurlar'
const ONS_GRAM = 31.1034768

// ───────────────────────── Yerel kayıt ─────────────────────────

function dizi<T>(x: unknown): T[] {
  return Array.isArray(x) ? (x as T[]) : []
}

/** Eksik alanları varsayılanlarla tamamlar (eski sürüm yedekleri için). */
export function normallestir(ham: unknown): AppState {
  if (!ham || typeof ham !== 'object') throw new Error('Geçersiz veri')
  const h = ham as Partial<AppState>
  if (!Array.isArray(h.giderler) && !Array.isArray(h.gelirler) && !Array.isArray(h.kartlar)) {
    throw new Error('Bu dosya bir Ev Finans Paneli yedeği gibi görünmüyor')
  }
  return {
    surum: 1,
    giderler: dizi(h.giderler),
    gelirler: dizi(h.gelirler),
    kartlar: dizi(h.kartlar),
    krediler: dizi(h.krediler),
    birikim: { ...varsayilanBirikim, ...(h.birikim ?? {}) },
    ayarlar: { ...varsayilanAyarlar, ...(h.ayarlar ?? {}) },
    gecmis: dizi(h.gecmis),
    manuelKur: h.manuelKur ?? null,
    odenenler: h.odenenler && typeof h.odenenler === 'object' ? h.odenenler : {},
  }
}

export function yukle(): AppState {
  try {
    const ham = localStorage.getItem(ANAHTAR)
    if (ham) return normallestir(JSON.parse(ham))
  } catch (e) {
    console.warn('Kayıtlı veri okunamadı, örnek veri yüklendi', e)
  }
  return ornekVeri()
}

export function kaydet(s: AppState) {
  try {
    localStorage.setItem(ANAHTAR, JSON.stringify(s))
  } catch (e) {
    console.error('Kaydedilemedi', e)
  }
}

export function disaAktar(s: AppState) {
  const blob = new Blob([JSON.stringify({ ...s, disaAktarim: new Date().toISOString() }, null, 2)], {
    type: 'application/json',
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  const tarih = new Date().toISOString().slice(0, 10)
  a.href = url
  a.download = `ev-finans-yedek-${tarih}.json`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function iceAktar(dosya: File): Promise<AppState> {
  const metin = await dosya.text()
  return normallestir(JSON.parse(metin))
}

// ───────────────────────── Kurlar ─────────────────────────

function sayiyaCevir(x: unknown): number {
  if (typeof x === 'number') return x
  if (typeof x === 'string') {
    // "6.125,40" ya da "6125.40" biçimlerini destekle
    const t = x.includes(',') ? x.replace(/\./g, '').replace(',', '.') : x
    return Number.parseFloat(t)
  }
  return Number.NaN
}

async function json(url: string, signal?: AbortSignal) {
  const r = await fetch(url, { signal, cache: 'no-store' })
  if (!r.ok) throw new Error(`${url} → ${r.status}`)
  return r.json()
}

/** Birincil kaynak: Truncgil Finans (TL bazlı döviz + gram altın, anahtarsız). */
async function truncgil(signal?: AbortSignal): Promise<Kurlar> {
  const d = await json('https://finans.truncgil.com/v4/today.json', signal)
  const usd = sayiyaCevir(d?.USD?.Selling)
  const eur = sayiyaCevir(d?.EUR?.Selling)
  const gram = sayiyaCevir(d?.GRA?.Selling)
  if (![usd, eur, gram].every((x) => Number.isFinite(x) && x > 0)) throw new Error('Truncgil verisi eksik')
  return { usd, eur, gramAltin: gram, kaynak: 'Truncgil Finans', guncelleme: new Date().toISOString(), manuel: false }
}

/** Yedek kaynak: ExchangeRate-API (döviz) + gold-api.com (ons altın → gram TL). */
async function yedek(signal?: AbortSignal): Promise<Kurlar> {
  const [fx, altin] = await Promise.all([
    json('https://open.er-api.com/v6/latest/USD', signal),
    json('https://api.gold-api.com/price/XAU', signal),
  ])
  const usd = sayiyaCevir(fx?.rates?.TRY)
  const eurPerUsd = sayiyaCevir(fx?.rates?.EUR)
  const ons = sayiyaCevir(altin?.price)
  const eur = usd / eurPerUsd
  const gram = (ons / ONS_GRAM) * usd
  if (![usd, eur, gram].every((x) => Number.isFinite(x) && x > 0)) throw new Error('Yedek kur verisi eksik')
  return { usd, eur, gramAltin: gram, kaynak: 'ExchangeRate-API + gold-api', guncelleme: new Date().toISOString(), manuel: false }
}

export async function kurlariGetir(signal?: AbortSignal): Promise<Kurlar> {
  try {
    return await truncgil(signal)
  } catch (e) {
    if (signal?.aborted) throw e
    console.warn('Birincil kur kaynağı başarısız, yedeğe geçiliyor', e)
    return await yedek(signal)
  }
}

export function sonKurlar(): Kurlar | null {
  try {
    const ham = localStorage.getItem(KUR_ANAHTAR)
    return ham ? (JSON.parse(ham) as Kurlar) : null
  } catch {
    return null
  }
}

export function kurlariSakla(k: Kurlar) {
  try {
    localStorage.setItem(KUR_ANAHTAR, JSON.stringify(k))
  } catch {
    /* yoksay */
  }
}

/** Hiçbir kaynak yokken kullanılan yaklaşık değerler (kullanıcı elle düzeltebilir). */
export const YAKLASIK_KUR: Kurlar = {
  usd: 51,
  eur: 55,
  gramAltin: 6100,
  kaynak: 'Yaklaşık değer (çevrimdışı)',
  guncelleme: '',
  manuel: true,
}
