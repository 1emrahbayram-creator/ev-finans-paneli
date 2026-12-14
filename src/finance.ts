import type { AppState, Ayarlar, Kalem, Kart, Kredi, Kurlar, Snapshot } from './types'
import { ayAdi, ayEkle, ayFarki, buAy, sure, tl, yuzde } from './format'

export const MAKS_AY = 360

// ───────────────────────── Aylık özet ─────────────────────────

export interface KategoriTutar {
  ad: string
  tutar: number
}

export interface Ozet {
  gelir: number
  sabitGider: number
  degiskenGider: number
  toplamGider: number
  kartAsgari: number
  kartPlanli: number
  krediTaksit: number
  borcOdemesi: number // planlı kart ödemeleri + kredi taksitleri
  serbestNakit: number // gelir - gider - borç ödemeleri
  birikimSonrasi: number // serbest nakit - aylık birikim katkısı
  kartBorcu: number
  kartLimit: number
  krediBorcu: number
  toplamBorc: number
  birikimTL: number
  netVarlikTL: number
  netVarlikUSD: number
  netVarlikAltin: number
  giderOrani: number // %
  borcOrani: number // %
  birikimOrani: number // %
  kategoriler: KategoriTutar[]
}

export function birikimTL(s: AppState, k: Kurlar): number {
  const b = s.birikim
  return b.tl + b.usd * k.usd + b.eur * k.eur + b.altinGram * k.gramAltin
}

/** Bu ay karta yapılacak ödeme. Güncel borç girilmemişse (0) asgari/planlı tutar aynen bütçeye yazılır. */
export function kartOdemesi(kart: Kart): number {
  const odeme = Math.max(kart.planliOdeme, kart.asgari)
  return kart.borc > 0 ? Math.min(kart.borc, odeme) : odeme
}

/** Borç planı için gereken bilgi (güncel borç / kalan anapara) eksik mi? */
export function eksikBorcBilgisi(s: AppState): string[] {
  return [
    ...s.kartlar.filter((k) => k.borc <= 0 && kartOdemesi(k) > 0).map((k) => k.ad || 'Kart'),
    ...s.krediler.filter((k) => k.taksit > 0 && (k.kalanAnapara <= 0 || k.kalanAy <= 0)).map((k) => k.ad || 'Kredi'),
  ]
}

export function ozetHesapla(s: AppState, k: Kurlar): Ozet {
  const gelir = topla(s.gelirler.map((g) => g.tutar))
  const sabitGider = topla(s.giderler.filter((g) => !g.degisken).map((g) => g.tutar))
  const degiskenGider = topla(s.giderler.filter((g) => g.degisken).map((g) => g.tutar))
  const toplamGider = sabitGider + degiskenGider
  const kartAsgari = topla(s.kartlar.map((c) => (c.borc > 0 ? Math.min(c.borc, c.asgari) : c.asgari)))
  const kartPlanli = topla(s.kartlar.map(kartOdemesi))
  // Kalan ay bilinmiyorsa (0) taksit yine bütçeye yazılır; biten krediyi silin ya da taksiti 0 yapın.
  const krediTaksit = topla(s.krediler.map((c) => c.taksit))
  const borcOdemesi = kartPlanli + krediTaksit
  const serbestNakit = gelir - toplamGider - borcOdemesi
  const kartBorcu = topla(s.kartlar.map((c) => c.borc))
  const kartLimit = topla(s.kartlar.map((c) => c.limit))
  const krediBorcu = topla(s.krediler.map((c) => c.kalanAnapara))
  const toplamBorc = kartBorcu + krediBorcu
  const bTL = birikimTL(s, k)
  const netVarlikTL = bTL - toplamBorc

  const kat = new Map<string, number>()
  for (const g of s.giderler) kat.set(g.kategori, (kat.get(g.kategori) ?? 0) + g.tutar)
  if (kartPlanli > 0) kat.set('Kart ödemeleri', kartPlanli)
  if (krediTaksit > 0) kat.set('Kredi taksitleri', krediTaksit)
  const kategoriler = [...kat.entries()]
    .map(([ad, tutar]) => ({ ad, tutar }))
    .filter((x) => x.tutar > 0)
    .sort((a, b) => b.tutar - a.tutar)

  const oran = (x: number) => (gelir > 0 ? (x / gelir) * 100 : 0)
  return {
    gelir,
    sabitGider,
    degiskenGider,
    toplamGider,
    kartAsgari,
    kartPlanli,
    krediTaksit,
    borcOdemesi,
    serbestNakit,
    birikimSonrasi: serbestNakit - s.birikim.aylikKatki,
    kartBorcu,
    kartLimit,
    krediBorcu,
    toplamBorc,
    birikimTL: bTL,
    netVarlikTL,
    netVarlikUSD: k.usd > 0 ? netVarlikTL / k.usd : 0,
    netVarlikAltin: k.gramAltin > 0 ? netVarlikTL / k.gramAltin : 0,
    giderOrani: oran(toplamGider),
    borcOrani: oran(borcOdemesi),
    birikimOrani: oran(s.birikim.aylikKatki),
    kategoriler,
  }
}

