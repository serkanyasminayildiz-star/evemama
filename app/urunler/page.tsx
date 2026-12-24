"use client";
import Link from "next/link";
import { useState, useEffect, useMemo } from "react";
import Image from "next/image";
import { supabase } from "../../lib/supabase";
import { useCart } from "../../context/CartContext";
import ResmiDistributorRozeti from "../components/ResmiDistributorRozeti";
import { resmiDistributorMu } from "../../lib/resmiDistributor";

// ---- Tipler (Supabase satır şekilleri; fiyat/stok runtime'da number — canlıda doğrulandı) ----
type Urun = {
  id: number;
  ad: string;
  slug: string;
  fiyat: number;
  indirimli_fiyat: number | null;
  stok: number;
  resim_url: string | null;
  etiket?: string | null;
  markalar: { ad: string } | null;
  kategoriler: { ad: string; slug: string } | null;
};
type Kategori = { id: number; ad: string; slug: string; ust_kategori_id: number | null; sira: number | null };
type Marka = { id: number; ad: string; slug: string };
type FilterSelectOption = string | { value: string; label: string };

// Ürün adındaki kg/gr bilgisinden paket boyutu filtresi (saf yardımcı — render dışına alındı).
function kiloAralik(urunAd: string, secili: string) {
  const kgMatch = urunAd.match(/(\d+[.,]?\d*)\s*[Kk][Gg]/);
  const grMatch = urunAd.match(/(\d+[.,]?\d*)\s*[Gg][Rr]/);
  let gram = 0;
  if (kgMatch) gram = parseFloat(kgMatch[1].replace(',', '.')) * 1000;
  else if (grMatch) gram = parseFloat(grMatch[1].replace(',', '.'));
  if (gram === 0) return true;
  if (secili === "500g altı") return gram < 500;
  if (secili === "500g-1kg") return gram >= 500 && gram < 1000;
  if (secili === "1kg-3kg") return gram >= 1000 && gram < 3000;
  if (secili === "3kg-7kg") return gram >= 3000 && gram < 7000;
  if (secili === "7kg-15kg") return gram >= 7000 && gram < 15000;
  if (secili === "15kg üzeri") return gram >= 15000;
  return true;
}

// Filtre dropdown'u (saf props — render dışı modül bileşeni; her render'da yeniden yaratılmaz).
function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: FilterSelectOption[] }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: "#5C3D2E", opacity: 0.5, textTransform: "uppercase", letterSpacing: "0.8px", marginBottom: 6 }}>{label}</div>
      <select value={value} onChange={e => onChange(e.target.value)}
        style={{ width: "100%", padding: "9px 12px", border: `2px solid ${value ? "#E8845A" : "#E8D5B7"}`, borderRadius: 10, fontSize: 13, outline: "none", fontFamily: "inherit", background: "white", color: "#5C3D2E", cursor: "pointer" }}>
        <option value="">Tümü</option>
        {options.map((o, i) => (
          <option key={i} value={typeof o === "string" ? o : o.value}>{typeof o === "string" ? o : o.label}</option>
        ))}
      </select>
    </div>
  );
}

