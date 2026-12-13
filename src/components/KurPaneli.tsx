import { useState } from 'react'
import type { Kurlar } from '../types'
import { tarihSaat, tl, tl2 } from '../format'

interface Props {
  kurlar: Kurlar
  durum: 'yukleniyor' | 'hazir' | 'hata'
  manuelMi: boolean
  yenile: () => void
  manuelAyarla: (k: Kurlar | null) => void
}

export default function KurPaneli({ kurlar, durum, manuelMi, yenile, manuelAyarla }: Props) {
  const [duzenle, setDuzenle] = useState(false)
  const [taslak, setTaslak] = useState({ usd: kurlar.usd, eur: kurlar.eur, gramAltin: kurlar.gramAltin })

  const ac = () => {
    setTaslak({ usd: kurlar.usd, eur: kurlar.eur, gramAltin: kurlar.gramAltin })
    setDuzenle(true)
  }

  const bilgi = manuelMi
    ? 'Elle girilen kur'
    : durum === 'yukleniyor'
      ? 'Güncelleniyor…'
      : durum === 'hata'
        ? `Canlı kur alınamadı · ${kurlar.kaynak}`
        : `${kurlar.kaynak} · ${tarihSaat(kurlar.guncelleme)}`

  const [acik, setAcik] = useState(false)

  return (
    <div className="kur-panel">
      <button type="button" className="kurlar" onClick={() => setAcik((x) => !x)} aria-expanded={acik} aria-label="Döviz ve altın kurları">
        <span className="kur">
          <span className="kur-ad">$</span>
          <span className="kur-deger">{tl2(kurlar.usd)}</span>
        </span>
        <span className="kur">
          <span className="kur-ad">€</span>
          <span className="kur-deger">{tl2(kurlar.eur)}</span>
        </span>
        <span className="kur">
          <span className="kur-ad">Altın</span>
          <span className="kur-deger">{tl(kurlar.gramAltin)}</span>
        </span>
      </button>
      {acik && !duzenle && (
        <div className="kur-alt">
          <span className={`kur-bilgi${durum === 'hata' && !manuelMi ? ' hata' : ''}`}>{bilgi}</span>
          <div className="buton-grup">
            <button type="button" className="btn ikincil kucuk" onClick={yenile} disabled={durum === 'yukleniyor'}>
              Yenile
            </button>
            <button type="button" className="btn ikincil kucuk" onClick={ac}>
              Elle gir
            </button>
            {manuelMi && (
              <button type="button" className="btn ikincil kucuk" onClick={() => manuelAyarla(null)}>
                Canlı kura dön
              </button>
            )}
          </div>
        </div>
      )}

      {duzenle && (
        <form
          className="kur-form"
          onSubmit={(e) => {
            e.preventDefault()
            if (taslak.usd > 0 && taslak.eur > 0 && taslak.gramAltin > 0) {
              manuelAyarla({ ...taslak, kaynak: 'Elle girildi', guncelleme: new Date().toISOString(), manuel: true })
              setDuzenle(false)
            }
          }}
        >
          <p className="kur-form-baslik">Kurları elle girin</p>
          {(
            [
              ['usd', 'USD/TRY'],
              ['eur', 'EUR/TRY'],
              ['gramAltin', 'Gram altın (₺)'],
            ] as const
          ).map(([k, ad]) => (
            <label key={k} className="alan">
              <span className="alan-etiket">{ad}</span>
              <input
                className="inp sayi"
                type="number"
                step="any"
                min={0}
                required
                value={taslak[k] || ''}
                onChange={(e) => setTaslak((t) => ({ ...t, [k]: Number(e.target.value) }))}
              />
            </label>
          ))}
          <div className="buton-grup">
            <button type="submit" className="btn">
              Kaydet
            </button>
            <button type="button" className="btn ikincil" onClick={() => setDuzenle(false)}>
              Vazgeç
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
