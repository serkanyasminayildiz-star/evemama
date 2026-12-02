// CİMRİ BAŞLIK + MARKA TEMİZLİĞİ (02.12.2026)
// Cimri, mağazanın teklifini kendi ürün sayfasına barkod + marka + ürün adıyla
// eşleştirir. Veritabanındaki yazım hataları ("Kg Acana…", "7,5 kgkg", "ND" kısaltması,
// çift boşluk) ve bazı yanlış/boş marka atamaları (Pedigree → "REFLEX", Royal Canin →
// "PRO PLAN", markasız → "evemama") eşleşmeyi bozuyordu; ayrıca "N&amp;D" gibi
// veritabanına kaçışlı girilmiş metinler Cimri akışında ÇİFT kaçışla gidiyordu.
// YALNIZ app/cimri.xml kullanır — sitedeki ürün adları değişmez. Sorunsuz bir ad
// birebir aynı döner (yalnız gereken yerde düzeltme yapılır).

/** Veritabanına HTML-kaçışlı girilmiş metni çözer ("N&amp;D" → "N&D"); urunler.xml'deki eşi. */
export function entityCoz(str: string): string {
  return (str || "")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/&nbsp;/gi, " ");
}

/** Ürün adındaki yazım hatalarını düzeltir. Temiz ad birebir aynı döner. */
export function cimriBaslik(ad: string): string {
  return entityCoz(ad || "")
    .replace(/\s+/g, " ").trim()                 // çift / uç boşluk
    .replace(/^kg\s+/i, "")                      // "Kg Acana Red Meat…" (başta kalmış birim)
    .replace(/(\d)\s*(kg)\s*kg\b/gi, "$1 $2")    // "7,5 kgkg" → "7,5 kg"
    .replace(/(\d)(kg|gr)\b/gi, "$1 $2")         // "13kg" → "13 kg", "150gr" → "150 gr"
    .replace(/(?<!\d)([a-zçğıöşü])(\d+(?:[.,]\d+)? (?:kg|gr)\b)/gi, "$1 $2") // "Maması150 gr" → "Maması 150 gr" ("3x11 Gr" dokunulmaz)
    .replace(/(\S)\s*–\s*/g, "$1 – ")            // "17 Kg– Çalışan" → "17 Kg – Çalışan"
    .replace(/^ND\s/, "N&D ")                    // "ND Tropical…" → "N&D Tropical…" (marka adı)
    .replace(/^Proplan\b/i, "Pro Plan");         // "Proplan Medium…" → "Pro Plan Medium…"
}

/** Veritabanı marka adını sadeleştirir: "N&amp;D (Naturel&amp;delicious)" → "N&D". */
export function markaTemiz(marka: string | null | undefined): string {
  return entityCoz(marka || "").replace(/\s*\(.*\)\s*$/, "").replace(/\s+/g, " ").trim();
}

// Karşılaştırma anahtarı: Türkçe küçük harf, noktasız/noktalı i farkı yok, yalnız harf+rakam.
function anahtar(s: string): string {
  return s.toLocaleLowerCase("tr-TR").replace(/ı/g, "i").replace(/[^a-z0-9ğüşöçi]/g, "");
}

/**
 * Cimri'ye gidecek marka. Ad, bilinen bir markayla BAŞLIYORSA o marka kullanılır
 * (veritabanındaki yanlış atamayı düzeltir: "Pedigree Rodeo…" markası REFLEX değil
 * Pedigree'dir). Başlamıyorsa veritabanı markası (sadeleştirilmiş), o da yoksa eski
 * davranış ("evemama"). `bilinenMarkalar` = veritabanındaki marka adları (markaTemiz'li).
 */
export function cimriMarka(ad: string, dbMarka: string | null | undefined, bilinenMarkalar: string[]): string {
  const baslikAnahtari = anahtar(cimriBaslik(ad));
  let bulunan = "";
  for (const m of bilinenMarkalar) {
    const k = anahtar(m);
    if (k && baslikAnahtari.startsWith(k) && k.length > anahtar(bulunan).length) bulunan = m;
  }
  return bulunan || markaTemiz(dbMarka) || "evemama";
}
