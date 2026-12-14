export const runtime = "nodejs";
export const maxDuration = 60;
import { NextRequest, NextResponse } from "next/server";
import { adminYetkili } from "../../../../lib/adminOturum";
import { createClient } from "@supabase/supabase-js";
import { kisiselKuponOlustur } from "../../../../lib/kuponUret";
import { sendKampanyaMaili } from "../../../../lib/email";

// TOPLU KAMPANYA E-POSTASI (14 Ara 2026). İstemci alıcıları KÜÇÜK PARÇALARLA
// (en fazla PARCA kişi) gönderir — fonksiyon süre sınırına takılmasın. Her alıcıya
// ŞABLON kupondan kişiye özel, tek kullanımlık, o e-postaya bağlı kupon üretilir
// (bkz. lib/kupon.ts: paylaşımlı kupon yok). Aynı şablondan bu kişiye daha önce kupon
// üretildiyse YENİSİ üretilmez, aynı kod tekrar gönderilir (yeniden deneme mükerrer
// kupon açmasın). Kampanya metni admin'den gelir, mailde paragraf paragraf kaçışlanır.
const noStore = { "Cache-Control": "no-store" };
const PARCA = 10;

function adminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

const metinler = (v: unknown): string[] =>
  Array.isArray(v) ? v.map(x => String(x ?? "").trim()).filter(Boolean).slice(0, 20) : [];

export async function POST(req: NextRequest) {
  if (!adminYetkili(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  try {
    const b = (await req.json()) as Record<string, unknown>;
    const alicilar = (Array.isArray(b.alicilar) ? b.alicilar : [])
      .map(a => String((a as { email?: unknown })?.email ?? "").trim().toLocaleLowerCase("tr-TR"))
      .filter(e => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e));
    const sablonKod = String(b.sablonKod ?? "").trim().toUpperCase();
    const konu = String(b.konu ?? "").trim();
    const vurgu = String(b.vurgu ?? "").trim().slice(0, 120) || undefined;
    const paragraflar = metinler(b.paragraflar);
    const kapanis = metinler(b.kapanis);
    const bitis = new Date(String(b.bitisISO ?? ""));
    const kampanya = String(b.kampanya ?? "kampanya").replace(/[^a-z0-9_-]/gi, "").slice(0, 40) || "kampanya";

    if (alicilar.length === 0) return NextResponse.json({ error: "alıcı yok" }, { status: 400, headers: noStore });
    if (alicilar.length > PARCA) return NextResponse.json({ error: `tek istekte en fazla ${PARCA} alıcı` }, { status: 400, headers: noStore });
    if (!sablonKod || !konu || paragraflar.length === 0) return NextResponse.json({ error: "şablon kupon, konu ve metin zorunlu" }, { status: 400, headers: noStore });
    if (isNaN(bitis.getTime()) || bitis.getTime() <= Date.now()) return NextResponse.json({ error: "geçerli, ileri tarihli bitiş zorunlu" }, { status: 400, headers: noStore });

    const sb = adminClient();
    // Şablon SUNUCUDA okunur; kişiye bağlı bir kupon şablon olamaz.
    const { data: sablon } = await sb.from("kuponlar").select("*").eq("kod", sablonKod).maybeSingle();
    if (!sablon) return NextResponse.json({ error: "şablon kupon bulunamadı" }, { status: 404, headers: noStore });
    if (sablon.hedef_email) return NextResponse.json({ error: "kişiye bağlı kupon şablon olamaz" }, { status: 400, headers: noStore });

    const deger = Number(sablon.indirim_degeri) || 0;
    const indirimMetni = sablon.indirim_tipi === "yuzde" ? `%${deger} indirim` : `₺${deger} indirim`;
    const tr = { timeZone: "Europe/Istanbul" } as const;
    // Ek yok ("23:59'a/'e" sese göre değişir) → "Son kullanım: 31.12.2026 23:59"
    const bitisMetni = `Son kullanım: ${bitis.toLocaleDateString("tr-TR", tr)} ${bitis.toLocaleTimeString("tr-TR", { ...tr, hour: "2-digit", minute: "2-digit" })}`;

    const sonuc: Array<{ email: string; ok: boolean; kod?: string; hata?: string; yeniden?: boolean }> = [];
    for (const email of alicilar) {
      const { data: mevcut } = await sb.from("kuponlar").select("kod")
        .eq("hedef_email", email).like("kod", `${sablonKod}-%`).limit(1);
      let kod: string | null = mevcut?.[0]?.kod ?? null;
      const yeniden = !!kod;
      if (!kod) kod = await kisiselKuponOlustur(sb, sablon, email, 30, bitis.toISOString());
      if (!kod) { sonuc.push({ email, ok: false, hata: "kupon üretilemedi" }); continue; }
      const r = await sendKampanyaMaili({ email, konu, vurgu, paragraflar, kapanis, kod, indirimMetni, bitisMetni, kampanya });
      sonuc.push({ email, ok: r.ok, kod, hata: r.hata, yeniden });
      await new Promise(res => setTimeout(res, 550)); // Resend: saniyede en fazla 2 istek
    }
    return NextResponse.json({ ok: true, sonuc }, { headers: noStore });
  } catch (e: unknown) {
    console.error("[admin/kampanya-gonder]", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "kampanya gönderimi başarısız" }, { status: 500, headers: noStore });
  }
}
