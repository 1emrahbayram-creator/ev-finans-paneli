import { useMemo, useState, type ReactNode } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { AppState, Kurlar, Snapshot } from '../types'
import type { KartTahmini, KrediTahmini, Oneri, Ozet, Projeksiyon, SimSonuc, Strateji, TakvimOgesi } from '../finance'
import { STRATEJI_ADI, snapshotOlustur } from '../finance'
import { ayAdi, ayEkle, ayKisa, buAy, gram, sayi, sure, tarihSaat, tl, tlKisa, usd, yuzde } from '../format'

export interface Hesap {
  ozet: Ozet
  kartT: KartTahmini[]
  krediT: KrediTahmini[]
  sims: Record<Strateji, SimSonuc>
  proj: Projeksiyon
  oneriler: Oneri[]
  takvim: TakvimOgesi[]
}

interface Props {
  s: AppState
  set: (fn: (s: AppState) => AppState) => void
  kurlar: Kurlar
  h: Hesap
  bildir: (m: string) => void
}

// Kategorik palet (sabit sıra) — bkz. README "Renkler"
const RENK = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647']
const IZGARA = '#e7e7e7'
const EKSEN = '#c2c2c2'
const ETIKET = { fill: '#666666', fontSize: 12 }

type Sekme = 'ozet' | 'borc' | 'birikim' | 'oneri' | 'gecmis'

const tlFormat = (v: unknown) => tl(Number(v))

export default function Raporlar({ s, set, kurlar, h, bildir }: Props) {
  const [sekme, setSekme] = useState<Sekme>('ozet')
  const o = h.ozet
  const kritikSayisi = h.oneriler.filter((x) => x.seviye === 'kritik' || x.seviye === 'uyari').length

  return (
    <div className="raporlar">
      <div className="kpi-serit">
        <Kpi ad="Aylık gelir" deger={tl(o.gelir)} />
        <Kpi ad="Giderler" deger={tl(o.toplamGider)} alt={`gelire oranı ${yuzde(o.giderOrani)}`} />
        <Kpi ad="Borç ödemeleri" deger={tl(o.borcOdemesi)} alt={`gelire oranı ${yuzde(o.borcOrani)}`} />
        <Kpi
          ad="Serbest nakit"
          deger={tl(o.serbestNakit)}
          durum={o.serbestNakit < 0 ? 'kotu' : 'iyi'}
          alt={o.serbestNakit < 0 ? '▼ bütçe açığı' : `birikim sonrası ${tl(o.birikimSonrasi)}`}
        />
        <Kpi
          ad="Toplam borç"
          deger={tl(o.toplamBorc)}
          alt={o.toplamBorc === 0 && o.borcOdemesi > 0 ? 'güncel borçlar girilmedi' : `kart ${tlKisa(o.kartBorcu)} · kredi ${tlKisa(o.krediBorcu)}`}
        />
        <Kpi
          ad="Net varlık"
          deger={tl(o.netVarlikTL)}
          durum={o.netVarlikTL < 0 ? 'kotu' : undefined}
          alt={`${usd(o.netVarlikUSD)} · ${gram(o.netVarlikAltin)} altın`}
        />
      </div>

      <div className="sekmeler" role="tablist" aria-label="Rapor bölümleri">
        {(
          [
            ['ozet', 'Aylık özet'],
            ['borc', 'Borç planı'],
            ['birikim', 'Birikim & varlık'],
            ['oneri', 'Öneriler'],
            ['gecmis', 'Geçmiş'],
          ] as [Sekme, string][]
        ).map(([k, ad]) => (
          <button
            key={k}
            role="tab"
            aria-selected={sekme === k}
            className={`sekme${sekme === k ? ' aktif' : ''}`}
            onClick={() => setSekme(k)}
          >
            {ad}
            {k === 'oneri' && kritikSayisi > 0 && <span className="rozet">{kritikSayisi}</span>}
          </button>
        ))}
      </div>

      <div className="sekme-icerik" role="tabpanel">
        {sekme === 'ozet' && <OzetSekmesi s={s} h={h} kurlar={kurlar} />}
        {sekme === 'borc' && <BorcSekmesi s={s} set={set} h={h} />}
        {sekme === 'birikim' && <BirikimSekmesi s={s} h={h} kurlar={kurlar} />}
        {sekme === 'oneri' && <OneriSekmesi h={h} />}
        {sekme === 'gecmis' && <GecmisSekmesi s={s} set={set} h={h} kurlar={kurlar} bildir={bildir} />}
      </div>
    </div>
  )
}

