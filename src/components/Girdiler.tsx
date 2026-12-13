import { useRef, type ReactNode } from 'react'
import type { AppState, Gelir, Gider, Kart, Kategori, Kredi } from '../types'
import { KATEGORILER } from '../types'
import { tl, uid, yuzde } from '../format'
import { kartFaizi, topla } from '../finance'
import { disaAktar, iceAktar } from '../veri'
import { ornekVeri } from '../defaults'

type Set = (fn: (s: AppState) => AppState) => void

interface Props {
  s: AppState
  set: Set
  bildir: (mesaj: string) => void
}

// ───────────────────────── küçük bileşenler ─────────────────────────

function Bolum(props: { baslik: string; ozet?: ReactNode; acik?: boolean; children: ReactNode; ipucu?: string }) {
  return (
    <details className="bolum" open={props.acik}>
      <summary>
        <span className="bolum-baslik">{props.baslik}</span>
        {props.ozet !== undefined && <span className="bolum-ozet">{props.ozet}</span>}
      </summary>
      <div className="bolum-icerik">
        {props.ipucu && <p className="ipucu">{props.ipucu}</p>}
        {props.children}
      </div>
    </details>
  )
}

function Sayi(props: {
  value: number
  onChange: (n: number) => void
  etiket: string
  min?: number
  max?: number
  step?: number | 'any'
}) {
  return (
    <input
      className="inp sayi"
      type="number"
      inputMode="decimal"
      aria-label={props.etiket}
      title={props.etiket}
      min={props.min ?? 0}
      max={props.max}
      step={props.step ?? 'any'}
      value={Number.isFinite(props.value) && props.value !== 0 ? props.value : ''}
      placeholder="0"
      onChange={(e) => {
        const n = e.target.value === '' ? 0 : Number(e.target.value)
        props.onChange(Number.isFinite(n) ? n : 0)
      }}
    />
  )
}

function Metin(props: { value: string; onChange: (v: string) => void; etiket: string; placeholder?: string }) {
  return (
    <input
      className="inp metin"
      type="text"
      aria-label={props.etiket}
      value={props.value}
      placeholder={props.placeholder ?? props.etiket}
      onChange={(e) => props.onChange(e.target.value)}
    />
  )
}

function Gun(props: { value: number; onChange: (n: number) => void; etiket: string }) {
  return (
    <Sayi
      value={props.value}
      onChange={(n) => props.onChange(Math.min(31, Math.max(0, Math.round(n))))}
      etiket={props.etiket}
      min={1}
      max={31}
      step={1}
    />
  )
}

function SilButon({ onClick, ad }: { onClick: () => void; ad: string }) {
  return (
    <button type="button" className="sil" onClick={onClick} aria-label={`${ad || 'Satırı'} sil`} title="Sil">
      ×
    </button>
  )
}

function Alan({ etiket, children }: { etiket: string; children: ReactNode }) {
  return (
    <label className="alan">
      <span className="alan-etiket">{etiket}</span>
      {children}
    </label>
  )
}

function guncelleListe<T extends { id: string }>(liste: T[], id: string, patch: Partial<T>): T[] {
  return liste.map((x) => (x.id === id ? { ...x, ...patch } : x))
}

// ───────────────────────── ana bileşen ─────────────────────────

