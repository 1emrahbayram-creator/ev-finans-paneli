import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { AppState, Kurlar, Snapshot } from './types'
import { aylikKalemler, birikimProjeksiyonu, borcSimulasyonu, buAyOdemeleri, kartTahminleri, krediTahminleri, oneriler, ozetHesapla, snapshotOlustur } from './finance'
import { buAy } from './format'
import { YAKLASIK_KUR, kaydet, kurlariGetir, kurlariSakla, sonKurlar, yukle } from './veri'
import Girdiler from './components/Girdiler'
import { BorcEkrani, OneriEkrani, OzetEkrani, YillikEkrani, type Hesap, type Sekme } from './components/Raporlar'
import KurPaneli from './components/KurPaneli'

const KUR_YENILEME_MS = 10 * 60 * 1000

function ayniSnapshot(a: Snapshot, b: Snapshot) {
  const alanlar: (keyof Snapshot)[] = ['gelir', 'gider', 'borcOdemesi', 'toplamBorc', 'birikimTL', 'netVarlikTL']
  return alanlar.every((k) => Math.round(a[k] as number) === Math.round(b[k] as number)) && JSON.stringify(a.kalemler ?? []) === JSON.stringify(b.kalemler ?? [])
}

const SEKMELER: { id: Sekme; ad: string; ikon: string }[] = [
  { id: 'ozet', ad: 'Özet', ikon: '🏠' },
  { id: 'bilgi', ad: 'Bilgilerim', ikon: '✏️' },
  { id: 'borc', ad: 'Borç planı', ikon: '📉' },
  { id: 'oneri', ad: 'Öneriler', ikon: '💡' },
  { id: 'yil', ad: 'Yıllık', ikon: '📅' },
]

function ilkSekme(): Sekme {
  const ham = window.location.hash.replace('#', '')
  const h = (ham === 'gecmis' ? 'yil' : ham) as Sekme
  return SEKMELER.some((x) => x.id === h) ? h : 'ozet'
}

