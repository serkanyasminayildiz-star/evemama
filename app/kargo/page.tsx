import OdemeLogolari from "../components/OdemeLogolari";
import Link from "next/link";
import { ILETISIM } from "../../lib/iletisim";
import { ELDEN_TESLIMAT } from "../../lib/eldenTeslimat";
import { KARGO, KARGO_FIRMALARI } from "../../lib/indirim";
import MesaiBilgisi from "../components/MesaiBilgisi";
export const metadata = {
  title: "Kargo ve Teslimat",
  description: "evemama.net kargo süreleri, ücretsiz kargo limiti, anlaşmalı kargo firmaları ve teslimat detayları.",
  alternates: { canonical: "/kargo" },
};

export default function Kargo() {
  return (
    <main style={{ minHeight: "100vh", background: "#FDF6EE", fontFamily: "sans-serif" }}>
      <header style={{ background: "white", padding: "16px 48px", borderBottom: "1px solid #E8D5B7", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <Link href="/" style={{ fontFamily: "Georgia, serif", fontSize: 22, fontWeight: 700, color: "#5C3D2E", textDecoration: "none" }}>evemama<span style={{ color: "#E8845A", fontStyle: "italic" }}>.net</span></Link>
      </header>
      <div style={{ maxWidth: 900, margin: "0 auto", padding: "48px 24px" }}>
        <h1 style={{ fontFamily: "Georgia, serif", fontSize: 36, fontWeight: 700, color: "#5C3D2E", marginBottom: 8 }}>Kargo & Teslimat</h1>
        <div style={{ width: 60, height: 4, background: "#E8845A", borderRadius: 2, marginBottom: 8 }} />
        <p style={{ fontSize: 13, color: "#5C3D2E", opacity: 0.5, marginBottom: 40 }}>Son güncelleme tarihi: 01/02/2026</p>

        {/* İzmir elden teslimat bloğu — ELDEN_TESLIMAT.ACIK anahtarına bağlı.
            Hizmet kapalıyken duyuru da görünmez (7 Eyl 2026). */}
        {ELDEN_TESLIMAT.ACIK && (
        <div style={{ background: "linear-gradient(135deg,#FFF3E0,#FFE0B2)", border: "2px solid #E8845A", borderRadius: 24, padding: "28px 32px", marginBottom: 24 }}>
          <h2 style={{ fontFamily: "Georgia, serif", fontSize: 22, fontWeight: 700, color: "#5C3D2E", margin: "0 0 12px" }}>🛵 İzmir&apos;e Aynı Gün ELDEN Teslimat</h2>
          <div style={{ fontSize: 15, color: "#5C3D2E", lineHeight: 2 }}>
            📍 <strong>Kapsam:</strong> {ELDEN_TESLIMAT.ILCELER.join(", ")} <span style={{ opacity: 0.6 }}>(yalnız bu {ELDEN_TESLIMAT.ILCELER.length} merkez ilçe)</span><br />
            ⏰ Saat <strong>12:00&apos;a kadar</strong> verilen siparişler <strong>aynı gün {ELDEN_TESLIMAT.TESLIM_ARALIGI} arası</strong> elden teslim edilir; 12:00 sonrası siparişler bir sonraki teslimat gününe sarkar.<br />
            📅 Teslimat günleri: <strong>{ELDEN_TESLIMAT.GUNLER}</strong> (Pazar teslimat yoktur).<br />
            🧺 Minimum sipariş tutarı: <strong>₺{ELDEN_TESLIMAT.MIN_SEPET.toLocaleString("tr-TR")}</strong>.<br />
            💵 Ödeme: <strong>kapıda nakit</strong> — çok yakında kapıda kartla ödeme.<br />
            🚚 Elden teslimatta <strong>kargo ücreti alınmaz</strong>. Ödeme adımında adresinizde İzmir + kapsam ilçesi seçiliyse &quot;Elden Teslim — Aynı Gün&quot; seçeneği görünür.<br />
            📞 Teslimattan önce telefonla haber verilir.
          </div>
        </div>
        )}

        <div style={{ background: "white", borderRadius: 24, padding: "40px 48px", boxShadow: "0 4px 24px rgba(92,61,46,0.07)" }}>
          {[
            // Elden teslimat cümlesi de ANA ANAHTARA bağlı — hizmet kapalıyken
            // sözleşme metninde "sunulur" demek yanlış beyan olur.
            // Kargo firması seçimi (12 Kas 2026) — kural ve rakamlar lib/indirim.ts'ten (ödeme hesabıyla aynı).
            { baslik: "1. Kargo Seçenekleri", icerik: `Kargo firmanızı ödeme adımında siz seçersiniz: ${KARGO_FIRMALARI.surat.ad} ya da ${KARGO_FIRMALARI.yurtici.ad}. Siparişiniz seçtiğiniz firmayla gönderilir.` + (ELDEN_TESLIMAT.ACIK ? " İzmir merkez ilçelerinde ayrıca aynı gün elden teslimat seçeneği sunulur (yukarıdaki kutu)." : "") },
            { baslik: "2. Teslimat Süresi", icerik: "Ürünlerinizin teslimat süresi, sipariş verilen ürünlerin türüne ve seçtiğiniz kargo seçeneğine bağlı olarak değişebilir. Siparişinizin tahmini teslimat tarihini alışveriş sepetinizde görebilirsiniz." },
            { baslik: "3. Sipariş İzleme", icerik: "Siparişiniz kargoya verildiğinde size e-posta ile haber veririz. Üye girişi yaparak Siparişlerim sayfasından siparişinizin durumunu izleyebilirsiniz." },
            { baslik: "4. Teslimat Adresi", icerik: "Lütfen sipariş verirken doğru teslimat adresi ve iletişim bilgilerini sağladığınızdan emin olun. Yanlış teslimat adresi verilmesi durumunda sorumluluk kabul edilmez." },
          ].map((item, i) => (
            <div key={i} style={{ marginBottom: 32 }}>
              <h2 style={{ fontFamily: "Georgia, serif", fontSize: 20, fontWeight: 700, color: "#5C3D2E", marginBottom: 12 }}>{item.baslik}</h2>
              <p style={{ fontSize: 15, color: "#5C3D2E", opacity: 0.75, lineHeight: 1.8 }}>{item.icerik}</p>
            </div>
          ))}

          <div style={{ marginBottom: 32 }}>
            <h2 style={{ fontFamily: "Georgia, serif", fontSize: 20, fontWeight: 700, color: "#5C3D2E", marginBottom: 16 }}>5. Teslimat Ücretleri</h2>
            <div style={{ background: "#FDF6EE", borderRadius: 16, padding: "24px" }}>
              {[
                { icon: "🎁", text: `${KARGO_FIRMALARI.surat.ad} ile ${KARGO.BEDAVA_ESIK}₺ ve üzeri siparişlerde kargo ücretsizdir; altındaki siparişlerde ücret sepet ağırlığına göre hesaplanır.` },
                { icon: "🚚", text: `${KARGO_FIRMALARI.yurtici.ad} ile her başlanan ${KARGO_FIRMALARI.yurtici.BLOK_DESI} desi için ${KARGO_FIRMALARI.yurtici.BLOK_UCRET}₺ kargo ücreti alınır (desi, ürünün kilosu üzerinden hesaplanır).` },
                { icon: "💰", text: "Seçtiğiniz firmanın kargo ücreti ödeme adımında açık şekilde gösterilir." },
                { icon: "📅", text: "Ücretsiz kargo kampanyaları dönemsel olarak değişiklik gösterebilir." },
                { icon: "↩️", text: "İade ve değişim işlemlerinde kargo ücreti, İptal ve İade politikası kapsamında değerlendirilir." },
              ].map((item, i) => (
                <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 12, marginBottom: 12 }}>
                  <span style={{ fontSize: 20 }}>{item.icon}</span>
                  <span style={{ fontSize: 15, color: "#5C3D2E", opacity: 0.75, lineHeight: 1.6 }}>{item.text}</span>
                </div>
              ))}
            </div>
          </div>

          <div style={{ background: "#FFF5F0", borderRadius: 16, padding: "20px 24px" }}>
            <h2 style={{ fontFamily: "Georgia, serif", fontSize: 18, fontWeight: 700, color: "#5C3D2E", marginBottom: 8 }}>6. İletişim</h2>
            <p style={{ fontSize: 15, color: "#5C3D2E", opacity: 0.75, lineHeight: 1.7, margin: 0 }}>
              Kargo ve teslimat süreci hakkında herhangi bir sorunuz varsa müşteri hizmetleri ekibimiz size yardımcı olur.<br />
              💬 <strong>WhatsApp: {ILETISIM.WHATSAPP}</strong> &nbsp;|&nbsp; 📧 <strong>info@evemama.net</strong>
            </p>
          </div>
        </div>
      </div>
      <footer style={{ background: "#2C1A0E", padding: "32px 48px", textAlign: "center" }}>
        <MesaiBilgisi tema="koyu" style={{ marginBottom: 16 }} />
        <OdemeLogolari tema="koyu" style={{ margin: "0 auto 16px" }} />
        <div style={{ fontSize: 13, color: "#FDF6EE", opacity: 0.3 }}>© 2025 evemama.net — Tüm hakları saklıdır.</div>
      </footer>
    </main>
  );
}