// ───────────────────────── Borç simülasyonu ─────────────────────────

export function kartFaizi(kart: Kart, a: Ayarlar): number {
  return (kart.faizAylik / 100) * (a.vergiDahil ? 1.3 : 1)
}

/** Kartın asgari ödeme oranı: girilen asgari/borç oranı, yoksa BDDK kuralı (limit ≤ 50.000 → %20, üstü → %40). */
export function asgariOrani(kart: Kart): number {
  if (kart.borc > 0 && kart.asgari > 0) return Math.min(1, Math.max(0.05, kart.asgari / kart.borc))
  return kart.limit > 50000 ? 0.4 : 0.2
}

const ASGARI_TABAN = 100

interface SimBorc {
  id: string
  ad: string
  tur: 'kart' | 'kredi'
  bakiye: number
  r: number
  oran: number // kart: asgari oranı
  taksit: number // kredi taksiti
  planli: number // kart: planlı ödeme
  kalanAy: number // kredi
  bitisAy: number | null
  faiz: number
}

function hazirla(s: AppState): SimBorc[] {
  const kartlar: SimBorc[] = s.kartlar
    .filter((k) => k.borc > 0)
    .map((k) => ({
      id: k.id,
      ad: k.ad || 'Kart',
      tur: 'kart',
      bakiye: k.borc,
      r: kartFaizi(k, s.ayarlar),
      oran: asgariOrani(k),
      taksit: 0,
      planli: Math.max(k.planliOdeme, k.asgari),
      kalanAy: MAKS_AY,
      bitisAy: null,
      faiz: 0,
    }))
  const krediler: SimBorc[] = s.krediler
    .filter((k) => k.kalanAnapara > 0 && k.kalanAy > 0)
    .map((k) => ({
      id: k.id,
      ad: k.ad || 'Kredi',
      tur: 'kredi',
      bakiye: k.kalanAnapara,
      r: k.faizAylik / 100,
      oran: 0,
      taksit: k.taksit,
      planli: k.taksit,
      kalanAy: k.kalanAy,
      bitisAy: null,
      faiz: 0,
    }))
  return [...kartlar, ...krediler]
}

/** Bu ay ödenmesi zorunlu tutar (kredide faiz ay başında eklenir). */
function ayBasi(d: SimBorc, ay: number): number {
  if (d.tur === 'kredi') {
    const faiz = d.bakiye * d.r
    d.faiz += faiz
    d.bakiye += faiz
    // Son taksitte kalan bakiyenin tamamı ödenir.
    return ay >= d.kalanAy ? d.bakiye : Math.min(d.bakiye, d.taksit)
  }
  return Math.min(d.bakiye, Math.max(d.bakiye * d.oran, ASGARI_TABAN))
}

/** Kartta ödeme sonrası kalan bakiyeye faiz işler. */
function ayaSonu(d: SimBorc) {
  if (d.tur === 'kart' && d.bakiye > 0.5) {
    const faiz = d.bakiye * d.r
    d.faiz += faiz
    d.bakiye += faiz
  }
}

export type Strateji = 'asgari' | 'mevcut' | 'cig' | 'kartopu'

export const STRATEJI_ADI: Record<Strateji, string> = {
  asgari: 'Sadece asgari',
  mevcut: 'Mevcut planınız',
  cig: 'Çığ (önce yüksek faiz)',
  kartopu: 'Kartopu (önce küçük borç)',
}

export interface SimSonuc {
  strateji: Strateji
  ay: number // borçsuz kalınan ay sayısı (Infinity = bitmiyor)
  toplamFaiz: number
  toplamOdeme: number
  seri: number[] // her ay sonu toplam borç (index 0 = bugün)
  odemeler: number[] // her ay yapılan toplam borç ödemesi (index 0 = 1. ay)
  bitisler: { id: string; ad: string; ay: number | null }[]
}

/**
 * Tüm borçların ay ay simülasyonu.
 * - asgari: kartlara sadece asgari, kredilere taksit
 * - mevcut: kartlara planlı ödeme, kredilere taksit (biten borcun parası başka borca aktarılmaz)
 * - cig / kartopu: sabit aylık bütçe (planlı ödemeler + ekstra), asgariler ödendikten sonra kalan
 *   tutar sırayla en yüksek faizli (çığ) ya da en küçük bakiyeli (kartopu) borca yatırılır.
 */