// ───────────────────────── ortak parçalar ─────────────────────────

function Kpi({ ad, deger, alt, durum }: { ad: string; deger: string; alt?: string; durum?: 'iyi' | 'kotu' }) {
  return (
    <div className={`kpi${durum ? ` ${durum}` : ''}`}>
      <span className="kpi-ad">{ad}</span>
      <span className="kpi-deger">{deger}</span>
      {alt && <span className="kpi-alt">{alt}</span>}
    </div>
  )
}

function Kutu({
  baslik,
  aciklama,
  children,
  sag,
  genis,
}: {
  baslik: string
  aciklama?: string
  children: ReactNode
  sag?: ReactNode
  genis?: boolean
}) {
  return (
    <section className={`kutu${genis ? ' genis' : ''}`}>
      <header className="kutu-ust">
        <div>
          <h3>{baslik}</h3>
          {aciklama && <p className="kutu-aciklama">{aciklama}</p>}
        </div>
        {sag}
      </header>
      {children}
    </section>
  )
}

// ───────────────────────── Özet ─────────────────────────

function OzetSekmesi({ s, h, kurlar }: { s: AppState; h: Hesap; kurlar: Kurlar }) {
  const o = h.ozet
  const birikim = Math.min(s.birikim.aylikKatki, Math.max(0, o.serbestNakit))
  const dilimler = [
    { ad: 'Sabit giderler', tutar: o.sabitGider },
    { ad: 'Değişken giderler', tutar: o.degiskenGider },
    { ad: 'Kart ödemeleri', tutar: o.kartPlanli },
    { ad: 'Kredi taksitleri', tutar: o.krediTaksit },
    { ad: 'Birikim', tutar: birikim },
    { ad: 'Kalan', tutar: Math.max(0, o.serbestNakit - birikim) },
  ]
  const payda = Math.max(o.gelir, o.toplamGider + o.borcOdemesi, 1)

  return (
    <div className="sekme-izgara">
      <Kutu
        baslik="Gelir nereye gidiyor?"
        aciklama={o.serbestNakit < 0 ? `Giderler geliri ${tl(-o.serbestNakit)} aşıyor.` : `Aylık ${tl(o.gelir)} gelirin dağılımı`}
      >
        <div className="segment-cubuk" role="img" aria-label="Gelir dağılımı">
          {dilimler.map((d, i) =>
            d.tutar > 0 ? (
              <div
                key={d.ad}
                className="segment"
                style={{ flexGrow: d.tutar / payda, background: RENK[i] }}
                title={`${d.ad}: ${tl(d.tutar)} (${yuzde((d.tutar / payda) * 100)})`}
              />
            ) : null,
          )}
        </div>
        <ul className="lejant">
          {dilimler.map((d, i) => (
            <li key={d.ad}>
              <span className="nokta" style={{ background: RENK[i] }} />
              <span className="lejant-ad">{d.ad}</span>
              <span className="lejant-deger">{tl(d.tutar)}</span>
              <span className="lejant-oran">{o.gelir > 0 ? yuzde((d.tutar / o.gelir) * 100) : '—'}</span>
            </li>
          ))}
        </ul>
      </Kutu>

      <Kutu baslik="Kategoriye göre aylık giderler" aciklama="Borç ödemeleri dahil, büyükten küçüğe">
        <ResponsiveContainer width="100%" height={Math.max(180, o.kategoriler.length * 30 + 30)}>
          <BarChart data={o.kategoriler} layout="vertical" margin={{ left: 8, right: 16, top: 4, bottom: 4 }}>
            <CartesianGrid horizontal={false} stroke={IZGARA} />
            <XAxis type="number" tickFormatter={tlKisa} tick={ETIKET} stroke={EKSEN} />
            <YAxis type="category" dataKey="ad" width={118} tick={ETIKET} stroke={EKSEN} />
            <Tooltip formatter={tlFormat} cursor={{ fill: 'rgba(37,125,224,0.06)' }} />
            <Bar dataKey="tutar" name="Tutar" fill={RENK[0]} radius={[0, 4, 4, 0]} barSize={16} animationDuration={450} />
          </BarChart>
        </ResponsiveContainer>
      </Kutu>

      <Kutu baslik="Yaklaşan ödemeler ve gelirler" aciklama="Önümüzdeki 30 gün, güne göre">
        <ul className="takvim">
          {h.takvim.slice(0, 12).map((t, i) => (
            <li key={i} className={`takvim-${t.tur}`}>
              <span className="takvim-gun">{t.kalanGun === 0 ? 'Bugün' : `${t.kalanGun} gün`}</span>
              <span className="takvim-ad">
                {t.ad} <small>(her ayın {t.gun}. günü)</small>
              </span>
              <span className="takvim-tutar">{t.tur === 'gelir' ? `+${tl(t.tutar)}` : tl(t.tutar)}</span>
            </li>
          ))}
          {h.takvim.length === 0 && <li className="bos">Ödeme günü girilmiş kalem yok. Soldaki "Gün" alanlarını doldurun.</li>}
        </ul>
      </Kutu>

      <Kutu baslik="Varlık ve borç dengesi" aciklama={`Kurlar: $ ${sayi(kurlar.usd)} · € ${sayi(kurlar.eur)} · gr ${sayi(kurlar.gramAltin)}`}>
        <table className="tablo kompakt">
          <tbody>
            <tr>
              <td>TL birikim</td>
              <td className="sag">{tl(s.birikim.tl)}</td>
            </tr>
            <tr>
              <td>Dolar ({sayi(s.birikim.usd)} $)</td>
              <td className="sag">{tl(s.birikim.usd * kurlar.usd)}</td>
            </tr>
            <tr>
              <td>Euro ({sayi(s.birikim.eur)} €)</td>
              <td className="sag">{tl(s.birikim.eur * kurlar.eur)}</td>
            </tr>
            <tr>
              <td>Altın ({gram(s.birikim.altinGram)})</td>
              <td className="sag">{tl(s.birikim.altinGram * kurlar.gramAltin)}</td>
            </tr>
            <tr className="ara-toplam">
              <td>Toplam varlık</td>
              <td className="sag">{tl(o.birikimTL)}</td>
            </tr>
            <tr>
              <td>Kart borçları</td>
              <td className="sag eksi">−{tl(o.kartBorcu)}</td>
            </tr>
            <tr>
              <td>Kredi / diğer borçlar</td>
              <td className="sag eksi">−{tl(o.krediBorcu)}</td>
            </tr>
            <tr className="toplam">
              <td>Net varlık</td>
              <td className="sag">
                {tl(o.netVarlikTL)}
                <div className="kucuk">
                  {usd(o.netVarlikUSD)} · {gram(o.netVarlikAltin)}
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </Kutu>
    </div>
  )
}