export default function App() {
  const [s, setS] = useState<AppState>(yukle)
  const set = useCallback((fn: (x: AppState) => AppState) => setS(fn), [])
  const [sekme, setSekme] = useState<Sekme>(ilkSekme)

  const git = useCallback((x: Sekme) => {
    setSekme(x)
    if (window.location.hash !== `#${x}`) history.pushState(null, '', `#${x}`)
    window.scrollTo({ top: 0 })
  }, [])

  // Telefonda "geri" tuşu ve adres çubuğu ile sekme değişimi
  useEffect(() => {
    const dinle = () => setSekme(ilkSekme())
    window.addEventListener('popstate', dinle)
    window.addEventListener('hashchange', dinle)
    return () => {
      window.removeEventListener('popstate', dinle)
      window.removeEventListener('hashchange', dinle)
    }
  }, [])

  useEffect(() => {
    kaydet(s)
  }, [s])

  const [mesaj, setMesaj] = useState<string | null>(null)
  const mesajZaman = useRef<number | undefined>(undefined)
  const bildir = useCallback((m: string) => {
    setMesaj(m)
    window.clearTimeout(mesajZaman.current)
    mesajZaman.current = window.setTimeout(() => setMesaj(null), 2600)
  }, [])

  const [canli, setCanli] = useState<Kurlar | null>(sonKurlar)
  const [kurDurum, setKurDurum] = useState<'yukleniyor' | 'hazir' | 'hata'>('yukleniyor')
  const kurCek = useCallback(() => {
    const ac = new AbortController()
    kurlariGetir(ac.signal)
      .then((k) => {
        setCanli(k)
        kurlariSakla(k)
        setKurDurum('hazir')
      })
      .catch((e) => {
        if (ac.signal.aborted) return
        console.warn('Kurlar alınamadı', e)
        setKurDurum('hata')
      })
    return ac
  }, [])
  useEffect(() => {
    let ac = kurCek()
    const iv = window.setInterval(() => {
      setKurDurum('yukleniyor')
      ac = kurCek()
    }, KUR_YENILEME_MS)
    return () => {
      ac.abort()
      window.clearInterval(iv)
    }
  }, [kurCek])

  const kurlar: Kurlar = s.manuelKur ?? canli ?? YAKLASIK_KUR

  const h: Hesap = useMemo(() => {
    const ozet = ozetHesapla(s, kurlar)
    const kartT = kartTahminleri(s)
    const krediT = krediTahminleri(s)
    const sims = {
      asgari: borcSimulasyonu(s, 'asgari'),
      mevcut: borcSimulasyonu(s, 'mevcut'),
      cig: borcSimulasyonu(s, 'cig'),
      kartopu: borcSimulasyonu(s, 'kartopu'),
    }
    const proj = birikimProjeksiyonu(s, kurlar, sims.mevcut)
    const odemeler = buAyOdemeleri(s)
    return { ozet, kartT, krediT, sims, proj, oneriler: oneriler(s, ozet, kartT, sims, proj), odemeler, kalemler: aylikKalemler(s, odemeler) }
  }, [s, kurlar])

  const kurHazir = !!s.manuelKur || !!canli || kurDurum === 'hata'
  useEffect(() => {
    if (!kurHazir) return
    const t = window.setTimeout(() => {
      const ay = buAy()
      const mevcut = s.gecmis.find((g) => g.ay === ay)
      if (mevcut && !mevcut.otomatik) return
      const yeni = snapshotOlustur(kurlar, h.ozet, true, ay, h.kalemler)
      if (mevcut && ayniSnapshot(mevcut, yeni)) return
      setS((x) => ({ ...x, gecmis: [...x.gecmis.filter((g) => g.ay !== ay), yeni] }))
    }, 1200)
    return () => window.clearTimeout(t)
  }, [kurHazir, kurlar, h.ozet, h.kalemler, s.gecmis])

  const acil = h.oneriler.filter((x) => x.seviye === 'kritik' || x.seviye === 'uyari').length
  const props = { s, set, kurlar, h, bildir, git }

  return (
    <div className="uygulama">
      <header className="ust">
        <div className="ust-ic">
          <div className="marka">
            <img src="./favicon.svg" alt="" width={32} height={32} />
            <h1>Ev Finans</h1>
          </div>
          <KurPaneli
            kurlar={kurlar}
            durum={kurDurum}
            manuelMi={!!s.manuelKur}
            yenile={() => {
              setKurDurum('yukleniyor')
              kurCek()
            }}
            manuelAyarla={(k) => {
              set((x) => ({ ...x, manuelKur: k }))
              bildir(k ? 'Kurlar elle ayarlandı' : 'Canlı kurlara dönüldü')
            }}
          />
        </div>
        <nav className="sekmeler" aria-label="Ekranlar">
          {SEKMELER.map((x) => (
            <button key={x.id} type="button" className={`sekme ${sekme === x.id ? 'aktif' : ''}`} onClick={() => git(x.id)} aria-current={sekme === x.id ? 'page' : undefined}>
              <span className="sekme-ikon" aria-hidden>
                {x.ikon}
              </span>
              <span className="sekme-ad">{x.ad}</span>
              {x.id === 'oneri' && acil > 0 && <span className="sayac">{acil}</span>}
            </button>
          ))}
        </nav>
      </header>

      <main className="icerik">
        {sekme === 'ozet' && <OzetEkrani {...props} />}
        {sekme === 'bilgi' && <Girdiler s={s} set={set} bildir={bildir} />}
        {sekme === 'borc' && <BorcEkrani {...props} />}
        {sekme === 'oneri' && <OneriEkrani {...props} />}
        {sekme === 'yil' && <YillikEkrani {...props} />}
      </main>

      {mesaj && (
        <div className="bildirim" role="status">
          {mesaj}
        </div>
      )}
    </div>
  )
}