export function borcSimulasyonu(s: AppState, strateji: Strateji, ekstra = s.ayarlar.ekstraBorcOdeme): SimSonuc {
  const borclar = hazirla(s)
  const butce =
    topla(borclar.map((d) => (d.tur === 'kart' ? Math.min(d.bakiye, d.planli) : d.taksit))) +
    (strateji === 'cig' || strateji === 'kartopu' ? Math.max(0, ekstra) : 0)

  const seri = [topla(borclar.map((d) => d.bakiye))]
  const odemeler: number[] = []
  let toplamOdeme = 0
  let ay = 0

  while (ay < MAKS_AY && borclar.some((d) => d.bakiye > 0.5)) {
    ay++
    let ayOdeme = 0
    const aktif = borclar.filter((d) => d.bakiye > 0.5)
    const zorunlu = new Map(aktif.map((d) => [d.id, ayBasi(d, ay)]))

    const ode = (d: SimBorc, tutar: number) => {
      const t = Math.max(0, Math.min(tutar, d.bakiye))
      d.bakiye -= t
      ayOdeme += t
      return t
    }

    if (strateji === 'asgari' || strateji === 'mevcut') {
      for (const d of aktif) {
        const z = zorunlu.get(d.id)!
        ode(d, strateji === 'mevcut' && d.tur === 'kart' ? Math.max(z, d.planli) : z)
      }
    } else {
      let kalan = butce
      for (const d of aktif) kalan -= ode(d, zorunlu.get(d.id)!)
      const sira = [...aktif].sort((a, b) =>
        strateji === 'cig' ? b.r - a.r || a.bakiye - b.bakiye : a.bakiye - b.bakiye || b.r - a.r,
      )
      for (const d of sira) {
        if (kalan <= 0) break
        kalan -= ode(d, kalan)
      }
    }

    for (const d of aktif) {
      ayaSonu(d)
      if (d.bakiye <= 0.5 && d.bitisAy === null) {
        d.bakiye = 0
        d.bitisAy = ay
      }
    }
    toplamOdeme += ayOdeme
    odemeler.push(ayOdeme)
    const toplam = topla(borclar.map((d) => d.bakiye))
    seri.push(toplam)
    // Borç büyüyorsa (ödeme faizi karşılamıyor) erken kes.
    if (ay > 24 && toplam > seri[0] * 3) break
  }

  const bitti = borclar.every((d) => d.bakiye <= 0.5)
  return {
    strateji,
    ay: bitti ? ay : Infinity,
    toplamFaiz: topla(borclar.map((d) => d.faiz)),
    toplamOdeme,
    seri,
    odemeler,
    bitisler: borclar.map((d) => ({ id: d.id, ad: d.ad, ay: d.bitisAy })),
  }
}

export interface KartTahmini {
  kart: Kart
  efektifFaiz: number // aylık %
  aylikFaiz: number // bu ayki faiz yükü (TL)
  kullanim: number // limit kullanım %
  asgari: { ay: number; faiz: number }
  planli: { ay: number; faiz: number }
  fazla: { ekstra: number; ay: number; faiz: number } // planlı + ekstra ile
  planliAsgaridenAz: boolean
}

/** Tek bir kartı tek başına simüle eder (sabit ödeme ya da asgari). */
export function kartSim(kart: Kart, a: Ayarlar, mod: 'asgari' | number): { ay: number; faiz: number } {
  const r = kartFaizi(kart, a)
  const oran = asgariOrani(kart)
  let bakiye = kart.borc
  let faiz = 0
  let ay = 0
  while (bakiye > 0.5 && ay < MAKS_AY) {
    ay++
    const zorunlu = Math.min(bakiye, Math.max(bakiye * oran, ASGARI_TABAN))
    const odeme = mod === 'asgari' ? zorunlu : Math.min(bakiye, Math.max(zorunlu, mod))
    bakiye -= odeme
    const f = bakiye * r
    faiz += f
    bakiye += f
    if (ay > 24 && bakiye > kart.borc * 3) return { ay: Infinity, faiz }
  }
  return { ay: bakiye <= 0.5 ? ay : Infinity, faiz }
}

export function kartTahminleri(s: AppState): KartTahmini[] {
  return s.kartlar
    .filter((k) => k.borc > 0)
    .map((kart) => {
      const r = kartFaizi(kart, s.ayarlar)
      const planliTutar = Math.max(kart.planliOdeme, kart.asgari)
      const ekstra = yuvarla(Math.max(1000, planliTutar * 0.25), 500)
      return {
        kart,
        efektifFaiz: r * 100,
        aylikFaiz: kart.borc * r,
        kullanim: kart.limit > 0 ? (kart.borc / kart.limit) * 100 : 0,
        asgari: kartSim(kart, s.ayarlar, 'asgari'),
        planli: kartSim(kart, s.ayarlar, planliTutar),
        fazla: { ekstra, ...kartSim(kart, s.ayarlar, planliTutar + ekstra) },
        planliAsgaridenAz: kart.planliOdeme > 0 && kart.planliOdeme < kart.asgari,
      }
    })
}

export interface KrediTahmini {
  kredi: Kredi
  bitis: string // YYYY-MM
  kalanFaiz: number
  kalanOdeme: number
}

