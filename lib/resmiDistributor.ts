// "Resmi distribütör" kopya ilanları (24.12.2026, kullanıcı kararı):
// Bazı öne çıkan ürünlerin resmi distribütörden temin edilen, %30 pahalı
// İKİNCİ sayfası. Kopya satır `etiket = RESMI_DISTRIBUTOR` ile işaretlenir,
// adı " (Resmi Distribütör)" ekiyle biter.
// - Ürün sayfasında ve kartlarda rozet gösterilir.
// - Google Alışveriş (urunler.xml) ve Cimri (cimri.xml) akışlarına GİRMEZ:
//   aynı ürünün iki fiyatla gitmesi ucuz asıl sayfayı gölgeler.
// - Sitemap'te yer almaz, sayfası noindex (asıl sayfanın kopyası).
// - Mama Asistanı önerilerine girmez (aynı ürün iki kez önerilmesin).
export const RESMI_DISTRIBUTOR = "resmi-distributor";

/** Rozette marka adının yazılışı (anahtar: sadeleştirilmiş marka adı). */
const MARKA_YAZILISI: Record<string, string> = {
  "royal canin": "Royal Canin",
  "pro plan": "Purina (Pro Plan)",
  "n&d": "Farmina (N&D)",
};

function markaAnahtari(marka: string): string {
  return marka.replace(/&amp;/g, "&").trim().toLocaleLowerCase("tr").replace(/ı/g, "i");
}

export function resmiDistributorMu(u: { etiket?: string | null } | null | undefined): boolean {
  return u?.etiket === RESMI_DISTRIBUTOR;
}

/** Ürün sayfasındaki rozet cümlesi, ör. "Royal Canin resmi distribütöründen temin edilmektedir". */
export function resmiDistributorMetni(marka?: string | null): string {
  const ham = (marka || "").replace(/&amp;/g, "&").trim();
  const ad = ham ? MARKA_YAZILISI[markaAnahtari(ham)] || ham : "";
  return ad ? `${ad} resmi distribütöründen temin edilmektedir` : "Resmi distribütörden temin edilmektedir";
}