export default function Urunler() {
  const [urunler, setUrunler] = useState<Urun[]>([]);
  const [kategoriler, setKategoriler] = useState<Kategori[]>([]);
  const [markalar, setMarkalar] = useState<Marka[]>([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [seciliKategori, setSeciliKategori] = useState("");
  const [seciliMarka, setSeciliMarka] = useState("");
  const [seciliYas, setSeciliYas] = useState("");
  const [seciliOzellik, setSeciliOzellik] = useState("");
  const [seciliKilo, setSeciliKilo] = useState("");
  const [minFiyat, setMinFiyat] = useState("");
  const [maxFiyat, setMaxFiyat] = useState("");
  const [sadeceStoktaki, setSadeceStoktaki] = useState(false);
  const [siralama, setSiralama] = useState("varsayilan");
  const [sayfa, setSayfa] = useState(1);
  const [aramaMetni, setAramaMetni] = useState("");
  const [eklendi, setEklendi] = useState<number | null>(null);
  const [filtrePanelAcik, setFiltrePanelAcik] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const { addItem, totalItems } = useCart();
  const sayfaBasina = 24;

  const yasGruplari = ["Yavru", "Yetişkin", "Yaşlı"];
  const ozellikler = ["Tahılsız", "Hipoalerjenik", "Kısır", "Light", "Özel Irk"];
  const kilolar = ["500g altı", "500g-1kg", "1kg-3kg", "3kg-7kg", "7kg-15kg", "15kg üzeri"];

  useEffect(() => {
    Promise.all([
      // YALNIZ KULLANILAN ALANLAR (`Urun` tipi). Ölçüm (24.11, 723 ürün):
      // 872 KB → 329 KB (%62 az), sıra aynı, kullanılan alanlarda fark 0.
      supabase.from("urunler").select("id, ad, slug, fiyat, indirimli_fiyat, stok, resim_url, etiket, markalar(ad), kategoriler(ad, slug)").eq("aktif", true),
      supabase.from("kategoriler").select("id, ad, slug, ust_kategori_id, sira").eq("aktif", true).order("sira"),
      supabase.from("markalar").select("id, ad, slug").eq("aktif", true).order("ad"),
    ])
      .then(([uResp, kResp, mResp]) => {
        if (uResp.error || kResp.error || mResp.error) {
          console.error("[urunler] supabase errors:", { u: uResp.error, k: kResp.error, m: mResp.error });
          setHata("Ürünler yüklenemedi. Sayfayı yenileyin.");
        }
        setUrunler((uResp.data || []) as unknown as Urun[]);
        setKategoriler(kResp.data || []);
        setMarkalar(mResp.data || []);
      })
      .catch(err => {
        console.error("[urunler] beklenmeyen hata:", err);
        setHata("Ürünler yüklenemedi. Sayfayı yenileyin.");
      })
      .finally(() => setYukleniyor(false));
  }, []);

  // Anasayfa arama çubuğundan gelen ?ara= parametresini arama kutusuna taşı (mount'ta 1 kez).
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("ara");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (q) setAramaMetni(q);
  }, []);

  const filtrelenmis = useMemo(() => {
    let sonuc = [...urunler];
    if (aramaMetni.trim()) {
      // Token-bazlı skorlu eşleşme: her arama kelimesi ad + marka + kategori içinde aranır.
      // TÜM kelimeleri içeren ürünler gösterilir; hiçbiri tüm kelimeleri içermiyorsa EN ÇOK
      // kelimeye uyanlar (eksik/yanlış yazıma tolerans, ör. "pupy"). Hiç uymazsa boş liste.
      const tokens = aramaMetni.toLowerCase().trim().split(/\s+/).filter(Boolean);
      const skorla = (u: Urun) => {
        const h = `${u.ad} ${u.markalar?.ad || ""} ${u.kategoriler?.ad || ""}`.toLowerCase();
        return tokens.filter(t => h.includes(t)).length;
      };
      const skorlu = sonuc.map(u => ({ u, s: skorla(u) })).filter(x => x.s > 0);
      const maxS = skorlu.reduce((m, x) => Math.max(m, x.s), 0);
      sonuc = skorlu.filter(x => x.s === maxS).map(x => x.u);
    }
    if (seciliKategori) sonuc = sonuc.filter(u => u.kategoriler?.slug === seciliKategori);
    if (seciliMarka) sonuc = sonuc.filter(u => u.markalar?.ad === seciliMarka);
    if (seciliYas) sonuc = sonuc.filter(u => u.ad.toLowerCase().includes(seciliYas.toLowerCase()) || u.kategoriler?.ad?.toLowerCase().includes(seciliYas.toLowerCase()));
    if (seciliOzellik) sonuc = sonuc.filter(u => u.ad.toLowerCase().includes(seciliOzellik.toLowerCase()) || u.kategoriler?.ad?.toLowerCase().includes(seciliOzellik.toLowerCase()));
    if (seciliKilo) sonuc = sonuc.filter(u => kiloAralik(u.ad, seciliKilo));
    if (minFiyat) sonuc = sonuc.filter(u => (u.indirimli_fiyat || u.fiyat) >= parseFloat(minFiyat));
    if (maxFiyat) sonuc = sonuc.filter(u => (u.indirimli_fiyat || u.fiyat) <= parseFloat(maxFiyat));
    if (sadeceStoktaki) sonuc = sonuc.filter(u => u.stok > 0);
    if (siralama === "ucuz") sonuc.sort((a, b) => (a.indirimli_fiyat || a.fiyat) - (b.indirimli_fiyat || b.fiyat));
    if (siralama === "pahali") sonuc.sort((a, b) => (b.indirimli_fiyat || b.fiyat) - (a.indirimli_fiyat || a.fiyat));
    if (siralama === "az") sonuc.sort((a, b) => a.ad.localeCompare(b.ad));
    if (siralama === "stok") sonuc.sort((a, b) => b.stok - a.stok);
    return sonuc;
  }, [aramaMetni, seciliKategori, seciliMarka, seciliYas, seciliOzellik, seciliKilo, minFiyat, maxFiyat, sadeceStoktaki, siralama, urunler]);

  // Filtre/sıralama değişince ilk sayfaya dön (UI senkronu — türetilmiş veri değil, useMemo'ya taşınamaz).
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setSayfa(1); }, [aramaMetni, seciliKategori, seciliMarka, seciliYas, seciliOzellik, seciliKilo, minFiyat, maxFiyat, sadeceStoktaki, siralama]);

  const handleEkle = (urun: Urun) => {
    addItem({ id: urun.id, name: urun.ad, price: urun.indirimli_fiyat || urun.fiyat, emoji: "🐾", resim_url: urun.resim_url || undefined, slug: urun.slug });
    setEklendi(urun.id);
    setTimeout(() => setEklendi(null), 1500);
  };

  const filtreTemizle = () => {
    setSeciliKategori(""); setSeciliMarka(""); setSeciliYas("");
    setSeciliOzellik(""); setSeciliKilo(""); setMinFiyat("");
    setMaxFiyat(""); setSadeceStoktaki(false); setAramaMetni("");
    setSiralama("varsayilan");
  };

  const aktifFiltreSayisi = [seciliKategori, seciliMarka, seciliYas, seciliOzellik, seciliKilo, minFiyat, maxFiyat].filter(Boolean).length + (sadeceStoktaki ? 1 : 0);
  const sayfadakiUrunler = filtrelenmis.slice((sayfa - 1) * sayfaBasina, sayfa * sayfaBasina);
  const toplamSayfa = Math.ceil(filtrelenmis.length / sayfaBasina);
  const anaKategoriler = kategoriler.filter(k => !k.ust_kategori_id);
  const altKategoriMap: { [key: number]: Kategori[] } = {};
  kategoriler.forEach(k => {
    const pid = k.ust_kategori_id;
    if (!pid) return;                          // üst kategori (ust_kategori_id null/0) → atla
    if (!altKategoriMap[pid]) altKategoriMap[pid] = [];
    altKategoriMap[pid].push(k);
  });

  // Filtre paneli render YARDIMCISI (bileşen değil) — {renderFiltrePaneli()} ile çağrılır.
  // <FiltrePaneli/> olsaydı her render'da yeni bileşen tipi olur, panel remount olur ve
  // arama input'unun focus'u her tuş vuruşunda kaçardı. Fonksiyon çağrısı JSX'i inline eder.
  const renderFiltrePaneli = () => (
    <div style={{ background: "white", borderRadius: 20, padding: "20px", boxShadow: "0 4px 16px rgba(92,61,46,0.06)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <div style={{ fontFamily: "Georgia, serif", fontSize: 16, fontWeight: 700, color: "#5C3D2E" }}>
          🔧 Filtreler {aktifFiltreSayisi > 0 && <span style={{ background: "#E8845A", color: "white", borderRadius: 50, fontSize: 11, padding: "2px 7px", marginLeft: 6 }}>{aktifFiltreSayisi}</span>}
        </div>
        {aktifFiltreSayisi > 0 && (
          <button onClick={filtreTemizle} style={{ background: "none", border: "none", color: "#E8845A", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>Temizle</button>
        )}
      </div>

      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: "#5C3D2E", opacity: 0.5, textTransform: "uppercase", letterSpacing: "0.8px", marginBottom: 6 }}>🔍 Ara</div>
        <input value={aramaMetni} onChange={e => setAramaMetni(e.target.value)}
          placeholder="Ürün ara..." style={{ width: "100%", padding: "9px 12px", border: "2px solid #E8D5B7", borderRadius: 10, fontSize: 13, outline: "none", fontFamily: "inherit", color: "#5C3D2E", background: "white", boxSizing: "border-box" as const }} />
      </div>

      <div style={{ marginBottom: 14, display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }} onClick={() => setSadeceStoktaki(!sadeceStoktaki)}>
        <div style={{ width: 20, height: 20, borderRadius: 6, border: `2px solid ${sadeceStoktaki ? "#E8845A" : "#E8D5B7"}`, background: sadeceStoktaki ? "#E8845A" : "white", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          {sadeceStoktaki && <span style={{ color: "white", fontSize: 12 }}>✓</span>}
        </div>
        <span style={{ fontSize: 13, color: "#5C3D2E", fontWeight: sadeceStoktaki ? 700 : 400 }}>Sadece Stoktakiler</span>
      </div>

      <FilterSelect label="📁 Kategori" value={seciliKategori} onChange={setSeciliKategori}
        options={anaKategoriler.map(k => ({ value: k.slug, label: k.ad }))} />

      <FilterSelect label="🏷️ Marka" value={seciliMarka} onChange={setSeciliMarka}
        options={markalar.map(m => m.ad)} />

      <FilterSelect label="🐾 Yaş Grubu" value={seciliYas} onChange={setSeciliYas}
        options={yasGruplari} />

      <FilterSelect label="⭐ Özellik" value={seciliOzellik} onChange={setSeciliOzellik}
        options={ozellikler} />

      <FilterSelect label="⚖️ Paket Boyutu" value={seciliKilo} onChange={setSeciliKilo}
        options={kilolar} />

      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: "#5C3D2E", opacity: 0.5, textTransform: "uppercase", letterSpacing: "0.8px", marginBottom: 6 }}>💰 Fiyat Aralığı (₺)</div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <input type="number" value={minFiyat} onChange={e => setMinFiyat(e.target.value)}
            placeholder="Min" style={{ padding: "9px 10px", border: "2px solid #E8D5B7", borderRadius: 10, fontSize: 13, outline: "none", fontFamily: "inherit", width: "100%", boxSizing: "border-box" as const }} />
          <input type="number" value={maxFiyat} onChange={e => setMaxFiyat(e.target.value)}
            placeholder="Max" style={{ padding: "9px 10px", border: "2px solid #E8D5B7", borderRadius: 10, fontSize: 13, outline: "none", fontFamily: "inherit", width: "100%", boxSizing: "border-box" as const }} />
        </div>
      </div>
    </div>
  );

  return (
    <main style={{ minHeight: "100vh", background: "#FDF6EE", fontFamily: "sans-serif" }}>

      {hata && (
        <div role="alert" style={{ background: "#FFEBEE", color: "#C62828", padding: "10px 16px", textAlign: "center", fontSize: 13, fontWeight: 600, borderBottom: "1px solid #FFCDD2" }}>
          ⚠️ {hata}
          <button onClick={() => setHata(null)} style={{ background: "none", border: "none", color: "#C62828", fontSize: 16, marginLeft: 10, cursor: "pointer", fontWeight: 700 }}>×</button>
        </div>
      )}

      <style>{`
        .urunler-layout { max-width: 1400px; margin: 0 auto; padding: 0 24px 48px; display: grid; grid-template-columns: 280px 1fr; gap: 24px; }
        .urun-grid-all { display: grid; grid-template-columns: repeat(3,1fr); gap: 16px; }
        .filtre-desktop { display: block; }
        .filtre-mob-btn { display: none !important; }
        .filtre-overlay-mob { display: none; }
        .header-urunler { padding: 16px 48px; }
        .urun-topbar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; flex-wrap: wrap; gap: 12px; }

        @media (max-width: 768px) {
          .urunler-layout { grid-template-columns: 1fr !important; padding: 0 14px 96px; gap: 0; }
          .urun-grid-all { grid-template-columns: repeat(2,1fr) !important; gap: 10px; }
          .filtre-desktop { display: none !important; }
          .filtre-mob-btn { display: flex !important; }
          .header-urunler { padding: 13px 16px !important; }
          .filtre-overlay-mob { display: block; position: fixed; inset: 0; background: rgba(0,0,0,0.5); z-index: 400; }
          .filtre-drawer-mob { position: fixed; bottom: 0; left: 0; right: 0; z-index: 500; background: #FDF6EE; border-radius: 24px 24px 0 0; padding: 20px 16px 40px; max-height: 85vh; overflow-y: auto; }
          .urun-topbar { gap: 8px; }
        }
        @media (max-width: 480px) {
          .urun-grid-all { grid-template-columns: repeat(2,1fr) !important; gap: 8px; }
        }
      `}</style>

      {/* Mobil filtre drawer */}
      {filtrePanelAcik && (
        <>
          <div className="filtre-overlay-mob" onClick={() => setFiltrePanelAcik(false)} />
          <div className="filtre-drawer-mob">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
              <div style={{ fontFamily: "Georgia,serif", fontSize: 18, fontWeight: 700, color: "#5C3D2E" }}>Filtrele & Sırala</div>
              <button onClick={() => setFiltrePanelAcik(false)} style={{ background: "none", border: "none", fontSize: 22, cursor: "pointer", color: "#5C3D2E" }}>✕</button>
            </div>
            {renderFiltrePaneli()}
            <button onClick={() => setFiltrePanelAcik(false)}
              style={{ width: "100%", marginTop: 16, background: "#E8845A", color: "white", border: "none", borderRadius: 50, padding: "14px", fontSize: 15, fontWeight: 700, cursor: "pointer" }}>
              Filtreleri Uygula ({filtrelenmis.length} ürün)
            </button>
          </div>
        </>
      )}

      {/* Header */}
      <header className="header-urunler" style={{ background: "white", borderBottom: "1px solid #E8D5B7", display: "flex", justifyContent: "space-between", alignItems: "center", position: "sticky", top: 0, zIndex: 100 }}>
        <Link href="/" style={{ fontFamily: "Georgia, serif", fontSize: 20, fontWeight: 700, color: "#5C3D2E", textDecoration: "none" }}>
          evemama<span style={{ color: "#E8845A", fontStyle: "italic" }}>.net</span>
        </Link>
        <Link href="/sepet" style={{ background: "#5C3D2E", color: "white", padding: "9px 18px", borderRadius: 50, textDecoration: "none", fontSize: 13, fontWeight: 700, display: "flex", alignItems: "center", gap: 6 }}>
          🛒 {totalItems > 0 && <span style={{ background: "#E8845A", borderRadius: 50, padding: "1px 7px", fontSize: 11 }}>{totalItems}</span>}
        </Link>
      </header>

      {/* Breadcrumb */}
      <div style={{ maxWidth: 1400, margin: "0 auto", padding: "12px 16px", fontSize: 13, color: "#5C3D2E", opacity: 0.6 }}>
        <Link href="/" style={{ color: "#E8845A", textDecoration: "none" }}>Ana Sayfa</Link> / Tüm Ürünler
      </div>

      <div className="urunler-layout">

        {/* Sol: Filtreler — sadece desktop */}
        <div className="filtre-desktop">
          {renderFiltrePaneli()}
        </div>

        {/* Sağ: Ürünler */}
        <div>
          <div className="urun-topbar">
            <div style={{ display: "flex", alignItems: "center", gap: 10, flex: 1 }}>
              {/* Mobil filtre butonu */}
              <button className="filtre-mob-btn" onClick={() => setFiltrePanelAcik(true)}
                style={{ alignItems: "center", gap: 6, background: "white", border: "2px solid #E8D5B7", borderRadius: 50, padding: "9px 16px", fontSize: 13, fontWeight: 600, color: "#5C3D2E", cursor: "pointer", flexShrink: 0 }}>
                🔧 Filtre {aktifFiltreSayisi > 0 && <span style={{ background: "#E8845A", color: "white", borderRadius: 50, fontSize: 11, padding: "1px 6px", marginLeft: 4 }}>{aktifFiltreSayisi}</span>}
              </button>
              <div style={{ fontFamily: "Georgia, serif", fontSize: 18, fontWeight: 700, color: "#5C3D2E" }}>
                Tüm Ürünler
                <span style={{ fontSize: 12, fontWeight: 400, opacity: 0.5, marginLeft: 6 }}>({filtrelenmis.length})</span>
              </div>
            </div>
            <select value={siralama} onChange={e => setSiralama(e.target.value)}
              style={{ padding: "9px 14px", border: "2px solid #E8D5B7", borderRadius: 12, fontSize: 13, outline: "none", fontFamily: "inherit", background: "white", color: "#5C3D2E", cursor: "pointer", flexShrink: 0 }}>
              <option value="varsayilan">Varsayılan</option>
              <option value="ucuz">Önce Ucuz</option>
              <option value="pahali">Önce Pahalı</option>
              <option value="az">A&apos;dan Z&apos;ye</option>
              <option value="stok">Stok Durumu</option>
            </select>
          </div>

          {/* Aktif filtreler */}
          {aktifFiltreSayisi > 0 && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
              {seciliKategori && <span style={{ background: "#FFF5F0", color: "#E8845A", border: "1px solid #E8845A", borderRadius: 50, padding: "4px 12px", fontSize: 12, fontWeight: 600, cursor: "pointer" }} onClick={() => setSeciliKategori("")}>✕ {kategoriler.find(k => k.slug === seciliKategori)?.ad}</span>}
              {seciliMarka && <span style={{ background: "#FFF5F0", color: "#E8845A", border: "1px solid #E8845A", borderRadius: 50, padding: "4px 12px", fontSize: 12, fontWeight: 600, cursor: "pointer" }} onClick={() => setSeciliMarka("")}>✕ {seciliMarka}</span>}
              {seciliYas && <span style={{ background: "#FFF5F0", color: "#E8845A", border: "1px solid #E8845A", borderRadius: 50, padding: "4px 12px", fontSize: 12, fontWeight: 600, cursor: "pointer" }} onClick={() => setSeciliYas("")}>✕ {seciliYas}</span>}
              {seciliOzellik && <span style={{ background: "#FFF5F0", color: "#E8845A", border: "1px solid #E8845A", borderRadius: 50, padding: "4px 12px", fontSize: 12, fontWeight: 600, cursor: "pointer" }} onClick={() => setSeciliOzellik("")}>✕ {seciliOzellik}</span>}
              {seciliKilo && <span style={{ background: "#FFF5F0", color: "#E8845A", border: "1px solid #E8845A", borderRadius: 50, padding: "4px 12px", fontSize: 12, fontWeight: 600, cursor: "pointer" }} onClick={() => setSeciliKilo("")}>✕ {seciliKilo}</span>}
              {(minFiyat || maxFiyat) && <span style={{ background: "#FFF5F0", color: "#E8845A", border: "1px solid #E8845A", borderRadius: 50, padding: "4px 12px", fontSize: 12, fontWeight: 600, cursor: "pointer" }} onClick={() => { setMinFiyat(""); setMaxFiyat(""); }}>✕ ₺{minFiyat}-₺{maxFiyat}</span>}
              {sadeceStoktaki && <span style={{ background: "#FFF5F0", color: "#E8845A", border: "1px solid #E8845A", borderRadius: 50, padding: "4px 12px", fontSize: 12, fontWeight: 600, cursor: "pointer" }} onClick={() => setSadeceStoktaki(false)}>✕ Stokta</span>}
            </div>
          )}

          {yukleniyor ? (
            <div style={{ textAlign: "center", padding: "80px 0" }}>
              <div style={{ fontSize: 48, marginBottom: 16 }}>⏳</div>
              <div style={{ fontFamily: "Georgia, serif", fontSize: 18, color: "#5C3D2E" }}>Yükleniyor...</div>
            </div>
          ) : sayfadakiUrunler.length === 0 ? (
            <div style={{ textAlign: "center", padding: "60px 0", background: "white", borderRadius: 24 }}>
              <div style={{ fontSize: 48, marginBottom: 16 }}>😢</div>
              <div style={{ fontFamily: "Georgia, serif", fontSize: 18, color: "#5C3D2E", marginBottom: 12 }}>Ürün bulunamadı</div>
              <button onClick={filtreTemizle} style={{ background: "#E8845A", color: "white", border: "none", borderRadius: 50, padding: "12px 24px", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>Filtreleri Temizle</button>
            </div>
          ) : (
            <div className="urun-grid-all">
              {sayfadakiUrunler.map((urun, i) => (
                <div key={i} style={{ background: "white", borderRadius: 18, overflow: "hidden", transition: "transform .2s, box-shadow .2s" }}
                  onMouseEnter={e => { e.currentTarget.style.transform = "translateY(-4px)"; e.currentTarget.style.boxShadow = "0 12px 32px rgba(92,61,46,0.1)"; }}
                  onMouseLeave={e => { e.currentTarget.style.transform = "translateY(0)"; e.currentTarget.style.boxShadow = "none"; }}>
                  <Link href={`/urun/${urun.slug}`} style={{ textDecoration: "none", display: "block" }}>
                    <div style={{ height: 140, background: "#FDF6EE", display: "flex", alignItems: "center", justifyContent: "center", position: "relative" }}>
                      {urun.resim_url ? (
                        <Image src={urun.resim_url} alt={urun.ad} fill sizes="(max-width:768px) 50vw, (max-width:1200px) 33vw, 320px" style={{ objectFit: "contain", padding: 10, mixBlendMode: "multiply" }} />
                      ) : (
                        <div style={{ fontSize: 48, opacity: 0.2 }}>🐾</div>
                      )}
                      {urun.stok === 0 && (
                        <div style={{ position: "absolute", inset: 0, background: "rgba(255,255,255,0.75)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                          <span style={{ background: "#5C3D2E", color: "white", fontSize: 10, fontWeight: 700, padding: "5px 10px", borderRadius: 50 }}>Stokta Yok</span>
                        </div>
                      )}
                      {urun.stok > 0 && urun.stok <= 5 && (
                        <span style={{ position: "absolute", top: 8, left: 8, background: "#E8845A", color: "white", fontSize: 9, fontWeight: 700, padding: "3px 7px", borderRadius: 50 }}>Son {urun.stok}!</span>
                      )}
                    </div>
                    <div style={{ padding: "10px 12px 6px" }}>
                      {urun.markalar && <div style={{ fontSize: 9, fontWeight: 700, color: "#8BAF8E", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 3 }}>{urun.markalar.ad}</div>}
                      {resmiDistributorMu(urun) && <ResmiDistributorRozeti kucuk />}
                      <div style={{ fontFamily: "Georgia, serif", fontSize: 13, fontWeight: 700, color: "#5C3D2E", lineHeight: 1.3 }}>{urun.ad.substring(0, 50)}{urun.ad.length > 50 ? "..." : ""}</div>
                    </div>
                  </Link>
                  <div style={{ padding: "0 12px 12px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                      <span style={{ fontFamily: "Georgia, serif", fontSize: 15, fontWeight: 700, color: "#5C3D2E" }}>₺{(urun.indirimli_fiyat || urun.fiyat).toFixed(2)}</span>
                      {urun.indirimli_fiyat && <span style={{ fontSize: 10, color: "#5C3D2E", opacity: 0.4, textDecoration: "line-through", marginLeft: 4 }}>₺{urun.fiyat.toFixed(2)}</span>}
                    </div>
                    <button onClick={() => handleEkle(urun)} disabled={urun.stok === 0}
                      style={{ background: eklendi === urun.id ? "#8BAF8E" : urun.stok === 0 ? "#ccc" : "#E8845A", color: "white", border: "none", borderRadius: 50, padding: "7px 12px", fontSize: 11, fontWeight: 700, cursor: urun.stok === 0 ? "not-allowed" : "pointer" }}>
                      {eklendi === urun.id ? "✅" : "+ Sepet"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Sayfalama */}
          {toplamSayfa > 1 && (
            <div style={{ display: "flex", justifyContent: "center", gap: 6, marginTop: 28, flexWrap: "wrap" }}>
              <button onClick={() => setSayfa(1)} disabled={sayfa === 1}
                style={{ padding: "9px 14px", border: "2px solid #E8D5B7", borderRadius: 12, background: "white", cursor: sayfa === 1 ? "not-allowed" : "pointer", color: "#5C3D2E", fontWeight: 600, opacity: sayfa === 1 ? 0.4 : 1, fontSize: 13 }}>«</button>
              <button onClick={() => setSayfa(s => Math.max(1, s - 1))} disabled={sayfa === 1}
                style={{ padding: "9px 14px", border: "2px solid #E8D5B7", borderRadius: 12, background: "white", cursor: sayfa === 1 ? "not-allowed" : "pointer", color: "#5C3D2E", fontWeight: 600, opacity: sayfa === 1 ? 0.4 : 1, fontSize: 13 }}>←</button>
              {Array.from({ length: Math.min(5, toplamSayfa) }, (_, i) => {
                const p = sayfa <= 3 ? i + 1 : sayfa - 2 + i;
                if (p > toplamSayfa) return null;
                return (
                  <button key={p} onClick={() => setSayfa(p)}
                    style={{ padding: "9px 13px", border: `2px solid ${sayfa === p ? "#E8845A" : "#E8D5B7"}`, borderRadius: 12, background: sayfa === p ? "#E8845A" : "white", cursor: "pointer", color: sayfa === p ? "white" : "#5C3D2E", fontWeight: 700, fontSize: 13 }}>
                    {p}
                  </button>
                );
              })}
              <button onClick={() => setSayfa(s => Math.min(toplamSayfa, s + 1))} disabled={sayfa === toplamSayfa}
                style={{ padding: "9px 14px", border: "2px solid #E8D5B7", borderRadius: 12, background: "white", cursor: sayfa === toplamSayfa ? "not-allowed" : "pointer", color: "#5C3D2E", fontWeight: 600, opacity: sayfa === toplamSayfa ? 0.4 : 1, fontSize: 13 }}>→</button>
              <button onClick={() => setSayfa(toplamSayfa)} disabled={sayfa === toplamSayfa}
                style={{ padding: "9px 14px", border: "2px solid #E8D5B7", borderRadius: 12, background: "white", cursor: sayfa === toplamSayfa ? "not-allowed" : "pointer", color: "#5C3D2E", fontWeight: 600, opacity: sayfa === toplamSayfa ? 0.4 : 1, fontSize: 13 }}>»</button>
            </div>
          )}
        </div>
      </div>

      {/* Mobil bottom nav */}
      <style>{`.mob-nav-urunler { display: none; } @media(max-width:768px){ .mob-nav-urunler { display: grid !important; grid-template-columns: repeat(4,1fr); position: fixed; bottom: 0; left: 0; right: 0; z-index: 300; background: rgba(253,246,238,0.97); backdrop-filter: blur(14px); border-top: 1px solid rgba(92,61,46,.08); padding: 8px 0 20px; } }`}</style>
      <nav className="mob-nav-urunler" style={{ display: "none" }}>
        <Link href="/" style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3, textDecoration: "none", padding: 4 }}>
          <span style={{ fontSize: 22 }}>🏠</span><span style={{ fontSize: 10, fontWeight: 600, color: "#5C3D2E", opacity: 0.4 }}>Anasayfa</span>
        </Link>
        <Link href="/urunler" style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3, textDecoration: "none", padding: 4 }}>
          <span style={{ fontSize: 22 }}>🔍</span><span style={{ fontSize: 10, fontWeight: 600, color: "#E8845A" }}>Ara</span>
        </Link>
        <Link href="/favoriler" style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3, textDecoration: "none", padding: 4 }}>
          <span style={{ fontSize: 22 }}>❤️</span><span style={{ fontSize: 10, fontWeight: 600, color: "#5C3D2E", opacity: 0.4 }}>Favoriler</span>
        </Link>
        <Link href="/sepet" style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3, textDecoration: "none", padding: 4 }}>
          <span style={{ fontSize: 22 }}>🛒</span><span style={{ fontSize: 10, fontWeight: 600, color: "#5C3D2E", opacity: 0.4 }}>Sepet</span>
        </Link>
      </nav>

    </main>
  );
}