export function krediTahminleri(s: AppState): KrediTahmini[] {
  return s.krediler
    .filter((k) => k.kalanAy > 0)
    .map((kredi) => {
      const kalanOdeme = kredi.taksit * kredi.kalanAy
      return {
        kredi,
        bitis: ayEkle(kredi.kalanAy),
        kalanOdeme,
        kalanFaiz: Math.max(0, kalanOdeme - kredi.kalanAnapara),
      }
    })
}

// ───────────────────────── Birikim projeksiyonu ─────────────────────────

export interface ProjeksiyonNokta {
  ay: string // YYYY-MM
  birikim: number
  borc: number
  netVarlik: number
}

export interface Projeksiyon {
  noktalar: ProjeksiyonNokta[]
  hedefAy: string | null // hedefe ulaşılan ay
  hedefAySayisi: number | null
  hedefIcinGerekenKatki: number | null // hedef tarihe yetişmek için gereken aylık katkı
  hedefTarihAySayisi: number
}

export function birikimProjeksiyonu(s: AppState, k: Kurlar, plan: SimSonuc, ufuk = 36): Projeksiyon {
  const b = s.birikim
  const i = b.getiriYillik / 100 / 12
  const doviz = b.usd * k.usd + b.eur * k.eur + b.altinGram * k.gramAltin // kurlar sabit varsayılır
  const ilkOdeme = plan.odemeler[0] ?? 0
  const hedefTarihAy = Math.max(0, ayFarki(buAy(), b.hedefTarih || buAy()))
  const sonAy = Math.min(120, Math.max(ufuk, hedefTarihAy + 3))

  let nakit = b.tl
  const noktalar: ProjeksiyonNokta[] = []
  let hedefAy: string | null = null
  let hedefAySayisi: number | null = null

  for (let m = 0; m <= 120; m++) {
    if (m > 0) {
      const bosalanBorcOdemesi = s.ayarlar.borcBitinceBirikime
        ? Math.max(0, ilkOdeme - (plan.odemeler[m - 1] ?? 0))
        : 0
      nakit = nakit * (1 + i) + b.aylikKatki + bosalanBorcOdemesi
    }
    const birikim = nakit + doviz
    const borc = plan.seri[Math.min(m, plan.seri.length - 1)] ?? 0
    if (hedefAy === null && b.hedefTutar > 0 && birikim >= b.hedefTutar) {
      hedefAy = ayEkle(m)
      hedefAySayisi = m
    }
    if (m <= sonAy) noktalar.push({ ay: ayEkle(m), birikim, borc, netVarlik: birikim - borc })
    if (m >= sonAy && (hedefAy !== null || b.hedefTutar <= 0)) break
  }

  let hedefIcinGerekenKatki: number | null = null
  if (b.hedefTutar > 0 && hedefTarihAy > 0) {
    const n = hedefTarihAy
    const buyume = Math.pow(1 + i, n)
    const fvMevcut = b.tl * buyume + doviz
    const carpan = i > 0 ? (buyume - 1) / i : n
    hedefIcinGerekenKatki = Math.max(0, (b.hedefTutar - fvMevcut) / carpan)
  }

  return { noktalar, hedefAy, hedefAySayisi, hedefIcinGerekenKatki, hedefTarihAySayisi: hedefTarihAy }
}

// ───────────────────────── Öneriler ─────────────────────────

export type Seviye = 'kritik' | 'uyari' | 'bilgi' | 'iyi'

export interface Oneri {
  seviye: Seviye
  baslik: string
  metin: string
}

const ondalik = (n: number) => n.toFixed(1).replace('.', ',')

