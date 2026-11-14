"use client";
import OdemeLogolari from "../components/OdemeLogolari";
import Link from "next/link";
import { ILETISIM } from "../../lib/iletisim";
import MesaiBilgisi from "../components/MesaiBilgisi";
import { useState, useEffect } from "react";

export default function Iletisim() {
  const [form, setForm] = useState({ ad: "", soyad: "", email: "", mesaj: "", kvkk: false, acikRiza: false });
  const [gonderildi, setGonderildi] = useState(false);
  // Mobil görünüm (≤768px): iki kolonlu yerleşim alt alta iner (admin'deki desenle aynı).
  const [mobil, setMobil] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 768px)");
    setMobil(mq.matches);
    const dinle = (e: MediaQueryListEvent) => setMobil(e.matches);
    mq.addEventListener("change", dinle);
    return () => mq.removeEventListener("change", dinle);
  }, []);

  const [yukleniyor, setYukleniyor] = useState(false);
  const [hata, setHata] = useState("");

  const handleGonder = async () => {
    if (!form.ad || !form.email || !form.mesaj || !form.kvkk || yukleniyor) return;
    setYukleniyor(true);
    setHata("");
    try {
      const r = await fetch("/api/iletisim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const d = await r.json();
      if (d.ok) setGonderildi(true);
      else setHata(d.error || "Mesaj gönderilemedi, lütfen tekrar deneyin.");
    } catch {
      setHata("Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.");
    } finally {
      setYukleniyor(false);
    }
  };

  return (
    <main style={{ minHeight: "100vh", background: "#FDF6EE", fontFamily: "sans-serif" }}>
      <header style={{ background: "white", padding: mobil ? "14px 20px" : "16px 48px", borderBottom: "1px solid #E8D5B7", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <Link href="/" style={{ fontFamily: "Georgia, serif", fontSize: 22, fontWeight: 700, color: "#5C3D2E", textDecoration: "none" }}>evemama<span style={{ color: "#E8845A", fontStyle: "italic" }}>.net</span></Link>
      </header>

      <div style={{ maxWidth: 1100, margin: "0 auto", padding: mobil ? "28px 16px" : "48px 24px", display: "grid", gridTemplateColumns: mobil ? "1fr" : "1fr 1fr", gap: mobil ? 24 : 40 }}>
        <div>
          <h1 style={{ fontFamily: "Georgia, serif", fontSize: 36, fontWeight: 700, color: "#5C3D2E", marginBottom: 8 }}>Bize Ulaşın</h1>
          <div style={{ width: 60, height: 4, background: "#E8845A", borderRadius: 2, marginBottom: 32 }} />
          <p style={{ fontSize: 15, color: "#5C3D2E", opacity: 0.7, lineHeight: 1.7, marginBottom: 32 }}>
            Sorularınız, talepleriniz ve siparişlerinizle ilgili bizimle iletişime geçebilirsiniz. En kısa sürede size dönüş sağlıyoruz.
          </p>

          {/* Kartlardan ÖNCE — iletişim alanında ilk görülen bilgi çalışma saatleri. */}
          {/* whatsapp={false}: numara hemen alttaki WhatsApp kartında — iki kez yazılmasın. */}
          <MesaiBilgisi tema="acik" whatsapp={false} style={{ marginBottom: 16 }} />

          {[
            // Telefon hattı kaldırıldı (14 Eyl 2026) — iletişim WhatsApp üzerinden.
            { icon: "💬", title: "WhatsApp", value: ILETISIM.WHATSAPP, sub: ILETISIM.NOT, href: ILETISIM.WHATSAPP_LINK as string | undefined },
            { icon: "📧", title: "E-posta", value: ILETISIM.EPOSTA, sub: "Mesai saatlerinde yanıtlanır", href: `mailto:${ILETISIM.EPOSTA}` as string | undefined },
            { icon: "📍", title: "Adres", value: "Atilla Mah. No: 32/B", sub: "Konak / İzmir", href: undefined as string | undefined },
          ].map((item, i) => {
            const icerik = (
              <>
                <span style={{ fontSize: 28 }}>{item.icon}</span>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 700, color: "#5C3D2E", opacity: 0.5, textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 4 }}>{item.title}</div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: "#5C3D2E", marginBottom: 2 }}>{item.value}</div>
                  <div style={{ fontSize: 13, color: "#5C3D2E", opacity: 0.55 }}>{item.sub}</div>
                </div>
              </>
            );
            const kartStil = { background: "white", borderRadius: 20, padding: "20px 24px", marginBottom: 16, display: "flex", gap: 16, alignItems: "flex-start", boxShadow: "0 4px 16px rgba(92,61,46,0.06)", textDecoration: "none", color: "inherit" } as const;
            // WhatsApp ve e-posta kartları tıklanabilir — mobilde tek dokunuşla sohbet/mail açılsın.
            return item.href
              ? <a key={i} href={item.href} target={item.href.startsWith("http") ? "_blank" : undefined} rel="noopener" style={kartStil}>{icerik}</a>
              : <div key={i} style={kartStil}>{icerik}</div>;
          })}

          {/* "En geç 24 saat" notu kaldırıldı (10.10.2026): mesai dışı yazan
              (örn. Cuma 18:00) Pazartesi yanıt alır — söz yanlıştı. Yanıt
              zamanı artık yukarıdaki MesaiBilgisi kartında. */}
        </div>

        <div style={{ background: "white", borderRadius: 24, padding: mobil ? "26px 18px" : "36px 32px", boxShadow: "0 4px 24px rgba(92,61,46,0.07)" }}>
          {gonderildi ? (
            <div style={{ textAlign: "center", padding: "40px 0" }}>
              <div style={{ fontSize: 64, marginBottom: 16 }}>✅</div>
              <div style={{ fontFamily: "Georgia, serif", fontSize: 22, fontWeight: 700, color: "#5C3D2E", marginBottom: 8 }}>Mesajınız İletildi!</div>
              <div style={{ fontSize: 14, color: "#5C3D2E", opacity: 0.6 }}>En kısa sürede size dönüş yapacağız.</div>
            </div>
          ) : (
            <>
              <h2 style={{ fontFamily: "Georgia, serif", fontSize: 22, fontWeight: 700, color: "#5C3D2E", marginBottom: 24 }}>Mesaj Gönder</h2>
              <div style={{ display: "grid", gridTemplateColumns: mobil ? "1fr" : "1fr 1fr", gap: 12, marginBottom: 12 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, color: "#5C3D2E", display: "block", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.5px" }}>Ad *</label>
                  <input value={form.ad} onChange={e => setForm({ ...form, ad: e.target.value })} placeholder="Adınız" style={{ width: "100%", padding: "12px 14px", border: "2px solid #E8D5B7", borderRadius: 12, fontSize: 14, outline: "none", fontFamily: "inherit", color: "#5C3D2E", background: "white", boxSizing: "border-box" as const }} />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, color: "#5C3D2E", display: "block", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.5px" }}>Soyad</label>
                  <input value={form.soyad} onChange={e => setForm({ ...form, soyad: e.target.value })} placeholder="Soyadınız" style={{ width: "100%", padding: "12px 14px", border: "2px solid #E8D5B7", borderRadius: 12, fontSize: 14, outline: "none", fontFamily: "inherit", color: "#5C3D2E", background: "white", boxSizing: "border-box" as const }} />
                </div>
              </div>
              <div style={{ marginBottom: 12 }}>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#5C3D2E", display: "block", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.5px" }}>E-posta *</label>
                <input value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} type="email" placeholder="ornek@mail.com" style={{ width: "100%", padding: "12px 14px", border: "2px solid #E8D5B7", borderRadius: 12, fontSize: 14, outline: "none", fontFamily: "inherit", color: "#5C3D2E", background: "white", boxSizing: "border-box" as const }} />
              </div>
              <div style={{ marginBottom: 16 }}>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#5C3D2E", display: "block", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.5px" }}>Mesajınız *</label>
                <textarea value={form.mesaj} onChange={e => setForm({ ...form, mesaj: e.target.value })} placeholder="Mesajınızı buraya yazın..." rows={5} style={{ width: "100%", padding: "12px 14px", border: "2px solid #E8D5B7", borderRadius: 12, fontSize: 14, outline: "none", fontFamily: "inherit", color: "#5C3D2E", background: "white", boxSizing: "border-box" as const, resize: "vertical" }} />
              </div>
              <div style={{ marginBottom: 10, display: "flex", alignItems: "flex-start", gap: 10 }}>
                <input type="checkbox" checked={form.kvkk} onChange={e => setForm({ ...form, kvkk: e.target.checked })} style={{ marginTop: 3, accentColor: "#E8845A", width: 16, height: 16, flexShrink: 0 }} />
                <span style={{ fontSize: 12, color: "#5C3D2E", lineHeight: 1.6 }}>
                  <Link href="/kvkk" style={{ color: "#E8845A", textDecoration: "none", fontWeight: 700 }}>KVKK Aydınlatma Metni</Link>&apos;ni okudum, anladım ve kabul ediyorum. <span style={{ color: "red" }}>*</span>
                </span>
              </div>
              <div style={{ marginBottom: 20, display: "flex", alignItems: "flex-start", gap: 10 }}>
                <input type="checkbox" checked={form.acikRiza} onChange={e => setForm({ ...form, acikRiza: e.target.checked })} style={{ marginTop: 3, accentColor: "#E8845A", width: 16, height: 16, flexShrink: 0 }} />
                <span style={{ fontSize: 12, color: "#5C3D2E", lineHeight: 1.6 }}>
                  <Link href="/acik-riza" style={{ color: "#E8845A", textDecoration: "none", fontWeight: 700 }}>Açık Rıza Metni</Link>&apos;ni okudum, anladım ve kabul ediyorum.
                </span>
              </div>
              {hata && (
                <div style={{ background: "#FFEBEE", color: "#C62828", padding: "12px 16px", borderRadius: 12, marginBottom: 14, fontSize: 13, textAlign: "center", lineHeight: 1.5 }}>
                  {hata}
                </div>
              )}
              <button onClick={handleGonder} disabled={!form.ad || !form.email || !form.mesaj || !form.kvkk || yukleniyor}
                style={{ width: "100%", background: (!form.ad || !form.email || !form.mesaj || !form.kvkk || yukleniyor) ? "#ccc" : "#E8845A", color: "white", border: "none", borderRadius: 14, padding: "15px", fontSize: 15, fontWeight: 700, cursor: yukleniyor ? "not-allowed" : "pointer", fontFamily: "inherit" }}>
                {yukleniyor ? "Gönderiliyor..." : "Gönder →"}
              </button>
            </>
          )}
        </div>
      </div>

      <footer style={{ background: "#2C1A0E", padding: mobil ? "28px 20px" : "32px 48px", textAlign: "center" }}>
        <MesaiBilgisi tema="koyu" style={{ marginBottom: 16 }} />
        <OdemeLogolari tema="koyu" style={{ margin: "0 auto 16px" }} />
        <div style={{ fontSize: 13, color: "#FDF6EE", opacity: 0.3 }}>© 2025 evemama.net — Tüm hakları saklıdır.</div>
      </footer>
    </main>
  );
}