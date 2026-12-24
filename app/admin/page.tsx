"use client";
import Link from "next/link";
import Image from "next/image";
import { useState, useEffect, useCallback, useRef } from "react";
import { supabase } from "../../lib/supabase";
import { KARGO_FIRMALARI, kargoFirmasiCoz } from "../../lib/indirim";
import { adminYaz } from "./adminYaz";
import CsvImport from "./CsvImport";
import Kargo from "./components/Kargo";
import SiteAyarlari from "./components/SiteAyarlari";
import Kuponlar from "./components/Kuponlar";
import Markalar from "./components/Markalar";
import MarkaSecici, { markaAnahtari, type MarkaOlusturSonuc } from "./components/MarkaSecici";
import Kategoriler from "./components/Kategoriler";
import Blog from "./components/Blog";
import Uyeler from "./components/Uyeler";
import Abonelikler from "./components/Abonelikler";
import TerkEdilen from "./components/TerkEdilen";
import BasarisizOdemeler from "./components/BasarisizOdemeler";
import Kumbara from "./components/Kumbara";

const SAYFA_BOYUTU = 50;

// Supabase satır tipleri (admin geneli). Sayısal alanlar form input'larında
// string, DB'den number geldiği için `number | string`. Form değerlerinde
// parseFloat/parseInt çağrıları String(...) ile sarılır.
type UrunRow = {
  id: number;
  ad: string;
  slug: string;
  fiyat: number | string;
  indirimli_fiyat?: number | string | null;
  stok: number | string;
  resim_url?: string | null;
  resimler?: string[] | null;
  etiket?: string | null;
  aktif: boolean;
  oncelikli?: boolean | null;
  gtin?: string | null;
  kategori_id?: number | string | null;
  marka_id?: number | string | null;
  kisa_aciklama?: string | null;
  aciklama?: string | null;
  kategoriler?: { ad: string; id?: number; slug?: string } | null;
  markalar?: { ad: string; id?: number } | null;
};
type Kategori = {
  id: number;
  ad: string;
  slug: string;
  ust_kategori_id?: number | null;
  sira?: number | null;
  aktif: boolean;
};
type Marka = { id: number; ad: string; slug: string; aktif: boolean };
type SiparisKalem = {
  urunler?: { ad?: string; resim_url?: string | null } | null;
  urun_adi?: string;
  ad?: string;
  name?: string;
  fiyat?: number | string;
  birim_fiyat?: number | string;
  toplam_fiyat?: number | string;
  price?: number | string;
  adet?: number;
  miktar?: number;
  quantity?: number;
  resim_url?: string | null;
};
// ── ÖDEME YÖNTEMİ — TEK KAYNAK ──────────────────────────────────────────────
// Eskiden rozet "kredi_karti ise Kart, elden ise Elden, AKSİ HALDE Havale"
// diyordu. Kapıda ödeme eklenince kapida-nakit ve kapida-kart da "Havale"
// görünmeye başladı (2 Eyl 2026) — üstelik kapıda-kart siparişleri %2 komisyon
// içerdiği için "havale fiyatı artıyor" gibi okundu. Yeni yöntem eklenince
// YALNIZCA bu tablo güncellenir.
const ODEME_ROZET: Record<string, { etiket: string; arka: string; yazi: string }> = {
  kredi_karti:     { etiket: "💳 Kart",          arka: "#E3F2FD", yazi: "#1565C0" },
  havale:          { etiket: "🏦 Havale",        arka: "#E8F5E9", yazi: "#2E7D32" },
  elden:           { etiket: "🛵 Elden/Nakit",   arka: "#FFF3E0", yazi: "#E65100" },
  "kapida-nakit":  { etiket: "💵 Kapıda Nakit",  arka: "#F1F8E9", yazi: "#33691E" },
  "kapida-kart":   { etiket: "🏧 Kapıda Kart",   arka: "#EDE7F6", yazi: "#4527A0" },
};
const BILINMEYEN_ROZET = { etiket: "❔ Bilinmiyor", arka: "#F5F5F5", yazi: "#666" };
function odemeRozet(yontem?: string | null) {
  return ODEME_ROZET[String(yontem || "")] || BILINMEYEN_ROZET;
}
/** Tahsilatı ADMIN onaylayan yöntemler — "ödendi" işaretlenince havale-onayla
 *  çağrılır (stok düşümü + sadakat puanı + onay maili). Kart hariç hepsi. */
const ADMIN_ONAYLI_YONTEMLER = new Set(["havale", "elden", "kapida-nakit", "kapida-kart"]);

type SiparisRow = {
  id: number;
  siparis_no: string;
  created_at: string;
  ad?: string;
  soyad?: string;
  email?: string;
  telefon?: string;
  adres?: string;
  sehir?: string;
  durum?: string;
  odeme_yontemi?: string;
  odeme_durumu?: string;
  toplam?: number | string;
  kargo_takip?: string | null;
  kargo_firmasi?: string | null; // "surat" | "yurtici" (12 Kas 2026 sonrası)
  kargo_ucreti?: number | string | null;
  urunler?: string | null;
  fatura_kesildi?: boolean;
  fatura_uuid?: string | null;
  fatura_no?: string | null;
};
type Kupon = {
  id: number | string;
  kod: string;
  indirim_tipi: string;
  indirim_degeri: number;
  min_sepet?: number | null;
  kullanim_sayisi?: number | null;
  kullanim_limiti?: number | null;
  bitis_tarihi?: string | null;
  aktif?: boolean;
};
type BlogSoru = {
  id: number | string;
  ad: string;
  soru: string;
  cevap?: string | null;
  created_at: string;
  onaylandi: boolean;
};