export function oneriler(
  s: AppState,
  o: Ozet,
  kartT: KartTahmini[],
  sims: Record<Strateji, SimSonuc>,
  proj: Projeksiyon,
): Oneri[] {
  const out: Oneri[] = []
  const ekle = (seviye: Seviye, baslik: string, metin: string) => out.push({ seviye, baslik, metin })

  const geciken = buAyOdemeleri(s).filter((x) => x.durum === 'gecikti')
  if (geciken.length > 0) {
    ekle(
      'kritik',
      `${geciken.length} ödeme gecikti`,
      `${geciken.map((x) => `${x.ad} (${tl(x.tutar)})`).join(', ')} son ödeme gününü geçti ve ödendi olarak işaretlenmedi. Gecikme faizi ve kredi notu düşüşü yaşamamak için hemen ödeyin.`,
    )
  }

  if (o.gelir <= 0) {
    ekle('bilgi', 'Gelirlerinizi girin', 'Hesaplamaların anlamlı olması için sol taraftaki "Gelirler" bölümüne maaş ve diğer düzenli gelirlerinizi ekleyin.')
    return out
  }

  // 1) Bütçe açığı
  if (o.serbestNakit < 0) {
    ekle(
      'kritik',
      'Bütçe açık veriyor',
      `Gelirleriniz giderleri ve borç ödemelerini karşılamıyor: her ay ${tl(-o.serbestNakit)} açık oluşuyor. Bu açık genelde yeni kart borcuyla kapanır ve borç sarmalına yol açar. Önce değişken giderleri (${tl(o.degiskenGider)}) gözden geçirin.`,
    )
  } else if (o.birikimSonrasi < 0) {
    ekle(
      'uyari',
      'Birikim hedefi bütçeyi aşıyor',
      `Planladığınız ${tl(s.birikim.aylikKatki)} aylık birikim, serbest nakdinizden (${tl(o.serbestNakit)}) ${tl(-o.birikimSonrasi)} fazla. Katkıyı düşürün ya da gider kısın.`,
    )
  }

  // 2) Kart bazlı uyarılar
  for (const t of kartT) {
    const ad = t.kart.ad || 'Kart'
    if (!Number.isFinite(t.planli.ay)) {
      ekle('kritik', `${ad}: bu borç bu ödemeyle bitmez`, `Aylık faiz yükü (${tl(t.aylikFaiz)}) ödemenize yakın ya da üstünde. Ödemeyi artırmadan borç kapanmaz.`)
      continue
    }
    if (t.planliAsgaridenAz) {
      ekle('kritik', `${ad}: planlı ödeme asgarinin altında`, `Asgari ödeme tutarı ${tl(t.kart.asgari)}. Asgarinin altında ödeme gecikme faizi ve kredi notunda düşüş demektir; hesaplamada asgari tutar esas alındı.`)
    }
    const sadeceAsgari = Math.max(t.kart.planliOdeme, t.kart.asgari) <= t.kart.asgari * 1.02
    if (sadeceAsgari && t.kart.borc > t.kart.asgari) {
      ekle(
        'uyari',
        `${ad}: sadece asgari ödeniyor`,
        `Sadece asgari ile bu borç ${sure(t.asgari.ay)} sürer ve ${tl(t.asgari.faiz)} faiz ödersiniz. Ayda ${tl(t.fazla.ekstra)} fazla öderseniz ${sure(t.fazla.ay)} içinde biter, ${tl(t.asgari.faiz - t.fazla.faiz)} faizden kurtulursunuz.`,
      )
    } else if (Number.isFinite(t.fazla.ay) && t.planli.ay - t.fazla.ay >= 1) {
      ekle(
        'bilgi',
        `${ad}: ${sure(t.planli.ay - t.fazla.ay)} erken bitirme fırsatı`,
        `Şu an ${sure(t.planli.ay)} içinde kapanıyor (${tl(t.planli.faiz)} faiz). Ödemeyi ayda ${tl(t.fazla.ekstra)} artırırsanız ${sure(t.planli.ay - t.fazla.ay)} erken bitirir, ${tl(t.planli.faiz - t.fazla.faiz)} faiz tasarrufu yaparsınız.`,
      )
    }
    if (t.kullanim >= 80) {
      ekle('uyari', `${ad}: limit kullanımı ${yuzde(t.kullanim)}`, 'Limitin %80 üzerinde kullanılması kredi notunu olumsuz etkiler. Kullanımı %30–50 bandına indirmeyi hedefleyin; karta yeni harcama eklemeyin.')
    }
  }

  // 3) Hangi borç önce?
  const borcSayisi = kartT.length + s.krediler.filter((x) => x.kalanAy > 0 && x.kalanAnapara > 0).length
  if (borcSayisi >= 2) {
    const { cig, kartopu, mevcut } = sims
    const ilk = enYuksekFaizli(s)
    if (ilk) {
      ekle(
        'bilgi',
        `Önce "${ilk.ad}" borcuna yüklenin`,
        `Aylık efektif faizi en yüksek borç bu (${yuzde(ilk.faiz)}). Diğerlerinin asgarisini/taksitini ödeyip artan her lirayı buna yatırmak (çığ yöntemi) toplam faizi en aza indirir.`,
      )
    }
    if (Number.isFinite(cig.ay) && Number.isFinite(mevcut.ay) && mevcut.ay > cig.ay) {
      ekle(
        'iyi',
        `Çığ yöntemiyle ${sure(mevcut.ay - cig.ay)} erken borçsuz kalırsınız`,
        `Biten borcun ödemesini bir sonrakine aktarır ve ayda ${tl(s.ayarlar.ekstraBorcOdeme)} ekstra ayırırsanız tüm borçlar ${sure(cig.ay)} içinde biter (mevcut plan: ${sure(mevcut.ay)}). Faiz farkı: ${tl(mevcut.toplamFaiz - cig.toplamFaiz)}.`,
      )
    }
    if (Number.isFinite(cig.ay) && Number.isFinite(kartopu.ay) && kartopu.toplamFaiz - cig.toplamFaiz > 500) {
      ekle(
        'bilgi',
        'Çığ mı, kartopu mu?',
        `Kartopu (önce küçük borç) motivasyon sağlar ama çığa göre ${tl(kartopu.toplamFaiz - cig.toplamFaiz)} daha fazla faiz ödetir.`,
      )
    }
  }

  // 4) Ekstra ödeme what-if
  if (o.serbestNakit > 0 && o.toplamBorc > 0) {
    const pay = yuvarla(o.birikimSonrasi > 0 ? o.birikimSonrasi * 0.5 : o.serbestNakit * 0.25, 500)
    if (pay >= 500) {
      const sim = borcSimulasyonu(s, 'cig', pay)
      if (Number.isFinite(sim.ay) && Number.isFinite(sims.mevcut.ay) && sims.mevcut.ay > sim.ay) {
        ekle(
          'bilgi',
          'Artan paranın bir kısmını borca yönlendirin',
          `Bütçede kalan paradan ayda ${tl(pay)} borca ayırırsanız (çığ sırasıyla) borçlarınız ${sure(sims.mevcut.ay - sim.ay)} erken biter ve ${tl(sims.mevcut.toplamFaiz - sim.toplamFaiz)} daha az faiz ödersiniz.`,
        )
      }
    }
  }

  // 5) Gider oranları
  if (o.borcOrani > 40) {
    ekle('kritik', `Borç ödemelerinin gelire oranı ${yuzde(o.borcOrani)}`, 'Genel kabul gören üst sınır ~%35–40. Yeni borçlanmadan kaçının ve faizi en yüksek borcu hızla kapatın.')
  } else if (o.borcOrani > 30) {
    ekle('uyari', `Borç ödemelerinin gelire oranı ${yuzde(o.borcOrani)}`, 'Oran yüksek sayılır; yeni taksitli alışveriş ve kredi kullanımını erteleyin.')
  }
  if (o.giderOrani > 60) {
    ekle('uyari', `Giderlerin gelire oranı ${yuzde(o.giderOrani)}`, "50/30/20 kuralına göre ihtiyaçlar gelirin ~%50'sini aşmamalı. En büyük kalemlerden başlayarak kısılabilecekleri belirleyin.")
  }
  const enBuyuk = o.kategoriler.find((x) => x.ad !== 'Kart ödemeleri' && x.ad !== 'Kredi taksitleri')
  if (enBuyuk && enBuyuk.tutar / o.gelir > 0.12) {
    ekle('bilgi', `En büyük gider kalemi: ${enBuyuk.ad}`, `Aylık ${tl(enBuyuk.tutar)}; gelire oranı ${yuzde((enBuyuk.tutar / o.gelir) * 100)}. Burada yapılacak %10'luk tasarruf ayda ${tl(enBuyuk.tutar * 0.1)}, yılda ${tl(enBuyuk.tutar * 1.2)} eder.`)
  }
  const iletisim = s.giderler.filter((g) => g.kategori === 'İletişim' && g.tutar > 0)
  if (iletisim.length >= 3) {
    ekle('bilgi', 'İletişim giderlerini birleştirin', `${iletisim.length} ayrı iletişim faturası toplam ${tl(topla(iletisim.map((x) => x.tutar)))}. Hat + ev interneti aile paketleri çoğu zaman daha ucuzdur; taahhüt bitiş tarihlerini kontrol edin.`)
  }

  // 6) Acil durum fonu
  const aylikZorunlu = o.toplamGider + o.kartAsgari + o.krediTaksit
  const fonHedef = aylikZorunlu * s.ayarlar.acilFonAy
  const kacAy = aylikZorunlu > 0 ? o.birikimTL / aylikZorunlu : 0
  if (o.birikimTL < fonHedef) {
    const eksik = fonHedef - o.birikimTL
    const sureAy = s.birikim.aylikKatki > 0 ? Math.ceil(eksik / s.birikim.aylikKatki) : Infinity
    ekle(
      kacAy < 2 ? 'uyari' : 'bilgi',
      `Acil durum fonu: ${ondalik(kacAy)} aylık`,
      `Birikiminiz ${ondalik(kacAy)} aylık zorunlu gideri karşılıyor. ${s.ayarlar.acilFonAy} aylık hedef için ${tl(eksik)} daha gerekli${Number.isFinite(sureAy) ? ` — mevcut katkıyla ${sure(sureAy)}` : ''}. Bu parayı kolay ulaşılır bir hesapta tutun.`,
    )
  } else {
    ekle('iyi', 'Acil durum fonunuz hazır', `Birikiminiz ${ondalik(kacAy)} aylık zorunlu gideri karşılıyor.`)
  }

  // 7) Birikim faizi vs borç faizi
  const enYuksek = enYuksekFaizli(s)
  if (enYuksek && s.birikim.tl > fonHedef && enYuksek.faiz > s.birikim.getiriYillik / 12) {
    ekle('bilgi', 'Borç faizi birikim getirisinden yüksek', `"${enYuksek.ad}" aylık ${yuzde(enYuksek.faiz)} faiz işletirken TL birikiminiz aylık ~${yuzde(s.birikim.getiriYillik / 12)} getiriyor. Acil durum fonunun üstündeki TL birikimle bu borcu kapatmak toplam maliyeti düşürür.`)
  }

  // 8) Birikim hedefi
  if (s.birikim.hedefTutar > 0) {
    const hedefAd = s.birikim.hedefAd || 'Birikim hedefi'
    if (proj.hedefAy !== null && proj.hedefAySayisi !== null) {
      const gec = proj.hedefTarihAySayisi > 0 && proj.hedefAySayisi > proj.hedefTarihAySayisi
      ekle(
        gec ? 'uyari' : 'iyi',
        `${hedefAd}: ${ayAdi(proj.hedefAy)}`,
        gec
          ? `Bu gidişle hedefe ${sure(proj.hedefAySayisi)} sonra ulaşılıyor, planladığınız tarihten (${ayAdi(s.birikim.hedefTarih)}) geç. Yetişmek için aylık katkı ~${tl(proj.hedefIcinGerekenKatki ?? 0)} olmalı.`
          : `Mevcut katkı, getiri ve biten borçların aktarılmasıyla hedefe ${sure(proj.hedefAySayisi)} içinde ulaşıyorsunuz.`,
      )
    } else {
      ekle('uyari', `${hedefAd}: 10 yıl içinde ulaşılamıyor`, `Hedef tarihe yetişmek için aylık katkı ~${tl(proj.hedefIcinGerekenKatki ?? 0)} olmalı.`)
    }
  }

  // 9) Eksik borç bilgisi
  const eksik = eksikBorcBilgisi(s)
  if (eksik.length > 0) {
    ekle(
      'bilgi',
      'Borç tahmini için bilgi eksik',
      `${eksik.join(', ')} için güncel borç / kalan anapara ve kalan taksit girilmemiş. Ödemeler bütçeye yazıldı, ancak "ne zaman biter" ve faiz hesapları için Bilgilerim sekmesinden güncel borç, aylık faiz ve (kredide) kalan taksit sayısını girin.`,
    )
  }

  // 10) Geçen aya göre
  const son = [...s.gecmis].filter((x) => x.ay < buAy()).sort((a, b) => b.ay.localeCompare(a.ay))[0]
  if (son && (son.toplamBorc > 0 || o.toplamBorc > 0)) {
    const fark = son.toplamBorc - o.toplamBorc
    ekle(
      fark >= 0 ? 'iyi' : 'uyari',
      fark >= 0 ? `${ayAdi(son.ay)} kaydına göre borç ${tl(fark)} azaldı` : `${ayAdi(son.ay)} kaydına göre borç ${tl(-fark)} arttı`,
      `Net varlık değişimi: ${tl(o.netVarlikTL - son.netVarlikTL)}.`,
    )
  }

  if (o.serbestNakit > 0 && o.toplamBorc === 0 && o.borcOdemesi === 0) {
    ekle('iyi', 'Borçsuzsunuz', 'Serbest nakdin düzenli olarak birikime yönlendirilmesi için maaş günü otomatik talimat kurmayı düşünebilirsiniz.')
  }

  const sira: Record<Seviye, number> = { kritik: 0, uyari: 1, bilgi: 2, iyi: 3 }
  return out.sort((a, b) => sira[a.seviye] - sira[b.seviye])
}

