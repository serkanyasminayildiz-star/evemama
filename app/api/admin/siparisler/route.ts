export const runtime = "nodejs";
import { NextRequest, NextResponse } from "next/server";
import { adminYetkili } from "../../../../lib/adminOturum";
import { createClient } from "@supabase/supabase-js";
import { sendKargoMaili, sendSiparisOnayMaili, sendTeslimMaili } from "../../../../lib/email";

// Admin sipariş verisi — RLS Faz 2: admin paneli siparisler tablosunu artık
// tarayıcıdan (anon) DEĞİL bu route üzerinden (service_role) okur/günceller.
// Böylece siparisler'e RLS açılınca müşteri PII'sı anon key ile erişilemez olur.
// Auth: lib/adminOturum (diğer admin API'leriyle aynı desen).
const noStore = { "Cache-Control": "no-store" };

function adminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}
function yetkili(req: NextRequest) {
  return adminYetkili(req);
}

// GET ?sayilar=1 → {toplam, bekleyen, bugun} | GET ?durum=<filtre> → sipariş listesi (200)
export async function GET(req: NextRequest) {
  if (!yetkili(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const sb = adminClient();
  try {
    if (req.nextUrl.searchParams.get("sayilar")) {
      // "Bugün" Türkiye gününe göre (sunucu UTC çalışır; TR = UTC+3 sabit).
      const trSimdi = new Date(Date.now() + 3 * 3600_000);
      const bugunTrBaslangicUtc = new Date(Date.UTC(trSimdi.getUTCFullYear(), trSimdi.getUTCMonth(), trSimdi.getUTCDate()) - 3 * 3600_000);
      const [{ count: toplam }, { count: bekleyen }, { count: bugun }] = await Promise.all([
        sb.from("siparisler").select("*", { count: "exact", head: true }),
        sb.from("siparisler").select("*", { count: "exact", head: true }).eq("durum", "beklemede"),
        sb.from("siparisler").select("*", { count: "exact", head: true }).gte("created_at", bugunTrBaslangicUtc.toISOString()),
      ]);
      return NextResponse.json({ ok: true, toplam: toplam || 0, bekleyen: bekleyen || 0, bugun: bugun || 0 }, { headers: noStore });
    }
    const durum = req.nextUrl.searchParams.get("durum") || "";
    // TÜM geçmiş siparişler döner (eskiden .limit(200) ile son 200 ile sınırlıydı).
    // Sayfalama ŞART: PostgREST tek istekte en fazla 1000 satır verir ve .limit()
    // bunu AŞMAZ — sessizce keser, hata da vermez. Bu repoda aynı tuzak 6 kez vurdu.
    // İkincil sıralama (id) bilinçli: created_at eşit olduğunda satır sırası
    // sayfalar arasında kayarsa kayıt tekrarlanır ya da atlanırdı.
    const SAYFA = 1000;
    const TAVAN_SAYFA = 20; // 20.000 sipariş tavanı — panel kilitlenmesin
    type SiparisSatir = Record<string, unknown>;
    const tumu: SiparisSatir[] = [];
    let kesildi = false;
    for (let s = 0; s < TAVAN_SAYFA; s++) {
      let q = sb.from("siparisler").select("*")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(s * SAYFA, s * SAYFA + SAYFA - 1);
      if (durum) q = q.eq("durum", durum);
      const { data, error } = await q;
      if (error) throw error;
      if (!data?.length) break;
      tumu.push(...(data as SiparisSatir[]));
      if (data.length < SAYFA) break;
      if (s === TAVAN_SAYFA - 1) kesildi = true; // sessiz kesme YOK — yanıtta bildirilir
    }
    return NextResponse.json({ ok: true, siparisler: tumu, toplam: tumu.length, kesildi }, { headers: noStore });
  } catch (e: unknown) {
    console.error("[admin/siparisler] GET:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "siparişler okunamadı" }, { status: 500, headers: noStore });
  }
}

type BildirimSonucu = "gonderildi" | "gonderilmedi" | "atlandi";
type OncekiSiparis = { siparis_no: string; email: string | null; ad: string | null; durum: string | null; kargo_firmasi?: string | null };

// Müşteri bildirimi (18 Eki 2026) — durum GERÇEKTEN değişince:
//  • → "kargoda"    : kargoya verildi maili (kargo takip no mailde YOK — kullanıcı kararı)
//  • → "tamamlandi" : teslim edildi maili
// Karşılaştırma DB'deki ÖNCEKİ durumla yapılır → aynı durumu tekrar seçmek
// ikinci mail göndermez.
async function durumBildirimi(onceki: OncekiSiparis, yeniDurum: string): Promise<BildirimSonucu> {
  if (!onceki.email || yeniDurum === onceki.durum) return "atlandi";
  const p = { siparisNo: onceki.siparis_no, ad: onceki.ad, email: onceki.email, kargoFirmasi: onceki.kargo_firmasi ?? null };
  try {
    if (yeniDurum === "kargoda") return (await sendKargoMaili(p)) ? "gonderildi" : "gonderilmedi";
    if (yeniDurum === "tamamlandi") return (await sendTeslimMaili(p)) ? "gonderildi" : "gonderilmedi";
  } catch (e: unknown) {
    console.error("[admin/siparisler] bildirim:", e instanceof Error ? e.message : e);
    return "gonderilmedi";
  }
  return "atlandi";
}

// PATCH {id, degisiklik: {durum? | odeme_durumu? | kargo_takip?}} — alan beyaz listesi.
// PATCH {id, eylem: "kargo_maili"} — kargodaki siparişe kargo mailini elle (yeniden) gönder
//       (bu özellikten önce kargoya verilmiş, hiç mail almamış siparişler için).
// PATCH {id, eylem: "onay_maili"}  — sipariş onay mailini yeniden gönder (müşteri
//       "onay maili gelmedi" dediğinde; eski maili-tekrar-gonder aracı anon
//       istemciyle okuduğu için RLS sonrası hiçbir sipariş bulamıyordu).
// Yanıt: {ok, mail: "gonderildi" | "gonderilmedi" | "atlandi"} — admin bildirimi gösterir.
export async function PATCH(req: NextRequest) {
  if (!yetkili(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  try {
    const { id, degisiklik, eylem } = (await req.json()) as { id?: number; degisiklik?: Record<string, unknown>; eylem?: string };
    if (!id) return NextResponse.json({ error: "id gerekli" }, { status: 400, headers: noStore });
    const sb = adminClient();
    const oncekiOku = async () => {
      const { data } = await sb.from("siparisler").select("siparis_no, email, ad, durum, kargo_firmasi").eq("id", id).maybeSingle();
      return data as OncekiSiparis | null;
    };

    if (eylem === "kargo_maili") {
      const sp = await oncekiOku();
      if (!sp) return NextResponse.json({ error: "sipariş bulunamadı" }, { status: 404, headers: noStore });
      if (sp.durum !== "kargoda") return NextResponse.json({ error: "sipariş kargoda değil" }, { status: 400, headers: noStore });
      if (!sp.email) return NextResponse.json({ error: "siparişte e-posta yok" }, { status: 400, headers: noStore });
      const ok = await sendKargoMaili({ siparisNo: sp.siparis_no, ad: sp.ad, email: sp.email, kargoFirmasi: sp.kargo_firmasi ?? null });
      return NextResponse.json({ ok: true, mail: ok ? "gonderildi" : "gonderilmedi" }, { headers: noStore });
    }

    if (eylem === "onay_maili") {
      const { data: s } = await sb.from("siparisler")
        .select("siparis_no, ad, soyad, email, urunler, toplam, ara_toplam, adres, sehir, telefon, kargo_firmasi")
        .eq("id", id).maybeSingle();
      if (!s) return NextResponse.json({ error: "sipariş bulunamadı" }, { status: 404, headers: noStore });
      if (!s.email) return NextResponse.json({ error: "siparişte e-posta yok" }, { status: 400, headers: noStore });
      const ok = await sendSiparisOnayMaili({
        siparisNo: s.siparis_no, ad: s.ad || "", soyad: s.soyad || "", email: s.email,
        urunler: s.urunler, toplam: Number(s.toplam) || 0, araToplam: Number(s.ara_toplam) || undefined,
        adres: s.adres || "", sehir: s.sehir || "", telefon: s.telefon || "",
        kargoFirmasi: s.kargo_firmasi ?? null,
      });
      return NextResponse.json({ ok: true, mail: ok ? "gonderildi" : "gonderilmedi" }, { headers: noStore });
    }

    if (!degisiklik) return NextResponse.json({ error: "id ve degisiklik gerekli" }, { status: 400, headers: noStore });
    const izinli = ["durum", "odeme_durumu", "kargo_takip"] as const;
    const guncelleme: Record<string, string> = {};
    for (const alan of izinli) {
      if (typeof degisiklik[alan] === "string") guncelleme[alan] = degisiklik[alan] as string;
    }
    if (Object.keys(guncelleme).length === 0) {
      return NextResponse.json({ error: "güncellenecek geçerli alan yok" }, { status: 400, headers: noStore });
    }
    const onceki = guncelleme.durum !== undefined ? await oncekiOku() : null;
    const { error } = await sb.from("siparisler").update(guncelleme).eq("id", id);
    if (error) throw error;
    const mail: BildirimSonucu = onceki && guncelleme.durum !== undefined ? await durumBildirimi(onceki, guncelleme.durum) : "atlandi";
    return NextResponse.json({ ok: true, mail }, { headers: noStore });
  } catch (e: unknown) {
    console.error("[admin/siparisler] PATCH:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "sipariş güncellenemedi" }, { status: 500, headers: noStore });
  }
}
