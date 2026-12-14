import { useMemo, useState, type ReactNode } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { AppState, Kalem, Kurlar, Snapshot } from '../types'
import type { AylikOdeme, KartTahmini, KrediTahmini, Oneri, Ozet, Projeksiyon, SimSonuc, Strateji } from '../finance'
import { eksikBorcBilgisi, snapshotOlustur } from '../finance'
import { ayAdi, ayEkle, ayKisa, buAy, sure, tarihSaat, tl, tlKisa, yuzde } from '../format'

export interface Hesap {
  ozet: Ozet
  kartT: KartTahmini[]
  krediT: KrediTahmini[]
  sims: Record<Strateji, SimSonuc>
  proj: Projeksiyon
  oneriler: Oneri[]
  odemeler: AylikOdeme[]
  kalemler: Kalem[]
}

export type Sekme = 'ozet' | 'bilgi' | 'borc' | 'oneri' | 'yil'

interface Props {
  s: AppState
  set: (fn: (s: AppState) => AppState) => void
  kurlar: Kurlar
  h: Hesap
  bildir: (m: string) => void
  git: (s: Sekme) => void
}

const RENK = { mavi: '#257de0', turuncu: '#f47230', yesil: '#0aac23', sari: '#f2a600', kirmizi: '#dc3c3d', aqua: '#00b894', gri: '#98a2b3' }
const IZGARA = '#eaecf0'
const EKSEN = '#d0d5dd'
const ETIKET = { fill: '#667085', fontSize: 12 }
const tlFormat = (v: unknown) => tl(Number(v))
/** Eksen için kısa sayı: 250000 → 250B, 1200000 → 1,2Mn */
const eksen = (v: number) => {
  const a = Math.abs(v)
  if (a >= 1e6) return `${(v / 1e6).toLocaleString('tr-TR', { maximumFractionDigits: 1 })}Mn`
  if (a >= 1e3) return `${Math.round(v / 1e3)}B`
  return String(v)
}

// ───────────────────────── ortak parçalar ─────────────────────────

function Kart({ baslik, children, sag, sinif }: { baslik?: string; children: ReactNode; sag?: ReactNode; sinif?: string }) {
  return (
    <section className={`kart ${sinif ?? ''}`}>
      {(baslik || sag) && (
        <header className="kart-ust">
          {baslik && <h3>{baslik}</h3>}
          {sag}
        </header>
      )}
      {children}
    </section>
  )
}

type Ton = 'iyi' | 'dikkat' | 'kotu' | 'notr'

function Ilerleme({ oran, ton, etiket }: { oran: number; ton: Ton; etiket?: string }) {
  return (
    <div className={`ilerleme ${ton}`} role="progressbar" aria-valuenow={Math.round(oran)} aria-valuemin={0} aria-valuemax={100} aria-label={etiket}>
      <div className="ilerleme-dolu" style={{ width: `${Math.max(0, Math.min(100, oran))}%` }} />
    </div>
  )
}

function Rozet({ ton, children }: { ton: Ton; children: ReactNode }) {
  return <span className={`rozet ${ton}`}>{children}</span>
}

function Bos({ children, eylem }: { children: ReactNode; eylem?: ReactNode }) {
  return (
    <div className="bos-durum">
      <p>{children}</p>
      {eylem}
    </div>
  )
}

const SEVIYE: Record<Oneri['seviye'], { ikon: string; ad: string; ton: Ton }> = {
  kritik: { ikon: '!', ad: 'Acil', ton: 'kotu' },
  uyari: { ikon: '!', ad: 'Dikkat', ton: 'dikkat' },
  bilgi: { ikon: 'i', ad: 'Fırsat', ton: 'notr' },
  iyi: { ikon: '✓', ad: 'İyi', ton: 'iyi' },
}

function OneriListesi({ liste }: { liste: Oneri[] }) {
  return (
    <ul className="oneriler">
      {liste.map((x, i) => (
        <li key={i} className={`oneri ${SEVIYE[x.seviye].ton}`}>
          <span className="oneri-ikon" aria-hidden>
            {SEVIYE[x.seviye].ikon}
          </span>
          <div>
            <Rozet ton={SEVIYE[x.seviye].ton}>{SEVIYE[x.seviye].ad}</Rozet>
            <strong className="oneri-baslik">{x.baslik}</strong>
            <p>{x.metin}</p>
          </div>
        </li>
      ))}
    </ul>
  )
}

// ───────────────────────── ÖZET ─────────────────────────