function enYuksekFaizli(s: AppState): { ad: string; faiz: number } | null {
  const adaylar = [
    ...s.kartlar.filter((k) => k.borc > 0).map((k) => ({ ad: k.ad, faiz: kartFaizi(k, s.ayarlar) * 100 })),
    ...s.krediler.filter((k) => k.kalanAnapara > 0 && k.kalanAy > 0).map((k) => ({ ad: k.ad, faiz: k.faizAylik })),
  ]
  adaylar.sort((a, b) => b.faiz - a.faiz)
  return adaylar[0] ?? null
}

// ───────────────────────── Ödeme takvimi ─────────────────────────

export interface TakvimOgesi {
  gun: number
  kalanGun: number
  ad: string
  tutar: number
  tur: 'gelir' | 'gider' | 'kart' | 'kredi'
}

export function odemeTakvimi(s: AppState, bugun = new Date()): TakvimOgesi[] {
  const g = bugun.getDate()
  const ayGun = new Date(bugun.getFullYear(), bugun.getMonth() + 1, 0).getDate()
  const kalan = (gun: number) => {
    const d = Math.min(Math.max(1, gun || 1), ayGun)
    return d >= g ? d - g : ayGun - g + d
  }
  const liste = [
    ...s.gelirler.map((x) => ({ gun: x.gun, ad: x.ad, tutar: x.tutar, tur: 'gelir' as const })),
    ...s.giderler.filter((x) => !x.degisken).map((x) => ({ gun: x.gun, ad: x.ad, tutar: x.tutar, tur: 'gider' as const })),
    ...s.kartlar.filter((x) => kartOdemesi(x) > 0).map((x) => ({ gun: x.sonOdemeGunu, ad: `${x.ad} son ödeme`, tutar: kartOdemesi(x), tur: 'kart' as const })),
    ...s.krediler.filter((x) => x.taksit > 0).map((x) => ({ gun: x.odemeGunu, ad: `${x.ad} taksiti`, tutar: x.taksit, tur: 'kredi' as const })),
  ]
  // Günü bilinmeyen (0) kalemler takvimde gösterilmez.
  return liste.filter((x) => x.gun > 0 && x.tutar > 0).map((x) => ({ ...x, kalanGun: kalan(x.gun) })).sort((a, b) => a.kalanGun - b.kalanGun)
}

