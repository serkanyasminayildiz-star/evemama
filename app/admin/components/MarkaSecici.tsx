"use client";
import { useState, type CSSProperties } from "react";

// MARKA SEÇİCİ (22 Ara 2026) — ürün ekle/düzenle formlarında ortak.
// Listede olmayan marka için "➕ Yeni marka ekle…" seçeneği satır içi bir ad kutusu
// açar; marka markalar tablosuna eklenir ve hemen seçilir (Markalar sayfasına gidip
// dönmeye gerek kalmaz). Aynı marka zaten varsa (büyük/küçük harf, Türkçe i,
// boşluk/noktalama, "&amp;" kaçışı farkı) YENİSİ AÇILMAZ — mevcut olan seçilir;
// çift marka filtre listesini ve feed'leri bozuyordu (N&D iki kez kayıtlıydı).

export type Marka = { id: number; ad: string; slug: string; aktif: boolean };

const YENI = "__yeni_marka__";

/** Veritabanında kaçışlı kalmış adları çözer ("N&amp;D" → "N&D"). */
export function markaAdiCoz(ad: string): string {
  return String(ad || "")
    .replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"').replace(/&apos;|&#39;/gi, "'");
}

/** Karşılaştırma anahtarı: kaçış çözülür, parantez içi açıklama atılır, Türkçe küçük harf, yalnız harf+rakam. */
export function markaAnahtari(ad: string): string {
  return markaAdiCoz(ad)
    .replace(/\s*\(.*\)\s*$/, "")
    .toLocaleLowerCase("tr-TR").replace(/ı/g, "i")
    .replace(/[^a-z0-9ğüşöçi]/g, "");
}

export type MarkaOlusturSonuc = { marka?: Marka; mevcut?: boolean; hata?: string };

type Props = {
  value: string | number | null | undefined;
  onChange: (id: string) => void;
  markalar: Marka[];
  /** Yeni markayı kaydeder (aynısı varsa onu döner). page.tsx'teki markaOlustur. */
  markaOlustur: (ad: string) => Promise<MarkaOlusturSonuc>;
  style: CSSProperties;
};

export default function MarkaSecici({ value, onChange, markalar, markaOlustur, style }: Props) {
  const [yeniMod, setYeniMod] = useState(false);
  const [ad, setAd] = useState("");
  const [bekliyor, setBekliyor] = useState(false);
  const [mesaj, setMesaj] = useState("");

  const vazgec = () => { setYeniMod(false); setAd(""); setMesaj(""); };

  const ekle = async () => {
    const temiz = ad.replace(/\s+/g, " ").trim();
    if (!temiz) { setMesaj("Marka adı yazın."); return; }
    setBekliyor(true);
    setMesaj("");
    const sonuc = await markaOlustur(temiz);
    setBekliyor(false);
    if (!sonuc.marka) { setMesaj(sonuc.hata || "Marka eklenemedi."); return; }
    onChange(String(sonuc.marka.id));
    setYeniMod(false);
    setAd("");
    setMesaj(sonuc.mevcut ? `"${markaAdiCoz(sonuc.marka.ad)}" zaten vardı, o seçildi.` : `"${sonuc.marka.ad}" eklendi ve seçildi.`);
  };

  if (yeniMod) {
    return (
      <div>
        <div style={{ display: "flex", gap: 6 }}>
          <input autoFocus value={ad} placeholder="Yeni marka adı" aria-label="Yeni marka adı"
            onChange={e => setAd(e.target.value)}
            onKeyDown={e => {
              if (e.key === "Enter") { e.preventDefault(); void ekle(); }
              if (e.key === "Escape") { e.preventDefault(); vazgec(); }
            }}
            style={{ ...style, flex: 1, minWidth: 0 }} />
          <button type="button" onClick={() => void ekle()} disabled={bekliyor}
            style={{ border: "none", borderRadius: 10, padding: "0 12px", background: bekliyor ? "#ccc" : "#E8845A", color: "white", fontWeight: 700, cursor: bekliyor ? "wait" : "pointer", fontFamily: "inherit", whiteSpace: "nowrap" }}>
            {bekliyor ? "…" : "Ekle"}
          </button>
          <button type="button" onClick={vazgec} aria-label="Vazgeç"
            style={{ border: "2px solid #E8D5B7", borderRadius: 10, padding: "0 10px", background: "white", color: "#5C3D2E", cursor: "pointer", fontFamily: "inherit" }}>
            ✕
          </button>
        </div>
        {mesaj && <div style={{ fontSize: 11, color: "#C62828", marginTop: 4 }}>{mesaj}</div>}
      </div>
    );
  }

  return (
    <div>
      <select value={value ?? ""} style={style}
        onChange={e => {
          if (e.target.value === YENI) { setYeniMod(true); setMesaj(""); return; }
          setMesaj("");
          onChange(e.target.value);
        }}>
        <option value="">— Seçin —</option>
        {markalar.map(m => <option key={m.id} value={m.id}>{markaAdiCoz(m.ad)}{m.aktif === false ? " (pasif)" : ""}</option>)}
        <option value={YENI}>➕ Yeni marka ekle…</option>
      </select>
      {mesaj && <div style={{ fontSize: 11, color: "#2E7D32", marginTop: 4 }}>{mesaj}</div>}
    </div>
  );
}
