// KAMPANYA (TİCARİ ELEKTRONİK İLETİ) İZNİ — 14 Ara 2026.
//
// Ödeme adımındaki İSTEĞE BAĞLI kutu işaretlenirse e-posta için onay kaydı tutulur:
// kim (e-posta), ne zaman, nereden (kaynak), hangi IP. Kampanya e-postası yalnız
// onayı olana gönderilmeli (6563 sayılı Kanun / İYS) — bu tablo o listenin kaynağı.
//
// Kutunun İŞARETSİZ olması RET DEĞİLDİR: mevcut onayı değiştirmez. Ret, alıcının
// ret bildirimiyle (e-postadaki bağlantı / info@) ayrıca işlenir.
//
// Kayıt best-effort: tablo henüz yoksa ya da hata olursa sipariş akışı BOZULMAZ.
// Tablo: public.pazarlama_izinleri — RLS açık, politika yok → yalnız service_role.

// supabase-js'i tipe bağlamamak için yapısal tip (kuponUret.ts deseni).
type Tablo = {
  upsert(satir: Record<string, unknown>, secenek: { onConflict: string }): PromiseLike<{ error: { message?: string } | null }>;
};
type Istemci = { from(tablo: string): Tablo };

export async function epostaIzniKaydet(sb: Istemci, email: string, ip: string | null, kaynak: string): Promise<void> {
  const e = String(email || "").trim().toLocaleLowerCase("tr-TR");
  if (!e) return;
  const simdi = new Date().toISOString();
  try {
    const { error } = await sb.from("pazarlama_izinleri").upsert(
      { email: e, eposta_onay: true, kaynak, ip: ip || null, onay_tarihi: simdi, ret_tarihi: null, guncelleme: simdi },
      { onConflict: "email" },
    );
    if (error) console.error("[pazarlama-izni] kaydedilemedi:", error.message);
  } catch (err) {
    console.error("[pazarlama-izni] hata:", err instanceof Error ? err.message : err);
  }
}