// ───────────────────────── Bu ayın ödemeleri (ödendi / gecikti) ─────────────────────────

export type OdemeDurumu = 'odendi' | 'gecikti' | 'yaklasiyor' | 'bekliyor'

export interface AylikOdeme {
  id: string
  ad: string
  tur: 'gider' | 'kart' | 'kredi'
  tutar: number
  gun: number
  durum: OdemeDurumu
  kalanGun: number | null // son güne kaç gün var (gün girilmemişse null)
}

export function buAyOdemeleri(s: AppState, bugun = new Date()): AylikOdeme[] {
  const odenen = new Set(s.odenenler?.[buAy(bugun)] ?? [])
  const g = bugun.getDate()
  const liste = [
    ...s.giderler.filter((x) => x.tutar > 0).map((x) => ({ id: x.id, ad: x.ad || 'Gider', tur: 'gider' as const, tutar: x.tutar, gun: x.gun })),
    ...s.kartlar.filter((x) => kartOdemesi(x) > 0).map((x) => ({ id: x.id, ad: x.ad || 'Kart', tur: 'kart' as const, tutar: kartOdemesi(x), gun: x.sonOdemeGunu })),
    ...s.krediler.filter((x) => x.taksit > 0).map((x) => ({ id: x.id, ad: x.ad || 'Kredi', tur: 'kredi' as const, tutar: x.taksit, gun: x.odemeGunu })),
  ]
  const sira: Record<OdemeDurumu, number> = { gecikti: 0, yaklasiyor: 1, bekliyor: 2, odendi: 3 }
  return liste
    .map((x) => {
      const kalanGun = x.gun > 0 ? x.gun - g : null
      const durum: OdemeDurumu = odenen.has(x.id)
        ? 'odendi'
        : kalanGun !== null && kalanGun < 0
          ? 'gecikti'
          : kalanGun !== null && kalanGun <= 3
            ? 'yaklasiyor'
            : 'bekliyor'
      return { ...x, kalanGun, durum }
    })
    .sort((a, b) => sira[a.durum] - sira[b.durum] || (a.gun || 99) - (b.gun || 99) || b.tutar - a.tutar)
}

