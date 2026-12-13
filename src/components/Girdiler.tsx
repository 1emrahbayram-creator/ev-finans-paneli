import { useRef, useState, type ReactNode } from 'react'
import type { AppState, Gelir, Gider, Kart, Kredi } from '../types'
import { tl, uid } from '../format'
import { kartOdemesi, topla } from '../finance'
import { disaAktar, iceAktar } from '../veri'
import { ornekVeri } from '../defaults'

type Set = (fn: (s: AppState) => AppState) => void

interface Props {
  s: AppState
  set: Set
  bildir: (mesaj: string) => void
}

const binlik = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 })

/** Tutar girişi: odak dışındayken "150.000" gibi gösterir, telefonda sayı klavyesi açar. */
function Para(props: { value: number; onChange: (n: number) => void; etiket: string; sonek?: string; placeholder?: string }) {
  const [odak, setOdak] = useState(false)
  const [metin, setMetin] = useState('')
  const goster = odak ? metin : props.value ? binlik.format(props.value) : ''
  return (
    <label className="alan">
      <span className="alan-etiket">{props.etiket}</span>
      <span className="para-kutu">
        <input
          className="inp para"
          inputMode="decimal"
          value={goster}
          placeholder={props.placeholder ?? '0'}
          onFocus={() => {
            setMetin(props.value ? String(props.value).replace('.', ',') : '')
            setOdak(true)
          }}
          onBlur={() => setOdak(false)}
          onChange={(e) => {
            const ham = e.target.value.replace(/[^\d,.]/g, '')
            setMetin(ham)
            const n = Number(ham.replace(/\./g, '').replace(',', '.'))
            props.onChange(Number.isFinite(n) ? n : 0)
          }}
        />
        <span className="sonek">{props.sonek ?? '₺'}</span>
      </span>
    </label>
  )
}

function Metin(props: { value: string; onChange: (v: string) => void; placeholder: string; etiket?: string }) {
  return (
    <input
      className="inp ad"
      type="text"
      aria-label={props.etiket ?? props.placeholder}
      value={props.value}
      placeholder={props.placeholder}
      onChange={(e) => props.onChange(e.target.value)}
    />
  )
}

function Gun(props: { value: number; onChange: (n: number) => void; etiket?: string }) {
  return (
    <label className="alan gun-alan">
      <span className="alan-etiket">{props.etiket ?? 'Son ödeme günü'}</span>
      <select className="inp" value={props.value || 0} onChange={(e) => props.onChange(Number(e.target.value))}>
        <option value={0}>Bilmiyorum</option>
        {Array.from({ length: 31 }, (_, i) => (
          <option key={i + 1} value={i + 1}>
            Ayın {i + 1}. günü
          </option>
        ))}
      </select>
    </label>
  )
}

function Sil({ onClick, ad }: { onClick: () => void; ad: string }) {
  return (
    <button type="button" className="sil" onClick={onClick} aria-label={`${ad || 'Satırı'} sil`} title="Sil">
      Sil
    </button>
  )
}

function Bolum(props: { baslik: string; toplam?: string; aciklama?: string; children: ReactNode; ton?: 'yesil' | 'kirmizi' | 'mavi' }) {
  return (
    <section className={`bolum ton-${props.ton ?? 'mavi'}`}>
      <header className="bolum-ust">
        <h3>{props.baslik}</h3>
        {props.toplam && <span className="bolum-toplam">{props.toplam}</span>}
      </header>
      {props.aciklama && <p className="ipucu">{props.aciklama}</p>}
      {props.children}
    </section>
  )
}

function guncelle<T extends { id: string }>(liste: T[], id: string, patch: Partial<T>): T[] {
  return liste.map((x) => (x.id === id ? { ...x, ...patch } : x))
}