// ───────────────────────── Borç planı ─────────────────────────

const STRATEJI_RENK: Record<Strateji, string> = {
  mevcut: RENK[0],
  cig: RENK[1],
  kartopu: RENK[2],
  asgari: RENK[7],
}
const STRATEJI_SIRA: Strateji[] = ['mevcut', 'cig', 'kartopu', 'asgari']

function bitisAyi(ay: number) {
  return Number.isFinite(ay) ? ayAdi(ayEkle(ay)) : 'Bitmiyor'
}

function BorcSekmesi({ s, set, h }: { s: AppState; set: Props['set']; h: Hesap }) {
  const sims = h.sims
  const toplamBorc = h.ozet.toplamBorc

  const veri = useMemo(() => {
    const uzunluk = Math.min(
      121,
      Math.max(...STRATEJI_SIRA.map((k) => (Number.isFinite(sims[k].ay) ? sims[k].seri.length : 61)), 2),
    )
    return Array.from({ length: uzunluk }, (_, i) => {
      const satir: Record<string, number | string> = { ay: ayKisa(ayEkle(i)) }
      for (const k of STRATEJI_SIRA) {
        const seri = sims[k].seri
        satir[k] = i < seri.length ? Math.round(seri[i]) : Number.isFinite(sims[k].ay) ? 0 : Math.round(seri[seri.length - 1])
      }
      return satir
    })
  }, [sims])

  const enIyi = STRATEJI_SIRA.filter((k) => Number.isFinite(sims[k].ay)).sort(
    (a, b) => sims[a].toplamFaiz - sims[b].toplamFaiz,
  )[0]

  if (toplamBorc <= 0) {
    return (
      <div className="sekme-izgara">
        <Kutu baslik="Borç planı">
          <p className="bos">
            {h.ozet.borcOdemesi > 0
              ? 'Kart ve kredi ödemeleriniz var ama güncel borç / kalan anapara girilmemiş. Ne zaman biteceğini ve toplam faizi görmek için soldan güncel borç, aylık faiz ve kalan taksit sayısını girin.'
              : 'Kayıtlı kart borcu ya da kredi yok.'}
          </p>
        </Kutu>
      </div>
    )
  }

  const maksEkstra = Math.max(20000, Math.ceil(Math.max(0, h.ozet.serbestNakit) / 1000) * 1000)

  return (
    <div className="sekme-izgara">
      <Kutu
        genis baslik="Strateji karşılaştırması"
        aciklama="Aynı borçlar dört farklı ödeme yaklaşımıyla ne zaman biter, ne kadar faiz ödenir?"
        sag={
          <label className="kaydirici">
            <span>
              Çığ/kartopu için ekstra: <strong>{tl(s.ayarlar.ekstraBorcOdeme)}</strong>/ay
            </span>
            <input
              type="range"
              min={0}
              max={maksEkstra}
              step={500}
              value={s.ayarlar.ekstraBorcOdeme}
              onChange={(e) => set((x) => ({ ...x, ayarlar: { ...x.ayarlar, ekstraBorcOdeme: Number(e.target.value) } }))}
              aria-label="Ekstra aylık borç ödemesi"
            />
          </label>
        }
      >
        <table className="tablo">
          <thead>
            <tr>
              <th>Yaklaşım</th>
              <th className="sag">Borçsuz kalma</th>
              <th className="sag">Bitiş</th>
              <th className="sag">Toplam faiz</th>
              <th className="sag">Toplam ödeme</th>
            </tr>
          </thead>
          <tbody>
            {STRATEJI_SIRA.map((k) => (
              <tr key={k} className={k === enIyi ? 'vurgu' : undefined}>
                <td>
                  <span className="nokta" style={{ background: STRATEJI_RENK[k] }} />
                  {STRATEJI_ADI[k]}
                  {k === enIyi && <span className="etiket iyi">✓ en az faiz</span>}
                </td>
                <td className="sag">{sure(sims[k].ay)}</td>
                <td className="sag">{bitisAyi(sims[k].ay)}</td>
                <td className="sag">{Number.isFinite(sims[k].ay) ? tl(sims[k].toplamFaiz) : '—'}</td>
                <td className="sag">{Number.isFinite(sims[k].ay) ? tl(sims[k].toplamOdeme) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="not">
          Mevcut plan: kartlara planlı ödeme, kredilere taksit. Çığ/kartopu: aynı bütçe + ekstra; biten borcun ödemesi sıradaki borca aktarılır.
          {s.ayarlar.vergiDahil ? ' Kart faizlerine KKDF+BSMV dahildir.' : ''}
        </p>
      </Kutu>

      <Kutu genis baslik="Toplam borç — ay ay" aciklama="Her yaklaşımda kalan toplam borç (TL)">
        <ResponsiveContainer width="100%" height={260}>
          <LineChart data={veri} margin={{ left: 8, right: 16, top: 8, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={IZGARA} />
            <XAxis dataKey="ay" tick={ETIKET} stroke={EKSEN} interval="preserveStartEnd" minTickGap={24} />
            <YAxis tickFormatter={tlKisa} tick={ETIKET} stroke={EKSEN} width={64} />
            <Tooltip formatter={tlFormat} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            {STRATEJI_SIRA.map((k) => (
              <Line
                key={k}
                type="monotone"
                dataKey={k}
                name={STRATEJI_ADI[k]}
                stroke={STRATEJI_RENK[k]}
                strokeWidth={2}
                dot={false}
                animationDuration={450}
                strokeDasharray={k === 'asgari' ? '5 4' : undefined}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </Kutu>

      {h.kartT.length > 0 && (
        <Kutu genis baslik="Kart bazında tahmin" aciklama="Her kart tek başına: sadece asgari / planlı ödeme / planlı + ekstra">
          <div className="tablo-kaydir">
            <table className="tablo">
              <thead>
                <tr>
                  <th>Kart</th>
                  <th className="sag">Borç</th>
                  <th className="sag">Efektif faiz</th>
                  <th className="sag">Sadece asgari</th>
                  <th className="sag">Planlı ödeme ile</th>
                  <th className="sag">Ekstra ile</th>
                </tr>
              </thead>
              <tbody>
                {h.kartT.map((t) => (
                  <tr key={t.kart.id}>
                    <td>
                      {t.kart.ad || 'Kart'}
                      <div className="kucuk">bu ay faiz ≈ {tl(t.aylikFaiz)}</div>
                    </td>
                    <td className="sag">{tl(t.kart.borc)}</td>
                    <td className="sag">%{sayi(t.efektifFaiz)}/ay</td>
                    <td className="sag">
                      {sure(t.asgari.ay)}
                      <div className="kucuk">{Number.isFinite(t.asgari.ay) ? `${tl(t.asgari.faiz)} faiz` : ''}</div>
                    </td>
                    <td className="sag">
                      <strong>{sure(t.planli.ay)}</strong>
                      <div className="kucuk">
                        {Number.isFinite(t.planli.ay) ? `${bitisAyi(t.planli.ay)} · ${tl(t.planli.faiz)} faiz` : 'faizi karşılamıyor'}
                      </div>
                    </td>
                    <td className="sag">
                      {sure(t.fazla.ay)}
                      <div className="kucuk">
                        +{tl(t.fazla.ekstra)}/ay · {tl(t.fazla.faiz)} faiz
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Kutu>
      )}

      {h.krediT.length > 0 && (
        <Kutu baslik="Krediler">
          <table className="tablo">
            <thead>
              <tr>
                <th>Kredi</th>
                <th className="sag">Kalan anapara</th>
                <th className="sag">Taksit</th>
                <th className="sag">Bitiş</th>
                <th className="sag">Kalan faiz</th>
              </tr>
            </thead>
            <tbody>
              {h.krediT.map((t) => (
                <tr key={t.kredi.id}>
                  <td>{t.kredi.ad || 'Kredi'}</td>
                  <td className="sag">{tl(t.kredi.kalanAnapara)}</td>
                  <td className="sag">{tl(t.kredi.taksit)}</td>
                  <td className="sag">
                    {ayAdi(t.bitis)}
                    <div className="kucuk">{sure(t.kredi.kalanAy)} sonra</div>
                  </td>
                  <td className="sag">{tl(t.kalanFaiz)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Kutu>
      )}

      <Kutu baslik="Çığ yönteminde borçların kapanma sırası">
        <ol className="sira-liste">
          {[...sims.cig.bitisler]
            .sort((a, b) => (a.ay ?? 1e9) - (b.ay ?? 1e9))
            .map((b) => (
              <li key={b.id}>
                <span>{b.ad}</span>
                <span className="kucuk">{b.ay ? `${sure(b.ay)} sonra · ${ayAdi(ayEkle(b.ay))}` : 'bitmiyor'}</span>
              </li>
            ))}
        </ol>
      </Kutu>
    </div>
  )
}

// ───────────────────────── Birikim ─────────────────────────

function BirikimSekmesi({ s, h, kurlar }: { s: AppState; h: Hesap; kurlar: Kurlar }) {
  const p = h.proj
  const veri = p.noktalar.map((n) => ({
    ay: ayKisa(n.ay),
    birikim: Math.round(n.birikim),
    borc: Math.round(n.borc),
    net: Math.round(n.netVarlik),
  }))
  const son = p.noktalar[p.noktalar.length - 1]
  const o = h.ozet
  const aylikZorunlu = o.toplamGider + o.kartAsgari + o.krediTaksit
  const fonAy = aylikZorunlu > 0 ? o.birikimTL / aylikZorunlu : 0
  const varliklar = [
    { ad: 'TL', tutar: s.birikim.tl },
    { ad: 'Dolar', tutar: s.birikim.usd * kurlar.usd },
    { ad: 'Euro', tutar: s.birikim.eur * kurlar.eur },
    { ad: 'Altın', tutar: s.birikim.altinGram * kurlar.gramAltin },
  ]

  return (
    <div className="sekme-izgara">
      <div className="mini-kpiler">
        <Kpi
          ad="Bugünkü birikim"
          deger={tl(o.birikimTL)}
          alt={`${usd(o.birikimTL / (kurlar.usd || 1))} · ${gram(o.birikimTL / (kurlar.gramAltin || 1))}`}
        />
        <Kpi
          ad={s.birikim.hedefAd || 'Hedef'}
          deger={s.birikim.hedefTutar > 0 ? tl(s.birikim.hedefTutar) : '—'}
          alt={
            p.hedefAy
              ? `ulaşma: ${ayAdi(p.hedefAy)} (${sure(p.hedefAySayisi ?? 0)})`
              : s.birikim.hedefTutar > 0
                ? '10 yılda ulaşılamıyor'
                : 'hedef girilmedi'
          }
          durum={p.hedefAy ? 'iyi' : undefined}
        />
        <Kpi
          ad="Hedef tarihe yetişmek için"
          deger={p.hedefIcinGerekenKatki !== null ? `${tl(p.hedefIcinGerekenKatki)}/ay` : '—'}
          alt={s.birikim.hedefTarih ? `${ayAdi(s.birikim.hedefTarih)} hedefi · şu an ${tl(s.birikim.aylikKatki)}/ay` : undefined}
        />
        <Kpi
          ad="Acil durum fonu"
          deger={`${sayi(fonAy)} ay`}
          alt={`hedef ${s.ayarlar.acilFonAy} ay = ${tl(aylikZorunlu * s.ayarlar.acilFonAy)}`}
          durum={fonAy >= s.ayarlar.acilFonAy ? 'iyi' : fonAy < 2 ? 'kotu' : undefined}
        />
      </div>

      <Kutu
        genis baslik="Birikim, borç ve net varlık projeksiyonu"
        aciklama={`Mevcut plana göre; TL birikime yıllık %${sayi(s.birikim.getiriYillik)} getiri, döviz ve altın bugünkü kurla sabit varsayılmıştır.`}
      >
        <ResponsiveContainer width="100%" height={280}>
          <LineChart data={veri} margin={{ left: 8, right: 16, top: 8, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={IZGARA} />
            <XAxis dataKey="ay" tick={ETIKET} stroke={EKSEN} interval="preserveStartEnd" minTickGap={24} />
            <YAxis tickFormatter={tlKisa} tick={ETIKET} stroke={EKSEN} width={64} />
            <Tooltip formatter={tlFormat} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            {s.birikim.hedefTutar > 0 && (
              <ReferenceLine
                y={s.birikim.hedefTutar}
                stroke="#666666"
                strokeDasharray="4 4"
                label={{ value: 'Hedef', position: 'insideTopLeft', fill: '#666666', fontSize: 12 }}
              />
            )}
            <ReferenceLine y={0} stroke={EKSEN} />
            <Line type="monotone" dataKey="birikim" name="Birikim" stroke={RENK[0]} strokeWidth={2} dot={false} animationDuration={450} />
            <Line type="monotone" dataKey="borc" name="Toplam borç" stroke={RENK[7]} strokeWidth={2} dot={false} animationDuration={450} />
            <Line type="monotone" dataKey="net" name="Net varlık" stroke={RENK[2]} strokeWidth={2} dot={false} animationDuration={450} />
          </LineChart>
        </ResponsiveContainer>
        {son && (
          <p className="not">
            {ayAdi(son.ay)} itibarıyla tahmini birikim <strong>{tl(son.birikim)}</strong>, kalan borç <strong>{tl(son.borc)}</strong>, net
            varlık <strong>{tl(son.netVarlik)}</strong> ({usd(son.netVarlik / (kurlar.usd || 1))} · {gram(son.netVarlik / (kurlar.gramAltin || 1))}{' '}
            — bugünkü kurla).
          </p>
        )}
      </Kutu>

      <Kutu baslik="Varlık dağılımı (TL karşılığı)">
        <ResponsiveContainer width="100%" height={170}>
          <BarChart data={varliklar} layout="vertical" margin={{ left: 8, right: 16, top: 4, bottom: 4 }}>
            <CartesianGrid horizontal={false} stroke={IZGARA} />
            <XAxis type="number" tickFormatter={tlKisa} tick={ETIKET} stroke={EKSEN} />
            <YAxis type="category" dataKey="ad" width={60} tick={ETIKET} stroke={EKSEN} />
            <Tooltip formatter={tlFormat} cursor={{ fill: 'rgba(37,125,224,0.06)' }} />
            <Bar dataKey="tutar" name="TL karşılığı" fill={RENK[0]} radius={[0, 4, 4, 0]} barSize={16} animationDuration={450} />
          </BarChart>
        </ResponsiveContainer>
      </Kutu>
    </div>
  )
}

// ───────────────────────── Öneriler ─────────────────────────

const SEVIYE: Record<Oneri['seviye'], { ikon: string; ad: string }> = {
  kritik: { ikon: '!', ad: 'Kritik' },
  uyari: { ikon: '▲', ad: 'Uyarı' },
  bilgi: { ikon: 'i', ad: 'Fırsat' },
  iyi: { ikon: '✓', ad: 'Olumlu' },
}

function OneriSekmesi({ h }: { h: Hesap }) {
  return (
    <div className="sekme-izgara">
      <ul className="oneriler">
        {h.oneriler.map((x, i) => (
          <li key={i} className={`oneri ${x.seviye}`}>
            <span className="oneri-ikon" aria-hidden>
              {SEVIYE[x.seviye].ikon}
            </span>
            <div>
              <div className="oneri-ust">
                <span className="oneri-seviye">{SEVIYE[x.seviye].ad}</span>
                <strong>{x.baslik}</strong>
              </div>
              <p>{x.metin}</p>
            </div>
          </li>
        ))}
      </ul>
      <p className="not">
        Öneriler girdiğiniz rakamlara göre kural tabanlı olarak üretilir; genel bilgilendirme amaçlıdır, yatırım ya da kredi tavsiyesi değildir.
      </p>
    </div>
  )
}

// ───────────────────────── Geçmiş ─────────────────────────

function GecmisSekmesi({ s, set, h, kurlar, bildir }: Props) {
  const [ay, setAy] = useState(buAy())
  const [not, setNot] = useState('')
  const kayitlar = [...s.gecmis].sort((a, b) => a.ay.localeCompare(b.ay))

  const kaydet = () => {
    if (!ay) return
    const mevcut = s.gecmis.find((x) => x.ay === ay)
    if (mevcut && !mevcut.otomatik && !confirm(`${ayAdi(ay)} için kayıt zaten var. Üzerine yazılsın mı?`)) return
    const snap: Snapshot = { ...snapshotOlustur(kurlar, h.ozet, false, ay), not: not.trim() || undefined }
    set((x) => ({ ...x, gecmis: [...x.gecmis.filter((g) => g.ay !== ay), snap] }))
    setNot('')
    bildir(`${ayAdi(ay)} kaydedildi`)
  }

  const veri = kayitlar.map((k) => ({
    ay: ayKisa(k.ay),
    borc: Math.round(k.toplamBorc),
    birikim: Math.round(k.birikimTL),
    net: Math.round(k.netVarlikTL),
  }))

  return (
    <div className="sekme-izgara">
      <Kutu
        genis baslik="Ayı kaydet"
        aciklama="Bu ayın tablosu her açılışta otomatik kaydedilir ve siz değiştirdikçe güncellenir. 'Kaydet' ile kesinleştirdiğiniz kayıt artık otomatik değişmez."
      >
        <div className="satir-form">
          <label className="alan">
            <span className="alan-etiket">Ay</span>
            <input className="inp" type="month" value={ay} onChange={(e) => setAy(e.target.value)} />
          </label>
          <label className="alan genis">
            <span className="alan-etiket">Not (isteğe bağlı)</span>
            <input
              className="inp"
              type="text"
              value={not}
              placeholder="ör. ikramiye yattı, tatil masrafı"
              onChange={(e) => setNot(e.target.value)}
            />
          </label>
          <button type="button" className="btn" onClick={kaydet}>
            Bu değerlerle kaydet
          </button>
        </div>
      </Kutu>

      <Kutu genis baslik="Aylara göre gidişat" aciklama="Kaydedilmiş aylık görüntüler (TL)">
        {veri.length >= 2 ? (
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={veri} margin={{ left: 8, right: 16, top: 8, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={IZGARA} />
              <XAxis dataKey="ay" tick={ETIKET} stroke={EKSEN} />
              <YAxis tickFormatter={tlKisa} tick={ETIKET} stroke={EKSEN} width={64} />
              <Tooltip formatter={tlFormat} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <ReferenceLine y={0} stroke={EKSEN} />
              <Line type="monotone" dataKey="borc" name="Toplam borç" stroke={RENK[7]} strokeWidth={2} dot={{ r: 4 }} animationDuration={450} />
              <Line type="monotone" dataKey="birikim" name="Birikim" stroke={RENK[0]} strokeWidth={2} dot={{ r: 4 }} animationDuration={450} />
              <Line type="monotone" dataKey="net" name="Net varlık" stroke={RENK[2]} strokeWidth={2} dot={{ r: 4 }} animationDuration={450} />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <p className="bos">
            Grafik için en az iki aylık kayıt gerekiyor. Her ay paneli açtığınızda o ay otomatik kaydedilir; geçmiş ayları yukarıdan elle de
            ekleyebilirsiniz.
          </p>
        )}
      </Kutu>

      <Kutu genis baslik="Kayıtlar">
        <div className="tablo-kaydir">
          <table className="tablo">
            <thead>
              <tr>
                <th>Ay</th>
                <th className="sag">Gelir</th>
                <th className="sag">Gider</th>
                <th className="sag">Borç ödemesi</th>
                <th className="sag">Serbest nakit</th>
                <th className="sag">Toplam borç</th>
                <th className="sag">Birikim</th>
                <th className="sag">Net varlık</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {[...kayitlar].reverse().map((k) => (
                <tr key={k.ay}>
                  <td>
                    {ayAdi(k.ay)}
                    <div className="kucuk">
                      {k.otomatik ? 'otomatik' : 'kaydedildi'} · {tarihSaat(k.tarih)}
                      {k.not ? ` · ${k.not}` : ''}
                    </div>
                  </td>
                  <td className="sag">{tl(k.gelir)}</td>
                  <td className="sag">{tl(k.gider)}</td>
                  <td className="sag">{tl(k.borcOdemesi)}</td>
                  <td className={`sag${k.serbestNakit < 0 ? ' eksi' : ''}`}>{tl(k.serbestNakit)}</td>
                  <td className="sag">{tl(k.toplamBorc)}</td>
                  <td className="sag">{tl(k.birikimTL)}</td>
                  <td className="sag">
                    {tl(k.netVarlikTL)}
                    <div className="kucuk">
                      {usd(k.netVarlikUSD)} · {gram(k.netVarlikAltin)}
                    </div>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="sil"
                      aria-label={`${ayAdi(k.ay)} kaydını sil`}
                      onClick={() => {
                        if (confirm(`${ayAdi(k.ay)} kaydı silinsin mi?`)) set((x) => ({ ...x, gecmis: x.gecmis.filter((g) => g.ay !== k.ay) }))
                      }}
                    >
                      ×
                    </button>
                  </td>
                </tr>
              ))}
              {kayitlar.length === 0 && (
                <tr>
                  <td colSpan={9} className="bos">
                    Henüz kayıt yok.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Kutu>
    </div>
  )
}