const DURUM_ADI: Record<AylikOdeme['durum'], string> = { odendi: 'Ödendi', gecikti: 'Gecikti', yaklasiyor: 'Yaklaşıyor', bekliyor: 'Ödenmedi' }
const DURUM_TON: Record<AylikOdeme['durum'], Ton> = { odendi: 'iyi', gecikti: 'kotu', yaklasiyor: 'dikkat', bekliyor: 'notr' }
const TUR_ADI: Record<AylikOdeme['tur'], string> = { gider: 'Gider', kart: 'Kredi kartı', kredi: 'Kredi taksiti' }

function gunMetni(x: AylikOdeme) {
  if (x.kalanGun === null) return ''
  if (x.durum === 'odendi') return `ayın ${x.gun}. günü`
  if (x.kalanGun < 0) return `${-x.kalanGun} gün gecikti`
  if (x.kalanGun === 0) return 'bugün son gün'
  return `${x.kalanGun} gün kaldı`
}

export function OzetEkrani({ s, set, h, git }: Props) {
  const o = h.ozet
  const odemeler = h.odemeler
  const odenenTutar = odemeler.filter((x) => x.durum === 'odendi').reduce((a, x) => a + x.tutar, 0)
  const toplamOdeme = odemeler.reduce((a, x) => a + x.tutar, 0)
  const odenenSayi = odemeler.filter((x) => x.durum === 'odendi').length
  const geciken = odemeler.filter((x) => x.durum === 'gecikti').length

  const borcTon: Ton = o.borcOrani > 40 ? 'kotu' : o.borcOrani > 30 ? 'dikkat' : 'iyi'
  const borcDurum = o.borcOrani > 40 ? 'Riskli' : o.borcOrani > 30 ? 'Dikkat' : 'İyi'

  const birikim = Math.min(s.birikim.aylikKatki, Math.max(0, o.serbestNakit))
  const dilimler = [
    { ad: 'Giderler', tutar: o.toplamGider, renk: RENK.mavi },
    { ad: 'Kart ödemeleri', tutar: o.kartPlanli, renk: RENK.turuncu },
    { ad: 'Kredi taksitleri', tutar: o.krediTaksit, renk: RENK.sari },
    { ad: 'Birikim', tutar: birikim, renk: RENK.yesil },
    { ad: 'Kalan', tutar: Math.max(0, o.serbestNakit - birikim), renk: RENK.aqua },
  ]
  const payda = Math.max(o.gelir, o.toplamGider + o.borcOdemesi, 1)

  const aylikZorunlu = o.toplamGider + o.kartAsgari + o.krediTaksit
  const fonHedef = aylikZorunlu * s.ayarlar.acilFonAy
  const enBuyuk = [...odemeler].sort((a, b) => b.tutar - a.tutar).slice(0, 6)
  const enBuyukMax = enBuyuk[0]?.tutar || 1

  const isaretle = (id: string) =>
    set((x) => {
      const ay = buAy()
      const liste = new Set(x.odenenler?.[ay] ?? [])
      if (liste.has(id)) liste.delete(id)
      else liste.add(id)
      return { ...x, odenenler: { ...x.odenenler, [ay]: [...liste] } }
    })

  return (
    <div className="ekran">
      <section className={`hero ${o.serbestNakit < 0 ? 'kotu' : 'iyi'}`}>
        <span className="hero-etiket">{ayAdi(buAy())} · bu ay elinizde kalan</span>
        <span className="hero-deger">{tl(o.serbestNakit)}</span>
        <span className="hero-alt">
          {o.serbestNakit < 0 ? 'Gelir giderleri karşılamıyor. ' : ''}
          Gelir {tl(o.gelir)} − giderler {tl(o.toplamGider)} − borç ödemeleri {tl(o.borcOdemesi)}
        </span>
      </section>

      <div className="kutucuklar">
        <div className="kutucuk iyi">
          <span className="kutucuk-ad">Gelir</span>
          <span className="kutucuk-deger">{tl(o.gelir)}</span>
        </div>
        <div className="kutucuk">
          <span className="kutucuk-ad">Giderler</span>
          <span className="kutucuk-deger">{tl(o.toplamGider)}</span>
        </div>
        <div className="kutucuk kotu">
          <span className="kutucuk-ad">Borç ödemeleri</span>
          <span className="kutucuk-deger">{tl(o.borcOdemesi)}</span>
        </div>
        <div className="kutucuk kotu">
          <span className="kutucuk-ad">Toplam borç</span>
          <span className="kutucuk-deger">{o.toplamBorc > 0 ? tl(o.toplamBorc) : '—'}</span>
          {o.toplamBorc === 0 && o.borcOdemesi > 0 && (
            <button type="button" className="mini-link" onClick={() => git('bilgi')}>
              Güncel borçları gir
            </button>
          )}
        </div>
      </div>

      {o.gelir > 0 && (
        <Kart baslik="Gelirinizden borca giden pay" sag={<Rozet ton={borcTon}>{borcDurum}</Rozet>}>
          <div className="buyuk-oran">
            <span className={`oran-deger ${borcTon}`}>{yuzde(o.borcOrani)}</span>
            <span className="oran-aciklama">Sağlıklı sınır en fazla %30–40</span>
          </div>
          <Ilerleme oran={o.borcOrani} ton={borcTon} etiket="Borç ödemelerinin gelire oranı" />
        </Kart>
      )}

      <Kart
        baslik="Bu ayın ödemeleri"
        sag={geciken > 0 ? <Rozet ton="kotu">{geciken} gecikti</Rozet> : odenenSayi === odemeler.length && odemeler.length > 0 ? <Rozet ton="iyi">Hepsi ödendi</Rozet> : undefined}
      >
        {odemeler.length === 0 ? (
          <Bos eylem={<button className="btn" onClick={() => git('bilgi')}>Bilgileri gir</button>}>Henüz ödeme yok.</Bos>
        ) : (
          <>
            <div className="ilerleme-baslik">
              <span>
                <strong>{odenenSayi}</strong> / {odemeler.length} ödendi
              </span>
              <span>
                {tl(odenenTutar)} / {tl(toplamOdeme)}
              </span>
            </div>
            <Ilerleme oran={toplamOdeme > 0 ? (odenenTutar / toplamOdeme) * 100 : 0} ton="iyi" etiket="Ödenen tutar" />
            <p className="ipucu">Ödediğiniz kalemin üstüne dokunun, "Ödendi" olarak işaretlensin.</p>
            <ul className="odemeler">
              {odemeler.map((x) => (
                <li key={x.id}>
                  <button type="button" className={`odeme ${x.durum}`} onClick={() => isaretle(x.id)} aria-pressed={x.durum === 'odendi'}>
                    <span className="odeme-kutu" aria-hidden>
                      {x.durum === 'odendi' ? '✓' : ''}
                    </span>
                    <span className="odeme-ad">
                      {x.ad}
                      <small>
                        {TUR_ADI[x.tur]}
                        {gunMetni(x) ? ` · ${gunMetni(x)}` : ''}
                      </small>
                    </span>
                    <span className="odeme-sag">
                      <span className="odeme-tutar">{tl(x.tutar)}</span>
                      <Rozet ton={DURUM_TON[x.durum]}>{DURUM_ADI[x.durum]}</Rozet>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </Kart>

      {h.oneriler.length > 0 && (
        <Kart
          baslik="Size önerilerim"
          sag={
            <button type="button" className="mini-link" onClick={() => git('oneri')}>
              Tümü ({h.oneriler.length}) →
            </button>
          }
        >
          <OneriListesi liste={h.oneriler.slice(0, 3)} />
        </Kart>
      )}

      <Kart baslik="Para nereye gidiyor?">
        <div className="segment-cubuk" role="img" aria-label="Gelirin dağılımı">
          {dilimler.map((d) => (d.tutar > 0 ? <div key={d.ad} className="segment" style={{ flexGrow: d.tutar / payda, background: d.renk }} /> : null))}
        </div>
        <ul className="lejant">
          {dilimler
            .filter((d) => d.tutar > 0)
            .map((d) => (
              <li key={d.ad}>
                <span className="nokta" style={{ background: d.renk }} />
                <span>{d.ad}</span>
                <strong>{tl(d.tutar)}</strong>
                <span className="soluk">{o.gelir > 0 ? yuzde((d.tutar / o.gelir) * 100) : ''}</span>
              </li>
            ))}
        </ul>
      </Kart>

      {enBuyuk.length > 0 && (
        <Kart baslik="En büyük ödemeleriniz">
          <ul className="cubuk-liste">
            {enBuyuk.map((x) => (
              <li key={x.id}>
                <span className="cubuk-ad">{x.ad}</span>
                <span className="cubuk-yol">
                  <span className={`cubuk-dolu ${x.tur === 'gider' ? '' : 'borc'}`} style={{ width: `${(x.tutar / enBuyukMax) * 100}%` }} />
                </span>
                <strong>{tl(x.tutar)}</strong>
              </li>
            ))}
          </ul>
        </Kart>
      )}

      <Kart baslik="Hedefler">
        <div className="hedef">
          <div className="ilerleme-baslik">
            <span>Acil durum parası ({s.ayarlar.acilFonAy} aylık zorunlu gider)</span>
            <strong>{fonHedef > 0 ? yuzde((o.birikimTL / fonHedef) * 100) : '—'}</strong>
          </div>
          <Ilerleme oran={fonHedef > 0 ? (o.birikimTL / fonHedef) * 100 : 0} ton={o.birikimTL >= fonHedef ? 'iyi' : 'dikkat'} etiket="Acil durum parası" />
          <span className="soluk">
            {tl(o.birikimTL)} / {tl(fonHedef)}
          </span>
        </div>
        {s.birikim.hedefTutar > 0 ? (
          <div className="hedef">
            <div className="ilerleme-baslik">
              <span>{s.birikim.hedefAd || 'Birikim hedefi'}</span>
              <strong>{yuzde((o.birikimTL / s.birikim.hedefTutar) * 100)}</strong>
            </div>
            <Ilerleme oran={(o.birikimTL / s.birikim.hedefTutar) * 100} ton="iyi" etiket="Birikim hedefi" />
            <span className="soluk">
              {tl(o.birikimTL)} / {tl(s.birikim.hedefTutar)}
              {h.proj.hedefAy ? ` · tahmini ulaşma: ${ayAdi(h.proj.hedefAy)}` : ''}
            </span>
          </div>
        ) : (
          <button type="button" className="mini-link" onClick={() => git('bilgi')}>
            + Birikim hedefi belirle
          </button>
        )}
      </Kart>

      {s.kartlar.length > 0 && (
        <Kart baslik="Kartlarım">
          <ul className="kart-durum">
            {s.kartlar.map((k) => {
              const t = h.kartT.find((x) => x.kart.id === k.id)
              const kullanim = k.limit > 0 ? (k.borc / k.limit) * 100 : null
              return (
                <li key={k.id}>
                  <div className="ilerleme-baslik">
                    <strong>{k.ad || 'Kart'}</strong>
                    <span>{k.borc > 0 ? `Borç ${tl(k.borc)}` : <span className="soluk">güncel borç girilmedi</span>}</span>
                  </div>
                  {kullanim !== null && (
                    <>
                      <Ilerleme oran={kullanim} ton={kullanim >= 80 ? 'kotu' : kullanim >= 50 ? 'dikkat' : 'iyi'} etiket="Limit kullanımı" />
                      <span className="soluk">Limitin {yuzde(kullanim)}'si kullanılıyor</span>
                    </>
                  )}
                  {t && Number.isFinite(t.planli.ay) && (
                    <span className="soluk">
                      Bu ödemeyle {sure(t.planli.ay)} içinde biter ({ayAdi(ayEkle(t.planli.ay))})
                    </span>
                  )}
                </li>
              )
            })}
          </ul>
        </Kart>
      )}
    </div>
  )
}

// ───────────────────────── BORÇ PLANI ─────────────────────────

export function BorcEkrani({ s, set, h, git }: Props) {
  const sims = h.sims
  const eksik = eksikBorcBilgisi(s)
  const veri = useMemo(() => {
    const anahtar: Strateji[] = ['mevcut', 'cig', 'asgari']
    const uzunluk = Math.min(121, Math.max(...anahtar.map((k) => (Number.isFinite(sims[k].ay) ? sims[k].seri.length : 61)), 2))
    return Array.from({ length: uzunluk }, (_, i) => {
      const satir: Record<string, number | string> = { ay: ayKisa(ayEkle(i)) }
      for (const k of anahtar) {
        const seri = sims[k].seri
        satir[k] = i < seri.length ? Math.round(seri[i]) : Number.isFinite(sims[k].ay) ? 0 : Math.round(seri[seri.length - 1])
      }
      return satir
    })
  }, [sims])

  if (h.ozet.toplamBorc <= 0) {
    return (
      <div className="ekran">
        <Kart baslik="Borç planı">
          <Bos eylem={<button className="btn" onClick={() => git('bilgi')}>Bilgileri gir</button>}>
            {h.ozet.borcOdemesi > 0 ? (
              <>
                Borçlarınızın <strong>ne zaman biteceğini</strong> ve <strong>ne kadar faiz</strong> ödeyeceğinizi hesaplayabilmem için kartların{' '}
                <strong>güncel borcunu</strong> ve kredilerin <strong>kalan taksit sayısını</strong> girin.
                {eksik.length > 0 && <span className="eksik-liste">Eksik: {eksik.join(', ')}</span>}
              </>
            ) : (
              'Kayıtlı kart borcu ya da kredi yok.'
            )}
          </Bos>
        </Kart>
      </div>
    )
  }

  const mevcut = sims.mevcut
  const cig = sims.cig
  const kazanc = Number.isFinite(mevcut.ay) && Number.isFinite(cig.ay) ? mevcut.ay - cig.ay : 0
  const faizFarki = mevcut.toplamFaiz - cig.toplamFaiz
  const maksEkstra = Math.max(20000, Math.ceil(Math.max(0, h.ozet.serbestNakit) / 1000) * 1000)
  const sira = [...cig.bitisler].filter((b) => b.ay !== null).sort((a, b) => (a.ay ?? 0) - (b.ay ?? 0))

  return (
    <div className="ekran">
      <div className="kutucuklar iki">
        <div className="kutucuk kotu genis">
          <span className="kutucuk-ad">Şu anki planla borçlar biter</span>
          <span className="kutucuk-deger">{Number.isFinite(mevcut.ay) ? ayAdi(ayEkle(mevcut.ay)) : 'Bitmiyor'}</span>
          <span className="kutucuk-alt">
            {sure(mevcut.ay)} · toplam faiz {Number.isFinite(mevcut.ay) ? tl(mevcut.toplamFaiz) : '—'}
          </span>
        </div>
        <div className="kutucuk iyi genis">
          <span className="kutucuk-ad">Önerilen yöntemle biter</span>
          <span className="kutucuk-deger">{Number.isFinite(cig.ay) ? ayAdi(ayEkle(cig.ay)) : 'Bitmiyor'}</span>
          <span className="kutucuk-alt">
            {kazanc > 0 ? `${sure(kazanc)} erken · ${tl(faizFarki)} daha az faiz` : `${sure(cig.ay)} · toplam faiz ${tl(cig.toplamFaiz)}`}
          </span>
        </div>
      </div>

      <Kart baslik="Önerilen yöntem nedir?">
        <p className="metin">
          Her borcun asgarisini/taksitini ödeyin; artan parayı <strong>faizi en yüksek borca</strong> yatırın. O borç bitince onun ödemesini sıradakine
          ekleyin.
        </p>
        <label className="kaydirici">
          <span>
            Borca her ay fazladan ayıracağım: <strong>{tl(s.ayarlar.ekstraBorcOdeme)}</strong>
          </span>
          <input
            type="range"
            min={0}
            max={maksEkstra}
            step={500}
            value={s.ayarlar.ekstraBorcOdeme}
            onChange={(e) => set((x) => ({ ...x, ayarlar: { ...x.ayarlar, ekstraBorcOdeme: Number(e.target.value) } }))}
          />
        </label>
        {sira.length > 0 && (
          <ol className="sira-liste">
            {sira.map((b, i) => (
              <li key={b.id}>
                <strong>
                  {i + 1}. {b.ad}
                </strong>
                <span className="soluk">
                  {sure(b.ay ?? 0)} sonra kapanır ({ayAdi(ayEkle(b.ay ?? 0))})
                </span>
              </li>
            ))}
          </ol>
        )}
      </Kart>

      <Kart baslik="Kalan borç ay ay">
        <ResponsiveContainer width="100%" height={240}>
          <LineChart data={veri} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={IZGARA} />
            <XAxis dataKey="ay" tick={ETIKET} stroke={EKSEN} interval="preserveStartEnd" minTickGap={28} />
            <YAxis tickFormatter={tlKisa} tick={ETIKET} stroke={EKSEN} width={58} />
            <Tooltip formatter={tlFormat} />
            <Legend wrapperStyle={{ fontSize: 13 }} />
            <Line type="monotone" dataKey="mevcut" name="Şu anki plan" stroke={RENK.mavi} strokeWidth={2.5} dot={false} animationDuration={400} />
            <Line type="monotone" dataKey="cig" name="Önerilen" stroke={RENK.yesil} strokeWidth={2.5} dot={false} animationDuration={400} />
            <Line type="monotone" dataKey="asgari" name="Sadece asgari" stroke={RENK.kirmizi} strokeWidth={2} strokeDasharray="5 4" dot={false} animationDuration={400} />
          </LineChart>
        </ResponsiveContainer>
      </Kart>

      <Kart baslik="Borç borç durum">
        <ul className="kart-durum">
          {h.kartT.map((t) => (
            <li key={t.kart.id}>
              <div className="ilerleme-baslik">
                <strong>{t.kart.ad || 'Kart'}</strong>
                <span>{tl(t.kart.borc)}</span>
              </div>
              <span className="soluk">
                {Number.isFinite(t.planli.ay) ? `Bu ödemeyle ${sure(t.planli.ay)} içinde biter · ${tl(t.planli.faiz)} faiz` : 'Ödeme faizi karşılamıyor, borç bitmez!'}
              </span>
              {Number.isFinite(t.asgari.ay) && t.asgari.ay > t.planli.ay && (
                <span className="soluk">Sadece asgari ödenirse {sure(t.asgari.ay)} sürer</span>
              )}
            </li>
          ))}
          {h.krediT
            .filter((t) => t.kredi.kalanAnapara > 0)
            .map((t) => (
              <li key={t.kredi.id}>
                <div className="ilerleme-baslik">
                  <strong>{t.kredi.ad || 'Kredi'}</strong>
                  <span>{tl(t.kredi.kalanAnapara)}</span>
                </div>
                <span className="soluk">
                  {ayAdi(t.bitis)}'da biter ({sure(t.kredi.kalanAy)}) · kalan faiz {tl(t.kalanFaiz)}
                </span>
              </li>
            ))}
        </ul>
        {eksik.length > 0 && <p className="ipucu">Hesaba katılmayanlar (bilgi eksik): {eksik.join(', ')}</p>}
      </Kart>
    </div>
  )
}

// ───────────────────────── ÖNERİLER ─────────────────────────

export function OneriEkrani({ h }: Props) {
  return (
    <div className="ekran">
      <OneriListesi liste={h.oneriler} />
      <p className="ipucu">Öneriler girdiğiniz rakamlara göre otomatik hazırlanır; genel bilgi amaçlıdır, yatırım tavsiyesi değildir.</p>
    </div>
  )
}

// ───────────────────────── YILLIK ─────────────────────────

const KALEM_ADI: Record<Kalem['tur'], string> = { gelir: 'Gelir', gider: 'Gider', kart: 'Kart', kredi: 'Kredi', birikim: 'Birikim' }
const KALEM_TON: Record<Kalem['tur'], Ton> = { gelir: 'iyi', gider: 'notr', kart: 'kotu', kredi: 'kotu', birikim: 'dikkat' }

function birikimi(k: Snapshot) {
  return k.birikim ?? 0
}

function AyKarti({ k, sil }: { k: Snapshot; sil: () => void }) {
  const kalemler = k.kalemler ?? []
  const sirali = [...kalemler].sort((a, b) => (a.tur === 'gelir' ? -1 : 0) - (b.tur === 'gelir' ? -1 : 0) || b.tutar - a.tutar)
  return (
    <li className="kart ay-kart">
      <div className="ay-ust">
        <h3>{ayAdi(k.ay)}</h3>
        <Rozet ton={k.serbestNakit < 0 ? 'kotu' : 'iyi'}>{k.serbestNakit < 0 ? 'Açık verdi' : 'Artıda'}</Rozet>
      </div>
      <dl className="ay-rakam">
        <div>
          <dt>Gelir</dt>
          <dd className="yesil-yazi">{tl(k.gelir)}</dd>
        </div>
        <div>
          <dt>Giderler</dt>
          <dd>{tl(k.gider)}</dd>
        </div>
        <div>
          <dt>Borç ödemeleri</dt>
          <dd className="kirmizi-yazi">{tl(k.borcOdemesi)}</dd>
        </div>
        <div>
          <dt>Elde kalan</dt>
          <dd className={k.serbestNakit < 0 ? 'kirmizi-yazi' : 'yesil-yazi'}>
            <strong>{tl(k.serbestNakit)}</strong>
          </dd>
        </div>
        {birikimi(k) > 0 && (
          <div>
            <dt>Birikime ayrılan</dt>
            <dd className="sari-yazi">{tl(birikimi(k))}</dd>
          </div>
        )}
      </dl>
      {sirali.length > 0 && (
        <details className="detay">
          <summary>Kalemleri göster ({sirali.length})</summary>
          <ul className="kalem-liste">
            {sirali.map((x, i) => (
              <li key={i}>
                <Rozet ton={KALEM_TON[x.tur]}>{KALEM_ADI[x.tur]}</Rozet>
                <span className="kalem-ad">
                  {x.ad}
                  {x.not && <small>{x.not}</small>}
                </span>
                <strong>{x.tutar > 0 ? tl(x.tutar) : '—'}</strong>
              </li>
            ))}
          </ul>
        </details>
      )}
      {k.not && <p className="soluk">Not: {k.not}</p>}
      <div className="ay-alt">
        <span className="soluk">{k.otomatik ? 'Bu ay · otomatik güncelleniyor' : `Kaydedildi · ${tarihSaat(k.tarih)}`}</span>
        <button type="button" className="sil" onClick={sil}>
          Sil
        </button>
      </div>
    </li>
  )
}

export function YillikEkrani({ s, set, h, kurlar, bildir }: Props) {
  const buYil = Number(buAy().slice(0, 4))
  const yillar = [...new Set<number>([buYil, 2027, ...s.gecmis.map((g) => Number(g.ay.slice(0, 4)))])].sort((a, b) => a - b)
  const [yil, setYil] = useState(buYil)
  const [ay, setAy] = useState(buAy())

  const kayitlar = s.gecmis.filter((g) => g.ay.startsWith(`${yil}-`)).sort((a, b) => a.ay.localeCompare(b.ay))
  const top = (f: (k: Snapshot) => number) => kayitlar.reduce((a, k) => a + f(k), 0)
  const gelir = top((k) => k.gelir)
  const gider = top((k) => k.gider)
  const borc = top((k) => k.borcOdemesi)
  const kalan = top((k) => k.serbestNakit)
  const birikim = top(birikimi)

  const aylar = Array.from({ length: 12 }, (_, i) => `${yil}-${String(i + 1).padStart(2, '0')}`)
  const veri = aylar.map((a) => {
    const k = kayitlar.find((x) => x.ay === a)
    return { ay: ayKisa(a).slice(0, 3), gelir: k?.gelir ?? 0, borc: k?.borcOdemesi ?? 0, gider: k?.gider ?? 0, kalan: k?.serbestNakit ?? 0, var: !!k }
  })

  // Yıl boyunca kime / nereye ne kadar ödendi
  const dagilim = (() => {
    const m = new Map<string, { ad: string; tur: Kalem['tur']; tutar: number }>()
    for (const k of kayitlar)
      for (const x of k.kalemler ?? []) {
        if (x.tur === 'gelir' || x.tutar <= 0) continue
        const anahtar = `${x.tur}:${x.ad.toLocaleLowerCase('tr')}`
        const v = m.get(anahtar) ?? { ad: x.ad, tur: x.tur, tutar: 0 }
        v.tutar += x.tutar
        m.set(anahtar, v)
      }
    return [...m.values()].sort((a, b) => b.tutar - a.tutar).slice(0, 10)
  })()
  const dagilimMax = dagilim[0]?.tutar || 1

  const kaydet = () => {
    if (!ay) return
    const mevcut = s.gecmis.find((x) => x.ay === ay)
    if (mevcut && !mevcut.otomatik && !confirm(`${ayAdi(ay)} zaten kayıtlı. Bugünkü bilgilerle üzerine yazılsın mı?`)) return
    const snap = snapshotOlustur(kurlar, h.ozet, false, ay, h.kalemler)
    set((x) => ({ ...x, gecmis: [...x.gecmis.filter((g) => g.ay !== ay), snap] }))
    setYil(Number(ay.slice(0, 4)))
    bildir(`${ayAdi(ay)} kaydedildi`)
  }

  const gelecekYil = yil > buYil
  const bos = kayitlar.length === 0

  return (
    <div className="ekran">
      <div className="yil-secici" role="tablist" aria-label="Yıl seçin">
        {yillar.map((y) => (
          <button key={y} type="button" role="tab" aria-selected={y === yil} className={`yil ${y === yil ? 'aktif' : ''}`} onClick={() => setYil(y)}>
            {y}
          </button>
        ))}
      </div>

      {bos ? (
        <Kart baslik={`${yil} yılı`} sinif="genis-kart">
          <p className="metin">
            {gelecekYil ? (
              <>
                {yil} henüz başlamadı. <strong>1 Ocak {yil}</strong>'den itibaren her ay, Özet ekranındaki bilgiler bu sayfaya otomatik yazılır; ödediklerinizi
                işaretledikçe burada da görünür. Ay bitince aşağıdaki listeden o ayı kontrol edebilirsiniz.
              </>
            ) : (
              `${yil} için kayıt yok.`
            )}
          </p>
        </Kart>
      ) : (
        <>
          <div className="kutucuklar">
            <div className="kutucuk iyi">
              <span className="kutucuk-ad">{yil} toplam gelir</span>
              <span className="kutucuk-deger">{tl(gelir)}</span>
            </div>
            <div className="kutucuk kotu">
              <span className="kutucuk-ad">Borç ödemeleri</span>
              <span className="kutucuk-deger">{tl(borc)}</span>
              <span className="kutucuk-alt">gelirin {gelir > 0 ? yuzde((borc / gelir) * 100) : '—'}</span>
            </div>
            <div className="kutucuk">
              <span className="kutucuk-ad">Giderler</span>
              <span className="kutucuk-deger">{tl(gider)}</span>
            </div>
            <div className={`kutucuk ${kalan < 0 ? 'kotu' : 'iyi'}`}>
              <span className="kutucuk-ad">Elde kalan (toplam)</span>
              <span className="kutucuk-deger">{tl(kalan)}</span>
              <span className="kutucuk-alt">
                {kayitlar.length} ay kayıtlı{birikim > 0 ? ` · birikime ${tl(birikim)}` : ''}
              </span>
            </div>
          </div>

          <Kart baslik="Ay ay gelir ve borç ödemeleri">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={veri} margin={{ left: 0, right: 8, top: 8, bottom: 0 }} barGap={2}>
                <CartesianGrid vertical={false} stroke={IZGARA} />
                <XAxis dataKey="ay" tick={ETIKET} stroke={EKSEN} interval="preserveStartEnd" minTickGap={6} />
                <YAxis tickFormatter={eksen} tick={ETIKET} stroke={EKSEN} width={44} />
                <Tooltip formatter={tlFormat} cursor={{ fill: 'rgba(16,24,40,0.04)' }} />
                <Legend wrapperStyle={{ fontSize: 13 }} />
                <Bar dataKey="gelir" name="Gelir" fill={RENK.yesil} radius={[3, 3, 0, 0]} maxBarSize={18} animationDuration={400} />
                <Bar dataKey="borc" name="Borç ödemeleri" fill={RENK.kirmizi} radius={[3, 3, 0, 0]} maxBarSize={18} animationDuration={400} />
              </BarChart>
            </ResponsiveContainer>
          </Kart>

          <Kart baslik="Her ay elde kalan">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={veri} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={IZGARA} />
                <XAxis dataKey="ay" tick={ETIKET} stroke={EKSEN} interval="preserveStartEnd" minTickGap={6} />
                <YAxis tickFormatter={eksen} tick={ETIKET} stroke={EKSEN} width={44} />
                <Tooltip formatter={tlFormat} cursor={{ fill: 'rgba(16,24,40,0.04)' }} />
                <ReferenceLine y={0} stroke="#98a2b3" />
                <Bar dataKey="kalan" name="Elde kalan" radius={[3, 3, 3, 3]} maxBarSize={28} animationDuration={400}>
                  {veri.map((d, i) => (
                    <Cell key={i} fill={d.kalan < 0 ? RENK.kirmizi : RENK.yesil} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </Kart>

          {dagilim.length > 0 && (
            <Kart baslik={`${yil}'de paranız nereye gitti?`} sinif="genis-kart">
              <ul className="cubuk-liste">
                {dagilim.map((x) => (
                  <li key={`${x.tur}${x.ad}`}>
                    <span className="cubuk-ad">{x.ad}</span>
                    <span className="cubuk-yol">
                      <span className={`cubuk-dolu ${x.tur === 'kart' || x.tur === 'kredi' ? 'borc' : x.tur === 'birikim' ? 'birikim' : ''}`} style={{ width: `${(x.tutar / dagilimMax) * 100}%` }} />
                    </span>
                    <strong>{tl(x.tutar)}</strong>
                  </li>
                ))}
              </ul>
            </Kart>
          )}
        </>
      )}

      <ul className="ay-listesi">
        {[...aylar].reverse().map((a) => {
          const k = kayitlar.find((x) => x.ay === a)
          if (k)
            return (
              <AyKarti
                key={a}
                k={k}
                sil={() => {
                  if (confirm(`${ayAdi(a)} kaydı silinsin mi?`)) set((x) => ({ ...x, gecmis: x.gecmis.filter((g) => g.ay !== a) }))
                }}
              />
            )
          if (a > buAy()) return null
          return (
            <li key={a} className="ay-bos">
              <span>{ayAdi(a)}</span>
              <span className="soluk">kayıt yok</span>
            </li>
          )
        })}
      </ul>

      <Kart baslik="Bir ayı elle kaydet" sinif="genis-kart">
        <p className="ipucu">İçinde bulunduğunuz ay otomatik kaydedilir. Başka bir ayı bugünkü bilgilerle kaydetmek isterseniz ayı seçip kaydedin.</p>
        <div className="satir-form">
          <input className="inp" type="month" value={ay} onChange={(e) => setAy(e.target.value)} aria-label="Ay" />
          <button type="button" className="btn" onClick={kaydet}>
            Kaydet
          </button>
        </div>
      </Kart>
    </div>
  )
}
