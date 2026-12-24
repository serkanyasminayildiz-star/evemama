import { resmiDistributorMetni } from "../../lib/resmiDistributor";

// Resmi distribütör kopya ilanlarının rozeti — bkz. lib/resmiDistributor.ts.
// kucuk: ürün kartı (kısa metin); varsayılan: ürün sayfası (markalı tam cümle).
export default function ResmiDistributorRozeti({ marka, kucuk = false }: { marka?: string | null; kucuk?: boolean }) {
  if (kucuk) {
    return (
      <div style={{ marginBottom: 4 }}>
        <span style={{ display: "inline-block", background: "#EAF1FB", color: "#1F4E8C", fontSize: 9, fontWeight: 700, padding: "2px 7px", borderRadius: 50, letterSpacing: "0.2px" }}>
          🏛️ Resmi Distribütör
        </span>
      </div>
    );
  }
  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: 7, background: "#EAF1FB", color: "#1F4E8C", border: "1px solid #C8DAF3", fontSize: 13, fontWeight: 700, padding: "7px 12px", borderRadius: 10, marginBottom: 14, lineHeight: 1.35 }}>
      <span aria-hidden="true">🏛️</span>
      <span>{resmiDistributorMetni(marka)}</span>
    </div>
  );
}
