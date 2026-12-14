export const runtime = 'nodejs';
import { NextRequest, NextResponse } from "next/server";
import * as crypto from "crypto";
import { createClient } from "@supabase/supabase-js";
import { kuponIndirimiHesapla } from "../kupon-dogrula/route";
import { SADAKAT, hesaplaIndirim, kargoFirmasiCoz, sepetAgirligiKg } from "../../../lib/indirim";
import { ELDEN_TESLIMAT, eldenUygun, teslimBilgisi } from "../../../lib/eldenTeslimat";
import { hizAsildi, istekIp, telefonGecerli } from "../../../lib/fraudKoruma";
import { ODEME_CALLBACK_URL } from "../../../lib/site";
import { gclidTemizle } from "../../../lib/gclid";
import { KAPIDA, KAPIDA_ETIKET, kapidaMi, kapidaUygun, kapidaKomisyonu } from "../../../lib/kapidaOdeme";
import { sendHavaleTalimatMaili, sendEldenTeslimMaili, sendKapidaOdemeMaili } from "../../../lib/email";
import { sepetiAyristir, sepetiKarsilastir, type DbUrun } from "../../../lib/sepetDogrula";
import { alimLimitiKontrol } from "../../../lib/alimLimiti";
import { epostaIzniKaydet } from "../../../lib/pazarlamaIzni";

const IYZICO_API_KEY = process.env.IYZICO_API_KEY || "";
const IYZICO_SECRET_KEY = process.env.IYZICO_SECRET_KEY || "";
const IYZICO_BASE_URL = process.env.IYZICO_BASE_URL || "https://api.iyzipay.com";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

// Sadakat bonusu RLS korumalı tablodadır → okumak/işaretlemek service_role
// gerektirir (anon göremez).
const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

// 3DS zorunlu Iyzico CheckoutForm endpoint'i. /auth/ ekli versiyonu (eski hali)
// 3DS adimini atliyor → BDDK 3DS zorunlulugu ihlali + yuksek tutarli
// kartlarda banka reddi (revenue kaybi). Bu endpoint'te Iyzico kart bankasi
// risk skoruna gore SMS 3DS sayfasini otomatik tetikliyor.
const ENDPOINT = "/payment/iyzipos/checkoutform/initialize/ecom";

function generateRandomString(): string {
  return process.hrtime()[0] + Math.random().toString(8).slice(2);
}

