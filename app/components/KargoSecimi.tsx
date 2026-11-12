"use client";
import { KARGO, KARGO_FIRMALARI, kargoUcreti, type KargoFirmasi } from "../../lib/indirim";

// KARGO FİRMASI SEÇİMİ (12 Kas 2026) — sepet ve ödeme özetinde AYNI bileşen.
// Seçim CartContext'te tutulur (localStorage) → sepette yapılan seçim ödeme
// adımına taşınır. Ücret lib/indirim.ts kargoUcreti ile hesaplanır; sunucu
// (api/odeme) aynı kuralla yeniden hesaplar — istemciden yalnız SEÇİM gider.
const SIRA: KargoFirmasi[] = ["surat", "yurtici"];

/** 100 → "100", 149.9 → "149.90" (tam sayıda kuruş gösterme). */
function tutar(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

export default function KargoSecimi({ secili, onSec, sepetTutari, toplamKg, yaziBoyu = 14 }: {
  secili: KargoFirmasi;
  onSec: (f: KargoFirmasi) => void;
  sepetTutari: number; // ürünler toplamı (kargo hariç)
  toplamKg: number;    // sepetAgirligiKg(items)
  yaziBoyu?: number;   // sepet 14, ödeme özeti 13
}) {
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ fontSize: yaziBoyu, color: "#5C3D2E", marginBottom: 8 }}>Kargo</div>
      <div role="radiogroup" aria-label="Kargo firması">
        {SIRA.map(f => {
          const ucret = kargoUcreti(f, sepetTutari, toplamKg);
          const sec = secili === f;
          const alt = f === "surat"
            ? (ucret === 0 ? "" : `₺${KARGO.BEDAVA_ESIK.toLocaleString("tr-TR")} ve üzeri ücretsiz`)
            : `Her 10 desi ₺${KARGO_FIRMALARI.yurtici.BLOK_UCRET}`;
          return (
            <div key={f} role="radio" aria-checked={sec} tabIndex={0}
              onClick={() => onSec(f)}
              onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSec(f); } }}
              style={{
                display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", marginBottom: 6,
                borderRadius: 12, cursor: "pointer", transition: "all .2s",
                border: `1.5px solid ${sec ? "#E8845A" : "#E8D5B7"}`, background: sec ? "#FFF5F0" : "white",
              }}>
              <span aria-hidden="true" style={{
                width: 20, height: 20, borderRadius: 5, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center",
                border: `2px solid ${sec ? "#E8845A" : "#C9B79C"}`, background: sec ? "#E8845A" : "white",
                color: "white", fontSize: 13, fontWeight: 900, lineHeight: 1,
              }}>{sec ? "✓" : ""}</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontSize: yaziBoyu, fontWeight: 700, color: "#5C3D2E" }}>{KARGO_FIRMALARI[f].ad}</span>
                {alt && <span style={{ display: "block", fontSize: 11, color: "#5C3D2E", opacity: 0.6 }}>{alt}</span>}
              </span>
              <span style={{ fontSize: yaziBoyu, fontWeight: 700, whiteSpace: "nowrap", color: ucret === 0 ? "#2E7D32" : "#5C3D2E" }}>
                {ucret === 0 ? "Ücretsiz 🎉" : `+₺${tutar(ucret)}`}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
