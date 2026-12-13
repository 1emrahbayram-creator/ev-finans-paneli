import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { AppState, Kurlar, Snapshot } from './types'
import {
  birikimProjeksiyonu,
  borcSimulasyonu,
  kartTahminleri,
  krediTahminleri,
  odemeTakvimi,
  oneriler,
  ozetHesapla,
  snapshotOlustur,
} from './finance'
import { buAy } from './format'
import { YAKLASIK_KUR, kaydet, kurlariGetir, kurlariSakla, sonKurlar, yukle } from './veri'
import Girdiler from './components/Girdiler'
import Raporlar, { type Hesap } from './components/Raporlar'
import KurPaneli from './components/KurPaneli'

const KUR_YENILEME_MS = 10 * 60 * 1000

function ayniSnapshot(a: Snapshot, b: Snapshot) {
  const alanlar: (keyof Snapshot)[] = ['gelir', 'gider', 'borcOdemesi', 'toplamBorc', 'birikimTL', 'netVarlikTL']
  return alanlar.every((k) => Math.round(a[k] as number) === Math.round(b[k] as number))
}

export default function App() {
  const [s, setS] = useState<AppState>(yukle)
  const set = useCallback((fn: (x: AppState) => AppState) => setS(fn), [])

  // Değişiklikleri tarayıcıya anında kaydet (veri küçük; sekme kapanırken kayıp olmasın)
  useEffect(() => {
    kaydet(s)
  }, [s])

  // Bildirim (toast)
  const [mesaj, setMesaj] = useState<string | null>(null)
  const mesajZaman = useRef<number | undefined>(undefined)
  const bildir = useCallback((m: string) => {
    setMesaj(m)
    window.clearTimeout(mesajZaman.current)
    mesajZaman.current = window.setTimeout(() => setMesaj(null), 2600)
  }, [])

  // Canlı kurlar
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

  // Tüm hesaplamalar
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
    return {
      ozet,
      kartT,
      krediT,
      sims,
      proj,
      oneriler: oneriler(s, ozet, kartT, sims, proj),
      takvim: odemeTakvimi(s),
    }
  }, [s, kurlar])

  // Bu ayın otomatik anlık görüntüsü: yoksa oluştur, otomatikse güncel tut.
  const kurHazir = !!s.manuelKur || !!canli || kurDurum === 'hata'
  useEffect(() => {
    if (!kurHazir) return
    const t = window.setTimeout(() => {
      const ay = buAy()
      const mevcut = s.gecmis.find((g) => g.ay === ay)
      if (mevcut && !mevcut.otomatik) return
      const yeni = snapshotOlustur(kurlar, h.ozet, true, ay)
      if (mevcut && ayniSnapshot(mevcut, yeni)) return
      setS((x) => ({ ...x, gecmis: [...x.gecmis.filter((g) => g.ay !== ay), yeni] }))
    }, 1200)
    return () => window.clearTimeout(t)
  }, [kurHazir, kurlar, h.ozet, s.gecmis])

  return (
    <div className="uygulama">
      <header className="ust">
        <div className="marka">
          <img src="./favicon.svg" alt="" width={36} height={36} />
          <div>
            <h1>Ev Finans Paneli</h1>
            <p>Bütçe · borç planı · birikim · öneriler — veriler yalnızca bu tarayıcıda</p>
          </div>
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
      </header>

      <main className="govde">
        <aside className="sol" aria-label="Girdiler">
          <div className="panel-baslik">
            <h2>Girdiler</h2>
            <span>Değiştirdikçe sağdaki raporlar anında güncellenir</span>
          </div>
          <Girdiler s={s} set={set} bildir={bildir} />
        </aside>
        <section className="sag" aria-label="Raporlar">
          <Raporlar s={s} set={set} kurlar={kurlar} h={h} bildir={bildir} />
        </section>
      </main>

      {mesaj && (
        <div className="bildirim" role="status">
          {mesaj}
        </div>
      )}
    </div>
  )
}