// ───────────────────────── Anlık görüntü (geçmiş) ─────────────────────────

/** Bu ayın kalem kalem dökümü (geçmiş kaydı için) */
export function aylikKalemler(s: AppState, odemeler: AylikOdeme[]): Kalem[] {
  return [
    ...s.gelirler.filter((g) => g.tutar > 0).map((g): Kalem => ({ ad: g.ad || 'Gelir', tur: 'gelir', tutar: g.tutar })),
    ...odemeler.map((x): Kalem => ({ ad: x.ad, tur: x.tur, tutar: x.tutar, odendi: x.durum === 'odendi' })),
    ...(s.birikim.aylikKatki > 0 ? [{ ad: s.birikim.hedefAd || 'Birikim', tur: 'birikim', tutar: s.birikim.aylikKatki } as Kalem] : []),
  ]
}

export function snapshotOlustur(k: Kurlar, o: Ozet, otomatik: boolean, ay = buAy(), kalemler?: Kalem[]): Snapshot {
  const birikim = kalemler ? topla(kalemler.filter((x) => x.tur === 'birikim').map((x) => x.tutar)) : 0
  return {
    ...(kalemler ? { kalemler, birikim } : {}),
    ay,
    tarih: new Date().toISOString(),
    otomatik,
    gelir: o.gelir,
    gider: o.toplamGider,
    borcOdemesi: o.borcOdemesi,
    serbestNakit: o.serbestNakit,
    kartBorcu: o.kartBorcu,
    krediBorcu: o.krediBorcu,
    toplamBorc: o.toplamBorc,
    birikimTL: o.birikimTL,
    netVarlikTL: o.netVarlikTL,
    netVarlikUSD: o.netVarlikUSD,
    netVarlikAltin: o.netVarlikAltin,
    kurlar: { usd: k.usd, eur: k.eur, gramAltin: k.gramAltin },
  }
}

// ───────────────────────── yardımcılar ─────────────────────────

export function topla(xs: number[]): number {
  return xs.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0)
}

function yuvarla(n: number, adim: number): number {
  return Math.round(n / adim) * adim
}
