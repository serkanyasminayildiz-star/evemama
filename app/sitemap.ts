import { createClient } from "@supabase/supabase-js";
import type { MetadataRoute } from "next";
import { blogYazilari } from "./blog/yazilar";
import { resmiDistributorMu } from "../lib/resmiDistributor";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

const BASE = "https://www.evemama.net";

// Sitemap Next.js'te varsayılan olarak BUILD anında üretilip donuyor → katalog
// değişince (ör. 1.388 tedarikçi ürünü pasife alındı) sitemap ölü URL'leri
// listelemeye devam ediyordu; pasif ürün sayfaları 404 döndüğü için Search
// Console "gönderilen URL bulunamadı" hatası verirdi. Saatte bir tazele.
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Dinamik: aktif urunler + aktif kategoriler.
  // SAYFALAMA ŞART: PostgREST max 1000 satır döner, .limit(1000) aşamaz.
  // Katalog 2.120 ürüne çıkınca sitemap'te 1.120 ürün EKSİKti → Google o
  // ürünleri organik aramada indeksleyemiyordu.
  type UrunSatir = { slug: string; updated_at: string | null; etiket?: string | null };
  const urunler: UrunSatir[] = [];
  for (let bas = 0; bas < 20000; bas += 1000) {
    const { data, error } = await supabase
      .from("urunler").select("slug, updated_at, etiket")
      .eq("aktif", true).gt("fiyat", 0)
      .order("id", { ascending: true })
      .range(bas, bas + 999);
    if (error) { console.error("[sitemap] sayfa okunamadi:", bas, error.message); break; }
    urunler.push(...((data || []) as UrunSatir[]));
    if (!data || data.length < 1000) break;
  }
  const { data: kategoriler } = await supabase.from("kategoriler").select("slug").eq("aktif", true);

  const now = new Date();

  // Resmi distribütör kopya ilanları noindex → sitemap'e girmez (lib/resmiDistributor.ts)
  const urunUrls = (urunler || []).filter(u => !resmiDistributorMu(u)).map(u => ({
    url: `${BASE}/urun/${u.slug}`,
    lastModified: u.updated_at ? new Date(u.updated_at) : now,
    changeFrequency: "weekly" as const,
    priority: 0.8,
  }));

  const kategoriUrls = (kategoriler || []).map(k => ({
    url: `${BASE}/kategori/${k.slug}`,
    lastModified: now,
    changeFrequency: "daily" as const,
    priority: 0.9,
  }));

  // Statik sayfalar — yasal + bilgi sayfalari. Indexlenmeli ki kullanicilar
  // arama sonucundan ulasabilsin.
  const statikSayfalar: MetadataRoute.Sitemap = [
    { url: BASE, lastModified: now, changeFrequency: "daily", priority: 1 },
    { url: `${BASE}/urunler`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: `${BASE}/kampanyalar`, lastModified: now, changeFrequency: "daily", priority: 0.8 },
    { url: `${BASE}/one-cikanlar`, lastModified: now, changeFrequency: "daily", priority: 0.8 },
    { url: `${BASE}/mama-asistani`, lastModified: now, changeFrequency: "monthly", priority: 0.7 },
    { url: `${BASE}/blog`, lastModified: now, changeFrequency: "weekly", priority: 0.7 },
    { url: `${BASE}/hakkimizda`, lastModified: now, changeFrequency: "monthly", priority: 0.5 },
    { url: `${BASE}/iletisim`, lastModified: now, changeFrequency: "monthly", priority: 0.5 },
    { url: `${BASE}/sikca-sorulan-sorular`, lastModified: now, changeFrequency: "monthly", priority: 0.5 },
    { url: `${BASE}/kargo`, lastModified: now, changeFrequency: "monthly", priority: 0.4 },
    { url: `${BASE}/iade`, lastModified: now, changeFrequency: "monthly", priority: 0.4 },
    { url: `${BASE}/kvkk`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
    { url: `${BASE}/gizlilik`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
    { url: `${BASE}/mesafeli-satis`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
    { url: `${BASE}/acik-riza`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
    { url: `${BASE}/kullanim-kosullari`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
    { url: `${BASE}/cerez-politikasi`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
  ];

  // Blog makaleleri — gerçek /blog/[slug] sayfaları (artık modal değil).
  const blogUrls: MetadataRoute.Sitemap = blogYazilari.map(y => ({
    url: `${BASE}/blog/${y.slug}`,
    lastModified: now,
    changeFrequency: "monthly" as const,
    priority: 0.6,
  }));

  return [...statikSayfalar, ...blogUrls, ...kategoriUrls, ...urunUrls];
}