export default function Girdiler({ s, set, bildir }: Props) {
  const dosyaRef = useRef<HTMLInputElement>(null)

  const gelirDegis = (id: string, p: Partial<Gelir>) => set((x) => ({ ...x, gelirler: guncelleListe(x.gelirler, id, p) }))
  const giderDegis = (id: string, p: Partial<Gider>) => set((x) => ({ ...x, giderler: guncelleListe(x.giderler, id, p) }))
  const kartDegis = (id: string, p: Partial<Kart>) => set((x) => ({ ...x, kartlar: guncelleListe(x.kartlar, id, p) }))
  const krediDegis = (id: string, p: Partial<Kredi>) => set((x) => ({ ...x, krediler: guncelleListe(x.krediler, id, p) }))
  const birikimDegis = (p: Partial<AppState['birikim']>) => set((x) => ({ ...x, birikim: { ...x.birikim, ...p } }))
  const ayarDegis = (p: Partial<AppState['ayarlar']>) => set((x) => ({ ...x, ayarlar: { ...x.ayarlar, ...p } }))

  const sabit = s.giderler.filter((g) => !g.degisken)
  const degisken = s.giderler.filter((g) => g.degisken)

  const giderSatiri = (g: Gider) => (
    <div className="satir gider-satir" key={g.id}>
      <Metin value={g.ad} onChange={(v) => giderDegis(g.id, { ad: v })} etiket="Gider adı" />
      <select
        className="inp"
        aria-label="Kategori"
        value={g.kategori}
        onChange={(e) => giderDegis(g.id, { kategori: e.target.value as Kategori })}
      >
        {KATEGORILER.map((k) => (
          <option key={k}>{k}</option>
        ))}
      </select>
      <Sayi value={g.tutar} onChange={(n) => giderDegis(g.id, { tutar: n })} etiket="Tutar (₺)" />
      <Gun value={g.gun} onChange={(n) => giderDegis(g.id, { gun: n })} etiket="Ödeme günü" />
      <SilButon ad={g.ad} onClick={() => set((x) => ({ ...x, giderler: x.giderler.filter((y) => y.id !== g.id) }))} />
    </div>
  )

  const giderEkle = (degiskenMi: boolean) =>
    set((x) => ({
      ...x,
      giderler: [
        ...x.giderler,
        { id: uid(), ad: '', tutar: 0, gun: 1, kategori: degiskenMi ? 'Mutfak' : 'Fatura', degisken: degiskenMi },
      ],
    }))

  const ice = async (f: File | undefined) => {
    if (!f) return
    try {
      const yeni = await iceAktar(f)
      if (!confirm('Yedek yüklenecek ve mevcut verilerin yerini alacak. Devam edilsin mi?')) return
      set(() => yeni)
      bildir('Yedek yüklendi')
    } catch (e) {
      alert(`Dosya okunamadı: ${(e as Error).message}`)
    } finally {
      if (dosyaRef.current) dosyaRef.current.value = ''
    }
  }

  return (
    <div className="girdiler">
      <Bolum baslik="Gelirler" ozet={tl(topla(s.gelirler.map((g) => g.tutar)))} acik>
        <div className="satir baslik-satir gelir-satir" aria-hidden>
          <span>Ad</span>
          <span>Tutar (₺)</span>
          <span>Gün</span>
          <span />
        </div>
        {s.gelirler.map((g) => (
          <div className="satir gelir-satir" key={g.id}>
            <Metin value={g.ad} onChange={(v) => gelirDegis(g.id, { ad: v })} etiket="Gelir adı" />
            <Sayi value={g.tutar} onChange={(n) => gelirDegis(g.id, { tutar: n })} etiket="Tutar (₺)" />
            <Gun value={g.gun} onChange={(n) => gelirDegis(g.id, { gun: n })} etiket="Yatış günü" />
            <SilButon ad={g.ad} onClick={() => set((x) => ({ ...x, gelirler: x.gelirler.filter((y) => y.id !== g.id) }))} />
          </div>
        ))}
        <button
          type="button"
          className="ekle"
          onClick={() => set((x) => ({ ...x, gelirler: [...x.gelirler, { id: uid(), ad: '', tutar: 0, gun: 1 }] }))}
        >
          + Gelir ekle
        </button>
      </Bolum>

      <Bolum
        baslik="Sabit giderler"
        ozet={tl(topla(sabit.map((g) => g.tutar)))}
        acik
        ipucu="Fatura, kira, aidat, telefon gibi her ay ödenen kalemler. Gün = ayın kaçında ödendiği."
      >
        <div className="satir baslik-satir gider-satir" aria-hidden>
          <span>Ad</span>
          <span>Kategori</span>
          <span>Tutar (₺)</span>
          <span>Gün</span>
          <span />
        </div>
        {sabit.map(giderSatiri)}
        <button type="button" className="ekle" onClick={() => giderEkle(false)}>
          + Sabit gider ekle
        </button>
      </Bolum>

      <Bolum
        baslik="Değişken giderler (tahmini)"
        ozet={tl(topla(degisken.map((g) => g.tutar)))}
        ipucu="Market, yakıt, giyim gibi her ay değişen harcamaların aylık ortalaması."
      >
        <div className="satir baslik-satir gider-satir" aria-hidden>
          <span>Ad</span>
          <span>Kategori</span>
          <span>Aylık (₺)</span>
          <span>Gün</span>
          <span />
        </div>
        {degisken.map(giderSatiri)}
        <button type="button" className="ekle" onClick={() => giderEkle(true)}>
          + Değişken gider ekle
        </button>
      </Bolum>

      <Bolum
        baslik="Kredi kartları"
        ozet={`${tl(topla(s.kartlar.map((k) => k.borc)))} borç`}
        acik
        ipucu="Faiz: bankanın aylık akdi faiz oranı (%). Planlı ödeme: her ay gerçekten ödemeyi düşündüğünüz tutar. Güncel borç 0 ise asgari/planlı ödeme yine bütçeye yazılır; kart kapandıysa ödemeyi de 0 yapın."
      >
        {s.kartlar.map((k) => {
          const kullanim = k.limit > 0 ? (k.borc / k.limit) * 100 : 0
          return (
            <div className="kart-kutu" key={k.id}>
              <div className="kart-ust">
                <Metin value={k.ad} onChange={(v) => kartDegis(k.id, { ad: v })} etiket="Kart / banka adı" />
                <SilButon ad={k.ad} onClick={() => set((x) => ({ ...x, kartlar: x.kartlar.filter((y) => y.id !== k.id) }))} />
              </div>
              <div className="izgara">
                <Alan etiket="Limit (₺)">
                  <Sayi value={k.limit} onChange={(n) => kartDegis(k.id, { limit: n })} etiket="Limit" />
                </Alan>
                <Alan etiket="Güncel borç (₺)">
                  <Sayi value={k.borc} onChange={(n) => kartDegis(k.id, { borc: n })} etiket="Güncel borç" />
                </Alan>
                <Alan etiket="Asgari ödeme (₺)">
                  <Sayi value={k.asgari} onChange={(n) => kartDegis(k.id, { asgari: n })} etiket="Asgari ödeme" />
                </Alan>
                <Alan etiket="Planlı aylık ödeme (₺)">
                  <Sayi value={k.planliOdeme} onChange={(n) => kartDegis(k.id, { planliOdeme: n })} etiket="Planlı aylık ödeme" />
                </Alan>
                <Alan etiket="Aylık faiz (%)">
                  <Sayi value={k.faizAylik} onChange={(n) => kartDegis(k.id, { faizAylik: n })} etiket="Aylık faiz %" step={0.01} />
                </Alan>
                <Alan etiket="Son ödeme günü">
                  <Gun value={k.sonOdemeGunu} onChange={(n) => kartDegis(k.id, { sonOdemeGunu: n })} etiket="Son ödeme günü" />
                </Alan>
              </div>
              <div className="kart-alt">
                <div className="cubuk" title={`Limit kullanımı ${yuzde(kullanim)}`}>
                  <div className={`cubuk-dolu${kullanim >= 80 ? ' yuksek' : ''}`} style={{ width: `${Math.min(100, kullanim)}%` }} />
                </div>
                <span>Kullanım {yuzde(kullanim)}</span>
                <span>Bu ay faiz ≈ {tl(k.borc * kartFaizi(k, s.ayarlar))}</span>
              </div>
            </div>
          )
        })}
        <button
          type="button"
          className="ekle"
          onClick={() =>
            set((x) => ({
              ...x,
              kartlar: [
                ...x.kartlar,
                { id: uid(), ad: '', limit: 0, borc: 0, asgari: 0, sonOdemeGunu: 1, faizAylik: 3.75, planliOdeme: 0 },
              ],
            }))
          }
        >
          + Kart ekle
        </button>
      </Bolum>

      <Bolum
        baslik="Krediler / diğer borçlar"
        ozet={`${tl(topla(s.krediler.map((k) => k.kalanAnapara)))} kalan`}
        ipucu="İhtiyaç, taşıt, konut kredisi ya da elden borçlar. Faizsiz borçlar için faizi 0 girin."
      >
        {s.krediler.map((k) => (
          <div className="kart-kutu" key={k.id}>
            <div className="kart-ust">
              <Metin value={k.ad} onChange={(v) => krediDegis(k.id, { ad: v })} etiket="Kredi adı" />
              <SilButon ad={k.ad} onClick={() => set((x) => ({ ...x, krediler: x.krediler.filter((y) => y.id !== k.id) }))} />
            </div>
            <div className="izgara">
              <Alan etiket="Kalan anapara (₺)">
                <Sayi value={k.kalanAnapara} onChange={(n) => krediDegis(k.id, { kalanAnapara: n })} etiket="Kalan anapara" />
              </Alan>
              <Alan etiket="Aylık taksit (₺)">
                <Sayi value={k.taksit} onChange={(n) => krediDegis(k.id, { taksit: n })} etiket="Aylık taksit" />
              </Alan>
              <Alan etiket="Kalan taksit sayısı">
                <Sayi value={k.kalanAy} onChange={(n) => krediDegis(k.id, { kalanAy: Math.round(n) })} etiket="Kalan ay" step={1} />
              </Alan>
              <Alan etiket="Aylık faiz (%)">
                <Sayi value={k.faizAylik} onChange={(n) => krediDegis(k.id, { faizAylik: n })} etiket="Aylık faiz %" step={0.01} />
              </Alan>
              <Alan etiket="Ödeme günü">
                <Gun value={k.odemeGunu} onChange={(n) => krediDegis(k.id, { odemeGunu: n })} etiket="Ödeme günü" />
              </Alan>
            </div>
          </div>
        ))}
        <button
          type="button"
          className="ekle"
          onClick={() =>
            set((x) => ({
              ...x,
              krediler: [...x.krediler, { id: uid(), ad: '', kalanAnapara: 0, taksit: 0, kalanAy: 12, faizAylik: 0, odemeGunu: 1 }],
            }))
          }
        >
          + Kredi / borç ekle
        </button>
      </Bolum>

      <Bolum baslik="Birikim ve hedef" ozet={s.birikim.hedefAd || undefined} acik>
        <div className="izgara">
          <Alan etiket="TL birikim (₺)">
            <Sayi value={s.birikim.tl} onChange={(n) => birikimDegis({ tl: n })} etiket="TL birikim" />
          </Alan>
          <Alan etiket="Dolar ($)">
            <Sayi value={s.birikim.usd} onChange={(n) => birikimDegis({ usd: n })} etiket="Dolar" />
          </Alan>
          <Alan etiket="Euro (€)">
            <Sayi value={s.birikim.eur} onChange={(n) => birikimDegis({ eur: n })} etiket="Euro" />
          </Alan>
          <Alan etiket="Altın (gram)">
            <Sayi value={s.birikim.altinGram} onChange={(n) => birikimDegis({ altinGram: n })} etiket="Altın gram" />
          </Alan>
          <Alan etiket="Aylık birikim katkısı (₺)">
            <Sayi value={s.birikim.aylikKatki} onChange={(n) => birikimDegis({ aylikKatki: n })} etiket="Aylık katkı" />
          </Alan>
          <Alan etiket="TL getiri (yıllık %)">
            <Sayi value={s.birikim.getiriYillik} onChange={(n) => birikimDegis({ getiriYillik: n })} etiket="Yıllık getiri %" step={0.5} />
          </Alan>
          <Alan etiket="Hedef adı">
            <Metin value={s.birikim.hedefAd} onChange={(v) => birikimDegis({ hedefAd: v })} etiket="Hedef adı" />
          </Alan>
          <Alan etiket="Hedef tutar (₺)">
            <Sayi value={s.birikim.hedefTutar} onChange={(n) => birikimDegis({ hedefTutar: n })} etiket="Hedef tutar" />
          </Alan>
          <Alan etiket="Hedef tarih">
            <input
              className="inp"
              type="month"
              aria-label="Hedef tarih"
              value={s.birikim.hedefTarih}
              onChange={(e) => birikimDegis({ hedefTarih: e.target.value })}
            />
          </Alan>
        </div>
      </Bolum>

      <Bolum baslik="Hesaplama ayarları">
        <div className="izgara">
          <Alan etiket="Stratejide ekstra borç ödemesi (₺/ay)">
            <Sayi value={s.ayarlar.ekstraBorcOdeme} onChange={(n) => ayarDegis({ ekstraBorcOdeme: n })} etiket="Ekstra borç ödemesi" />
          </Alan>
          <Alan etiket="Acil durum fonu hedefi (ay)">
            <Sayi value={s.ayarlar.acilFonAy} onChange={(n) => ayarDegis({ acilFonAy: Math.round(n) })} etiket="Acil fon ay" step={1} />
          </Alan>
        </div>
        <label className="onay">
          <input type="checkbox" checked={s.ayarlar.vergiDahil} onChange={(e) => ayarDegis({ vergiDahil: e.target.checked })} />
          Kart faizine KKDF + BSMV ekle (faiz × 1,30)
        </label>
        <label className="onay">
          <input
            type="checkbox"
            checked={s.ayarlar.borcBitinceBirikime}
            onChange={(e) => ayarDegis({ borcBitinceBirikime: e.target.checked })}
          />
          Biten ya da azalan borç ödemelerinden boşalan para birikime aktarılsın (projeksiyonda)
        </label>
      </Bolum>

      <Bolum
        baslik="Veri ve yedekleme"
        ipucu="Veriler yalnızca bu tarayıcıda (localStorage) saklanır, hiçbir sunucuya gönderilmez. Başka cihaza taşımak ya da yedeklemek için JSON dosyası indirin."
      >
        <div className="buton-grup">
          <button type="button" className="btn" onClick={() => disaAktar(s)}>
            Yedeği indir (JSON)
          </button>
          <button type="button" className="btn" onClick={() => dosyaRef.current?.click()}>
            Yedekten yükle
          </button>
          <input ref={dosyaRef} type="file" accept="application/json,.json" hidden onChange={(e) => ice(e.target.files?.[0])} />
          <button
            type="button"
            className="btn ikincil"
            onClick={() => {
              if (confirm('Örnek veriler yüklenecek; mevcut girdiler ve geçmiş silinecek. Emin misiniz?')) {
                set(() => ornekVeri())
                bildir('Örnek veriler yüklendi')
              }
            }}
          >
            Örnek verileri yükle
          </button>
          <button
            type="button"
            className="btn tehlike"
            onClick={() => {
              if (confirm('Tüm girdiler ve geçmiş kayıtlar silinecek. Önce yedek almanız önerilir. Devam edilsin mi?')) {
                const bos = ornekVeri()
                set(() => ({
                  ...bos,
                  gelirler: [],
                  giderler: [],
                  kartlar: [],
                  krediler: [],
                  birikim: { ...bos.birikim, tl: 0, usd: 0, eur: 0, altinGram: 0, aylikKatki: 0, hedefTutar: 0, hedefAd: '' },
                }))
                bildir('Tüm veriler temizlendi')
              }
            }}
          >
            Her şeyi sıfırla
          </button>
        </div>
      </Bolum>
    </div>
  )
}