function generateAuth(randomString: string, uri: string, body: Record<string, unknown>): string {
  const signature = crypto
    .createHmac("sha256", IYZICO_SECRET_KEY)
    .update(randomString + uri + JSON.stringify(body))
    .digest("hex");

  const authParams = [
    `apiKey:${IYZICO_API_KEY}`,
    `randomKey:${randomString}`,
    `signature:${signature}`,
  ].join("&");

  return "IYZWSv2 " + Buffer.from(authParams).toString("base64");
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { buyer } = body;
  // E-posta küçük harfle saklanır (22 Eki 2026): giriş sistemi (Supabase Auth)
  // e-postayı küçük harf tutuyor; siparişe "Zeliha_…@hotmail.com" gibi büyük
  // harfle yazılınca harfe duyarlı eşleşmeler (Siparişlerim RLS'i, yorumda
  // "doğrulanmış müşteri") müşterinin kendi siparişini bulamıyordu.
  if (buyer && typeof buyer.email === "string") buyer.email = buyer.email.trim().toLowerCase();

  // Google tıklama kimliği — istemciden gelir, GÜVENİLMEZ: desen süzgecinden
  // geçer (bkz. lib/gclid.ts). Siparişe yazılır ki callback kaçırıp sipariş
  // mutabakat cron'uyla kurtarılsa bile satış Google Ads'e çevrimdışı dönüşüm
  // olarak yüklenebilsin (17-18 Eyl'de ₺13.675,78 bu yüzden kalıcı kayıptı).
  const gclid = gclidTemizle(body.gclid);

  // ── FRAUD KORUMASI (21 Ağu 2026) ──────────────────────────────────────────
  // Kart deneme saldırısı → bankalar iyzico'ya fraud bildirdi → hesaba zorunlu
  // 3DS açıldı. Bu üç kapı saldırıyı keser, gerçek müşteriyi etkilemez.
  const ip = istekIp(req);

  // 1) HIZ LİMİTİ — gerçek müşteri 1-2 kez dener; kart deneyici onlarca kez.
  //    İKİ KOVA (13 Eki 2026): bu kaba kova HER isteği sayar (aşağıdaki DB
  //    doğrulamalarını korur); asıl 4'lük ödeme kovası sepet + alım limiti
  //    kontrolünden GEÇEN istekte sayılır (bkz. 1b) — fiyat güncellemesi ya da
  //    limit uyarısı alıp sepetini düzelten müşteri ödeme hakkını boşa harcamasın.
  if (hizAsildi(`odeme-istek:${ip}`, 20, 15 * 60_000)) {
    console.warn("[odeme] istek hiz limiti asildi:", ip);
    return NextResponse.json(
      { error: "Çok fazla ödeme denemesi yapıldı. Lütfen birkaç dakika sonra tekrar deneyin." },
      { status: 429 },
    );
  }

  // 2) TELEFON — artık ZORUNLU ve doğrulanıyor (eskiden boş bırakılabiliyordu;
  //    saldırgan "53252352333" gibi geçersiz numaralarla geçiyordu). Kargo
  //    teslimatı için de gerekli.
  const telefonSonuc = telefonGecerli(String(buyer?.phone || ""));
  if (!telefonSonuc.gecerli) {
    return NextResponse.json({ error: telefonSonuc.sebep }, { status: 400 });
  }

  // 3) ÜLKE KAPISI KALDIRILDI (1 Eyl 2026). Yurtdışı IP'de kartı kapatan kural
  //    21 Ağustos'ta saldırıya karşı eklenmişti; ölçülebilir bir fayda üretmedi
  //    (saldırı zaten hız limiti + telefon doğrulamasıyla kesiliyor, saldırganın
  //    numaraları doğrulamadan geçmiyor) ama gerçek zarar verdi: VPN kullanan
  //    veya mobil operatörü yurtdışına yönlenen müşteriye kart seçeneği hiç
  //    gösterilmiyordu. Kart yerine havale gören müşteri çoğunlukla ayrılıyor.
  //    Kalan iki katman (hız limiti + telefon) saldırı imzasına birebir uyuyor.

  // ── SEPET DOĞRULAMA (13 Eki 2026) ──────────────────────────────────────────
  // Fiyat ve ad TARAYICIDAN ALINMAZ — veritabanından okunur (bkz.
  // lib/sepetDogrula.ts). Eskiden item.price doğrudan ödenecek tutara
  // gidiyordu. Aşağıdaki her şey (iyzico sepeti, kargo ağırlığı, siparişe
  // yazılan urunler) bu doğrulanmış `items` ile çalışır.
  const ayrisim = sepetiAyristir(body.items);
  if (!ayrisim.ok) {
    return NextResponse.json({ error: ayrisim.hata }, { status: 400 });
  }
  const { data: dbUrunler, error: urunHata } = await supabaseAdmin
    .from("urunler")
    .select("id, ad, slug, fiyat, indirimli_fiyat, resim_url, aktif")
    .in("id", ayrisim.kalemler.map(k => k.id));
  if (urunHata) {
    console.error("[odeme] urun dogrulama:", urunHata);
    return NextResponse.json({ error: "Ürün bilgileri doğrulanamadı. Lütfen birkaç saniye sonra tekrar deneyin." }, { status: 503 });
  }
  const karsilastirma = sepetiKarsilastir(ayrisim.kalemler, (dbUrunler || []) as DbUrun[]);
  if (!karsilastirma.ok) {
    // İstemci sepetDuzelt'i uygular (güncel fiyat / satıştan kalkan ürün),
    // müşteri yeni tutarı görüp tekrar onaylar.
    return NextResponse.json({ error: karsilastirma.hata, sepetDuzelt: karsilastirma.duzelt }, { status: 409 });
  }
  const items = karsilastirma.sepet;

  const conversationId = Date.now().toString();
  const randomString = generateRandomString();

  const basketItems = items.map(item => ({
    id: item.id.toString(),
    name: item.name,
    category1: "Evcil Hayvan",
    itemType: "PHYSICAL",
    price: (item.price * item.quantity).toFixed(2),
  }));

  const basketTotal = items.reduce((sum, item) =>
    sum + (item.price * item.quantity), 0
  );

  // GÜVENLİK: ödenecek tutar CLIENT'tan ALINMAZ — server hesaplar. Aksi
  // halde tarayıcıdan düşük paidPrice gönderilip indirim manipüle edilebilirdi.
  // Kargo + tutar indirimi + en-avantajlısı ARİTMETİĞİ aşağıda hesaplaIndirim()
  // ile yapılır (client ile TEK KAYNAK). Burada yalnız üyelik bağımlı HAK'lar
  // (ilk sipariş, sadakat bonusu, kupon) DB'den doğrulanıp çözülür.

  // Üye doğrulama (Supabase access_token) — hem ilk sipariş indirimi hem
  // sadakat bonusu için ortak. Üye e-postası odeme_gecici'ye yazılır ki
  // callback'te (odeme/sonuc) "üye mi" belli olsun; sadakat bonusu yalnızca
  // üyelere verilir.
  let uyeEmail: string | null = null;
  const reqAuth = req.headers.get("authorization") || "";
  if (reqAuth.startsWith("Bearer ")) {
    try {
      const { data: authData } = await supabase.auth.getUser(reqAuth.slice(7));
      uyeEmail = authData?.user?.email || null;
    } catch (e) {
      console.error("[odeme] uye token dogrulama:", e);
    }
  }

  // ── HAFTALIK ALIM LİMİTİ (13 Eki 2026) — bkz. lib/alimLimiti.ts ──────────
  // Aynı e-posta VEYA telefon aynı üründen son 7 günde en fazla N adet (N =
  // admin Site Ayarları; boşsa kapalı). Hiçbir sipariş/ödeme kaydı açılmadan
  // ÖNCE kontrol edilir.
  const limitHatasi = await alimLimitiKontrol(supabaseAdmin, items, {
    emailler: [buyer?.email, uyeEmail],
    telefon: buyer?.phone,
  });
  if (limitHatasi) {
    return NextResponse.json({ error: limitHatasi }, { status: 400 });
  }

  // 1b) ÖDEME KOVASI — doğrulamalardan geçen, gerçekten sipariş/ödeme açacak
  //     istek sayılır (bkz. 1). Kart deneyiciyi durduran asıl sınır bu.
  if (hizAsildi(`odeme:${ip}`, 4, 15 * 60_000)) {
    console.warn("[odeme] hiz limiti asildi:", ip);
    return NextResponse.json(
      { error: "Çok fazla ödeme denemesi yapıldı. Lütfen birkaç dakika sonra tekrar deneyin." },
      { status: 429 },
    );
  }

  // Sadakat bonusu — üyenin geçerli (kullanılmamış, süresi geçmemiş) bonusu
  // varsa ve sepet bonusun min_sepet'ini karşılıyorsa ödenecek tutardan düşülür.
  // SUNUCUDA doğrulanır; hangi bonusun harcandığı odeme_gecici'ye yazılır,
  // ödeme başarılı olunca (odeme/sonuc) "kullanıldı" işaretlenir.
  let bonusTutar = 0;
  let kullanilanBonusId: number | null = null;
  if (uyeEmail) {
    try {
      const { data: bonuslar } = await supabaseAdmin
        .from("sadakat_bonuslari")
        .select("id, tutar, min_sepet")
        .eq("email", uyeEmail)
        .eq("kullanildi", false)
        .gt("bitis_tarihi", new Date().toISOString())
        .order("tutar", { ascending: false })
        .limit(1);
      const b = bonuslar && bonuslar[0];
      if (b && basketTotal >= (Number(b.min_sepet) || SADAKAT.MIN_SEPET)) {
        bonusTutar = Number(b.tutar) || 0;
        kullanilanBonusId = b.id;
      }
    } catch (e) {
      console.error("[odeme] sadakat bonusu dogrulama:", e);
    }
  }

  // Kupon kodu (müşteri girdiyse) — SUNUCUDA doğrulanır (client'tan gelen
  // tutara güvenilmez). Aynı doğrulama mantığı kupon-dogrula API'siyle ortak.
  let kuponIndirimi = 0;
  let gecerliKuponKod: string | null = null;
  const kuponKodu = (typeof body.kuponKodu === "string" ? body.kuponKodu : "").trim().toUpperCase();
  if (kuponKodu) {
    try {
      const { data: kupon } = await supabaseAdmin.from("kuponlar").select("*").eq("kod", kuponKodu).maybeSingle();
      // Kupon KİŞİYE BAĞLI: üye e-postası varsa o, yoksa formda girilen
      // e-posta ile eşleşmeli. Yetkili kontrol burasıdır — istemcinin
      // gösterdiği indirim bağlayıcı değildir.
      const kuponEmail = uyeEmail || String(buyer?.email || "");
      const sonuc = kuponIndirimiHesapla(kupon, basketTotal, kuponEmail);
      if (sonuc.gecerli && kupon) { kuponIndirimi = sonuc.indirim; gecerliKuponKod = kupon.kod; }
    } catch (e) {
      console.error("[odeme] kupon dogrulama:", e);
    }
  }

  // TEK KAYNAK indirim hesabı — client (sepet/odeme) ile AYNI saf fonksiyon.
  // EN AVANTAJLISI (kupon vs otomatik üst üste binmez) ve genelToplam burada.
  // Kargo firması (12 Kas 2026): istemcinin SEÇİMİ alınır, ÜCRETİ değil — ücret
  // lib/indirim.ts kargoUcreti ile burada hesaplanır. Tanınmayan değer → Sürat.
  const kargoFirmasi = kargoFirmasiCoz(body.kargoFirmasi);
  const hesap = hesaplaIndirim({ sepetTutari: basketTotal, toplamAgirlikKg: sepetAgirligiKg(items), bonusTutar, kuponIndirimi, kargoFirmasi });

  // Kupon kazandıysa kupon harcanır (kod işaretlenir); değilse bonus (varsa)
  // harcanır. Hangisi → odeme_gecici'ye yazılır, odeme/sonuc'ta işaretlenir.
  const kullanilanKuponKod: string | null = hesap.kuponKazandi ? gecerliKuponKod : null;
  const nihaiBonusId: number | null = hesap.kuponKazandi ? null : kullanilanBonusId;

  // KAMPANYA İZNİ (14 Ara 2026) — ödeme adımındaki isteğe bağlı kutu işaretliyse
  // e-posta onayı kaydedilir (lib/pazarlamaIzni.ts). İşaretsiz = değişiklik yok (ret
  // değil). Sepet + telefon doğrulamasından GEÇEN istekte yazılır; best-effort.
  if (body.kampanyaIzni === true && buyer?.email) {
    await epostaIzniKaydet(supabaseAdmin, buyer.email, ip, "odeme");
  }

  const priceStr = basketTotal.toFixed(2);
  const paidPriceStr = hesap.genelToplam.toFixed(2);

  // ── İZMİR ELDEN TESLİMAT (kapıda nakit) ─────────────────────────────────────
  // Havale akışının ikizi: iyzico'ya GİTME, sipariş "ödeme bekliyor (elden)" oluşur;
  // KARGO ALINMAZ (elden götürüyoruz). İl+ilçe SUNUCUDA doğrulanır (client atlanamaz).
  // STOK + onay maili admin "ödendi" işaretleyince düşer (havale-onayla, elden dahil).
  if (body.yontem === "elden") {
    if (!eldenUygun(String(buyer.city || ""), String(body.ilce || ""))) {
      // Hizmet kapalıyken "yalnız İzmir merkez" mesajı yanıltıcı olurdu.
      return NextResponse.json({
        error: !ELDEN_TESLIMAT.ACIK
          ? "Elden teslimat şu anda kullanılamıyor. Kargo ile gönderim veya havale/EFT ile devam edebilirsiniz."
          : "Elden teslimat yalnız İzmir merkez ilçelerinde geçerlidir.",
      }, { status: 400 });
    }
    if (basketTotal < ELDEN_TESLIMAT.MIN_SEPET) {
      return NextResponse.json({ error: `Elden teslimat minimum ₺${ELDEN_TESLIMAT.MIN_SEPET} sepet tutarında geçerlidir.` }, { status: 400 });
    }
    const eldenToplam = Math.max(0, hesap.genelToplam - hesap.kargo); // kargo yok
    const teslim = teslimBilgisi();
    const siparisNo = "EVE" + Date.now().toString().slice(-8);
    const { error: eldenErr } = await supabaseAdmin.from("siparisler").insert({
      siparis_no: siparisNo,
      durum: "beklemede",
      odeme_yontemi: "elden",
      odeme_durumu: "bekliyor",
      toplam: eldenToplam,
      ara_toplam: basketTotal,
      ad: buyer.name,
      soyad: buyer.surname,
      email: buyer.email,
      telefon: buyer.phone || "",
      adres: buyer.address,
      sehir: buyer.city,
      urunler: JSON.stringify(items),
      kargo_firmasi: null, // elden teslim — kargo yok
      kargo_ucreti: 0,
      gclid, // Ads çevrimdışı dönüşüm yüklemesi için (bkz. lib/gclid.ts)
      created_at: new Date().toISOString(),
    });
    if (eldenErr) {
      console.error("[odeme] elden siparis kayit hatasi:", eldenErr);
      return NextResponse.json({ error: "Sipariş oluşturulamadı, lütfen tekrar deneyin." }, { status: 500 });
    }
    if (nihaiBonusId) {
      try {
        await supabaseAdmin.from("sadakat_bonuslari")
          .update({ kullanildi: true, kullanildi_siparis_no: siparisNo })
          .eq("id", nihaiBonusId).eq("kullanildi", false);
      } catch (e) { console.error("[odeme] elden bonus isaretleme:", e); }
    }
    if (kullanilanKuponKod) {
      try {
        const { data: k } = await supabaseAdmin.from("kuponlar").select("kullanim_sayisi").eq("kod", kullanilanKuponKod).maybeSingle();
        await supabaseAdmin.from("kuponlar").update({ kullanim_sayisi: (Number(k?.kullanim_sayisi) || 0) + 1 }).eq("kod", kullanilanKuponKod);
      } catch (e) { console.error("[odeme] elden kupon sayaci:", e); }
    }
    try {
      await sendEldenTeslimMaili({ siparisNo, ad: buyer.name, email: buyer.email, toplam: eldenToplam, teslimMetni: teslim.metin });
    } catch (e) { console.error("[odeme] elden mail:", e); }
    console.log("[odeme] elden teslim siparisi olusturuldu:", siparisNo);
    return NextResponse.json({ elden: true, siparisNo, toplam: eldenToplam.toFixed(2), teslim: teslim.metin });
  }

  // ── HAVALE/EFT ──────────────────────────────────────────────────────────────
  // Havale seçildiyse iyzico'ya GİTME. Siparişi "ödeme bekliyor (havale)" olarak
  // oluştur, IBAN + sipariş no döndür, talimat maili at. STOK DÜŞÜŞÜ + onay maili
  // admin ödemeyi "ödendi" işaretleyince olur (Faz 2). Bonus/kupon harcaması burada
  // işaretlenir (kart akışındaki gibi). Tutar SUNUCUDA hesaplandı (hesap.genelToplam).
  // KAPIDA ÖDEME (nakit / kredi kartı) — havale ile aynı akış: iyzico'ya
  // gidilmez, sipariş "ödeme bekliyor" açılır, tahsilat kuryede yapılır,
  // admin "Ödendi" işaretleyince stok düşer + sadakat puanı yüklenir.
  // Tutar ve komisyon SUNUCUDA hesaplanır — tarayıcıdan gelen tutar yok sayılır.
  const secilenYontem: string = String(body.yontem || "");
  if (kapidaMi(secilenYontem)) {
    if (!kapidaUygun(hesap.genelToplam)) {
      // Kapalıyken üst-sınır mesajı yanıltıcı olurdu; iki durumu ayır.
      return NextResponse.json(
        {
          error: !KAPIDA.ACIK
            ? "Kapıda ödeme şu anda kullanılamıyor. Kart veya havale/EFT ile ödeyebilirsiniz."
            : `Kapıda ödeme en fazla ₺${KAPIDA.UST_SINIR.toLocaleString("tr-TR")} tutarındaki siparişlerde geçerlidir. Kart veya havale ile devam edebilirsiniz.`,
        },
        { status: 400 },
      );
    }
    const komisyon = kapidaKomisyonu(secilenYontem, hesap.genelToplam);
    const kapidaToplam = Math.round((hesap.genelToplam + komisyon) * 100) / 100;
    const siparisNo = "EVE" + Date.now().toString().slice(-8);
    const { error: kapidaErr } = await supabaseAdmin.from("siparisler").insert({
      siparis_no: siparisNo,
      durum: "beklemede",
      odeme_yontemi: secilenYontem,
      odeme_durumu: "bekliyor",
      toplam: kapidaToplam,     // kapıda tahsil edilecek tutar (komisyon DAHİL)
      ara_toplam: basketTotal,
      ad: buyer.name,
      soyad: buyer.surname,
      email: buyer.email,
      telefon: buyer.phone || "",
      adres: buyer.address,
      sehir: buyer.city,
      urunler: JSON.stringify(items),
      kargo_firmasi: kargoFirmasi, // admin hangi firmayla göndereceğini görür
      kargo_ucreti: hesap.kargo,
      gclid, // Ads çevrimdışı dönüşüm yüklemesi için (bkz. lib/gclid.ts)
      created_at: new Date().toISOString(),
    });
    if (kapidaErr) {
      console.error("[odeme] kapida siparis kayit hatasi:", kapidaErr);
      return NextResponse.json({ error: "Sipariş oluşturulamadı, lütfen tekrar deneyin." }, { status: 500 });
    }
    // Bonus/kupon harcaması havale/kart akışıyla BİREBİR aynı mantık.
    if (nihaiBonusId) {
      try {
        await supabaseAdmin.from("sadakat_bonuslari")
          .update({ kullanildi: true, kullanildi_siparis_no: siparisNo })
          .eq("id", nihaiBonusId).eq("kullanildi", false);
      } catch (e) { console.error("[odeme] kapida bonus isaretleme:", e); }
    }
    if (kullanilanKuponKod) {
      try {
        const { data: k } = await supabaseAdmin.from("kuponlar").select("kullanim_sayisi").eq("kod", kullanilanKuponKod).maybeSingle();
        await supabaseAdmin.from("kuponlar").update({ kullanim_sayisi: (Number(k?.kullanim_sayisi) || 0) + 1 }).eq("kod", kullanilanKuponKod);
      } catch (e) { console.error("[odeme] kapida kupon sayaci:", e); }
    }
    try {
      await sendKapidaOdemeMaili({
        siparisNo,
        ad: buyer.name,
        email: buyer.email,
        toplam: kapidaToplam,
        komisyon,
        yontemEtiket: KAPIDA_ETIKET[secilenYontem],
        kargoFirmasi,
      });
    } catch (e) { console.error("[odeme] kapida mail:", e); }
    console.log("[odeme] kapida siparis olusturuldu:", siparisNo, secilenYontem, "komisyon:", komisyon);
    return NextResponse.json({
      kapida: true, siparisNo, toplam: kapidaToplam.toFixed(2), komisyon, yontem: secilenYontem,
    });
  }

  if (body.yontem === "havale") {
    const siparisNo = "EVE" + Date.now().toString().slice(-8);
    const { error: havaleErr } = await supabaseAdmin.from("siparisler").insert({
      siparis_no: siparisNo,
      durum: "beklemede",
      odeme_yontemi: "havale",
      odeme_durumu: "bekliyor",
      toplam: hesap.genelToplam,
      ara_toplam: basketTotal,
      ad: buyer.name,
      soyad: buyer.surname,
      email: buyer.email,
      telefon: buyer.phone || "",
      adres: buyer.address,
      sehir: buyer.city,
      urunler: JSON.stringify(items),
      kargo_firmasi: kargoFirmasi, // admin hangi firmayla göndereceğini görür
      kargo_ucreti: hesap.kargo,
      gclid, // Ads çevrimdışı dönüşüm yüklemesi için (bkz. lib/gclid.ts)
      created_at: new Date().toISOString(),
    });
    if (havaleErr) {
      console.error("[odeme] havale siparis kayit hatasi:", havaleErr);
      return NextResponse.json({ error: "Sipariş oluşturulamadı, lütfen tekrar deneyin." }, { status: 500 });
    }
    // Kullanılan sadakat bonusu / kupon harcanır (kart akışı odeme/sonuc ile aynı mantık).
    if (nihaiBonusId) {
      try {
        await supabaseAdmin.from("sadakat_bonuslari")
          .update({ kullanildi: true, kullanildi_siparis_no: siparisNo })
          .eq("id", nihaiBonusId).eq("kullanildi", false);
      } catch (e) { console.error("[odeme] havale bonus isaretleme:", e); }
    }
    if (kullanilanKuponKod) {
      try {
        const { data: k } = await supabaseAdmin.from("kuponlar").select("kullanim_sayisi").eq("kod", kullanilanKuponKod).maybeSingle();
        await supabaseAdmin.from("kuponlar").update({ kullanim_sayisi: (Number(k?.kullanim_sayisi) || 0) + 1 }).eq("kod", kullanilanKuponKod);
      } catch (e) { console.error("[odeme] havale kupon sayaci:", e); }
    }
    try {
      await sendHavaleTalimatMaili({ siparisNo, ad: buyer.name, email: buyer.email, toplam: hesap.genelToplam });
    } catch (e) { console.error("[odeme] havale mail:", e); }
    console.log("[odeme] havale siparis olusturuldu:", siparisNo);
    return NextResponse.json({ havale: true, siparisNo, toplam: paidPriceStr });
  }

  const requestBody = {
    locale: "tr",
    conversationId,
    price: priceStr,
    paidPrice: paidPriceStr,
    currency: "TRY",
    basketId: "B" + conversationId,
    paymentGroup: "PRODUCT",
    // KANONİK www — non-www callbackUrl 307 redirect'i iyzico POST token'ını
    // yiyordu (18 Eyl olayı). Env'e güvenilmez, host www'ye sabit. bkz. lib/site.ts
    callbackUrl: ODEME_CALLBACK_URL,
    enabledInstallments: [1, 2, 3, 6, 9, 12],
    buyer: {
      id: buyer.id || "1",
      name: buyer.name,
      surname: buyer.surname,
      email: buyer.email,
      identityNumber: "74300864791",
      registrationAddress: buyer.address,
      city: buyer.city,
      country: "Turkey",
      ip: "85.34.78.112",
    },
    shippingAddress: {
      contactName: buyer.name + " " + buyer.surname,
      city: buyer.city,
      country: "Turkey",
      address: buyer.address,
    },
    billingAddress: {
      contactName: buyer.name + " " + buyer.surname,
      city: buyer.city,
      country: "Turkey",
      address: buyer.address,
    },
    basketItems,
  };

  const authHeader = generateAuth(randomString, ENDPOINT, requestBody);

  try {
    const response = await fetch(`${IYZICO_BASE_URL}${ENDPOINT}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": authHeader,
        "x-iyzi-rnd": randomString,
        "x-iyzi-client-version": "iyzipay-node-2.0.65",
      },
      body: JSON.stringify(requestBody),
    });

    const data = await response.json();
    // Eskiden tam JSON yanit loglaniyordu — musteri bilgileri ve token
    // logs'a dusuyordu. Sadece basari/hata durumu + token kisa hash'i
    // tutuyoruz (debug yeterli, PII sizmiyor).
    console.log("[odeme] iyzico response:", {
      status: data.status,
      tokenPrefix: data.token ? String(data.token).slice(0, 8) + "…" : null,
      errorMessage: data.errorMessage || null,
    });

    // Token ile birlikte müşteri bilgilerini geçici olarak kaydet
    if (data.token) {
      await supabaseAdmin.from("odeme_gecici").upsert({
        token: data.token,
        ad: buyer.name,
        soyad: buyer.surname,
        email: buyer.email,
        telefon: buyer.phone || "",
        adres: buyer.address,
        sehir: buyer.city,
        toplam: parseFloat(paidPriceStr),
        ara_toplam: parseFloat(priceStr),
        urunler: JSON.stringify(items),
        kargo_firmasi: kargoFirmasi, // callback/mutabakat siparişe taşır
        kargo_ucreti: hesap.kargo,
        uye_email: uyeEmail, // null ise misafir → sadakat bonusu verilmez
        kullanilan_bonus_id: nihaiBonusId, // bonus yalnızca otomatik indirim kazandıysa harcanır
        kullanilan_kupon_kod: kullanilanKuponKod, // kupon avantajlıysa harcanır
        gclid, // Ads çevrimdışı dönüşüm yüklemesi için (bkz. lib/gclid.ts)
      created_at: new Date().toISOString(),
      }, { onConflict: "token" });
    }

    return NextResponse.json(data);
  } catch (err) {
    console.error("[odeme] payment init error:", err);
    const mesaj = err instanceof Error ? err.message : "odeme baslatilamadi";
    return NextResponse.json({ error: mesaj }, { status: 500 });
  }
}