export default function Admin() {
  const [giris, setGiris] = useState(false);
  const [sifre, setSifre] = useState("");
  const [hataMesaji, setHataMesaji] = useState("");
  const [aktifSayfa, setAktifSayfa] = useState("dashboard");
  const [bildirim, setBildirim] = useState("");
  const [yukleniyor, setYukleniyor] = useState(false);

  // Ürünler
  const [urunler, setUrunler] = useState<UrunRow[]>([]);
  const [toplamUrun, setToplamUrun] = useState(0);
  const [sayfaNo, setSayfaNo] = useState(0);
  const [aramaMetni, setAramaMetni] = useState("");
  const aramaRef = useRef<HTMLInputElement>(null);
  const [filtreler, setFiltreler] = useState({ kategori: "", marka: "", stok: "", durum: "", oncelikli: "" });
  const [duzenleUrun, setDuzenleUrun] = useState<UrunRow | null>(null);
  const [inlineEdit, setInlineEdit] = useState<{ id: number; alan: string; deger: string } | null>(null);
  const [yeniUrun, setYeniUrun] = useState<{ ad: string; fiyat: string; indirimli_fiyat: string; stok: string; resim_url: string; resimler: string[]; gtin: string; kategori_id: string; marka_id: string; kisa_aciklama: string; aciklama: string; etiket: string; }>({ ad: "", fiyat: "", indirimli_fiyat: "", stok: "", resim_url: "", resimler: [], gtin: "", kategori_id: "", marka_id: "", kisa_aciklama: "", aciklama: "", etiket: "" });
  const [resimYukleniyor, setResimYukleniyor] = useState(false);
  const [seciliUrunler, setSeciliUrunler] = useState<number[]>([]);
  const [topluIslem, setTopluIslem] = useState({ tip: "fiyat_yuzde", deger: "", etiket: "" });
  const [yeniUrunAcik, setYeniUrunAcik] = useState(false);
  const [csvImportAcik, setCsvImportAcik] = useState(false);

  // Stok Takibi
  const [stokIstatistik, setStokIstatistik] = useState({ stok_yok: 0, kritik: 0, dusuk: 0, toplam_aktif: 0 });
  const [dusukStokUrunler, setDusukStokUrunler] = useState<UrunRow[]>([]);
  const [stokFiltreTip, setStokFiltreTip] = useState<"tukendi" | "kritik" | "dusuk">("tukendi");
  const [stokInline, setStokInline] = useState<{ id: number; deger: string } | null>(null);

  // Diğer
  const [kategoriler, setKategoriler] = useState<Kategori[]>([]);
  const [markalar, setMarkalar] = useState<Marka[]>([]);
  const [siparisler, setSiparisler] = useState<SiparisRow[]>([]);
  const [faturaIslem, setFaturaIslem] = useState<number | null>(null);
  // Mobil görünüm (≤768px): sidebar çekmeceye döner, grid'ler tek/çift kolona iner.
  const [mobil, setMobil] = useState(false);
  const [menuAcik, setMenuAcik] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 768px)");
    setMobil(mq.matches);
    const dinle = (e: MediaQueryListEvent) => setMobil(e.matches);
    mq.addEventListener("change", dinle);
    return () => mq.removeEventListener("change", dinle);
  }, []);
  const [siparisDurumFiltre, setSiparisDurumFiltre] = useState("");
  // Artık TÜM geçmiş siparişler yükleniyor (eskiden son 200) → listede arama şart.
  const [siparisArama, setSiparisArama] = useState("");
  const [siparisKesildi, setSiparisKesildi] = useState(false);
  const [acikSiparisId, setAcikSiparisId] = useState<number | null>(null);
  const [siparisKalemleri, setSiparisKalemleri] = useState<{ [key: number]: SiparisKalem[] }>({});
  const [kalemYukleniyor, setKalemYukleniyor] = useState<number | null>(null);
  const [kuponlar, setKuponlar] = useState<Kupon[]>([]);
  const [siteAyarlari, setSiteAyarlari] = useState<Record<string, string>>({});
  const [blogSorular, setBlogSorular] = useState<BlogSoru[]>([]);
  const [cevaplar, setCevaplar] = useState<{ [key: number]: string }>({});
  const [istatistikler, setIstatistikler] = useState({ urunler: 0, siparisler: 0, kategoriler: 0, bekleyenSoru: 0, bekleyen_siparis: 0, bugun_siparis: 0 });
  const [yeniKupon, setYeniKupon] = useState({ kod: "", indirim_tipi: "yuzde", indirim_degeri: "", min_sepet: "", kullanim_limiti: "100", bitis_tarihi: "" });

  // Kategori CRUD
  const [yeniKategori, setYeniKategori] = useState({ ad: "", slug: "", ust_kategori_id: "", sira: "0" });
  const [duzenleKategori, setDuzenleKategori] = useState<Kategori | null>(null);

  // Marka CRUD
  const [yeniMarka, setYeniMarka] = useState({ ad: "", slug: "" });
  const [duzenleMarka, setDuzenleMarka] = useState<Marka | null>(null);

  const goster = (mesaj: string) => { setBildirim(mesaj); setTimeout(() => setBildirim(""), 3000); };

  const s: React.CSSProperties = {
    width: "100%", padding: "10px 14px", border: "2px solid #E8D5B7",
    borderRadius: 10, fontSize: 14, outline: "none", fontFamily: "inherit",
    boxSizing: "border-box", background: "white", color: "#2C1A0E", display: "block"
  };
  const btn = (bg = "#E8845A", extra?: React.CSSProperties): React.CSSProperties => ({
    background: bg, color: "white", border: "none", borderRadius: 10,
    padding: "10px 18px", fontSize: 13, fontWeight: 700, cursor: "pointer",
    fontFamily: "inherit", whiteSpace: "nowrap" as const, ...extra
  });
  const fltSelect: React.CSSProperties = {
    padding: "9px 12px", border: "2px solid #E8D5B7", borderRadius: 10,
    fontSize: 13, outline: "none", fontFamily: "inherit", background: "white",
    color: "#2C1A0E", cursor: "pointer"
  };

  // ── VERİ YÜKLEME ────────────────────────────────────────────────────────────
  const urunleriYukle = useCallback(async (sayfa = 0, arama = "", filtre = { kategori: "", marka: "", stok: "", durum: "", oncelikli: "" }) => {
    setYukleniyor(true);
    const from = sayfa * SAYFA_BOYUTU;
    const to = from + SAYFA_BOYUTU - 1;
    let q = supabase.from("urunler").select("*, kategoriler(ad,id,slug), markalar(ad,id)", { count: "exact" });
    if (arama) q = q.ilike("ad", `%${arama}%`);
    if (filtre.kategori) q = q.eq("kategori_id", filtre.kategori);
    if (filtre.marka) q = q.eq("marka_id", filtre.marka);
    if (filtre.stok === "stokta") q = q.gt("stok", 0);
    if (filtre.stok === "tukendi") q = q.eq("stok", 0);
    if (filtre.stok === "kritik") q = q.gt("stok", 0).lte("stok", 5);
    if (filtre.durum === "aktif") q = q.eq("aktif", true);
    if (filtre.durum === "pasif") q = q.eq("aktif", false);
    if (filtre.oncelikli === "evet") q = q.eq("oncelikli", true);
    // "Öne çıkmayanlar": hiç toggle edilmemiş (null) ürünler de dahil.
    if (filtre.oncelikli === "hayir") q = q.or("oncelikli.is.null,oncelikli.eq.false");
    q = q.order("id", { ascending: false }).range(from, to);
    const { data, count } = await q;
    setUrunler(data || []);
    setToplamUrun(count || 0);
    setYukleniyor(false);
  }, []);

  const stokTakibiYukle = async (tip: "tukendi" | "kritik" | "dusuk" = "tukendi") => {
    setYukleniyor(true);
    const [{ count: c0 }, { count: c1 }, { count: c2 }, { count: c3 }] = await Promise.all([
      supabase.from("urunler").select("*", { count: "exact", head: true }).eq("stok", 0).eq("aktif", true),
      supabase.from("urunler").select("*", { count: "exact", head: true }).gt("stok", 0).lte("stok", 5).eq("aktif", true),
      supabase.from("urunler").select("*", { count: "exact", head: true }).gt("stok", 5).lte("stok", 10).eq("aktif", true),
      supabase.from("urunler").select("*", { count: "exact", head: true }).eq("aktif", true),
    ]);
    setStokIstatistik({ stok_yok: c0 || 0, kritik: c1 || 0, dusuk: c2 || 0, toplam_aktif: c3 || 0 });

    let q = supabase.from("urunler").select("*, kategoriler(ad,slug), markalar(ad)").eq("aktif", true);
    if (tip === "tukendi") q = q.eq("stok", 0);
    else if (tip === "kritik") q = q.gt("stok", 0).lte("stok", 5);
    else if (tip === "dusuk") q = q.gt("stok", 5).lte("stok", 10);
    q = q.order("stok", { ascending: true }).limit(100);
    const { data } = await q;
    setDusukStokUrunler(data || []);
    setYukleniyor(false);
  };

  // RLS Faz 2: siparişler artık server API'den (service_role) gelir — anon key
  // siparisler tablosunu göremez (müşteri PII'sı tarayıcı anahtarıyla erişilemez).
  const siparisleriYukle = async (durumFiltre = "") => {
    try {
      const r = await fetch(`/api/admin/siparisler${durumFiltre ? `?durum=${encodeURIComponent(durumFiltre)}` : ""}`);
      const d = await r.json();
      setSiparisler(d.siparisler || []);
      setSiparisKesildi(!!d.kesildi);
    } catch {
      setSiparisler([]);
      goster("❌ Siparişler yüklenemedi");
    }
  };

  // Sipariş araması — istemci tarafında, çünkü tüm geçmiş zaten yüklü.
  // toLocaleLowerCase("tr-TR") ŞART: "İSTANBUL" → "istanbul" (düz toLowerCase
  // "i̇stanbul" üretir ve eşleşme kaçar). Aynı tuzak kupon kodlarında yaşandı.
  const trKucult = (s: unknown) => String(s ?? "").toLocaleLowerCase("tr-TR");
  const siparisAramaTemiz = trKucult(siparisArama).trim();
  const gosterilenSiparisler = !siparisAramaTemiz
    ? siparisler
    : siparisler.filter(sp =>
        [sp.siparis_no, `${sp.ad || ""} ${sp.soyad || ""}`, sp.email, sp.telefon, sp.sehir]
          .some(alan => trKucult(alan).includes(siparisAramaTemiz)),
      );

  // Sipariş alan güncellemeleri (durum/ödeme/kargo takip) — server API üzerinden.
  // Sunucu durum "Kargoda"/"Tamamlandı" olunca müşteriye otomatik e-posta
  // atar; `mail` sonucu bildirimde görünür.
  type GuncellemeSonucu = { ok: boolean; mail?: "gonderildi" | "gonderilmedi" | "atlandi" };
  const siparisGuncelle = async (id: number, degisiklik: Record<string, string>): Promise<GuncellemeSonucu> => {
    try {
      const r = await fetch("/api/admin/siparisler", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, degisiklik }),
      });
      const d = (await r.json().catch(() => ({}))) as { mail?: GuncellemeSonucu["mail"] };
      return { ok: r.ok, mail: d.mail };
    } catch {
      return { ok: false };
    }
  };
  const mailNotu = (mail?: GuncellemeSonucu["mail"]) =>
    mail === "gonderildi" ? " · müşteriye e-posta gönderildi" : mail === "gonderilmedi" ? " · ⚠️ müşteri e-postası GÖNDERİLEMEDİ" : "";
  // Müşteriye e-postayı elle (yeniden) gönder:
  //  "kargo_maili" — bu özellikten önce kargoya verilip bildirim almamış siparişler
  //  "onay_maili"  — müşteri "onay maili gelmedi" dediğinde
  const mailiElleGonder = async (id: number, eylem: "kargo_maili" | "onay_maili") => {
    const ne = eylem === "kargo_maili" ? "\"Siparişiniz kargoya verildi\"" : "sipariş onay";
    if (!window.confirm(`Müşteriye ${ne} e-postası gönderilsin mi?`)) return;
    try {
      const r = await fetch("/api/admin/siparisler", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, eylem }),
      });
      const d = (await r.json().catch(() => ({}))) as { mail?: string; error?: string };
      goster(!r.ok ? "❌ " + (d.error || "Gönderilemedi") : d.mail === "gonderildi" ? "✅ E-posta gönderildi" : "⚠️ E-posta gönderilemedi");
    } catch {
      goster("❌ Sunucuya ulaşılamadı");
    }
  };

  // ── SİPARİŞ KALEMLERİ ──────────────────────────────────────────────────
  const siparisKalemleriniYukle = async (siparisId: number) => {
    setKalemYukleniyor(siparisId);

    // urunler alani siparisler tablosunda JSON string olarak tutuluyor
    const siparis = siparisler.find(s => s.id === siparisId);
    let kalemler: SiparisKalem[] = [];

    if (siparis?.urunler) {
      try {
        kalemler = typeof siparis.urunler === "string"
          ? JSON.parse(siparis.urunler)
          : siparis.urunler;
        if (!Array.isArray(kalemler)) kalemler = [];
      } catch (e) {
        console.error("JSON parse hatasi:", e);
        goster("❌ Sipariş ürünleri okunamadı");
        kalemler = [];
      }
    }

    setSiparisKalemleri(prev => ({ ...prev, [siparisId]: kalemler }));
    setKalemYukleniyor(null);
  };

  const kategorileriYukle = async () => {
    const { data } = await supabase.from("kategoriler").select("*").order("sira");
    setKategoriler(data || []);
  };
  const markalariYukle = async () => {
    const { data } = await supabase.from("markalar").select("*").order("ad");
    setMarkalar(data || []);
  };
  // Kupon/blog listeleri server API'den (RLS: kupon kodları anon'a sızmaz).
  const kuponlariYukle = async () => {
    const { data } = await adminYaz("kuponlar", "select");
    setKuponlar((data as unknown as Kupon[]) || []);
  };
  const blogSorulariYukle = async () => {
    const { data } = await adminYaz("blog_sorular", "select");
    setBlogSorular((data as unknown as BlogSoru[]) || []);
  };
  const siteAyarlariYukle = async () => {
    const { data } = await supabase.from("site_ayarlari").select("*");
    const obj: Record<string, string> = {};
    data?.forEach((row: { anahtar: string; deger: string }) => { obj[row.anahtar] = row.deger; });
    setSiteAyarlari(obj);
  };

  const istatistikleriYukle = async () => {
    // Sipariş sayıları server API'den (siparisler RLS'li — anon sayamaz);
    // katalog sayıları şimdilik client (Faz 3'te taşınacak).
    const [{ count: uc }, { count: kc }, { count: bc }, sayilar] = await Promise.all([
      supabase.from("urunler").select("*", { count: "exact", head: true }),
      supabase.from("kategoriler").select("*", { count: "exact", head: true }),
      adminYaz("blog_sorular", "select", { filtre: { onaylandi: false } }).then(r => ({ count: r.data?.length || 0 })),
      fetch("/api/admin/siparisler?sayilar=1")
        .then(r => r.json()).catch(() => ({ toplam: 0, bekleyen: 0, bugun: 0 })),
    ]);
    setIstatistikler({ urunler: uc || 0, siparisler: sayilar.toplam || 0, kategoriler: kc || 0, bekleyenSoru: bc || 0, bekleyen_siparis: sayilar.bekleyen || 0, bugun_siparis: sayilar.bugun || 0 });
  };

  // Giriş SUNUCUDA doğrulanır (14 Eki 2026, lib/adminOturum.ts): şifre artık bu
  // dosyada değil — eskiden burada sabit duruyordu ve herkese giden JS'teydi.
  // Başarılı girişte sunucu httpOnly oturum çerezi verir; admin API çağrıları
  // o çerezle yetkilenir (Authorization başlığı gerekmez).
  const handleGiris = async () => {
    try {
      const r = await fetch("/api/admin/giris", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sifre }),
      });
      const d = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!r.ok || !d.ok) { setHataMesaji(d.error || "Hatalı şifre!"); return; }
      setHataMesaji("");
      setSifre(""); // şifre bellekte tutulmasın
      setGiris(true);
      kategorileriYukle(); markalariYukle(); siteAyarlariYukle(); istatistikleriYukle();
    } catch {
      setHataMesaji("Sunucuya ulaşılamadı, tekrar deneyin.");
    }
  };

  // Sayfa-init effect'i: giriş veya aktif sekme değişince ilgili sekmenin
  // verisini yükler + "urunler" sekmesine girişte filtreleri sıfırlar. setState'ler
  // ve loader çağrıları KASITLIDIR (sekme/login değişimine tepki). Loader'ların çoğu
  // useCallback değil; deps'e eklemek her render'da yeniden çalıştırırdı. Bu yüzden
  // iki kural bilinçli kapatıldı (sadece aktifSayfa/giris tetiklemeli).
  /* eslint-disable react-hooks/exhaustive-deps */
  useEffect(() => {
    if (!giris) return;
    if (aktifSayfa === "urunler") { setSayfaNo(0); setAramaMetni(""); setSeciliUrunler([]); setFiltreler({ kategori: "", marka: "", stok: "", durum: "", oncelikli: "" }); urunleriYukle(0, "", { kategori: "", marka: "", stok: "", durum: "", oncelikli: "" }); }
    if (aktifSayfa === "stok") { setStokFiltreTip("tukendi"); stokTakibiYukle("tukendi"); }
    if (aktifSayfa === "siparisler") { siparisleriYukle(); setSiparisKalemleri({}); setAcikSiparisId(null); }
    if (aktifSayfa === "kategoriler") kategorileriYukle();
    if (aktifSayfa === "markalar") markalariYukle();
    if (aktifSayfa === "kuponlar") kuponlariYukle();
    if (aktifSayfa === "uyeler") kuponlariYukle();
    if (aktifSayfa === "terk-edilen") kuponlariYukle();
    if (aktifSayfa === "blog") blogSorulariYukle();
  }, [aktifSayfa, giris]);
  /* eslint-enable react-hooks/exhaustive-deps */

  useEffect(() => {
    const timer = setTimeout(() => { setSayfaNo(0); urunleriYukle(0, aramaMetni, filtreler); }, 350);
    return () => clearTimeout(timer);
  }, [aramaMetni, filtreler, urunleriYukle]);

  const filtreUygula = (yeniFiltre: typeof filtreler) => { setFiltreler(yeniFiltre); setSayfaNo(0); };
  const filtreleriTemizle = () => { setAramaMetni(""); setFiltreler({ kategori: "", marka: "", stok: "", durum: "", oncelikli: "" }); setSayfaNo(0); if (aramaRef.current) aramaRef.current.value = ""; };

  // ── ÜRÜN İŞLEMLERİ ─────────────────────────────────────────────────────────
  const slugUret = (ad: string) => ad.toLowerCase()
    .replace(/ç/g,"c").replace(/ğ/g,"g").replace(/ı/g,"i").replace(/ö/g,"o").replace(/ş/g,"s").replace(/ü/g,"u")
    .replace(/[^a-z0-9\s-]/g,"").trim().replace(/\s+/g,"-");

  // Uzun aciklamadan ilk N karakteri al, kelime sinirinda kes (kisa aciklama
  // icin temiz fallback). HTML tag'lerini de soyup metni temizler.
  const kisaOzet = (uzun: string, maxLen = 160): string => {
    const dum = (uzun || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    if (dum.length <= maxLen) return dum;
    const kesik = dum.slice(0, maxLen);
    const sonBosluk = kesik.lastIndexOf(" ");
    return (sonBosluk > 100 ? kesik.slice(0, sonBosluk) : kesik) + "…";
  };

  // Supabase Storage'a tek bir dosya yukler, public URL doner.
  const resimYukle = async (file: File): Promise<string | null> => {
    const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
    const dosyaAdi = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await supabase.storage.from("images").upload(dosyaAdi, file, {
      cacheControl: "3600",
      upsert: false,
      contentType: file.type,
    });
    if (error) {
      console.error("[resim yukle]", error);
      goster("❌ Resim yüklenemedi: " + error.message);
      return null;
    }
    const { data } = supabase.storage.from("images").getPublicUrl(dosyaAdi);
    return data.publicUrl;
  };

  // Birden fazla dosyayi sirayla yukler, basariliyi URL listesine ekler.
  // mevcut: var olan URL'ler (yeni eklenenler bunlara eklenecek)
  // limit:  toplam max URL sayisi (varsayilan 6)
  const cokluResimYukle = async (files: FileList, mevcut: string[], limit = 6): Promise<string[]> => {
    const arr = Array.from(files).slice(0, Math.max(0, limit - mevcut.length));
    if (arr.length === 0) return mevcut;
    setResimYukleniyor(true);
    const sonuc = [...mevcut];
    for (const f of arr) {
      const url = await resimYukle(f);
      if (url) sonuc.push(url);
    }
    setResimYukleniyor(false);
    return sonuc;
  };

  const urunEkle = async () => {
    if (!yeniUrun.ad || !yeniUrun.fiyat) { goster("⚠️ Ürün adı ve fiyat zorunludur!"); return; }
    const slug = slugUret(yeniUrun.ad) + "-" + Date.now();
    const tumResimler = yeniUrun.resim_url ? [yeniUrun.resim_url, ...yeniUrun.resimler] : [...yeniUrun.resimler];
    const anaResim = tumResimler[0] || null;
    const ekResimler = tumResimler.slice(1);
    // Kisa aciklama bos ise uzun aciklamadan otomatik uret.
    const kisaAck = yeniUrun.kisa_aciklama?.trim() || (yeniUrun.aciklama ? kisaOzet(yeniUrun.aciklama) : null);
    const { error } = await adminYaz("urunler", "insert", { veri: {
      ad: yeniUrun.ad, slug,
      fiyat: parseFloat(yeniUrun.fiyat),
      indirimli_fiyat: yeniUrun.indirimli_fiyat ? parseFloat(yeniUrun.indirimli_fiyat) : null,
      stok: parseInt(yeniUrun.stok) || 0,
      resim_url: anaResim,
      resimler: ekResimler,
      gtin: yeniUrun.gtin?.trim() || null,
      kisa_aciklama: kisaAck,
      aciklama: yeniUrun.aciklama || null,
      etiket: yeniUrun.etiket || null,
      kategori_id: yeniUrun.kategori_id || null,
      marka_id: yeniUrun.marka_id || null,
      aktif: true,
    } });
    if (error) { goster("❌ " + error.message); return; }
    setYeniUrun({ ad: "", fiyat: "", indirimli_fiyat: "", stok: "", resim_url: "", resimler: [], gtin: "", kategori_id: "", marka_id: "", kisa_aciklama: "", aciklama: "", etiket: "" });
    setYeniUrunAcik(false);
    urunleriYukle(sayfaNo, aramaMetni, filtreler);
    istatistikleriYukle();
    goster("✅ Ürün eklendi");
  };

  const urunGuncelle = async () => {
    if (!duzenleUrun) return;
    const tumResimler = duzenleUrun.resim_url ? [duzenleUrun.resim_url, ...(duzenleUrun.resimler || [])] : [...(duzenleUrun.resimler || [])];
    const anaResim = tumResimler[0] || null;
    const ekResimler = tumResimler.slice(1);
    const kisaAck = duzenleUrun.kisa_aciklama?.trim() || (duzenleUrun.aciklama ? kisaOzet(duzenleUrun.aciklama) : null);
    const { error } = await adminYaz("urunler", "update", { filtre: { id: duzenleUrun.id }, veri: {
      ad: duzenleUrun.ad, fiyat: parseFloat(String(duzenleUrun.fiyat)),
      indirimli_fiyat: duzenleUrun.indirimli_fiyat ? parseFloat(String(duzenleUrun.indirimli_fiyat)) : null,
      stok: parseInt(String(duzenleUrun.stok)),
      resim_url: anaResim, resimler: ekResimler,
      gtin: duzenleUrun.gtin?.trim() || null,
      kisa_aciklama: kisaAck,
      aciklama: duzenleUrun.aciklama || null, etiket: duzenleUrun.etiket || null,
      kategori_id: duzenleUrun.kategori_id || null, marka_id: duzenleUrun.marka_id || null,
      aktif: duzenleUrun.aktif,
    } });
    if (error) { goster("❌ " + error.message); return; }
    setDuzenleUrun(null);
    urunleriYukle(sayfaNo, aramaMetni, filtreler);
    goster("✅ Ürün güncellendi");
  };

  const inlineKaydet = async () => {
    if (!inlineEdit) return;
    const edit = inlineEdit;
    const g: Partial<{ fiyat: number; indirimli_fiyat: number | null; stok: number }> = {};
    if (edit.alan === "fiyat") g.fiyat = parseFloat(edit.deger);
    if (edit.alan === "indirimli_fiyat") g.indirimli_fiyat = edit.deger ? parseFloat(edit.deger) : null;
    if (edit.alan === "stok") g.stok = parseInt(edit.deger);
    await adminYaz("urunler", "update", { veri: g, filtre: { id: edit.id } });
    setInlineEdit(null);
    urunleriYukle(sayfaNo, aramaMetni, filtreler);
    goster("✅ Güncellendi");
  };

  const urunSil = async (id: number) => {
    if (!confirm("Bu ürünü silmek istediğinizden emin misiniz?")) return;
    await adminYaz("urunler", "delete", { filtre: { id: id } });
    urunleriYukle(sayfaNo, aramaMetni, filtreler);
    istatistikleriYukle();
    goster("✅ Ürün silindi");
  };

  const aktifToggle = async (id: number, aktif: boolean) => {
    await adminYaz("urunler", "update", { veri: { aktif: !aktif }, filtre: { id: id } });
    urunleriYukle(sayfaNo, aramaMetni, filtreler);
    goster(`✅ ${!aktif ? "Aktif" : "Pasif"} edildi`);
  };

  // Oncelikli toggle — XML feed'inde custom_label_0="oncelikli" olarak
  // disari verilir. Google Ads Shopping kampanyasinda bu etikete gore
  // ayri reklam grubu + yuksek TBM tanimlanabilir.
  const oncelikliToggle = async (id: number, oncelikli: boolean) => {
    await adminYaz("urunler", "update", { veri: { oncelikli: !oncelikli }, filtre: { id: id } });
    urunleriYukle(sayfaNo, aramaMetni, filtreler);
    goster(`${!oncelikli ? "⭐ Öncelikli yapıldı" : "Öncelikli kaldırıldı"}`);
  };

  const topluIslemUygula = async () => {
    if (seciliUrunler.length === 0) { goster("⚠️ Önce ürün seçin!"); return; }
    setYukleniyor(true);
    if (topluIslem.tip === "fiyat_yuzde" && topluIslem.deger) {
      const yuzde = parseFloat(topluIslem.deger) / 100;
      for (const id of seciliUrunler) { const u = urunler.find(u => u.id === id); if (u) await adminYaz("urunler", "update", { veri: { fiyat: Math.round(Number(u.fiyat) * (1 + yuzde) * 100) / 100 }, filtre: { id: id } }); }
    } else if (topluIslem.tip === "indirim_yuzde" && topluIslem.deger) {
      const yuzde = parseFloat(topluIslem.deger) / 100;
      for (const id of seciliUrunler) { const u = urunler.find(u => u.id === id); if (u) await adminYaz("urunler", "update", { veri: { indirimli_fiyat: Math.round(Number(u.fiyat) * (1 - yuzde) * 100) / 100 }, filtre: { id: id } }); }
    } else if (topluIslem.tip === "fiyat_tl" && topluIslem.deger) {
      const miktar = parseFloat(topluIslem.deger);
      for (const id of seciliUrunler) { const u = urunler.find(u => u.id === id); if (u) await adminYaz("urunler", "update", { veri: { fiyat: Math.max(0, Math.round((Number(u.fiyat) + miktar) * 100) / 100) }, filtre: { id: id } }); }
    } else if (topluIslem.tip === "stok_sifirla") {
      for (const id of seciliUrunler) await adminYaz("urunler", "update", { veri: { stok: parseInt(topluIslem.deger) || 0 }, filtre: { id: id } });
    } else if (topluIslem.tip === "indirim_kaldir") {
      for (const id of seciliUrunler) await adminYaz("urunler", "update", { veri: { indirimli_fiyat: null }, filtre: { id: id } });
    } else if (topluIslem.tip === "aktif_et") {
      for (const id of seciliUrunler) await adminYaz("urunler", "update", { veri: { aktif: true }, filtre: { id: id } });
    } else if (topluIslem.tip === "pasif_et") {
      for (const id of seciliUrunler) await adminYaz("urunler", "update", { veri: { aktif: false }, filtre: { id: id } });
    } else if (topluIslem.tip === "etiket" && topluIslem.etiket) {
      for (const id of seciliUrunler) await adminYaz("urunler", "update", { veri: { etiket: topluIslem.etiket }, filtre: { id: id } });
    } else if (topluIslem.tip === "etiket_kaldir") {
      for (const id of seciliUrunler) await adminYaz("urunler", "update", { veri: { etiket: null }, filtre: { id: id } });
    } else if (topluIslem.tip === "sil") {
      if (!confirm(`${seciliUrunler.length} ürünü SİLMEK istediğinizden emin misiniz? Bu işlem geri alınamaz!`)) { setYukleniyor(false); return; }
      for (const id of seciliUrunler) await adminYaz("urunler", "delete", { filtre: { id: id } });
    }
    setSeciliUrunler([]);
    urunleriYukle(sayfaNo, aramaMetni, filtreler);
    istatistikleriYukle();
    setYukleniyor(false);
    goster(`✅ ${seciliUrunler.length} ürüne işlem uygulandı`);
  };

  // ── KATEGORİ İŞLEMLERİ ─────────────────────────────────────────────────────
  const kategoriEkle = async () => {
    if (!yeniKategori.ad) { goster("⚠️ Kategori adı zorunludur!"); return; }
    const slug = yeniKategori.slug || slugUret(yeniKategori.ad);
    const { error } = await adminYaz("kategoriler", "insert", { veri: {
      ad: yeniKategori.ad, slug,
      ust_kategori_id: yeniKategori.ust_kategori_id || null,
      sira: parseInt(yeniKategori.sira) || 0,
      aktif: true,
    } });
    if (error) { goster("❌ " + error.message); return; }
    setYeniKategori({ ad: "", slug: "", ust_kategori_id: "", sira: "0" });
    kategorileriYukle();
    istatistikleriYukle();
    goster("✅ Kategori eklendi");
  };

  const kategoriGuncelle = async () => {
    if (!duzenleKategori) return;
    const { error } = await adminYaz("kategoriler", "update", { filtre: { id: duzenleKategori.id }, veri: {
      ad: duzenleKategori.ad, slug: duzenleKategori.slug,
      ust_kategori_id: duzenleKategori.ust_kategori_id || null,
      sira: parseInt(String(duzenleKategori.sira)) || 0,
    } });
    if (error) { goster("❌ " + error.message); return; }
    setDuzenleKategori(null);
    kategorileriYukle();
    goster("✅ Kategori güncellendi");
  };

  const kategoriSil = async (id: number) => {
    if (!confirm("Bu kategoriyi silmek istediğinizden emin misiniz?")) return;
    const { error } = await adminYaz("kategoriler", "delete", { filtre: { id: id } });
    if (error) { goster("❌ Bu kategoriye bağlı ürünler var, önce ürünleri güncelle!"); return; }
    kategorileriYukle(); istatistikleriYukle();
    goster("✅ Kategori silindi");
  };

  const kategoriAktifToggle = async (id: number, aktif: boolean) => {
    await adminYaz("kategoriler", "update", { veri: { aktif: !aktif }, filtre: { id: id } });
    kategorileriYukle();
    goster(`✅ ${!aktif ? "Aktif" : "Pasif"} edildi`);
  };

  // ── MARKA İŞLEMLERİ ────────────────────────────────────────────────────────
  const markaEkle = async () => {
    if (!yeniMarka.ad) { goster("⚠️ Marka adı zorunludur!"); return; }
    const slug = yeniMarka.slug || slugUret(yeniMarka.ad);
    const { error } = await adminYaz("markalar", "insert", { veri: { ad: yeniMarka.ad, slug, aktif: true } });
    if (error) { goster("❌ " + error.message); return; }
    setYeniMarka({ ad: "", slug: "" });
    markalariYukle();
    goster("✅ Marka eklendi");
  };

  // Ürün formundaki satır içi "➕ Yeni marka ekle…" (MarkaSecici). Aynı marka varsa
  // (harf/boşluk/"&amp;" farkı dahil) yenisi AÇILMAZ, mevcut olan döner.
  const markaOlustur = async (adHam: string): Promise<MarkaOlusturSonuc> => {
    const ad = adHam.replace(/\s+/g, " ").trim();
    const anahtar = markaAnahtari(ad);
    if (!anahtar) return { hata: "Geçerli bir marka adı yazın." };
    // Aynı adlı aktif kayıt öncelikli (birleştirilip pasife alınmış eski kayıt seçilmesin).
    const ayni = markalar.filter(m => markaAnahtari(m.ad) === anahtar);
    const mevcut = ayni.find(m => m.aktif !== false) || ayni[0];
    if (mevcut) return { marka: mevcut, mevcut: true };
    const taban = slugUret(ad) || "marka";
    let slug = taban;
    for (let n = 2; markalar.some(m => m.slug === slug); n++) slug = `${taban}-${n}`;
    const { data, error } = await adminYaz("markalar", "insert", { veri: { ad, slug, aktif: true } });
    const yeni = (data?.[0] ?? null) as unknown as Marka | null;
    if (error || !yeni) return { hata: error?.message || "Marka eklenemedi." };
    setMarkalar(prev => [...prev, yeni].sort((a, b) => a.ad.localeCompare(b.ad, "tr")));
    return { marka: yeni };
  };

  const markaGuncelle = async () => {
    if (!duzenleMarka) return;
    const { error } = await adminYaz("markalar", "update", { veri: { ad: duzenleMarka.ad, slug: duzenleMarka.slug }, filtre: { id: duzenleMarka.id } });
    if (error) { goster("❌ " + error.message); return; }
    setDuzenleMarka(null);
    markalariYukle();
    goster("✅ Marka güncellendi");
  };

  const markaSil = async (id: number) => {
    if (!confirm("Bu markayı silmek istediğinizden emin misiniz?")) return;
    const { error } = await adminYaz("markalar", "delete", { filtre: { id: id } });
    if (error) { goster("❌ Bu markaya bağlı ürünler var!"); return; }
    markalariYukle();
    goster("✅ Marka silindi");
  };

  const markaAktifToggle = async (id: number, aktif: boolean) => {
    await adminYaz("markalar", "update", { veri: { aktif: !aktif }, filtre: { id: id } });
    markalariYukle();
    goster(`✅ ${!aktif ? "Aktif" : "Pasif"} edildi`);
  };

  // ── DİĞER İŞLEMLER ─────────────────────────────────────────────────────────

  const kuponEkle = async () => {
    if (!yeniKupon.kod || !yeniKupon.indirim_degeri) return;
    await adminYaz("kuponlar", "insert", { veri: {
      kod: yeniKupon.kod.toUpperCase(), indirim_tipi: yeniKupon.indirim_tipi,
      indirim_degeri: parseFloat(yeniKupon.indirim_degeri),
      min_sepet: parseFloat(yeniKupon.min_sepet) || 0,
      kullanim_limiti: parseInt(yeniKupon.kullanim_limiti) || 100,
      bitis_tarihi: yeniKupon.bitis_tarihi || null, aktif: true,
    } });
    setYeniKupon({ kod: "", indirim_tipi: "yuzde", indirim_degeri: "", min_sepet: "", kullanim_limiti: "100", bitis_tarihi: "" });
    kuponlariYukle(); goster("✅ Kupon eklendi");
  };

  const siteAyarKaydet = async (anahtar: string, deger: string) => {
    const { error } = await adminYaz("site_ayarlari", "upsert", { veri: { anahtar, deger }, onConflict: "anahtar" });
    if (error) { goster("❌ " + error.message); return; }
    goster("✅ Kaydedildi");
  };

  const stokInlineKaydet = async () => {
    if (!stokInline) return;
    const si = stokInline;
    await adminYaz("urunler", "update", { veri: { stok: parseInt(si.deger) || 0 }, filtre: { id: si.id } });
    setStokInline(null);
    stokTakibiYukle(stokFiltreTip);
    goster("✅ Stok güncellendi");
  };

  const toplamSayfa = Math.ceil(toplamUrun / SAYFA_BOYUTU);
  const bekleyenSorular = blogSorular.filter(bs => !bs.onaylandi);
  const filtrelerAktif = aramaMetni || filtreler.kategori || filtreler.marka || filtreler.stok || filtreler.durum || filtreler.oncelikli;

  // ── GİRİŞ EKRANI ───────────────────────────────────────────────────────────
  if (!giris) return (
    <main style={{ minHeight: "100vh", background: "#FDF6EE", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "sans-serif", padding: 20 }}>
      <div style={{ background: "white", borderRadius: 24, padding: "48px 40px", maxWidth: 380, width: "100%", boxShadow: "0 20px 60px rgba(92,61,46,0.1)", textAlign: "center" }}>
        <div style={{ fontSize: 52, marginBottom: 16 }}>🔐</div>
        <div style={{ fontFamily: "Georgia,serif", fontSize: 24, fontWeight: 700, color: "#5C3D2E", marginBottom: 6 }}>Admin Paneli</div>
        <div style={{ fontSize: 13, color: "#5C3D2E", opacity: 0.5, marginBottom: 28 }}>evemama.net</div>
        <input type="password" autoComplete="current-password" value={sifre}
          onChange={e => setSifre(e.target.value)} onKeyDown={e => e.key === "Enter" && handleGiris()}
          placeholder="Şifre" style={{ ...s, marginBottom: 10, textAlign: "center", fontSize: 18, letterSpacing: 4 }} />
        {hataMesaji && <div style={{ color: "#E57373", fontSize: 13, marginBottom: 10 }}>{hataMesaji}</div>}
        <button onClick={handleGiris} style={{ ...btn(), width: "100%", padding: "14px", fontSize: 15 }}>Giriş Yap →</button>
      </div>
    </main>
  );

  type MenuItem = { id: string; icon: string; ad: string; badge?: number };
  const menuler: MenuItem[] = [
    { id: "dashboard", icon: "📊", ad: "Dashboard" },
    { id: "urunler", icon: "📦", ad: "Ürünler" },
    { id: "stok", icon: "📉", ad: "Stok Takibi", badge: stokIstatistik.stok_yok + stokIstatistik.kritik },
    { id: "siparisler", icon: "🛒", ad: "Siparişler", badge: istatistikler.bekleyen_siparis },
    { id: "terk-edilen", icon: "🛍️", ad: "Terk Edilen Sepetler" },
    { id: "basarisiz-odemeler", icon: "❌", ad: "Başarısız Ödemeler" },
    { id: "kumbara", icon: "🐾", ad: "Sokak Dostları" },
    { id: "uyeler", icon: "👤", ad: "Üyeler" },
    { id: "abonelikler", icon: "🔄", ad: "Abonelikler" },
    { id: "kategoriler", icon: "📁", ad: "Kategoriler" },
    { id: "markalar", icon: "🏷️", ad: "Markalar" },
    { id: "kuponlar", icon: "🎟️", ad: "Kuponlar" },
    { id: "blog", icon: "📝", ad: "Blog Soruları", badge: istatistikler.bekleyenSoru },
    { id: "kargo", icon: "🚚", ad: "Kargo Ayarları" },
    { id: "ayarlar", icon: "⚙️", ad: "Site Ayarları" },
  ];

  const etiketRenk: Record<string, { bg: string; color: string }> = {
    yeni: { bg: "#E3F2FD", color: "#1565C0" },
    indirim: { bg: "#FFEBEE", color: "#C62828" },
    "cok-satan": { bg: "#FFF9C4", color: "#F57F17" },
    kampanya: { bg: "#F3E5F5", color: "#6A1B9A" },
    "onerilir": { bg: "#E8F5E9", color: "#2E7D32" },
    "son-stok": { bg: "#FFF3E0", color: "#E65100" },
    "resmi-distributor": { bg: "#EAF1FB", color: "#1F4E8C" },
  };

  return (
    <main style={{ minHeight: "100vh", background: "#F0EBE3", fontFamily: "sans-serif", display: "flex" }}>

      {/* BİLDİRİM */}
      {bildirim && (
        <div style={{ position: "fixed", top: mobil ? 66 : 24, right: mobil ? 14 : 24, left: mobil ? 14 : "auto", background: bildirim.startsWith("❌") ? "#C62828" : "#2C1A0E", color: "white", padding: "14px 22px", borderRadius: 14, fontSize: 14, fontWeight: 600, zIndex: 9999, boxShadow: "0 8px 32px rgba(0,0,0,0.25)" }}>
          {bildirim}
        </div>
      )}

      <CsvImport
        acik={csvImportAcik}
        onKapat={() => setCsvImportAcik(false)}
        onTamamlandi={() => { kategorileriYukle(); markalariYukle(); istatistikleriYukle(); }}
      />

      {/* KATEGORİ DÜZENLEME MODALİ */}
      {duzenleKategori && (
        <div onClick={e => { if (e.target === e.currentTarget) setDuzenleKategori(null); }} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", zIndex: 2000, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div style={{ background: "white", borderRadius: 20, padding: 28, width: "100%", maxWidth: 480 }}>
            <h2 style={{ fontFamily: "Georgia,serif", fontSize: 18, fontWeight: 700, color: "#5C3D2E", marginBottom: 20 }}>📁 Kategori Düzenle</h2>
            <div style={{ marginBottom: 12 }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: "#5C3D2E", opacity: 0.7, display: "block", marginBottom: 5 }}>Kategori Adı *</label>
              <input value={duzenleKategori.ad} onChange={e => setDuzenleKategori({ ...duzenleKategori, ad: e.target.value })} style={s} />
            </div>
            <div style={{ marginBottom: 12 }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: "#5C3D2E", opacity: 0.7, display: "block", marginBottom: 5 }}>Slug</label>
              <input value={duzenleKategori.slug} onChange={e => setDuzenleKategori({ ...duzenleKategori, slug: e.target.value })} style={s} />
            </div>
            <div style={{ display: "grid", gridTemplateColumns: mobil ? "1fr" : "1fr 1fr", gap: 12, marginBottom: 20 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#5C3D2E", opacity: 0.7, display: "block", marginBottom: 5 }}>Üst Kategori</label>
                <select value={duzenleKategori.ust_kategori_id || ""} onChange={e => setDuzenleKategori({ ...duzenleKategori, ust_kategori_id: e.target.value ? Number(e.target.value) : null })} style={s}>
                  <option value="">— Ana Kategori —</option>
                  {kategoriler.filter(k => k.id !== duzenleKategori.id && !k.ust_kategori_id).map(k => <option key={k.id} value={k.id}>{k.ad}</option>)}
                </select>
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#5C3D2E", opacity: 0.7, display: "block", marginBottom: 5 }}>Sıra</label>
                <input type="number" value={duzenleKategori.sira || 0} onChange={e => setDuzenleKategori({ ...duzenleKategori, sira: Number(e.target.value) })} style={s} />
              </div>
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={kategoriGuncelle} style={{ ...btn(), flex: 1 }}>💾 Kaydet</button>
              <button onClick={() => setDuzenleKategori(null)} style={btn("#888")}>İptal</button>
            </div>
          </div>
        </div>
      )}

      {/* MARKA DÜZENLEME MODALİ */}
      {duzenleMarka && (
        <div onClick={e => { if (e.target === e.currentTarget) setDuzenleMarka(null); }} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", zIndex: 2000, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div style={{ background: "white", borderRadius: 20, padding: 28, width: "100%", maxWidth: 400 }}>
            <h2 style={{ fontFamily: "Georgia,serif", fontSize: 18, fontWeight: 700, color: "#5C3D2E", marginBottom: 20 }}>🏷️ Marka Düzenle</h2>
            <div style={{ marginBottom: 12 }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: "#5C3D2E", opacity: 0.7, display: "block", marginBottom: 5 }}>Marka Adı *</label>
              <input value={duzenleMarka.ad} onChange={e => setDuzenleMarka({ ...duzenleMarka, ad: e.target.value })} style={s} />
            </div>
            <div style={{ marginBottom: 20 }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: "#5C3D2E", opacity: 0.7, display: "block", marginBottom: 5 }}>Slug</label>
              <input value={duzenleMarka.slug} onChange={e => setDuzenleMarka({ ...duzenleMarka, slug: e.target.value })} style={s} />
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={markaGuncelle} style={{ ...btn(), flex: 1 }}>💾 Kaydet</button>
              <button onClick={() => setDuzenleMarka(null)} style={btn("#888")}>İptal</button>
            </div>
          </div>
        </div>
      )}

      {/* ÜRÜN DÜZENLEME MODALİ */}
      {duzenleUrun && (
        <div onClick={e => { if (e.target === e.currentTarget) setDuzenleUrun(null); }} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", zIndex: 2000, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div style={{ background: "white", borderRadius: 20, padding: 28, width: "100%", maxWidth: 740, maxHeight: "92vh", overflowY: "auto" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <div>
                <h2 style={{ fontFamily: "Georgia,serif", fontSize: 18, fontWeight: 700, color: "#5C3D2E", margin: 0 }}>✏️ Ürün Düzenle</h2>
                <div style={{ fontSize: 11, color: "#5C3D2E", opacity: 0.5, marginTop: 3 }}>ID: {duzenleUrun.id}</div>
              </div>
              <button onClick={() => setDuzenleUrun(null)} style={{ background: "#F0EBE3", border: "none", fontSize: 20, cursor: "pointer", borderRadius: 8, width: 36, height: 36, display: "flex", alignItems: "center", justifyContent: "center", color: "#5C3D2E" }}>✕</button>
            </div>

            <div style={{ marginBottom: 16, padding: 14, background: "#FDF6EE", borderRadius: 14, border: "2px dashed #E8D5B7" }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: "#5C3D2E", opacity: 0.7, display: "block", marginBottom: 8 }}>📷 RESİMLER (max 6) — ilki ana resim</label>
              <div style={{ display: "grid", gridTemplateColumns: mobil ? "repeat(3, 1fr)" : "repeat(6, 1fr)", gap: 8, marginBottom: 10 }}>
                {[...(duzenleUrun.resim_url ? [duzenleUrun.resim_url] : []), ...(duzenleUrun.resimler || [])].map((url: string, i: number) => (
                  <div key={i} style={{ position: "relative", aspectRatio: "1", borderRadius: 10, overflow: "hidden", background: "white", border: i === 0 ? "2px solid #E8845A" : "1px solid #E8D5B7" }}>
                    <Image src={url} alt="" fill sizes="120px" style={{ objectFit: "contain", padding: 4 }} onError={e => { (e.target as HTMLImageElement).style.display = "none"; }} />
                    {i === 0 && <span style={{ position: "absolute", bottom: 4, left: 4, background: "#E8845A", color: "white", fontSize: 9, fontWeight: 700, padding: "1px 5px", borderRadius: 8 }}>ANA</span>}
                    <button onClick={() => {
                      const tum = [...(duzenleUrun.resim_url ? [duzenleUrun.resim_url] : []), ...(duzenleUrun.resimler || [])];
                      tum.splice(i, 1);
                      setDuzenleUrun({ ...duzenleUrun, resim_url: tum[0] || "", resimler: tum.slice(1) });
                    }} style={{ position: "absolute", top: 4, right: 4, background: "#C62828", color: "white", border: "none", borderRadius: 50, width: 22, height: 22, fontSize: 11, cursor: "pointer", fontWeight: 700 }}>×</button>
                  </div>
                ))}
                {[...(duzenleUrun.resim_url ? [duzenleUrun.resim_url] : []), ...(duzenleUrun.resimler || [])].length < 6 && (
                  <label style={{ aspectRatio: "1", border: "2px dashed #E8D5B7", borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center", cursor: resimYukleniyor ? "wait" : "pointer", background: "white", color: "#E8845A", fontWeight: 700, fontSize: 22 }}>
                    {resimYukleniyor ? "⏳" : "+"}
                    <input type="file" accept="image/*" multiple onChange={async e => {
                      if (!e.target.files) return;
                      const mevcut = [...(duzenleUrun.resim_url ? [duzenleUrun.resim_url] : []), ...(duzenleUrun.resimler || [])];
                      const yeniListe = await cokluResimYukle(e.target.files, mevcut, 6);
                      setDuzenleUrun({ ...duzenleUrun, resim_url: yeniListe[0] || "", resimler: yeniListe.slice(1) });
                      e.target.value = "";
                    }} style={{ display: "none" }} />
                  </label>
                )}
              </div>
              <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
                <div style={{ flex: 1 }}>
                  <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 8 }}>
                    <input value={duzenleUrun.resim_url || ""} onChange={e => setDuzenleUrun({ ...duzenleUrun, resim_url: e.target.value })} style={{ ...s, marginBottom: 0 }} placeholder="Veya manuel URL gir (ana resim)..." />
                  </div>
                  <div style={{ fontSize: 10, fontWeight: 700, color: "#5C3D2E", opacity: 0.4, textTransform: "uppercase", letterSpacing: 1, marginBottom: 6 }}>Sitede nasıl görünür:</div>
                  <div style={{ width: 140, background: "white", borderRadius: 14, overflow: "hidden", boxShadow: "0 4px 12px rgba(92,61,46,0.10)", border: "1px solid #F0E8E0" }}>
                    <div style={{ height: 90, background: "#FDF6EE", display: "flex", alignItems: "center", justifyContent: "center", position: "relative", overflow: "hidden" }}>
                      {duzenleUrun.resim_url
                        ? <Image src={duzenleUrun.resim_url} alt="" fill sizes="140px" style={{ objectFit: "contain", padding: 8, mixBlendMode: "multiply" }} onError={e => { (e.target as HTMLImageElement).style.display = "none"; }} />
                        : <span style={{ fontSize: 32, opacity: 0.2 }}>🐾</span>}
                      {duzenleUrun.stok === 0 || parseInt(String(duzenleUrun.stok)) === 0 ? (
                        <div style={{ position: "absolute", inset: 0, background: "rgba(255,255,255,0.75)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                          <span style={{ background: "#5C3D2E", color: "white", fontSize: 8, fontWeight: 700, padding: "3px 7px", borderRadius: 50 }}>Stokta Yok</span>
                        </div>
                      ) : parseInt(String(duzenleUrun.stok)) <= 5 ? (
                        <span style={{ position: "absolute", top: 5, left: 5, background: "#E8845A", color: "white", fontSize: 8, fontWeight: 700, padding: "2px 6px", borderRadius: 50 }}>Son {duzenleUrun.stok}!</span>
                      ) : null}
                    </div>
                    <div style={{ padding: "7px 8px 4px" }}>
                      {duzenleUrun.markalar?.ad && <div style={{ fontSize: 8, fontWeight: 700, color: "#8BAF8E", textTransform: "uppercase", marginBottom: 2 }}>{duzenleUrun.markalar.ad}</div>}
                      <div style={{ fontFamily: "Georgia,serif", fontSize: 10, fontWeight: 700, color: "#5C3D2E", lineHeight: 1.3 }}>{(duzenleUrun.ad || "Ürün Adı").substring(0, 30)}</div>
                    </div>
                    <div style={{ padding: "0 8px 8px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <div>
                        <span style={{ fontFamily: "Georgia,serif", fontSize: 11, fontWeight: 700, color: "#5C3D2E" }}>₺{parseFloat(String(duzenleUrun.indirimli_fiyat || duzenleUrun.fiyat || 0)).toFixed(2)}</span>
                        {duzenleUrun.indirimli_fiyat && <span style={{ fontSize: 8, color: "#999", textDecoration: "line-through", marginLeft: 3 }}>₺{parseFloat(String(duzenleUrun.fiyat || 0)).toFixed(2)}</span>}
                      </div>
                      <div style={{ background: "#E8845A", color: "white", borderRadius: 50, padding: "3px 7px", fontSize: 8, fontWeight: 700 }}>+ Sepet</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: mobil ? "1fr" : "1fr 1fr", gap: 12 }}>
              <div style={{ gridColumn: "1/-1" }}>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#5C3D2E", opacity: 0.7, display: "block", marginBottom: 5 }}>Ürün Adı *</label>
                <input value={duzenleUrun.ad} onChange={e => setDuzenleUrun({ ...duzenleUrun, ad: e.target.value })} style={s} />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#5C3D2E", opacity: 0.7, display: "block", marginBottom: 5 }}>Normal Fiyat (₺) *</label>
                <input type="number" step="0.01" value={duzenleUrun.fiyat} onChange={e => setDuzenleUrun({ ...duzenleUrun, fiyat: e.target.value })} style={s} />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#5C3D2E", opacity: 0.7, display: "block", marginBottom: 5 }}>
                  İndirimli Fiyat (₺)
                  {duzenleUrun.fiyat && duzenleUrun.indirimli_fiyat && (
                    <span style={{ marginLeft: 8, background: "#FFEBEE", color: "#C62828", padding: "1px 7px", borderRadius: 50, fontSize: 10, fontWeight: 700 }}>
                      %{Math.round((1 - parseFloat(String(duzenleUrun.indirimli_fiyat)) / parseFloat(String(duzenleUrun.fiyat))) * 100)} indirim
                    </span>
                  )}
                </label>
                <input type="number" step="0.01" value={duzenleUrun.indirimli_fiyat || ""} onChange={e => setDuzenleUrun({ ...duzenleUrun, indirimli_fiyat: e.target.value })} style={s} placeholder="Boş = indirim yok" />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#5C3D2E", opacity: 0.7, display: "block", marginBottom: 5 }}>Stok Adedi</label>
                <input type="number" value={duzenleUrun.stok} onChange={e => setDuzenleUrun({ ...duzenleUrun, stok: e.target.value })} style={s} />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#5C3D2E", opacity: 0.7, display: "block", marginBottom: 5 }}>Durum</label>
                <select value={duzenleUrun.aktif ? "1" : "0"} onChange={e => setDuzenleUrun({ ...duzenleUrun, aktif: e.target.value === "1" })} style={s}>
                  <option value="1">✅ Aktif</option>
                  <option value="0">❌ Pasif</option>
                </select>
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#5C3D2E", opacity: 0.7, display: "block", marginBottom: 5 }}>Kategori</label>
                <select value={duzenleUrun.kategori_id || ""} onChange={e => setDuzenleUrun({ ...duzenleUrun, kategori_id: e.target.value })} style={s}>
                  <option value="">— Seçin —</option>
                  {kategoriler.map(k => <option key={k.id} value={k.id}>{k.ust_kategori_id ? "└ " : ""}{k.ad}</option>)}
                </select>
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#5C3D2E", opacity: 0.7, display: "block", marginBottom: 5 }}>Marka</label>
                <MarkaSecici value={duzenleUrun.marka_id} onChange={id => setDuzenleUrun({ ...duzenleUrun, marka_id: id })}
                  markalar={markalar} markaOlustur={markaOlustur} style={s} />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#5C3D2E", opacity: 0.7, display: "block", marginBottom: 5 }}>Etiket</label>
                <select value={duzenleUrun.etiket || ""} onChange={e => setDuzenleUrun({ ...duzenleUrun, etiket: e.target.value })} style={s}>
                  <option value="">— Etiket Yok —</option>
                  <option value="yeni">🆕 Yeni</option>
                  <option value="indirim">💥 İndirim</option>
                  <option value="cok-satan">⭐ Çok Satan</option>
                  <option value="kampanya">🏷️ Kampanya</option>
                  <option value="onerilir">👍 Önerilir</option>
                  <option value="son-stok">⚠️ Son Stok</option>
                  <option value="resmi-distributor">🏛️ Resmi Distribütör</option>
                </select>
              </div>
              <div style={{ gridColumn: "1/-1" }}>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#5C3D2E", opacity: 0.7, display: "block", marginBottom: 5 }}>GTIN / Barkod <span style={{ opacity: 0.5, fontWeight: 400 }}>(opsiyonel — Google Shopping onayı için tavsiye edilir)</span></label>
                <input value={duzenleUrun.gtin || ""} onChange={e => setDuzenleUrun({ ...duzenleUrun, gtin: e.target.value })} placeholder="örn: 8690000000001" style={s} />
              </div>
            </div>
            <div style={{ marginTop: 12 }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: "#5C3D2E", opacity: 0.7, display: "block", marginBottom: 5 }}>Kısa Açıklama <span style={{ opacity: 0.5, fontWeight: 400 }}>(boş bırakırsan uzundan otomatik üretilir)</span></label>
              <input value={duzenleUrun.kisa_aciklama || ""} onChange={e => setDuzenleUrun({ ...duzenleUrun, kisa_aciklama: e.target.value })} placeholder={duzenleUrun.aciklama ? `Otomatik: ${kisaOzet(duzenleUrun.aciklama, 100)}` : "Kısa özet (160 karakter)"} style={s} />
            </div>
            <div style={{ marginTop: 12, marginBottom: 20 }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: "#5C3D2E", opacity: 0.7, display: "block", marginBottom: 5 }}>Uzun Açıklama (HTML)</label>
              <textarea value={duzenleUrun.aciklama || ""} onChange={e => setDuzenleUrun({ ...duzenleUrun, aciklama: e.target.value })} rows={5} style={{ ...s, resize: "vertical" as const }} />
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={urunGuncelle} style={{ ...btn(), flex: 1, padding: "14px", fontSize: 15 }}>💾 Değişiklikleri Kaydet</button>
              <button onClick={() => setDuzenleUrun(null)} style={{ ...btn("#888"), padding: "14px 24px" }}>İptal</button>
            </div>
          </div>
        </div>
      )}

      {/* SOL MENÜ */}
      {/* Mobil: hamburger + karartma; sidebar çekmece olur */}
      {mobil && (
        <button onClick={() => setMenuAcik(a => !a)} aria-label="Menüyü aç/kapat"
          style={{ position: "fixed", top: 12, left: 12, zIndex: 130, background: "#1C0F06", color: "#FDF6EE", border: "none", borderRadius: 12, width: 44, height: 44, fontSize: 20, cursor: "pointer", boxShadow: "0 4px 16px rgba(0,0,0,0.25)" }}>
          {menuAcik ? "✕" : "☰"}
        </button>
      )}
      {mobil && menuAcik && (
        <div onClick={() => setMenuAcik(false)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 110 }} />
      )}
      <div style={{ width: 220, background: "#1C0F06", minHeight: "100vh", position: "fixed", left: 0, top: 0, bottom: 0, overflowY: "auto", zIndex: mobil ? 120 : 100, transform: mobil && !menuAcik ? "translateX(-105%)" : "translateX(0)", transition: "transform 0.25s ease", boxShadow: mobil && menuAcik ? "8px 0 32px rgba(0,0,0,0.35)" : "none" }}>
        <div style={{ padding: "22px 20px 16px", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
          <div style={{ fontFamily: "Georgia,serif", fontSize: 18, fontWeight: 700, color: "#FDF6EE" }}>evemama<span style={{ color: "#E8845A" }}>.net</span></div>
          <div style={{ fontSize: 10, color: "#F4C09A", opacity: 0.5, marginTop: 3, textTransform: "uppercase", letterSpacing: 1 }}>Yönetim Paneli</div>
        </div>
        <nav style={{ padding: "10px 8px" }}>
          {menuler.map(m => (
            <button key={m.id} onClick={() => { setAktifSayfa(m.id); setMenuAcik(false); }}
              style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 14px", background: aktifSayfa === m.id ? "rgba(232,132,90,0.18)" : "none", border: "none", borderLeft: aktifSayfa === m.id ? "3px solid #E8845A" : "3px solid transparent", cursor: "pointer", color: aktifSayfa === m.id ? "#E8845A" : "#FDF6EE", fontSize: 13, fontWeight: aktifSayfa === m.id ? 700 : 400, marginBottom: 1, fontFamily: "inherit", opacity: aktifSayfa === m.id ? 1 : 0.6, textAlign: "left" }}>
              <span style={{ display: "flex", alignItems: "center", gap: 9 }}><span style={{ fontSize: 15 }}>{m.icon}</span>{m.ad}</span>
              {m.badge && m.badge > 0 ? <span style={{ background: "#E8845A", color: "white", borderRadius: 50, fontSize: 10, padding: "2px 7px", fontWeight: 700 }}>{m.badge}</span> : null}
            </button>
          ))}
        </nav>
        <div style={{ padding: "8px", marginTop: 8, borderTop: "1px solid rgba(255,255,255,0.05)" }}>
          <Link href="/" target="_blank" onClick={() => setMenuAcik(false)} style={{ display: "flex", alignItems: "center", gap: 9, padding: "10px 14px", background: "rgba(255,255,255,0.04)", borderRadius: 10, color: "#FDF6EE", textDecoration: "none", fontSize: 13, opacity: 0.5 }}>
            🏠 Siteye Git
          </Link>
        </div>
      </div>

      {/* ANA İÇERİK */}
      <div style={{ marginLeft: mobil ? 0 : 220, flex: 1, padding: mobil ? "66px 14px 60px" : "28px 28px 60px", minWidth: 0 }}>

        {/* Bakım modu açıkken kalıcı uyarı — site kapalı unutulmasın */}
        {siteAyarlari.bakim_modu === "true" && (
          <div onClick={() => setAktifSayfa("ayarlar")}
            style={{ background: "#C62828", color: "white", borderRadius: 14, padding: "13px 18px", marginBottom: 18, fontSize: 13.5, fontWeight: 700, cursor: "pointer", display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
            <span>🔴 SİTE ŞU AN BAKIMDA — ziyaretçiler alışveriş yapamıyor</span>
            <span style={{ textDecoration: "underline", opacity: 0.9 }}>Site Ayarları&apos;ndan aç →</span>
          </div>
        )}

        {/* ── DASHBOARD ────────────────────────────────────────────────────── */}
        {aktifSayfa === "dashboard" && (
          <div>
            <h1 style={{ fontFamily: "Georgia,serif", fontSize: 26, fontWeight: 700, color: "#2C1A0E", marginBottom: 24 }}>Dashboard</h1>
            <div style={{ display: "grid", gridTemplateColumns: mobil ? "1fr 1fr" : "repeat(4,1fr)", gap: 16, marginBottom: 20 }}>
              {[
                { icon: "📦", ad: "Toplam Ürün", deger: istatistikler.urunler, renk: "#E8845A", sayfa: "urunler" },
                { icon: "🛒", ad: "Toplam Sipariş", deger: istatistikler.siparisler, renk: "#8BAF8E", sayfa: "siparisler" },
                { icon: "⏳", ad: "Bekleyen Sipariş", deger: istatistikler.bekleyen_siparis, renk: "#E65100", sayfa: "siparisler" },
                { icon: "📅", ad: "Bugün Sipariş", deger: istatistikler.bugun_siparis, renk: "#1565C0", sayfa: "siparisler" },
              ].map((k, i) => (
                <div key={i} onClick={() => setAktifSayfa(k.sayfa)} style={{ background: "white", borderRadius: 18, padding: 20, boxShadow: "0 4px 16px rgba(92,61,46,0.06)", cursor: "pointer" }}
                  onMouseEnter={e => e.currentTarget.style.transform = "translateY(-2px)"}
                  onMouseLeave={e => e.currentTarget.style.transform = "translateY(0)"}>
                  <div style={{ fontSize: 28, marginBottom: 10 }}>{k.icon}</div>
                  <div style={{ fontFamily: "Georgia,serif", fontSize: 32, fontWeight: 700, color: k.renk }}>{k.deger}</div>
                  <div style={{ fontSize: 12, color: "#5C3D2E", opacity: 0.5, marginTop: 4 }}>{k.ad}</div>
                </div>
              ))}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: mobil ? "1fr" : "1fr 1fr", gap: 16, marginBottom: 20 }}>
              <div style={{ background: "white", borderRadius: 18, padding: 22, boxShadow: "0 4px 16px rgba(92,61,46,0.06)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                  <h3 style={{ fontFamily: "Georgia,serif", fontSize: 15, fontWeight: 700, color: "#2C1A0E", margin: 0 }}>📉 Stok Uyarıları</h3>
                  <button onClick={() => setAktifSayfa("stok")} style={{ background: "#FDF6EE", border: "none", borderRadius: 8, padding: "6px 12px", fontSize: 12, cursor: "pointer", color: "#E8845A", fontWeight: 700 }}>Tümü →</button>
                </div>
                {[
                  { label: "Stok Tükendi", deger: stokIstatistik.stok_yok, renk: "#C62828", bg: "#FFEBEE" },
                  { label: "Kritik Stok (1–5)", deger: stokIstatistik.kritik, renk: "#E65100", bg: "#FFF3E0" },
                  { label: "Düşük Stok (6–10)", deger: stokIstatistik.dusuk, renk: "#F57F17", bg: "#FFF9C4" },
                ].map((item, i) => (
                  <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 14px", background: item.bg, borderRadius: 10, marginBottom: 8 }}>
                    <span style={{ fontSize: 13, color: item.renk, fontWeight: 600 }}>{item.label}</span>
                    <span style={{ fontFamily: "Georgia,serif", fontSize: 22, fontWeight: 700, color: item.renk }}>{item.deger}</span>
                  </div>
                ))}
                {stokIstatistik.stok_yok === 0 && stokIstatistik.kritik === 0 && (
                  <div style={{ textAlign: "center", padding: "12px 0", color: "#8BAF8E", fontSize: 13 }}>✅ Tüm stoklar sağlıklı</div>
                )}
              </div>
              <div style={{ background: "white", borderRadius: 18, padding: 22, boxShadow: "0 4px 16px rgba(92,61,46,0.06)" }}>
                <h3 style={{ fontFamily: "Georgia,serif", fontSize: 15, fontWeight: 700, color: "#2C1A0E", marginBottom: 16 }}>⚡ Hızlı Erişim</h3>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {menuler.filter(m => m.id !== "dashboard").map((m, i) => (
                    <button key={i} onClick={() => setAktifSayfa(m.id)} style={{ background: "#FDF6EE", border: "2px solid #E8D5B7", borderRadius: 10, padding: "8px 14px", fontSize: 12, fontWeight: 600, color: "#5C3D2E", cursor: "pointer", fontFamily: "inherit", display: "flex", alignItems: "center", gap: 6 }}>
                      {m.icon} {m.ad}
                      {m.badge && m.badge > 0 ? <span style={{ background: "#E8845A", color: "white", borderRadius: 50, fontSize: 10, padding: "1px 6px" }}>{m.badge}</span> : null}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: mobil ? "1fr" : "repeat(3,1fr)", gap: 16 }}>
              {[
                { icon: "📁", ad: "Toplam Kategori", deger: istatistikler.kategoriler, renk: "#5C3D2E", sayfa: "kategoriler" },
                { icon: "📝", ad: "Bekleyen Soru", deger: istatistikler.bekleyenSoru, renk: "#9C27B0", sayfa: "blog" },
                { icon: "📉", ad: "Stok Sorunu", deger: stokIstatistik.stok_yok + stokIstatistik.kritik, renk: "#C62828", sayfa: "stok" },
              ].map((k, i) => (
                <div key={i} onClick={() => setAktifSayfa(k.sayfa)} style={{ background: "white", borderRadius: 18, padding: 18, boxShadow: "0 4px 16px rgba(92,61,46,0.06)", cursor: "pointer", display: "flex", alignItems: "center", gap: 14 }}>
                  <div style={{ fontSize: 32 }}>{k.icon}</div>
                  <div>
                    <div style={{ fontFamily: "Georgia,serif", fontSize: 28, fontWeight: 700, color: k.renk }}>{k.deger}</div>
                    <div style={{ fontSize: 12, color: "#5C3D2E", opacity: 0.5 }}>{k.ad}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── ÜRÜNLER ──────────────────────────────────────────────────────── */}
        {aktifSayfa === "urunler" && (
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <h1 style={{ fontFamily: "Georgia,serif", fontSize: 24, fontWeight: 700, color: "#2C1A0E" }}>
                Ürün Yönetimi
                <span style={{ fontSize: 14, fontWeight: 400, opacity: 0.5, marginLeft: 10 }}>{toplamUrun} ürün{filtrelerAktif ? " (filtrelenmiş)" : ""}</span>
              </h1>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button onClick={() => setCsvImportAcik(true)} style={btn("#5C3D2E")}>📥 CSV Yükle</button>
                <button onClick={() => setYeniUrunAcik(!yeniUrunAcik)} style={btn(yeniUrunAcik ? "#888" : "#E8845A")}>
                  {yeniUrunAcik ? "✕ Kapat" : "+ Yeni Ürün Ekle"}
                </button>
              </div>
            </div>

            {yeniUrunAcik && (
              <div style={{ background: "white", borderRadius: 18, padding: 22, marginBottom: 16, boxShadow: "0 4px 16px rgba(92,61,46,0.06)", border: "2px solid #E8845A" }}>
                <h2 style={{ fontFamily: "Georgia,serif", fontSize: 15, fontWeight: 700, color: "#2C1A0E", marginBottom: 14 }}>➕ Yeni Ürün</h2>

                {/* Cok resimli galeri — ilk resim ana kart, kalan 5 ek resim */}
                <div style={{ marginBottom: 14 }}>
                  <label style={{ fontSize: 11, fontWeight: 700, color: "#5C3D2E", opacity: 0.6, display: "block", marginBottom: 6 }}>📷 RESİMLER (max 6) — ilki ana resim</label>
                  <div style={{ display: "grid", gridTemplateColumns: mobil ? "repeat(3, 1fr)" : "repeat(6, 1fr)", gap: 8, marginBottom: 8 }}>
                    {[...(yeniUrun.resim_url ? [yeniUrun.resim_url] : []), ...yeniUrun.resimler].map((url, i) => (
                      <div key={i} style={{ position: "relative", aspectRatio: "1", borderRadius: 10, overflow: "hidden", background: "#FDF6EE", border: i === 0 ? "2px solid #E8845A" : "1px solid #E8D5B7" }}>
                        <Image src={url} alt="" fill sizes="120px" style={{ objectFit: "contain", padding: 4 }} />
                        {i === 0 && <span style={{ position: "absolute", bottom: 4, left: 4, background: "#E8845A", color: "white", fontSize: 9, fontWeight: 700, padding: "1px 5px", borderRadius: 8 }}>ANA</span>}
                        <button onClick={() => {
                          const tum = [...(yeniUrun.resim_url ? [yeniUrun.resim_url] : []), ...yeniUrun.resimler];
                          tum.splice(i, 1);
                          setYeniUrun({ ...yeniUrun, resim_url: tum[0] || "", resimler: tum.slice(1) });
                        }} style={{ position: "absolute", top: 4, right: 4, background: "#C62828", color: "white", border: "none", borderRadius: 50, width: 22, height: 22, fontSize: 11, cursor: "pointer", fontWeight: 700 }}>×</button>
                      </div>
                    ))}
                    {/* Yukleme slot'u — daha resim eklenebilir mi? */}
                    {[...(yeniUrun.resim_url ? [yeniUrun.resim_url] : []), ...yeniUrun.resimler].length < 6 && (
                      <label style={{ aspectRatio: "1", border: "2px dashed #E8D5B7", borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center", cursor: resimYukleniyor ? "wait" : "pointer", background: "#FAF5EF", color: "#E8845A", fontWeight: 700, fontSize: 22 }}>
                        {resimYukleniyor ? "⏳" : "+"}
                        <input type="file" accept="image/*" multiple onChange={async e => {
                          if (!e.target.files) return;
                          const mevcut = [...(yeniUrun.resim_url ? [yeniUrun.resim_url] : []), ...yeniUrun.resimler];
                          const yeniListe = await cokluResimYukle(e.target.files, mevcut, 6);
                          setYeniUrun({ ...yeniUrun, resim_url: yeniListe[0] || "", resimler: yeniListe.slice(1) });
                          e.target.value = "";
                        }} style={{ display: "none" }} />
                      </label>
                    )}
                  </div>
                  <div style={{ fontSize: 11, color: "#5C3D2E", opacity: 0.5 }}>Dosya seç (birden fazla seçebilirsin). İlk resim ürün kartlarında ana resim olarak gösterilir.</div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: mobil ? "1fr 1fr" : "2fr 1fr 1fr 1fr", gap: 10, marginBottom: 10 }}>
                  <div><label style={{ fontSize: 11, fontWeight: 700, color: "#5C3D2E", opacity: 0.6, display: "block", marginBottom: 4 }}>ÜRÜN ADI *</label><input type="text" autoComplete="off" placeholder="Ürün adını yazın..." value={yeniUrun.ad} onChange={e => setYeniUrun({ ...yeniUrun, ad: e.target.value })} style={s} /></div>
                  <div><label style={{ fontSize: 11, fontWeight: 700, color: "#5C3D2E", opacity: 0.6, display: "block", marginBottom: 4 }}>FİYAT ₺ *</label><input type="number" step="0.01" placeholder="0.00" value={yeniUrun.fiyat} onChange={e => setYeniUrun({ ...yeniUrun, fiyat: e.target.value })} style={s} /></div>
                  <div><label style={{ fontSize: 11, fontWeight: 700, color: "#5C3D2E", opacity: 0.6, display: "block", marginBottom: 4 }}>İNDİRİMLİ ₺</label><input type="number" step="0.01" placeholder="Boş bırakın" value={yeniUrun.indirimli_fiyat} onChange={e => setYeniUrun({ ...yeniUrun, indirimli_fiyat: e.target.value })} style={s} /></div>
                  <div><label style={{ fontSize: 11, fontWeight: 700, color: "#5C3D2E", opacity: 0.6, display: "block", marginBottom: 4 }}>STOK</label><input type="number" placeholder="0" value={yeniUrun.stok} onChange={e => setYeniUrun({ ...yeniUrun, stok: e.target.value })} style={s} /></div>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: mobil ? "1fr 1fr" : "1fr 1fr 1fr 1fr", gap: 10, marginBottom: 10 }}>
                  <div><label style={{ fontSize: 11, fontWeight: 700, color: "#5C3D2E", opacity: 0.6, display: "block", marginBottom: 4 }}>KATEGORİ</label><select value={yeniUrun.kategori_id} onChange={e => setYeniUrun({ ...yeniUrun, kategori_id: e.target.value })} style={s}><option value="">Seçin</option>{kategoriler.map(k => <option key={k.id} value={k.id}>{k.ust_kategori_id ? "└ " : ""}{k.ad}</option>)}</select></div>
                  <div><label style={{ fontSize: 11, fontWeight: 700, color: "#5C3D2E", opacity: 0.6, display: "block", marginBottom: 4 }}>MARKA</label><MarkaSecici value={yeniUrun.marka_id} onChange={id => setYeniUrun({ ...yeniUrun, marka_id: id })} markalar={markalar} markaOlustur={markaOlustur} style={s} /></div>
                  <div><label style={{ fontSize: 11, fontWeight: 700, color: "#5C3D2E", opacity: 0.6, display: "block", marginBottom: 4 }}>ETİKET</label><select value={yeniUrun.etiket} onChange={e => setYeniUrun({ ...yeniUrun, etiket: e.target.value })} style={s}><option value="">Yok</option><option value="yeni">🆕 Yeni</option><option value="indirim">💥 İndirim</option><option value="cok-satan">⭐ Çok Satan</option><option value="kampanya">🏷️ Kampanya</option><option value="son-stok">⚠️ Son Stok</option><option value="resmi-distributor">🏛️ Resmi Distribütör</option></select></div>
                  <div><label style={{ fontSize: 11, fontWeight: 700, color: "#5C3D2E", opacity: 0.6, display: "block", marginBottom: 4 }}>GTIN / BARKOD <span style={{ opacity: 0.5 }}>(opsiyonel)</span></label><input type="text" autoComplete="off" placeholder="örn: 8690000000001" value={yeniUrun.gtin} onChange={e => setYeniUrun({ ...yeniUrun, gtin: e.target.value })} style={s} /></div>
                </div>
                <div style={{ marginBottom: 10 }}>
                  <label style={{ fontSize: 11, fontWeight: 700, color: "#5C3D2E", opacity: 0.6, display: "block", marginBottom: 4 }}>📝 UZUN AÇIKLAMA <span style={{ opacity: 0.5 }}>(ürün sayfasında gösterilir, kısa açıklama otomatik bundan üretilir)</span></label>
                  <textarea value={yeniUrun.aciklama} onChange={e => setYeniUrun({ ...yeniUrun, aciklama: e.target.value })}
                    rows={5} placeholder="Ürünün özelliklerini, kullanım amacını, içeriğini detaylıca anlatın..."
                    style={{ ...s, minHeight: 100, resize: "vertical" as const, fontFamily: "inherit" }} />
                </div>
                <div style={{ marginBottom: 14 }}>
                  <label style={{ fontSize: 11, fontWeight: 700, color: "#5C3D2E", opacity: 0.6, display: "block", marginBottom: 4 }}>KISA AÇIKLAMA <span style={{ opacity: 0.5 }}>(boş bırakırsan uzundan otomatik üretilir)</span></label>
                  <input type="text" autoComplete="off" value={yeniUrun.kisa_aciklama} onChange={e => setYeniUrun({ ...yeniUrun, kisa_aciklama: e.target.value })} placeholder={yeniUrun.aciklama ? `Otomatik: ${kisaOzet(yeniUrun.aciklama, 100)}` : "Kısa özet (160 karakter)"} style={s} />
                </div>
                <div style={{ display: "flex", gap: 10 }}>
                  <button onClick={urunEkle} disabled={resimYukleniyor} style={btn(resimYukleniyor ? "#ccc" : "#E8845A")}>{resimYukleniyor ? "Resim yükleniyor..." : "✅ Ürünü Kaydet"}</button>
                  <button onClick={() => setYeniUrunAcik(false)} style={btn("#888")}>İptal</button>
                </div>
              </div>
            )}

            {/* FİLTRELER */}
            <div style={{ background: "white", borderRadius: 18, padding: "14px 18px", marginBottom: 12, boxShadow: "0 4px 16px rgba(92,61,46,0.06)", display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
              <div style={{ position: "relative", flex: 1, minWidth: 200 }}>
                <span style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", fontSize: 14, opacity: 0.4 }}>🔍</span>
                <input ref={aramaRef} type="text" autoComplete="new-password" autoCorrect="off" autoCapitalize="off" spellCheck={false} data-form-type="other" data-lpignore="true" placeholder="Ürün arayın..." value={aramaMetni} onChange={e => setAramaMetni(e.target.value)} style={{ ...s, paddingLeft: 36, paddingRight: aramaMetni ? 32 : 14 }} />
                {aramaMetni && <button onClick={() => setAramaMetni("")} style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", fontSize: 16, cursor: "pointer", color: "#999", padding: 0 }}>✕</button>}
              </div>
              <select value={filtreler.kategori} onChange={e => filtreUygula({ ...filtreler, kategori: e.target.value })} style={fltSelect}>
                <option value="">Tüm Kategoriler</option>
                {kategoriler.map(k => <option key={k.id} value={k.id}>{k.ust_kategori_id ? "└ " : ""}{k.ad}</option>)}
              </select>
              <select value={filtreler.marka} onChange={e => filtreUygula({ ...filtreler, marka: e.target.value })} style={fltSelect}>
                <option value="">Tüm Markalar</option>
                {markalar.map(m => <option key={m.id} value={m.id}>{m.ad}</option>)}
              </select>
              <select value={filtreler.stok} onChange={e => filtreUygula({ ...filtreler, stok: e.target.value })} style={fltSelect}>
                <option value="">Tüm Stoklar</option>
                <option value="stokta">✅ Stokta Var</option>
                <option value="tukendi">❌ Stok Yok</option>
                <option value="kritik">⚠️ Kritik (≤5)</option>
              </select>
              <select value={filtreler.durum} onChange={e => filtreUygula({ ...filtreler, durum: e.target.value })} style={fltSelect}>
                <option value="">Tüm Durumlar</option>
                <option value="aktif">✅ Aktif</option>
                <option value="pasif">❌ Pasif</option>
              </select>
              <select value={filtreler.oncelikli} onChange={e => filtreUygula({ ...filtreler, oncelikli: e.target.value })} style={fltSelect}>
                <option value="">Tüm Ürünler</option>
                <option value="evet">⭐ Öne Çıkanlar</option>
                <option value="hayir">Öne Çıkmayanlar</option>
              </select>
              {filtrelerAktif && <button onClick={filtreleriTemizle} style={{ ...btn("#888"), padding: "9px 14px", fontSize: 12 }}>✕ Temizle</button>}
              {yukleniyor && <span style={{ fontSize: 12, color: "#E8845A", fontWeight: 600 }}>⏳ Yükleniyor...</span>}
            </div>

            {/* TOPLU İŞLEM */}
            <div style={{ background: "white", borderRadius: 18, padding: "14px 18px", marginBottom: 12, boxShadow: "0 4px 16px rgba(92,61,46,0.06)" }}>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: "#5C3D2E", display: "flex", alignItems: "center", gap: 8 }}>
                  ⚡ Toplu İşlem
                  {seciliUrunler.length > 0 && <span style={{ background: "#E8845A", color: "white", borderRadius: 50, fontSize: 11, padding: "2px 9px", fontWeight: 700 }}>{seciliUrunler.length} seçili</span>}
                </div>
                <select value={topluIslem.tip} onChange={e => setTopluIslem({ ...topluIslem, tip: e.target.value, deger: "" })} style={fltSelect}>
                  <optgroup label="💰 Fiyat">
                    <option value="fiyat_yuzde">Fiyat % Değiştir</option>
                    <option value="fiyat_tl">Fiyat TL Değiştir</option>
                    <option value="indirim_yuzde">İndirim % Uygula</option>
                    <option value="indirim_kaldir">İndirimi Kaldır</option>
                  </optgroup>
                  <optgroup label="📦 Stok/Durum">
                    <option value="stok_sifirla">Stok Sayısı Ayarla</option>
                    <option value="aktif_et">✅ Aktif Et</option>
                    <option value="pasif_et">❌ Pasif Et</option>
                  </optgroup>
                  <optgroup label="🏷️ Etiket">
                    <option value="etiket">Etiket Ekle</option>
                    <option value="etiket_kaldir">Etiketi Kaldır</option>
                  </optgroup>
                  <optgroup label="🗑️ Sil"><option value="sil">Seçilileri Sil</option></optgroup>
                </select>
                {(topluIslem.tip === "fiyat_yuzde" || topluIslem.tip === "indirim_yuzde") && <input type="number" placeholder="% ör: 10 veya -10" value={topluIslem.deger} onChange={e => setTopluIslem({ ...topluIslem, deger: e.target.value })} style={{ ...fltSelect, width: 160 }} />}
                {topluIslem.tip === "fiyat_tl" && <input type="number" placeholder="₺ ör: 50 veya -50" value={topluIslem.deger} onChange={e => setTopluIslem({ ...topluIslem, deger: e.target.value })} style={{ ...fltSelect, width: 160 }} />}
                {topluIslem.tip === "stok_sifirla" && <input type="number" placeholder="Stok adedi" value={topluIslem.deger} onChange={e => setTopluIslem({ ...topluIslem, deger: e.target.value })} style={{ ...fltSelect, width: 130 }} />}
                {topluIslem.tip === "etiket" && <select value={topluIslem.etiket} onChange={e => setTopluIslem({ ...topluIslem, etiket: e.target.value })} style={fltSelect}><option value="">Etiket Seçin</option><option value="yeni">🆕 Yeni</option><option value="indirim">💥 İndirim</option><option value="cok-satan">⭐ Çok Satan</option><option value="kampanya">🏷️ Kampanya</option><option value="son-stok">⚠️ Son Stok</option><option value="resmi-distributor">🏛️ Resmi Distribütör</option></select>}
                <button onClick={topluIslemUygula} disabled={seciliUrunler.length === 0} style={{ ...btn(seciliUrunler.length === 0 ? "#ccc" : topluIslem.tip === "sil" ? "#C62828" : "#E8845A"), padding: "9px 18px" }}>
                  {topluIslem.tip === "sil" ? "🗑️ Seçilileri Sil" : "✅ Uygula"}
                </button>
                {seciliUrunler.length > 0 && <button onClick={() => setSeciliUrunler([])} style={{ ...btn("#888"), padding: "9px 14px", fontSize: 12 }}>✕ Seçimi Temizle</button>}
              </div>
            </div>

            {/* ÜRÜN TABLOSU */}
            <div style={{ background: "white", borderRadius: 18, boxShadow: "0 4px 16px rgba(92,61,46,0.06)", overflow: "hidden" }}>
              <div style={{ padding: "12px 18px", borderBottom: "1px solid #F0E8E0", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <button onClick={() => setSeciliUrunler(urunler.map(u => u.id))} style={{ ...btn("#5C3D2E"), padding: "6px 12px", fontSize: 11 }}>Tümünü Seç</button>
                  <span style={{ fontSize: 12, color: "#5C3D2E", opacity: 0.5 }}>Sayfa {sayfaNo + 1}/{Math.max(1, toplamSayfa)} — {toplamUrun} ürün</span>
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <button onClick={() => { setSayfaNo(0); urunleriYukle(0, aramaMetni, filtreler); }} disabled={sayfaNo === 0} style={{ ...btn("#5C3D2E"), padding: "6px 12px", fontSize: 12, opacity: sayfaNo === 0 ? 0.4 : 1 }}>« İlk</button>
                  <button onClick={() => { const p = sayfaNo - 1; setSayfaNo(p); urunleriYukle(p, aramaMetni, filtreler); }} disabled={sayfaNo === 0} style={{ ...btn("#5C3D2E"), padding: "6px 12px", fontSize: 12, opacity: sayfaNo === 0 ? 0.4 : 1 }}>← Önceki</button>
                  <button onClick={() => { const p = sayfaNo + 1; setSayfaNo(p); urunleriYukle(p, aramaMetni, filtreler); }} disabled={sayfaNo >= toplamSayfa - 1} style={{ ...btn("#5C3D2E"), padding: "6px 12px", fontSize: 12, opacity: sayfaNo >= toplamSayfa - 1 ? 0.4 : 1 }}>Sonraki →</button>
                  <button onClick={() => { const p = toplamSayfa - 1; setSayfaNo(p); urunleriYukle(p, aramaMetni, filtreler); }} disabled={sayfaNo >= toplamSayfa - 1} style={{ ...btn("#5C3D2E"), padding: "6px 12px", fontSize: 12, opacity: sayfaNo >= toplamSayfa - 1 ? 0.4 : 1 }}>Son »</button>
                </div>
              </div>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 760 }}>
                  <thead>
                    <tr style={{ background: "#FAF5EF" }}>
                      <th style={{ padding: "10px 12px", width: 40, textAlign: "center" }}>
                        <input type="checkbox" onChange={e => setSeciliUrunler(e.target.checked ? urunler.map(u => u.id) : [])} checked={seciliUrunler.length === urunler.length && urunler.length > 0} />
                      </th>
                      <th style={{ padding: "10px 8px", width: 52 }}></th>
                      {["ÜRÜN", "FİYAT", "İNDİRİMLİ", "STOK", "KATEGORİ", "MARKA", "ETİKET", "DURUM", "⭐ ÖNCELİKLİ", "İŞLEM"].map(h => (
                        <th key={h} style={{ padding: "10px 10px", textAlign: "left", fontSize: 10, fontWeight: 700, color: "#5C3D2E", opacity: 0.5, letterSpacing: 0.5, whiteSpace: "nowrap" }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {urunler.length === 0 ? (
                      <tr><td colSpan={12} style={{ textAlign: "center", padding: "48px 0", opacity: 0.4 }}>
                        <div style={{ fontSize: 40, marginBottom: 12 }}>🔍</div>
                        <div>Ürün bulunamadı</div>
                        {filtrelerAktif && <button onClick={filtreleriTemizle} style={{ ...btn("#E8845A"), marginTop: 12, fontSize: 12, padding: "8px 16px" }}>Filtreleri Temizle</button>}
                      </td></tr>
                    ) : urunler.map(urun => (
                      <tr key={urun.id} style={{ borderBottom: "1px solid #F5EFE8", background: seciliUrunler.includes(urun.id) ? "#FFF8F4" : "white" }}
                        onMouseEnter={e => { if (!seciliUrunler.includes(urun.id)) e.currentTarget.style.background = "#FDFAF7"; }}
                        onMouseLeave={e => { e.currentTarget.style.background = seciliUrunler.includes(urun.id) ? "#FFF8F4" : "white"; }}>
                        <td style={{ padding: "8px 12px", textAlign: "center" }}>
                          <input type="checkbox" checked={seciliUrunler.includes(urun.id)} onChange={e => setSeciliUrunler(e.target.checked ? [...seciliUrunler, urun.id] : seciliUrunler.filter(id => id !== urun.id))} />
                        </td>
                        <td style={{ padding: "6px 8px" }}>
                          {urun.resim_url ? <Image src={urun.resim_url} alt="" width={44} height={44} style={{ objectFit: "contain", borderRadius: 8, background: "#FDF6EE" }} />
                            : <div style={{ width: 44, height: 44, background: "#FDF6EE", borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18 }}>🐾</div>}
                        </td>
                        <td style={{ padding: "8px 10px", maxWidth: 220 }}>
                          {/* TAM AD gösterilir (kısaltma YOK): "…12 Adet", "…2x10 Kg" gibi
                              paket bilgisi adın SONUNDA olduğu için kısaltmak fiyatı
                              anlamsız gösteriyordu (₺5.010'luk "konserve" aslında 24'lü koli). */}
                          <Link href={`/urun/${urun.slug}`} target="_blank" style={{ fontWeight: 600, color: "#2C1A0E", lineHeight: 1.35, textDecoration: "none", display: "block", wordBreak: "break-word" }} title={urun.ad || "Ürün sayfasını aç"}>
                            {urun.ad}
                          </Link>
                          <div style={{ fontSize: 10, opacity: 0.35, marginTop: 2 }}>ID:{urun.id}</div>
                        </td>
                        <td style={{ padding: "8px 10px", whiteSpace: "nowrap" }}>
                          {inlineEdit?.id === urun.id && inlineEdit?.alan === "fiyat" ? (
                            <div style={{ display: "flex", gap: 4 }}>
                              <input type="number" step="0.01" value={inlineEdit?.deger ?? ""} onChange={e => { if (inlineEdit) setInlineEdit({ id: inlineEdit!.id, alan: inlineEdit!.alan, deger: e.target.value }); }} onKeyDown={e => { if (e.key === "Enter") inlineKaydet(); if (e.key === "Escape") setInlineEdit(null); }} autoFocus style={{ width: 80, padding: "4px 6px", border: "2px solid #E8845A", borderRadius: 6, fontSize: 12, outline: "none" }} />
                              <button onClick={inlineKaydet} style={{ background: "#E8845A", color: "white", border: "none", borderRadius: 6, padding: "4px 8px", fontSize: 11, cursor: "pointer" }}>✓</button>
                              <button onClick={() => setInlineEdit(null)} style={{ background: "#eee", border: "none", borderRadius: 6, padding: "4px 6px", fontSize: 11, cursor: "pointer" }}>✕</button>
                            </div>
                          ) : (
                            <span onClick={() => setInlineEdit({ id: urun.id, alan: "fiyat", deger: String(urun.fiyat) })} style={{ fontWeight: 700, color: "#5C3D2E", cursor: "pointer", borderBottom: "1px dashed #ccc" }} title="Hızlı düzenle">
                              ₺{parseFloat(String(urun.fiyat)).toFixed(2)}
                            </span>
                          )}
                        </td>
                        <td style={{ padding: "8px 10px", whiteSpace: "nowrap" }}>
                          {inlineEdit?.id === urun.id && inlineEdit?.alan === "indirimli_fiyat" ? (
                            <div style={{ display: "flex", gap: 4 }}>
                              <input type="number" step="0.01" value={inlineEdit?.deger ?? ""} onChange={e => { if (inlineEdit) setInlineEdit({ id: inlineEdit!.id, alan: inlineEdit!.alan, deger: e.target.value }); }} onKeyDown={e => { if (e.key === "Enter") inlineKaydet(); if (e.key === "Escape") setInlineEdit(null); }} autoFocus style={{ width: 80, padding: "4px 6px", border: "2px solid #E8845A", borderRadius: 6, fontSize: 12, outline: "none" }} />
                              <button onClick={inlineKaydet} style={{ background: "#E8845A", color: "white", border: "none", borderRadius: 6, padding: "4px 8px", fontSize: 11, cursor: "pointer" }}>✓</button>
                              <button onClick={() => setInlineEdit(null)} style={{ background: "#eee", border: "none", borderRadius: 6, padding: "4px 6px", fontSize: 11, cursor: "pointer" }}>✕</button>
                            </div>
                          ) : (
                            <div onClick={() => setInlineEdit({ id: urun.id, alan: "indirimli_fiyat", deger: String(urun.indirimli_fiyat || "") })} style={{ cursor: "pointer" }} title="Hızlı düzenle">
                              {urun.indirimli_fiyat ? (
                                <div>
                                  <span style={{ fontWeight: 700, color: "#E8845A", borderBottom: "1px dashed #ccc" }}>₺{parseFloat(String(urun.indirimli_fiyat)).toFixed(2)}</span>
                                  <span style={{ background: "#FFEBEE", color: "#C62828", fontSize: 9, fontWeight: 700, borderRadius: 4, padding: "1px 4px", marginLeft: 4 }}>
                                    %{Math.round((1 - parseFloat(String(urun.indirimli_fiyat)) / parseFloat(String(urun.fiyat))) * 100)}
                                  </span>
                                </div>
                              ) : <span style={{ color: "#ccc", borderBottom: "1px dashed #eee" }}>—</span>}
                            </div>
                          )}
                        </td>
                        <td style={{ padding: "8px 10px" }}>
                          {inlineEdit?.id === urun.id && inlineEdit?.alan === "stok" ? (
                            <div style={{ display: "flex", gap: 4 }}>
                              <input type="number" value={inlineEdit?.deger ?? ""} onChange={e => { if (inlineEdit) setInlineEdit({ id: inlineEdit!.id, alan: inlineEdit!.alan, deger: e.target.value }); }} onKeyDown={e => { if (e.key === "Enter") inlineKaydet(); if (e.key === "Escape") setInlineEdit(null); }} autoFocus style={{ width: 60, padding: "4px 6px", border: "2px solid #E8845A", borderRadius: 6, fontSize: 12, outline: "none" }} />
                              <button onClick={inlineKaydet} style={{ background: "#E8845A", color: "white", border: "none", borderRadius: 6, padding: "4px 8px", fontSize: 11, cursor: "pointer" }}>✓</button>
                              <button onClick={() => setInlineEdit(null)} style={{ background: "#eee", border: "none", borderRadius: 6, padding: "4px 6px", fontSize: 11, cursor: "pointer" }}>✕</button>
                            </div>
                          ) : (
                            <span onClick={() => setInlineEdit({ id: urun.id, alan: "stok", deger: String(urun.stok) })}
                              style={{ background: Number(urun.stok) > 10 ? "#E8F5E9" : Number(urun.stok) > 0 ? "#FFF8E1" : "#FFEBEE", color: Number(urun.stok) > 10 ? "#2E7D32" : Number(urun.stok) > 0 ? "#E65100" : "#C62828", padding: "3px 9px", borderRadius: 50, fontSize: 12, fontWeight: 700, cursor: "pointer" }}
                              title="Hızlı düzenle">
                              {urun.stok}
                            </span>
                          )}
                        </td>
                        <td style={{ padding: "8px 10px", fontSize: 12, color: "#5C3D2E", opacity: 0.65 }}>
                          {urun.kategoriler?.slug
                            ? <Link href={`/kategori/${urun.kategoriler.slug}`} target="_blank" style={{ color: "#5C3D2E", textDecoration: "none", borderBottom: "1px dashed #ccc" }} title="Kategori sayfasını aç">{urun.kategoriler.ad}</Link>
                            : "—"}
                        </td>
                        <td style={{ padding: "8px 10px", fontSize: 12, color: "#5C3D2E", opacity: 0.65 }}>{urun.markalar?.ad || "—"}</td>
                        <td style={{ padding: "8px 10px" }}>
                          {urun.etiket && etiketRenk[urun.etiket] ? (
                            <span style={{ background: etiketRenk[urun.etiket].bg, color: etiketRenk[urun.etiket].color, padding: "2px 8px", borderRadius: 50, fontSize: 10, fontWeight: 700 }}>{urun.etiket}</span>
                          ) : urun.etiket ? <span style={{ background: "#F0EBE3", color: "#5C3D2E", padding: "2px 8px", borderRadius: 50, fontSize: 10, fontWeight: 700 }}>{urun.etiket}</span> : null}
                        </td>
                        <td style={{ padding: "8px 10px" }}>
                          <button onClick={() => aktifToggle(urun.id, urun.aktif)} style={{ background: urun.aktif ? "#E8F5E9" : "#FFEBEE", color: urun.aktif ? "#2E7D32" : "#C62828", border: "none", padding: "3px 10px", borderRadius: 50, fontSize: 11, fontWeight: 700, cursor: "pointer" }}>
                            {urun.aktif ? "Aktif" : "Pasif"}
                          </button>
                        </td>
                        <td style={{ padding: "8px 10px" }}>
                          <button onClick={() => oncelikliToggle(urun.id, !!urun.oncelikli)} title={urun.oncelikli ? "Öncelikli — Google Ads'te yüksek bidle gösteriliyor" : "Öncelikli yap"}
                            style={{ background: urun.oncelikli ? "#FFF3E0" : "#F5F5F5", color: urun.oncelikli ? "#E65100" : "#999", border: "none", padding: "3px 10px", borderRadius: 50, fontSize: 14, fontWeight: 700, cursor: "pointer" }}>
                            {urun.oncelikli ? "⭐" : "☆"}
                          </button>
                        </td>
                        <td style={{ padding: "8px 10px" }}>
                          <div style={{ display: "flex", gap: 5 }}>
                            <button onClick={() => setDuzenleUrun({ ...urun })} style={{ background: "#FDF6EE", border: "2px solid #E8D5B7", borderRadius: 8, padding: "5px 10px", fontSize: 12, cursor: "pointer", fontWeight: 600, color: "#5C3D2E" }}>✏️ Düzenle</button>
                            <button onClick={() => urunSil(urun.id)} style={{ background: "#FFEBEE", border: "none", borderRadius: 8, padding: "5px 9px", fontSize: 13, cursor: "pointer", color: "#C62828" }}>🗑️</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {toplamSayfa > 1 && (() => {
                // Pencereli pagination: aktif sayfa etrafinda kayan 7'li pencere.
                // Plus ilk + son sayfa buton, onceki/sonraki, atlanan araliklar
                // icin "..." gosterilir. Onceki versiyonda Math.min(toplamSayfa,10)
                // ile sadece 1-10 butonu vardi, 10. sayfadan sonra navigasyon
                // imkansizdi.
                const pencereYari = 3;
                let pStart = Math.max(0, sayfaNo - pencereYari);
                let pEnd   = Math.min(toplamSayfa - 1, sayfaNo + pencereYari);
                // Pencere küçükse kenardan doldur
                if (pEnd - pStart < pencereYari * 2) {
                  if (pStart === 0) pEnd = Math.min(toplamSayfa - 1, pencereYari * 2);
                  if (pEnd === toplamSayfa - 1) pStart = Math.max(0, toplamSayfa - 1 - pencereYari * 2);
                }
                const sayfaButonu = (i: number) => (
                  <button key={i} onClick={() => { setSayfaNo(i); urunleriYukle(i, aramaMetni, filtreler); }}
                    style={{ ...btn(sayfaNo === i ? "#E8845A" : "#E8D5B7"), color: sayfaNo === i ? "white" : "#5C3D2E", padding: "6px 12px", fontSize: 12, minWidth: 36 }}>
                    {i + 1}
                  </button>
                );
                const ayrac = (key: string) => (
                  <span key={key} style={{ padding: "6px 4px", fontSize: 12, color: "#5C3D2E", opacity: 0.5 }}>…</span>
                );
                const pencere: React.ReactNode[] = [];
                for (let i = pStart; i <= pEnd; i++) pencere.push(sayfaButonu(i));
                return (
                  <div style={{ padding: "14px 18px", borderTop: "1px solid #F0E8E0", display: "flex", justifyContent: "center", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <button onClick={() => { if (sayfaNo > 0) { setSayfaNo(sayfaNo - 1); urunleriYukle(sayfaNo - 1, aramaMetni, filtreler); } }}
                      disabled={sayfaNo === 0}
                      style={{ ...btn("#E8D5B7"), color: "#5C3D2E", padding: "6px 12px", fontSize: 12, opacity: sayfaNo === 0 ? 0.4 : 1, cursor: sayfaNo === 0 ? "not-allowed" : "pointer" }}>← Önceki</button>
                    {pStart > 0 && sayfaButonu(0)}
                    {pStart > 1 && ayrac("baslangic")}
                    {pencere}
                    {pEnd < toplamSayfa - 2 && ayrac("son")}
                    {pEnd < toplamSayfa - 1 && sayfaButonu(toplamSayfa - 1)}
                    <button onClick={() => { if (sayfaNo < toplamSayfa - 1) { setSayfaNo(sayfaNo + 1); urunleriYukle(sayfaNo + 1, aramaMetni, filtreler); } }}
                      disabled={sayfaNo >= toplamSayfa - 1}
                      style={{ ...btn("#E8D5B7"), color: "#5C3D2E", padding: "6px 12px", fontSize: 12, opacity: sayfaNo >= toplamSayfa - 1 ? 0.4 : 1, cursor: sayfaNo >= toplamSayfa - 1 ? "not-allowed" : "pointer" }}>Sonraki →</button>
                    <span style={{ marginLeft: 12, fontSize: 11, color: "#5C3D2E", opacity: 0.5 }}>{sayfaNo + 1} / {toplamSayfa}</span>
                  </div>
                );
              })()}
            </div>
            <div style={{ marginTop: 8, fontSize: 11, color: "#5C3D2E", opacity: 0.45, textAlign: "center" }}>💡 Fiyat, indirimli fiyat ve stok hücrelerine tıklayarak hızlı düzenleme yapabilirsiniz</div>
          </div>
        )}

        {/* ── STOK TAKİBİ ──────────────────────────────────────────────────── */}
        {aktifSayfa === "stok" && (
          <div>
            <h1 style={{ fontFamily: "Georgia,serif", fontSize: 24, fontWeight: 700, color: "#2C1A0E", marginBottom: 20 }}>📉 Stok Takibi</h1>
            <div style={{ display: "grid", gridTemplateColumns: mobil ? "1fr 1fr" : "repeat(4,1fr)", gap: 16, marginBottom: 24 }}>
              {[
                { label: "Toplam Aktif Ürün", deger: stokIstatistik.toplam_aktif, renk: "#8BAF8E", bg: "#F1F8F2", icon: "📦" },
                { label: "Stok Tükendi", deger: stokIstatistik.stok_yok, renk: "#C62828", bg: "#FFEBEE", icon: "❌" },
                { label: "Kritik Stok (1–5)", deger: stokIstatistik.kritik, renk: "#E65100", bg: "#FFF3E0", icon: "⚠️" },
                { label: "Düşük Stok (6–10)", deger: stokIstatistik.dusuk, renk: "#F57F17", bg: "#FFF9C4", icon: "📉" },
              ].map((k, i) => (
                <div key={i} style={{ background: k.bg, borderRadius: 18, padding: 20, border: `2px solid ${k.renk}22` }}>
                  <div style={{ fontSize: 26, marginBottom: 8 }}>{k.icon}</div>
                  <div style={{ fontFamily: "Georgia,serif", fontSize: 34, fontWeight: 700, color: k.renk }}>{k.deger}</div>
                  <div style={{ fontSize: 12, color: "#5C3D2E", opacity: 0.7, marginTop: 4 }}>{k.label}</div>
                </div>
              ))}
            </div>
            <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
              {([
                ["tukendi", "❌ Stok Yok", stokIstatistik.stok_yok],
                ["kritik", "⚠️ Kritik (1–5)", stokIstatistik.kritik],
                ["dusuk", "📉 Düşük (6–10)", stokIstatistik.dusuk],
              ] as [typeof stokFiltreTip, string, number][]).map(([tip, lbl, sayi]) => (
                <button key={tip} onClick={() => { setStokFiltreTip(tip); stokTakibiYukle(tip); }}
                  style={{ ...btn(stokFiltreTip === tip ? "#E8845A" : "#E8D5B7"), color: stokFiltreTip === tip ? "white" : "#5C3D2E", padding: "9px 20px", fontSize: 13 }}>
                  {lbl} {sayi > 0 && <span style={{ marginLeft: 6, background: stokFiltreTip === tip ? "rgba(255,255,255,0.3)" : "#E8845A", color: "white", borderRadius: 50, fontSize: 10, padding: "1px 7px" }}>{sayi}</span>}
                </button>
              ))}
              <button onClick={() => stokTakibiYukle(stokFiltreTip)} style={{ ...btn("#5C3D2E"), padding: "9px 16px", fontSize: 12 }}>🔄 Yenile</button>
            </div>
            <div style={{ background: "white", borderRadius: 18, boxShadow: "0 4px 16px rgba(92,61,46,0.06)", overflow: "hidden" }}>
              {yukleniyor ? (
                <div style={{ textAlign: "center", padding: "60px 0", opacity: 0.5 }}>⏳ Yükleniyor...</div>
              ) : dusukStokUrunler.length === 0 ? (
                <div style={{ textAlign: "center", padding: "60px 0" }}>
                  <div style={{ fontSize: 48, marginBottom: 12 }}>✅</div>
                  <div style={{ fontSize: 16, color: "#8BAF8E", fontWeight: 600 }}>Bu kategoride sorun yok!</div>
                </div>
              ) : (
                <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 680 }}>
                  <thead>
                    <tr style={{ background: "#FAF5EF" }}>
                      {["", "ÜRÜN ADI", "KATEGORİ", "MARKA", "MEVCUT STOK", "DURUM", "HIZLI GÜNCELLE"].map(h => (
                        <th key={h} style={{ padding: "12px", textAlign: "left", fontSize: 10, fontWeight: 700, color: "#5C3D2E", opacity: 0.5 }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {dusukStokUrunler.map(urun => (
                      <tr key={urun.id} style={{ borderBottom: "1px solid #F5EFE8" }}>
                        <td style={{ padding: "8px 12px" }}>
                          {urun.resim_url ? <Image src={urun.resim_url} alt="" width={44} height={44} style={{ objectFit: "contain", borderRadius: 8, background: "#FDF6EE" }} />
                            : <div style={{ width: 44, height: 44, background: "#FDF6EE", borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18 }}>🐾</div>}
                        </td>
                        <td style={{ padding: "8px 12px" }}>
                          <div style={{ fontWeight: 600, color: "#2C1A0E", lineHeight: 1.35, wordBreak: "break-word" }} title={urun.ad || ""}>{urun.ad}</div>
                          <div style={{ fontSize: 10, opacity: 0.4, marginTop: 2 }}>ID:{urun.id}</div>
                        </td>
                        <td style={{ padding: "8px 12px", fontSize: 12, opacity: 0.6 }}>{urun.kategoriler?.ad || "—"}</td>
                        <td style={{ padding: "8px 12px", fontSize: 12, opacity: 0.6 }}>{urun.markalar?.ad || "—"}</td>
                        <td style={{ padding: "8px 12px" }}>
                          <span style={{ background: urun.stok === 0 ? "#FFEBEE" : Number(urun.stok) <= 5 ? "#FFF3E0" : "#FFF9C4", color: urun.stok === 0 ? "#C62828" : Number(urun.stok) <= 5 ? "#E65100" : "#F57F17", padding: "4px 12px", borderRadius: 50, fontSize: 14, fontWeight: 700 }}>
                            {urun.stok}
                          </span>
                        </td>
                        <td style={{ padding: "8px 12px" }}>
                          <button onClick={() => aktifToggle(urun.id, urun.aktif)} style={{ background: urun.aktif ? "#E8F5E9" : "#FFEBEE", color: urun.aktif ? "#2E7D32" : "#C62828", border: "none", padding: "3px 10px", borderRadius: 50, fontSize: 11, fontWeight: 700, cursor: "pointer" }}>
                            {urun.aktif ? "Aktif" : "Pasif"}
                          </button>
                        </td>
                        <td style={{ padding: "8px 12px" }}>
                          {stokInline?.id === urun.id ? (
                            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                              <input type="number" value={stokInline?.deger ?? ""} onChange={e => { if (stokInline) setStokInline({ id: stokInline.id, deger: e.target.value }); }} autoFocus
                                onKeyDown={e => { if (e.key === "Enter") stokInlineKaydet(); if (e.key === "Escape") setStokInline(null); }}
                                style={{ width: 80, padding: "6px 10px", border: "2px solid #E8845A", borderRadius: 8, fontSize: 13, outline: "none" }} />
                              <button onClick={stokInlineKaydet} style={{ ...btn(), padding: "6px 14px", fontSize: 12 }}>✓ Kaydet</button>
                              <button onClick={() => setStokInline(null)} style={{ ...btn("#888"), padding: "6px 10px", fontSize: 12 }}>✕</button>
                            </div>
                          ) : (
                            <div style={{ display: "flex", gap: 6 }}>
                              <button onClick={() => setStokInline({ id: urun.id, deger: String(urun.stok) })} style={{ background: "#FDF6EE", border: "2px solid #E8D5B7", borderRadius: 8, padding: "6px 14px", fontSize: 12, cursor: "pointer", fontWeight: 600, color: "#5C3D2E" }}>
                                ✏️ Stok Gir
                              </button>
                              <button onClick={() => setDuzenleUrun({ ...urun })} style={{ background: "#F0EBE3", border: "none", borderRadius: 8, padding: "6px 10px", fontSize: 12, cursor: "pointer", color: "#5C3D2E" }}>
                                Tam Düzenle
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── SİPARİŞLER ───────────────────────────────────────────────────── */}
        {aktifSayfa === "siparisler" && (
          <div>
            <h1 style={{ fontFamily: "Georgia,serif", fontSize: 24, fontWeight: 700, color: "#2C1A0E", marginBottom: 20 }}>Sipariş Yönetimi</h1>
            <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
              {([["", "Tümü"], ["beklemede", "⏳ Beklemede"], ["hazirlaniyor", "🔧 Hazırlanıyor"], ["kargoda", "🚚 Kargoda"], ["tamamlandi", "✅ Tamamlandı"], ["iptal", "❌ İptal"]] as [string, string][]).map(([val, lbl]) => (
                <button key={val} onClick={() => { setSiparisDurumFiltre(val); siparisleriYukle(val); }}
                  style={{ ...btn(siparisDurumFiltre === val ? "#E8845A" : "#E8D5B7"), color: siparisDurumFiltre === val ? "white" : "#5C3D2E", padding: "8px 16px", fontSize: 12 }}>
                  {lbl}
                </button>
              ))}
            </div>

            {/* Tüm geçmiş siparişler yüklendiği için arama: sipariş no, ad/soyad,
                e-posta veya telefon. Türkçe büyük/küçük harf duyarsız (İ/ı). */}
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 16 }}>
              <input
                value={siparisArama}
                onChange={e => setSiparisArama(e.target.value)}
                placeholder="🔍 Sipariş no, ad, e-posta veya telefon ara..."
                style={{ flex: 1, minWidth: 240, padding: "11px 14px", border: "2px solid #E8D5B7", borderRadius: 10, fontSize: 14, outline: "none", fontFamily: "inherit", color: "#5C3D2E", background: "white" }}
              />
              <span style={{ fontSize: 13, color: "#5C3D2E", opacity: 0.6, whiteSpace: "nowrap" }}>
                {siparisArama ? `${gosterilenSiparisler.length} / ${siparisler.length}` : `${siparisler.length}`} sipariş
              </span>
              {siparisArama && (
                <button onClick={() => setSiparisArama("")} style={{ ...btn("#E8D5B7"), color: "#5C3D2E", padding: "8px 14px", fontSize: 12 }}>Temizle</button>
              )}
            </div>

            {siparisKesildi && (
              <div style={{ background: "#FFF8E1", border: "1.5px dashed #F9A825", borderRadius: 12, padding: "10px 14px", fontSize: 12, color: "#5C3D2E", marginBottom: 16 }}>
                ⚠️ Kayıt sayısı tavana ulaştı — en eski siparişler bu listeye girmemiş olabilir.
              </div>
            )}

            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {gosterilenSiparisler.length === 0 ? (
                <div style={{ background: "white", borderRadius: 18, padding: "60px 0", textAlign: "center", opacity: 0.4 }}>
                  <div style={{ fontSize: 48, marginBottom: 12 }}>📭</div>
                  <div style={{ fontSize: 16 }}>{siparisArama ? "Aramanıza uyan sipariş yok" : "Bu durumda sipariş yok"}</div>
                </div>
              ) : gosterilenSiparisler.map(sp => (
                <div key={sp.id} style={{ background: "white", borderRadius: 18, boxShadow: "0 4px 16px rgba(92,61,46,0.06)", overflow: "hidden" }}>
                  {/* Sipariş başlık */}
                  <div style={{ padding: "14px 20px", background: "#FAF5EF", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <span style={{ fontFamily: "Georgia,serif", fontSize: 16, fontWeight: 700, color: "#5C3D2E" }}>#{sp.siparis_no}</span>
                      <span style={{ fontSize: 12, opacity: 0.5 }}>{new Date(sp.created_at).toLocaleString("tr-TR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                      <span style={{ background: odemeRozet(sp.odeme_yontemi).arka, color: odemeRozet(sp.odeme_yontemi).yazi, padding: "2px 9px", borderRadius: 50, fontSize: 11, fontWeight: 700 }}>
                        {odemeRozet(sp.odeme_yontemi).etiket}
                      </span>
                      {/* Müşterinin seçtiği kargo firması — paketi bu firmayla gönder (12 Kas 2026) */}
                      {sp.kargo_firmasi && (
                        <span title={`Müşterinin seçtiği kargo${sp.kargo_ucreti != null ? ` · ₺${Number(sp.kargo_ucreti).toFixed(2)}` : ""}`}
                          style={{ background: sp.kargo_firmasi === "yurtici" ? "#E3F2FD" : "#FFF3E0", color: sp.kargo_firmasi === "yurtici" ? "#1565C0" : "#E65100", padding: "2px 9px", borderRadius: 50, fontSize: 11, fontWeight: 700 }}>
                          🚚 {KARGO_FIRMALARI[kargoFirmasiCoz(sp.kargo_firmasi)].ad}
                        </span>
                      )}
                      <span style={{ background: (({ beklemede: "#FFF3E0", hazirlaniyor: "#E3F2FD", kargoda: "#E8F5E9", tamamlandi: "#F3E5F5", iptal: "#FFEBEE" }) as Record<string, string>)[sp.durum ?? ""] || "#F5F5F5", color: (({ beklemede: "#E65100", hazirlaniyor: "#1565C0", kargoda: "#2E7D32", tamamlandi: "#6A1B9A", iptal: "#C62828" }) as Record<string, string>)[sp.durum ?? ""] || "#666", padding: "2px 9px", borderRadius: 50, fontSize: 11, fontWeight: 700 }}>
                        {sp.durum || "beklemede"}
                      </span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                      <span style={{ fontFamily: "Georgia,serif", fontSize: 20, fontWeight: 700, color: "#E8845A" }}>₺{parseFloat(String(sp.toplam || 0)).toFixed(2)}</span>
                      {/* ── DÜZELTİLMİŞ DETAY BUTONU ── */}
                      <button
                        onClick={async () => {
                          if (acikSiparisId === sp.id) {
                            setAcikSiparisId(null);
                            return;
                          }
                          setAcikSiparisId(sp.id);
                          // Her açılışta cache'i temizleyip taze veri çek
                          setSiparisKalemleri(prev => {
                            const y = { ...prev };
                            delete y[sp.id];
                            return y;
                          });
                          await siparisKalemleriniYukle(sp.id);
                        }}
                        style={{ background: "none", border: "2px solid #E8D5B7", borderRadius: 8, padding: "5px 12px", fontSize: 12, cursor: "pointer", color: "#5C3D2E", fontWeight: 600 }}>
                        {kalemYukleniyor === sp.id ? "⏳ Yükleniyor..." : acikSiparisId === sp.id ? "▲ Kapat" : "▼ Detay"}
                      </button>
                    </div>
                  </div>

                  {/* Sipariş detay (açılır) */}
                  {acikSiparisId === sp.id && (
                    <div style={{ padding: "18px 20px" }}>
                      <div style={{ display: "grid", gridTemplateColumns: mobil ? "1fr" : "1fr 1fr 1fr", gap: 12, marginBottom: 16 }}>
                        <div style={{ background: "#FDF6EE", borderRadius: 12, padding: "12px 16px", color: "#5C3D2E" }}>
                          <div style={{ fontSize: 10, fontWeight: 700, opacity: 0.6, marginBottom: 6, textTransform: "uppercase" }}>Müşteri Bilgileri</div>
                          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 2, color: "#2C1A0E" }}>{sp.ad} {sp.soyad}</div>
                          <div style={{ fontSize: 12, color: "#5C3D2E", opacity: 0.85 }}>{sp.email}</div>
                          <div style={{ fontSize: 12, color: "#5C3D2E", opacity: 0.85 }}>{sp.telefon}</div>
                        </div>
                        <div style={{ background: "#FDF6EE", borderRadius: 12, padding: "12px 16px", color: "#5C3D2E" }}>
                          <div style={{ fontSize: 10, fontWeight: 700, opacity: 0.6, marginBottom: 6, textTransform: "uppercase" }}>Teslimat Adresi</div>
                          <div style={{ fontSize: 13, color: "#2C1A0E" }}>{sp.adres}</div>
                          <div style={{ fontSize: 13, fontWeight: 600, marginTop: 2, color: "#2C1A0E" }}>{sp.sehir}</div>
                        </div>
                        <div style={{ background: "#FDF6EE", borderRadius: 12, padding: "12px 16px", color: "#5C3D2E" }}>
                          <div style={{ fontSize: 10, fontWeight: 700, opacity: 0.6, marginBottom: 6, textTransform: "uppercase" }}>Kargo Takip No</div>
                          <input type="text" autoComplete="off" placeholder="Takip numarası girin..."
                            defaultValue={sp.kargo_takip || ""}
                            onBlur={async e => { if (e.target.value !== sp.kargo_takip) { const s = await siparisGuncelle(sp.id, { kargo_takip: e.target.value }); goster(s.ok ? "✅ Takip no kaydedildi" + mailNotu(s.mail) : "❌ Takip no kaydedilemedi"); } }}
                            style={{ width: "100%", padding: "8px 12px", border: "2px solid #E8D5B7", borderRadius: 8, fontSize: 13, outline: "none", fontFamily: "inherit", boxSizing: "border-box" as const, background: "white", color: "#2C1A0E" }} />
                        </div>
                      </div>

                      {/* ── DÜZELTİLMİŞ SİPARİŞ KALEMLERİ ── */}
                      <div style={{ background: "#F8F4F0", borderRadius: 12, padding: 14, marginBottom: 14 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, opacity: 0.5, marginBottom: 10, textTransform: "uppercase", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <span>Sipariş İçeriği</span>
                          {sp.id in siparisKalemleri && (
                            <span style={{ background: "#E8845A", color: "white", borderRadius: 50, fontSize: 10, padding: "2px 8px", fontWeight: 700 }}>
                              {siparisKalemleri[sp.id].length} kalem
                            </span>
                          )}
                        </div>

                        {/* Yükleniyor durumu */}
                        {kalemYukleniyor === sp.id && (
                          <div style={{ textAlign: "center", padding: "20px 0", fontSize: 13, opacity: 0.5 }}>⏳ Kalemler yükleniyor...</div>
                        )}

                        {/* Kalem yok uyarısı */}
                        {kalemYukleniyor !== sp.id && sp.id in siparisKalemleri && siparisKalemleri[sp.id].length === 0 && (
                          <div style={{ textAlign: "center", padding: "20px 0", fontSize: 13, opacity: 0.5 }}>
                            <div style={{ fontSize: 28, marginBottom: 8 }}>⚠️</div>
                            <div>Bu sipariş için kalem bulunamadı.</div>
                            <div style={{ fontSize: 11, marginTop: 4, opacity: 0.7 }}>siparis_id: {sp.id} — Supabase tablosunu kontrol edin.</div>
                          </div>
                        )}

                        {/* ── DÜZELTİLMİŞ KALEMLER ── */}
                        {kalemYukleniyor !== sp.id && sp.id in siparisKalemleri && siparisKalemleri[sp.id].length > 0 && (
                          <>
                            {siparisKalemleri[sp.id].map((kalem, ki) => {
                              // Düzeltilmiş ürün bilgisi alma
                              const urunAdi = kalem.urunler?.ad || kalem.urun_adi || kalem.ad || kalem.name || "Ürün";
                              const adet = kalem.adet || kalem.miktar || kalem.quantity || 1;
                              // price/fiyat BİRİM fiyattır (sepet şekli name/price/quantity) → satır
                              // = birim × adet. Eskiden birim satır toplamı sanılıp adede bölünüyordu
                              // (3 × ₺3.699 → "₺3.699 · ₺1.233/adet"). Yalnız toplam_fiyat varsa o satırdır.
                              const birimHam = kalem.fiyat ?? kalem.birim_fiyat ?? kalem.price;
                              const fiyat = birimHam != null ? parseFloat(String(birimHam)) * adet : parseFloat(String(kalem.toplam_fiyat || 0));
                              const resim = kalem.urunler?.resim_url || kalem.resim_url || null;
                              
                              return (
                                <div key={ki} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 0", borderBottom: ki < siparisKalemleri[sp.id].length - 1 ? "1px dashed #E8D5B7" : "none" }}>
                                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                    <div style={{ width: 44, height: 44, background: "white", borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, border: "1px solid #F0E8E0" }}>
                                      {resim
                                        ? <Image src={resim} alt="" width={38} height={38} style={{ objectFit: "contain", borderRadius: 6 }}
                                            onError={e => { (e.target as HTMLImageElement).style.display = "none"; }} />
                                        : <span style={{ fontSize: 20 }}>🐾</span>}
                                    </div>
                                    <div>
                                      <div style={{ fontSize: 13, fontWeight: 600, color: "#2C1A0E" }}>{urunAdi}</div>
                                      <div style={{ fontSize: 11, opacity: 0.5, marginTop: 2 }}>x{adet} adet</div>
                                    </div>
                                  </div>
                                  <div style={{ textAlign: "right" }}>
                                    <div style={{ fontWeight: 700, color: "#5C3D2E", fontSize: 14 }}>₺{fiyat.toFixed(2)}</div>
                                    {adet > 1 && <div style={{ fontSize: 10, opacity: 0.5 }}>₺{(fiyat / adet).toFixed(2)} / adet</div>}
                                  </div>
                                </div>
                              );
                            })}
                            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 12, paddingTop: 10, borderTop: "2px solid #E8D5B7" }}>
                              <div style={{ fontFamily: "Georgia,serif", fontSize: 18, fontWeight: 700, color: "#E8845A" }}>
                                Toplam: ₺{parseFloat(String(sp.toplam || 0)).toFixed(2)}
                              </div>
                            </div>
                          </>
                        )}
                      </div>

                      {/* Durum güncelleme + Baskı */}
                      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                        <select value={sp.durum || "beklemede"} onChange={async e => { const s = await siparisGuncelle(sp.id, { durum: e.target.value }); siparisleriYukle(siparisDurumFiltre); goster(s.ok ? "✅ Sipariş durumu güncellendi" + mailNotu(s.mail) : "❌ Durum güncellenemedi"); }} style={fltSelect}>
                          <option value="beklemede">⏳ Beklemede</option>
                          <option value="hazirlaniyor">🔧 Hazırlanıyor</option>
                          <option value="kargoda">🚚 Kargoda</option>
                          <option value="tamamlandi">✅ Tamamlandı</option>
                          <option value="iptal">❌ İptal</option>
                          <option value="iade">↩️ İade</option>
                        </select>
                        <select value={sp.odeme_durumu || "beklemede"} onChange={async e => {
                          const yeni = e.target.value;
                          // Tahsilatı ADMIN onaylayan yöntemler "ödendi"ye geçince: server'da
                          // stok düş + sadakat puanı + onay maili (idempotent).
                          if (ADMIN_ONAYLI_YONTEMLER.has(String(sp.odeme_yontemi || "")) && yeni === "odendi" && sp.odeme_durumu !== "odendi") {
                            const r = await fetch("/api/admin/havale-onayla", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ siparis_no: sp.siparis_no }) });
                            if (r.ok) { siparisleriYukle(siparisDurumFiltre); goster("✅ Ödeme onaylandı — stok düşüldü, onay maili gönderildi"); }
                            else { goster("❌ Ödeme onaylanamadı"); }
                            return;
                          }
                          const s = await siparisGuncelle(sp.id, { odeme_durumu: yeni }); siparisleriYukle(siparisDurumFiltre); goster(s.ok ? "✅ Ödeme durumu güncellendi" : "❌ Ödeme durumu güncellenemedi");
                        }} style={fltSelect}>
                          <option value="beklemede">⏳ Ödeme Bekliyor</option>
                          <option value="odendi">💳 Ödendi</option>
                          <option value="iptal">❌ İptal</option>
                          <option value="iade">↩️ İade Edildi</option>
                        </select>
                        {sp.durum === "kargoda" && (
                          <button onClick={() => mailiElleGonder(sp.id, "kargo_maili")} title="Müşteriye kargoya verildi e-postasını gönderir"
                            style={{ padding: "8px 14px", border: "2px solid #E8D5B7", background: "white", color: "#5C3D2E", borderRadius: 10, cursor: "pointer", fontSize: 12, fontWeight: 700, fontFamily: "inherit" }}>
                            📧 Kargo e-postası gönder
                          </button>
                        )}
                        <button onClick={() => mailiElleGonder(sp.id, "onay_maili")} title="Müşteriye sipariş onay e-postasını yeniden gönderir"
                          style={{ padding: "8px 14px", border: "2px solid #E8D5B7", background: "white", color: "#5C3D2E", borderRadius: 10, cursor: "pointer", fontSize: 12, fontWeight: 700, fontFamily: "inherit" }}>
                          📧 Onay e-postası gönder
                        </button>
                        <button onClick={() => {
                          // Paketleme fisi HTML'i — hem yeni sekmede acilir (yazdir/PDF
                          // olarak kaydet icin) hem de Blob ile direkt HTML dosyasi
                          // olarak indirilebilir.
                          const kalemleriHtml = (siparisKalemleri[sp.id] || []).map(k => {
                            const ad = k.urunler?.ad || k.urun_adi || k.ad || k.name || "Ürün";
                            const adet = k.adet || k.miktar || k.quantity || 1;
                            // Satır tutarı = birim × adet (kalem listesiyle aynı kural).
                            const birimHam = k.fiyat ?? k.birim_fiyat ?? k.price;
                            const fiyat = birimHam != null ? parseFloat(String(birimHam)) * adet : parseFloat(String(k.toplam_fiyat || 0));
                            return `<div class="row"><span>${ad} x${adet}</span><span>₺${fiyat.toFixed(2)}</span></div>`;
                          }).join("") || "<div class='row'><span>Kalem yok</span><span>—</span></div>";
                          const odemeYazi = odemeRozet(sp.odeme_yontemi).etiket.replace(/^\S+\s/, "");
                          const tutar = parseFloat(String(sp.toplam || 0)).toFixed(2);
                          const fishHtml = `<html><head><meta charset="utf-8"><title>Paketleme Fişi #${sp.siparis_no}</title><style>body{font-family:Arial;padding:20px;max-width:420px}h2{border-bottom:2px solid #333;padding-bottom:8px}.row{display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px dashed #eee;font-size:13px}.total{font-size:18px;font-weight:bold;color:#E8845A;margin-top:12px}@media print{.no-print{display:none}}</style></head><body><h2>🐾 evemama.net — Paketleme Fişi</h2><div class="row"><b>Sipariş No</b><span>#${sp.siparis_no}</span></div><div class="row"><b>Tarih</b><span>${new Date(sp.created_at).toLocaleDateString("tr-TR")}</span></div><div class="row"><b>Müşteri</b><span>${sp.ad} ${sp.soyad}</span></div><div class="row"><b>E-posta</b><span>${sp.email || "-"}</span></div><div class="row"><b>Telefon</b><span>${sp.telefon || "-"}</span></div><div class="row"><b>Adres</b><span>${sp.adres || "-"}, ${sp.sehir || ""}</span></div><div class="row"><b>Ödeme</b><span>${odemeYazi}</span></div>${sp.kargo_firmasi ? `<div class="row"><b>Kargo</b><span>${KARGO_FIRMALARI[kargoFirmasiCoz(sp.kargo_firmasi)].ad}</span></div>` : ""}<hr/>${kalemleriHtml}<div class="total">Toplam: ₺${tutar}</div><br/><div class="no-print" style="display:flex;gap:8px"><button onclick="window.print()" style="padding:8px 14px;border:none;background:#5C3D2E;color:white;border-radius:8px;cursor:pointer;font-size:13px">🖨️ Yazdır / PDF</button></div></body></html>`;
                          const w = window.open("", "_blank");
                          if (!w) return;
                          w.document.write(fishHtml);
                          w.document.close();
                        }} style={{ ...btn("#5C3D2E"), padding: "9px 16px", fontSize: 12 }}>🖨️ Paketleme Fişi</button>
                        <button onClick={() => {
                          // Direkt HTML dosyasi olarak indir — kullanici sonra
                          // tarayicida acip Yazdir > PDF olarak kaydet diyebilir.
                          const kalemleriHtml = (siparisKalemleri[sp.id] || []).map(k => {
                            const ad = k.urunler?.ad || k.urun_adi || k.ad || k.name || "Ürün";
                            const adet = k.adet || k.miktar || k.quantity || 1;
                            // Satır tutarı = birim × adet (kalem listesiyle aynı kural).
                            const birimHam = k.fiyat ?? k.birim_fiyat ?? k.price;
                            const fiyat = birimHam != null ? parseFloat(String(birimHam)) * adet : parseFloat(String(k.toplam_fiyat || 0));
                            return `<div class="row"><span>${ad} x${adet}</span><span>₺${fiyat.toFixed(2)}</span></div>`;
                          }).join("") || "<div class='row'><span>Kalem yok</span><span>—</span></div>";
                          const odemeYazi = odemeRozet(sp.odeme_yontemi).etiket.replace(/^\S+\s/, "");
                          const tutar = parseFloat(String(sp.toplam || 0)).toFixed(2);
                          const fishHtml = `<!doctype html><html><head><meta charset="utf-8"><title>Paketleme Fişi #${sp.siparis_no}</title><style>body{font-family:Arial;padding:20px;max-width:420px}h2{border-bottom:2px solid #333;padding-bottom:8px}.row{display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px dashed #eee;font-size:13px}.total{font-size:18px;font-weight:bold;color:#E8845A;margin-top:12px}</style></head><body><h2>🐾 evemama.net — Paketleme Fişi</h2><div class="row"><b>Sipariş No</b><span>#${sp.siparis_no}</span></div><div class="row"><b>Tarih</b><span>${new Date(sp.created_at).toLocaleDateString("tr-TR")}</span></div><div class="row"><b>Müşteri</b><span>${sp.ad} ${sp.soyad}</span></div><div class="row"><b>E-posta</b><span>${sp.email || "-"}</span></div><div class="row"><b>Telefon</b><span>${sp.telefon || "-"}</span></div><div class="row"><b>Adres</b><span>${sp.adres || "-"}, ${sp.sehir || ""}</span></div><div class="row"><b>Ödeme</b><span>${odemeYazi}</span></div>${sp.kargo_firmasi ? `<div class="row"><b>Kargo</b><span>${KARGO_FIRMALARI[kargoFirmasiCoz(sp.kargo_firmasi)].ad}</span></div>` : ""}<hr/>${kalemleriHtml}<div class="total">Toplam: ₺${tutar}</div></body></html>`;
                          const blob = new Blob([fishHtml], { type: "text/html;charset=utf-8" });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement("a");
                          a.href = url;
                          a.download = `paketleme-fisi-${sp.siparis_no}.html`;
                          document.body.appendChild(a);
                          a.click();
                          document.body.removeChild(a);
                          setTimeout(() => URL.revokeObjectURL(url), 1000);
                          goster("✅ Paketleme fişi indirildi");
                        }} style={{ ...btn("#8BAF8E"), padding: "9px 16px", fontSize: 12 }}>💾 İndir</button>
                        <button onClick={async () => {
                          if (faturaIslem === sp.id) return;
                          // Kesilmişse → PDF'i yeni sekmede göster (sekmeyi senkron aç ki popup engellenmesin)
                          if (sp.fatura_kesildi) {
                            const win = window.open("about:blank", "_blank");
                            setFaturaIslem(sp.id);
                            try {
                              const r = await fetch(`/api/admin/fatura-goruntule?siparisId=${sp.id}`);
                              if (!r.ok) {
                                win?.close();
                                const d = await r.json().catch(() => ({} as { error?: string }));
                                goster(`❌ ${d.error || "fatura görüntülenemedi"}`);
                              } else {
                                const url = URL.createObjectURL(await r.blob());
                                if (win) win.location.href = url; else window.open(url, "_blank");
                                setTimeout(() => URL.revokeObjectURL(url), 60000);
                              }
                            } catch (err) { win?.close(); goster(`❌ ${err instanceof Error ? err.message : "hata"}`); }
                            setFaturaIslem(null);
                            return;
                          }
                          // Kesilmemişse → fatura kes
                          if (!window.confirm(`#${sp.siparis_no} (${sp.ad || ""} ${sp.soyad || ""}) için e-Arşiv faturası kesilsin mi?`)) return;
                          setFaturaIslem(sp.id);
                          try {
                            const r = await fetch("/api/admin/fatura-kes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ siparisId: sp.id }) });
                            const d = await r.json();
                            if (d.ok) {
                              goster(`✅ Fatura ${d.zaten ? "zaten kesilmiş" : "kesildi"} — ${d.faturaNo || d.uuid}`);
                              setSiparisler(prev => prev.map(x => x.id === sp.id ? { ...x, fatura_kesildi: true, fatura_uuid: d.uuid, fatura_no: d.faturaNo } : x));
                            } else { goster(`❌ ${d.error || "fatura kesilemedi"}`); }
                          } catch (err) { goster(`❌ ${err instanceof Error ? err.message : "hata"}`); }
                          setFaturaIslem(null);
                        }} disabled={faturaIslem === sp.id}
                          title={sp.fatura_kesildi ? `Fatura: ${sp.fatura_no || sp.fatura_uuid || ""} — görüntülemek için tıkla` : "e-Arşiv faturası kes"}
                          style={{ ...btn(sp.fatura_kesildi ? "#8BAF8E" : "#E8845A"), padding: "9px 16px", fontSize: 12 }}>
                          {faturaIslem === sp.id ? "⏳..." : sp.fatura_kesildi ? "✓ Faturayı Gör" : "🧾 Fatura Kes"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {aktifSayfa === "kategoriler" && (
          <Kategoriler kategoriler={kategoriler} yeniKategori={yeniKategori} setYeniKategori={setYeniKategori} kategoriEkle={kategoriEkle} kategoriAktifToggle={kategoriAktifToggle} kategoriSil={kategoriSil} setDuzenleKategori={setDuzenleKategori} slugUret={slugUret} s={s} btn={btn} />
        )}

        {aktifSayfa === "markalar" && (
          <Markalar markalar={markalar} yeniMarka={yeniMarka} setYeniMarka={setYeniMarka} markaEkle={markaEkle} markaAktifToggle={markaAktifToggle} markaSil={markaSil} setDuzenleMarka={setDuzenleMarka} slugUret={slugUret} s={s} btn={btn} />
        )}

        {aktifSayfa === "kuponlar" && (
          <Kuponlar yeniKupon={yeniKupon} setYeniKupon={setYeniKupon} kuponlar={kuponlar} kuponEkle={kuponEkle} kuponlariYukle={kuponlariYukle} goster={goster} s={s} btn={btn} />
        )}

        {aktifSayfa === "uyeler" && (
          <Uyeler kuponlar={kuponlar} goster={goster} />
        )}

        {/* ── ABONELİKLER ──────────────────────────────────────────────────── */}
        {aktifSayfa === "abonelikler" && (
          <Abonelikler goster={goster} />
        )}

        {aktifSayfa === "terk-edilen" && (
          <TerkEdilen kuponlar={kuponlar} goster={goster} />
        )}

        {aktifSayfa === "basarisiz-odemeler" && (
          <BasarisizOdemeler />
        )}

        {aktifSayfa === "kumbara" && (
          <Kumbara />
        )}

        {/* ── BLOG SORULARI ────────────────────────────────────────────────── */}
        {aktifSayfa === "blog" && (
          <Blog bekleyenSorular={bekleyenSorular} blogSorular={blogSorular} cevaplar={cevaplar} setCevaplar={setCevaplar} blogSorulariYukle={blogSorulariYukle} istatistikleriYukle={istatistikleriYukle} goster={goster} btn={btn} />
        )}

        {/* ── KARGO ────────────────────────────────────────────────────────── */}
        {aktifSayfa === "kargo" && (
          <Kargo />
        )}

        {aktifSayfa === "ayarlar" && (
          <SiteAyarlari siteAyarlari={siteAyarlari} setSiteAyarlari={setSiteAyarlari} siteAyarKaydet={siteAyarKaydet} s={s} btn={btn} />
        )}

      </div>
    </main>
  );
}