export default function Girdiler({ s, set, bildir }: Props) {
  const dosyaRef = useRef<HTMLInputElement>(null)
  const gelir = (id: string, p: Partial<Gelir>) => set((x) => ({ ...x, gelirler: guncelle(x.gelirler, id, p) }))
  const gider = (id: string, p: Partial<Gider>) => set((x) => ({ ...x, giderler: guncelle(x.giderler, id, p) }))
  const kart = (id: string, p: Partial<Kart>) => set((x) => ({ ...x, kartlar: guncelle(x.kartlar, id, p) }))
  const kredi = (id: string, p: Partial<Kredi>) => set((x) => ({ ...x, krediler: guncelle(x.krediler, id, p) }))
  const birikim = (p: Partial<AppState['birikim']>) => set((x) => ({ ...x, birikim: { ...x.birikim, ...p } }))
  const ayar = (p: Partial<AppState['ayarlar']>) => set((x) => ({ ...x, ayarlar: { ...x.ayarlar, ...p } }))

  const ice = async (f: File | undefined) => {
    if (!f) return
    try {
      const yeni = await iceAktar(f)
      if (!confirm('Yedek yüklenecek ve şu anki bilgilerin yerini alacak. Devam edilsin mi?')) return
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
      <p className="sayfa-aciklama">
        Rakamları buraya girin, <strong>Özet</strong> ekranı anında güncellenir. Bilmediğiniz alanları boş bırakabilirsiniz.
      </p>

      <Bolum baslik="💰 Gelirler" toplam={tl(topla(s.gelirler.map((g) => g.tutar)))} ton="yesil">
        {s.gelirler.map((g) => (
          <div className="kalem" key={g.id}>
            <div className="kalem-ust">
              <Metin value={g.ad} onChange={(v) => gelir(g.id, { ad: v })} placeholder="Ör. Emrah maaş" etiket="Gelir adı" />
              <Sil ad={g.ad} onClick={() => set((x) => ({ ...x, gelirler: x.gelirler.filter((y) => y.id !== g.id) }))} />
            </div>
            <Para value={g.tutar} onChange={(n) => gelir(g.id, { tutar: n })} etiket="Aylık tutar" />
          </div>
        ))}
        <button type="button" className="ekle" onClick={() => set((x) => ({ ...x, gelirler: [...x.gelirler, { id: uid(), ad: '', tutar: 0, gun: 0 }] }))}>
          + Gelir ekle
        </button>
      </Bolum>

      <Bolum
        baslik="🧾 Giderler"
        toplam={tl(topla(s.giderler.map((g) => g.tutar)))}
        aciklama="Kira, faturalar, telefon, market… Son ödeme gününü seçerseniz geciken ödemeyi kırmızıyla uyarırım; bilmiyorsanız boş bırakın."
      >
        {s.giderler.map((g) => (
          <div className="kalem" key={g.id}>
            <div className="kalem-ust">
              <Metin value={g.ad} onChange={(v) => gider(g.id, { ad: v })} placeholder="Ör. Elektrik faturası" etiket="Gider adı" />
              <Sil ad={g.ad} onClick={() => set((x) => ({ ...x, giderler: x.giderler.filter((y) => y.id !== g.id) }))} />
            </div>
            <div className="iki-sutun">
              <Para value={g.tutar} onChange={(n) => gider(g.id, { tutar: n })} etiket="Aylık tutar" />
              <Gun value={g.gun} onChange={(n) => gider(g.id, { gun: n })} />
            </div>
          </div>
        ))}
        <button
          type="button"
          className="ekle"
          onClick={() => set((x) => ({ ...x, giderler: [...x.giderler, { id: uid(), ad: '', tutar: 0, gun: 0, kategori: 'Diğer', degisken: false }] }))}
        >
          + Gider ekle
        </button>
      </Bolum>

      <Bolum
        baslik="💳 Kredi kartları"
        toplam={`${tl(topla(s.kartlar.map(kartOdemesi)))} / ay`}
        ton="kirmizi"
        aciklama="Güncel borcu girerseniz kartın ne zaman biteceğini hesaplarım. 'Ödeyeceğim tutar' boşsa asgari ödeme esas alınır."
      >
        {s.kartlar.map((k) => (
          <div className="kalem" key={k.id}>
            <div className="kalem-ust">
              <Metin value={k.ad} onChange={(v) => kart(k.id, { ad: v })} placeholder="Ör. Yapıkredi" etiket="Kart adı" />
              <Sil ad={k.ad} onClick={() => set((x) => ({ ...x, kartlar: x.kartlar.filter((y) => y.id !== k.id) }))} />
            </div>
            <div className="uc-sutun">
              <Para value={k.borc} onChange={(n) => kart(k.id, { borc: n })} etiket="Güncel borç" placeholder="Bilmiyorum" />
              <Para value={k.asgari} onChange={(n) => kart(k.id, { asgari: n })} etiket="Bu ay asgari" />
              <Para value={k.planliOdeme} onChange={(n) => kart(k.id, { planliOdeme: n })} etiket="Ödeyeceğim tutar" placeholder="= asgari" />
            </div>
            <details className="detay">
              <summary>Ek bilgiler (isteğe bağlı)</summary>
              <div className="uc-sutun">
                <Para value={k.limit} onChange={(n) => kart(k.id, { limit: n })} etiket="Kart limiti" />
                <Para value={k.faizAylik} onChange={(n) => kart(k.id, { faizAylik: n })} etiket="Aylık faiz" sonek="%" placeholder="ör. 3,75" />
                <Gun value={k.sonOdemeGunu} onChange={(n) => kart(k.id, { sonOdemeGunu: n })} />
              </div>
            </details>
          </div>
        ))}
        <button
          type="button"
          className="ekle"
          onClick={() =>
            set((x) => ({ ...x, kartlar: [...x.kartlar, { id: uid(), ad: '', limit: 0, borc: 0, asgari: 0, sonOdemeGunu: 0, faizAylik: 0, planliOdeme: 0 }] }))
          }
        >
          + Kart ekle
        </button>
      </Bolum>

      <Bolum baslik="🏦 Krediler" toplam={`${tl(topla(s.krediler.map((k) => k.taksit)))} / ay`} ton="kirmizi" aciklama="Kalan taksit sayısını girerseniz kredinin biteceği ayı gösteririm.">
        {s.krediler.map((k) => (
          <div className="kalem" key={k.id}>
            <div className="kalem-ust">
              <Metin value={k.ad} onChange={(v) => kredi(k.id, { ad: v })} placeholder="Ör. İhtiyaç kredisi" etiket="Kredi adı" />
              <Sil ad={k.ad} onClick={() => set((x) => ({ ...x, krediler: x.krediler.filter((y) => y.id !== k.id) }))} />
            </div>
            <div className="uc-sutun">
              <Para value={k.taksit} onChange={(n) => kredi(k.id, { taksit: n })} etiket="Aylık taksit" />
              <Para value={k.kalanAy} onChange={(n) => kredi(k.id, { kalanAy: Math.round(n) })} etiket="Kalan taksit" sonek="ay" placeholder="Bilmiyorum" />
              <Para value={k.kalanAnapara} onChange={(n) => kredi(k.id, { kalanAnapara: n })} etiket="Kalan borç" placeholder="Bilmiyorum" />
            </div>
            <details className="detay">
              <summary>Ek bilgiler (isteğe bağlı)</summary>
              <div className="iki-sutun">
                <Para value={k.faizAylik} onChange={(n) => kredi(k.id, { faizAylik: n })} etiket="Aylık faiz" sonek="%" />
                <Gun value={k.odemeGunu} onChange={(n) => kredi(k.id, { odemeGunu: n })} etiket="Taksit günü" />
              </div>
            </details>
          </div>
        ))}
        <button
          type="button"
          className="ekle"
          onClick={() => set((x) => ({ ...x, krediler: [...x.krediler, { id: uid(), ad: '', kalanAnapara: 0, taksit: 0, kalanAy: 0, faizAylik: 0, odemeGunu: 0 }] }))}
        >
          + Kredi ekle
        </button>
      </Bolum>

      <Bolum baslik="🐷 Birikim ve hedef" ton="yesil">
        <div className="iki-sutun">
          <Para value={s.birikim.tl} onChange={(n) => birikim({ tl: n })} etiket="TL birikim" />
          <Para value={s.birikim.altinGram} onChange={(n) => birikim({ altinGram: n })} etiket="Altın" sonek="gr" />
          <Para value={s.birikim.usd} onChange={(n) => birikim({ usd: n })} etiket="Dolar" sonek="$" />
          <Para value={s.birikim.eur} onChange={(n) => birikim({ eur: n })} etiket="Euro" sonek="€" />
          <Para value={s.birikim.aylikKatki} onChange={(n) => birikim({ aylikKatki: n })} etiket="Her ay biriktireceğim" />
          <Para value={s.birikim.hedefTutar} onChange={(n) => birikim({ hedefTutar: n })} etiket="Hedef tutar" />
        </div>
        <div className="iki-sutun">
          <label className="alan">
            <span className="alan-etiket">Hedefin adı</span>
            <Metin value={s.birikim.hedefAd} onChange={(v) => birikim({ hedefAd: v })} placeholder="Ör. Acil durum parası" />
          </label>
          <label className="alan">
            <span className="alan-etiket">Hedef tarih</span>
            <input className="inp" type="month" value={s.birikim.hedefTarih} onChange={(e) => birikim({ hedefTarih: e.target.value })} />
          </label>
        </div>
      </Bolum>

      <details className="bolum ayarlar">
        <summary>
          <h3>⚙️ Hesaplama ayarları</h3>
        </summary>
        <div className="iki-sutun">
          <Para value={s.birikim.getiriYillik} onChange={(n) => birikim({ getiriYillik: n })} etiket="Birikimin yıllık getirisi" sonek="%" />
          <Para value={s.ayarlar.acilFonAy} onChange={(n) => ayar({ acilFonAy: Math.round(n) })} etiket="Acil durum parası hedefi" sonek="ay" />
        </div>
        <label className="onay">
          <input type="checkbox" checked={s.ayarlar.vergiDahil} onChange={(e) => ayar({ vergiDahil: e.target.checked })} />
          Kart faizine vergileri (KKDF + BSMV) ekle
        </label>
        <label className="onay">
          <input type="checkbox" checked={s.ayarlar.borcBitinceBirikime} onChange={(e) => ayar({ borcBitinceBirikime: e.target.checked })} />
          Biten borcun parası birikime aktarılsın
        </label>
      </details>

      <section className="bolum">
        <header className="bolum-ust">
          <h3>💾 Yedek</h3>
        </header>
        <p className="ipucu">
          Bilgileriniz sadece bu cihazdaki tarayıcıda durur, internete gönderilmez. Telefona ya da başka cihaza taşımak için yedeği indirip orada
          yükleyin.
        </p>
        <div className="buton-grup">
          <button type="button" className="btn" onClick={() => disaAktar(s)}>
            Yedeği indir
          </button>
          <button type="button" className="btn ikincil" onClick={() => dosyaRef.current?.click()}>
            Yedekten yükle
          </button>
          <input ref={dosyaRef} type="file" accept="application/json,.json" hidden onChange={(e) => ice(e.target.files?.[0])} />
          <button
            type="button"
            className="btn tehlike"
            onClick={() => {
              if (confirm('Tüm bilgiler ve geçmiş silinecek. Önce yedek almanız önerilir. Devam edilsin mi?')) {
                const bos = ornekVeri()
                set(() => ({
                  ...bos,
                  gelirler: [],
                  giderler: [],
                  kartlar: [],
                  krediler: [],
                  birikim: { ...bos.birikim, tl: 0, usd: 0, eur: 0, altinGram: 0, aylikKatki: 0, hedefTutar: 0, hedefAd: '' },
                }))
                bildir('Tüm bilgiler silindi')
              }
            }}
          >
            Her şeyi sil
          </button>
        </div>
      </section>
    </div>
  )
}
