"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import ProductManager from "@/components/ProductManager";
import PayoutSettings from "@/components/PayoutSettings";
import ShopMapPinSettings from "@/components/ShopMapPinSettings";
import SellerAdminPanel from "@/components/SellerAdminPanel";
import { supabase } from "@/lib/supabase";

type Shop = {
  id: string;
  name: string;
  slug: string;
  street: string;
  building_name: string;
  floor_number: string;
  stall_number: string;
  theme_config: {
    backgroundColor?: string;
    textColor?: string;
  } | null;
  is_physically_open: boolean;
  is_verified: boolean;
  subscription_expires_at: string | null;
  map_latitude: number | null;
  map_longitude: number | null;
  paystack_subaccount_code: string | null;
  logo_url: string | null;
  storefront_image_url: string | null;
  hero_banner_url: string | null;
  slogan: string;
  whatsapp_number: string;
};

const THEME_PRESETS = [
  { name: "Midnight Blue", backgroundColor: "#0B192C", textColor: "#FFFFFF" },
  { name: "Pure White", backgroundColor: "#FFFFFF", textColor: "#0B192C" },
  { name: "Charcoal & Gold", backgroundColor: "#090D16", textColor: "#F59E0B" },
  { name: "Off-White & Slate", backgroundColor: "#F8FAFC", textColor: "#0F172A" },
  { name: "Emerald Dark", backgroundColor: "#064E3B", textColor: "#FFFFFF" },
] as const;

function isColor(value: string | undefined, fallback: string) {
  return value && /^#[\da-f]{6}$/i.test(value) ? value : fallback;
}

function getRelativeLuminance(color: string) {
  const channels = color.slice(1).match(/.{2}/g);
  if (!channels) return 0;
  const [red, green, blue] = channels.map((channel) => {
    const value = Number.parseInt(channel, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function getContrastRatio(backgroundColor: string, textColor: string) {
  const backgroundLuminance = getRelativeLuminance(backgroundColor);
  const textLuminance = getRelativeLuminance(textColor);
  const lighter = Math.max(backgroundLuminance, textLuminance);
  const darker = Math.min(backgroundLuminance, textLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

async function uploadStoreImage(ownerId: string, file: File) {
  if (!file.type.startsWith("image/") || file.size > 10 * 1024 * 1024) {
    throw new Error("Choose an image no larger than 10 MB.");
  }
  const path = `${ownerId}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "-")}`;
  const { error: uploadError } = await supabase.storage
    .from("product-images")
    .upload(path, file, { contentType: file.type, upsert: false });
  if (uploadError) throw uploadError;
  return supabase.storage.from("product-images").getPublicUrl(path).data.publicUrl;
}

function ImageUploadPicker({
  label,
  value,
  file,
  onChange,
}: {
  label: string;
  value: string | null;
  file: File | null;
  onChange: (file: File | null) => void;
}) {
  const [localPreview, setLocalPreview] = useState("");
  const previewRef = useRef<string | null>(null);
  useEffect(() => {
    return () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    };
  }, []);

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const selectedFile = event.target.files?.[0] ?? null;
    event.target.value = "";
    if (!selectedFile) return;
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    const isValidImage = selectedFile.type.startsWith("image/")
      && selectedFile.size <= 10 * 1024 * 1024;
    const objectUrl = isValidImage ? URL.createObjectURL(selectedFile) : "";
    previewRef.current = objectUrl || null;
    setLocalPreview(objectUrl);
    onChange(selectedFile);
  }

  const previewUrl = file ? localPreview : value ?? "";

  return (
    <label className="block min-w-0 cursor-pointer rounded-lg border border-dashed border-slate-300 p-3 text-sm font-semibold text-slate-800 transition hover:border-emerald-700 hover:bg-emerald-50/40">
      <span className="block">{label}</span>
      {previewUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={previewUrl} alt={`${label} preview`} className="mt-3 h-32 w-full rounded-md bg-slate-100 object-cover" />
      ) : (
        <span className="mt-3 flex h-32 items-center justify-center rounded-md bg-slate-100 text-xs font-medium text-slate-500">
          Choose an image to preview
        </span>
      )}
      <span className="mt-3 block rounded-md bg-white px-3 py-2 text-center text-xs font-bold text-emerald-800 shadow-sm">
        Choose image
      </span>
      <input
        type="file"
        accept="image/*"
        aria-label={`Upload ${label}`}
        className="sr-only"
        onChange={handleFileChange}
      />
      {file && <span className="mt-2 block truncate text-xs font-normal text-slate-500">{file.name}</span>}
    </label>
  );
}

export default function ShopDashboard() {
  const router = useRouter();
  const [shop, setShop] = useState<Shop | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [ownerId, setOwnerId] = useState("");
  const [backgroundColor, setBackgroundColor] = useState("#FFFFFF");
  const [textColor, setTextColor] = useState("#0B192C");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [activeTab, setActiveTab] = useState<"store" | "admin">("store");
  const [themeFeedback, setThemeFeedback] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [storefrontImageUrl, setStorefrontImageUrl] = useState("");
  const [heroBannerUrl, setHeroBannerUrl] = useState("");
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [storefrontImageFile, setStorefrontImageFile] = useState<File | null>(null);
  const [heroBannerFile, setHeroBannerFile] = useState<File | null>(null);
  const [slogan, setSlogan] = useState("");
  const [whatsappNumber, setWhatsappNumber] = useState("");

  useEffect(() => {
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | undefined;

    async function loadShop() {
      const { data: authData, error: authError } = await supabase.auth.getSession();
      if (authError) throw authError;
      if (!authData.session?.user) {
        router.replace("/login");
        return;
      }

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", authData.session.user.id)
        .maybeSingle();
      if (profileError) throw profileError;
      if (!active) return;
      setOwnerId(authData.session.user.id);
      setRole(profile?.role ?? "buyer");

      const { data, error: shopError } = await supabase
        .from("shops")
        .select(
      "id,name,slug,street,building_name,floor_number,stall_number,theme_config,is_physically_open,is_verified,subscription_expires_at,map_latitude,map_longitude,paystack_subaccount_code,logo_url,storefront_image_url,hero_banner_url,slogan,whatsapp_number",
        )
        .eq("owner_id", authData.session.user.id)
        .limit(1)
        .maybeSingle();
      if (shopError) throw shopError;
      if (!active) return;

      if (!data) {
        setShop(null);
        setLoading(false);
        return;
      }

      const currentShop = data as Shop;
      setShop(currentShop);
      setLogoUrl(currentShop.logo_url ?? "");
      setStorefrontImageUrl(currentShop.storefront_image_url ?? "");
      setHeroBannerUrl(currentShop.hero_banner_url ?? "");
      setSlogan(currentShop.slogan ?? "");
      setWhatsappNumber(currentShop.whatsapp_number ?? "");
      setBackgroundColor(
        isColor(currentShop.theme_config?.backgroundColor, "#FFFFFF"),
      );
      setTextColor(
        isColor(currentShop.theme_config?.textColor, "#0B192C"),
      );
      setThemeFeedback(
        getContrastRatio(
          isColor(currentShop.theme_config?.backgroundColor, "#FFFFFF"),
          isColor(currentShop.theme_config?.textColor, "#0B192C"),
        ) < 4.5
          ? "Choose a text color with at least 4.5:1 contrast to save this theme."
          : "",
      );

      channel = supabase
        .channel(`dashboard-shop-${currentShop.id}`)
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "shops",
            filter: `id=eq.${currentShop.id}`,
          },
          (payload) => {
            if (active) setShop((current) => ({ ...current!, ...payload.new } as Shop));
          },
        )
        .subscribe();
      setLoading(false);
    }

    loadShop().catch((loadError: unknown) => {
      if (active) {
        setError(
          loadError instanceof Error ? loadError.message : "Could not load your shop.",
        );
        setLoading(false);
      }
    });

    return () => {
      active = false;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [router]);

  function chooseBackgroundColor(color: string) {
    setBackgroundColor(color);
    setThemeFeedback(
      getContrastRatio(color, textColor) < 4.5
        ? "Choose a text color with at least 4.5:1 contrast to save this theme."
        : "",
    );
  }

  function chooseTextColor(color: string) {
    if (getContrastRatio(backgroundColor, color) < 4.5) {
      setThemeFeedback("That text color is blocked because it does not meet WCAG AA contrast.");
      return;
    }
    setTextColor(color);
    setThemeFeedback("");
  }

  function chooseThemePreset(background: string, text: string) {
    setBackgroundColor(background);
    setTextColor(text);
    setThemeFeedback("");
  }

  function selectStoreImage(file: File | null, setFile: (file: File | null) => void) {
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 10 * 1024 * 1024) {
      setError("Choose an image no larger than 10 MB.");
      setFile(null);
      return;
    }
    setError("");
    setFile(file);
  }

  async function saveTheme() {
    if (!shop) return;
    if (getContrastRatio(backgroundColor, textColor) < 4.5) {
      setThemeFeedback("Choose a text color with at least 4.5:1 contrast before saving.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { data, error: updateError } = await supabase
        .from("shops")
        .update({ theme_config: { backgroundColor, textColor, accentColor: textColor } })
        .eq("id", shop.id)
        .select(
          "id,name,slug,street,building_name,floor_number,stall_number,theme_config,is_physically_open,is_verified,subscription_expires_at,map_latitude,map_longitude,paystack_subaccount_code,logo_url,storefront_image_url,hero_banner_url,slogan,whatsapp_number",
        )
        .single();

      if (updateError) throw updateError;
      setShop(data as Shop);
      setNotice("Your storefront colors have been updated.");
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Could not update your theme.");
    } finally {
      setBusy(false);
    }
  }

  async function toggleOpenStatus() {
    if (!shop) return;
    setBusy(true);
    setError("");
    setNotice("");
    const { data, error: updateError } = await supabase
      .from("shops")
      .update({ is_physically_open: !shop.is_physically_open })
      .eq("id", shop.id)
      .select(
        "id,name,slug,street,building_name,floor_number,stall_number,theme_config,is_physically_open,is_verified,subscription_expires_at,map_latitude,map_longitude,paystack_subaccount_code,logo_url,storefront_image_url,hero_banner_url,slogan,whatsapp_number",
      )
      .single();

    if (updateError) {
      setError(updateError.message);
    } else {
      setShop(data as Shop);
      setNotice(
        data.is_physically_open
          ? "Your shop is now marked physically open."
          : "Your shop is now marked physically closed.",
      );
    }
    setBusy(false);
  }

  async function saveStorefrontDetails() {
    if (!shop) return;
    setBusy(true);
    setError("");
    setNotice("");
    const savedSlogan = slogan.trim();
    const savedPhone = whatsappNumber.trim();
    try {
      const savedLogo = logoFile ? await uploadStoreImage(ownerId, logoFile) : logoUrl;
      const savedImage = storefrontImageFile
        ? await uploadStoreImage(ownerId, storefrontImageFile)
        : storefrontImageUrl;
      const savedBanner = heroBannerFile
        ? await uploadStoreImage(ownerId, heroBannerFile)
        : heroBannerUrl;

      const { data, error: updateError } = await supabase
        .from("shops")
        .update({
          logo_url: savedLogo || null,
          storefront_image_url: savedImage || null,
          hero_banner_url: savedBanner || null,
          slogan: savedSlogan,
          whatsapp_number: savedPhone,
        })
        .eq("id", shop.id)
        .select(
          "id,name,slug,street,building_name,floor_number,stall_number,theme_config,is_physically_open,is_verified,subscription_expires_at,map_latitude,map_longitude,paystack_subaccount_code,logo_url,storefront_image_url,hero_banner_url,slogan,whatsapp_number",
        )
        .single();
      if (updateError) throw updateError;
      setShop(data as Shop);
      setLogoUrl(savedLogo);
      setStorefrontImageUrl(savedImage);
      setHeroBannerUrl(savedBanner);
      setLogoFile(null);
      setStorefrontImageFile(null);
      setHeroBannerFile(null);
      setNotice("Storefront details saved.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save storefront details.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) {
      setError(signOutError.message);
      return;
    }
    router.push("/");
  }

  return (
    <main className="min-h-screen w-full min-w-0 max-w-full overflow-x-hidden bg-[#f7f5ef] px-3 py-10 sm:px-5">
      <div className="mx-auto w-full min-w-0 max-w-5xl">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <Link href="/" className="text-sm font-bold tracking-wide text-[#176b45]">
            KAMUKUNJI MARKET
          </Link>
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            {shop && (
              <Link
                href={`/shop/${shop.slug}`}
                className="rounded-lg bg-[#176b45] px-4 py-2 text-sm font-semibold text-white hover:bg-[#115638]"
              >
                View Public Storefront
              </Link>
            )}
            <button
              type="button"
              onClick={signOut}
              className="rounded-lg border border-[#dcded6] px-4 py-2 text-sm font-medium text-[#343c36] hover:bg-white"
            >
              Sign out
            </button>
          </div>
        </header>

        <div className="mt-10">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#c36c37]">
            Seller space
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#20251f]">
            Your dashboard
          </h1>
          <p className="mt-2 text-sm text-[#68716a]">
            Manage your storefront and keep buyers up to date.
          </p>
        </div>

        {loading ? (
          <p className="mt-8 text-sm text-[#68716a]">Loading your shop…</p>
        ) : shop ? (
          <>
          <div className="mt-7 flex gap-2 border-b border-slate-200" role="tablist" aria-label="Seller dashboard sections">
            {(["store", "admin"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={activeTab === tab}
                onClick={() => setActiveTab(tab)}
                className={`border-b-2 px-4 py-3 text-sm font-bold capitalize ${
                  activeTab === tab ? "border-amber-500 text-[#0B192C]" : "border-transparent text-slate-500 hover:text-[#0B192C]"
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
          {activeTab === "store" && <>
          <div className="mt-8 grid w-full min-w-0 max-w-full gap-6 lg:grid-cols-[1.1fr_0.9fr]">
            <section className="w-full min-w-0 max-w-full rounded-lg border border-[#e9e4d8] bg-white p-4 shadow-sm sm:p-7">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-sm text-[#68716a]">Your storefront</p>
                  <h2 className="mt-1 text-2xl font-semibold text-[#20251f]">
                    {shop.name}
                  </h2>
                </div>
                <span
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                    shop.is_physically_open
                      ? "bg-green-100 text-green-800"
                      : "bg-red-100 text-red-800"
                  }`}
                >
                  {shop.is_physically_open ? "Physically Open" : "Physically Closed"}
                </span>
              </div>
              <div className="mt-6 rounded-lg bg-[#f7f5ef] p-5">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#68716a]">
                  Public shop link
                </p>
                <Link
                  className="mt-2 block break-all font-medium text-[#176b45] underline-offset-4 hover:underline"
                  href={`/shop/${shop.slug}`}
                >
                  {typeof window !== "undefined"
                    ? `${window.location.origin}/shop/${shop.slug}`
                    : `/shop/${shop.slug}`}
                </Link>
              </div>
              <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
                {[
                  ["Street", shop.street],
                  ["Building", shop.building_name],
                  ["Floor", shop.floor_number],
                  ["Stall", shop.stall_number],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-lg border border-[#ece9e1] p-4">
                    <p className="text-xs text-[#68716a]">{label}</p>
                    <p className="mt-1 font-medium text-[#343c36]">{value}</p>
                  </div>
                ))}
              </div>
              {shop.subscription_expires_at && (
                <p className="mt-5 text-xs text-[#68716a]">
                  Free trial ends{" "}
                  {new Date(shop.subscription_expires_at).toLocaleDateString()}
                </p>
              )}
            </section>

            <section className="w-full min-w-0 max-w-full rounded-lg border border-[#e9e4d8] bg-white p-4 shadow-sm sm:p-7">
              <h2 className="text-xl font-semibold text-[#20251f]">Storefront controls</h2>
              <p className="mt-1 text-sm leading-6 text-[#68716a]">
                Your availability and color changes are published to the public shop.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={toggleOpenStatus}
                className={`mt-6 w-full rounded-lg px-5 py-3.5 font-semibold text-white transition disabled:opacity-60 ${
                  shop.is_physically_open
                    ? "bg-red-600 hover:bg-red-700"
                    : "bg-green-700 hover:bg-green-800"
                }`}
              >
                Mark physically {shop.is_physically_open ? "closed" : "open"}
              </button>

              <div className="mt-8 space-y-4">
                <div>
                  <h3 className="font-semibold text-[#343c36]">Two-color theme</h3>
                  <p className="mt-1 text-xs leading-5 text-slate-600">
                    Choose a business palette or customize both colors. Text colors below WCAG AA contrast are blocked.
                  </p>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {THEME_PRESETS.map((preset) => (
                    <button
                      key={preset.name}
                      type="button"
                      aria-pressed={backgroundColor === preset.backgroundColor && textColor === preset.textColor}
                      onClick={() => chooseThemePreset(preset.backgroundColor, preset.textColor)}
                      className="flex min-h-14 items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2 text-left text-xs font-semibold text-slate-800 hover:border-emerald-700 aria-pressed:border-emerald-700 aria-pressed:ring-2 aria-pressed:ring-emerald-200"
                    >
                      <span>{preset.name}</span>
                      <span className="flex shrink-0 gap-1">
                        {[preset.backgroundColor, preset.textColor].map((color) => (
                          <span
                            key={color}
                            aria-hidden="true"
                            className="h-6 w-6 rounded-full border border-black/15"
                            style={{ backgroundColor: color }}
                          />
                        ))}
                      </span>
                    </button>
                  ))}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="flex items-center justify-between rounded-lg border border-[#deded6] px-3 py-2 text-sm text-[#343c36]">
                    Background
                    <input
                      aria-label="Custom background color"
                      type="color"
                      value={backgroundColor}
                      onChange={(event) => chooseBackgroundColor(event.target.value)}
                      className="h-10 w-14 cursor-pointer rounded border-0 bg-transparent"
                    />
                  </label>
                  <label className="flex items-center justify-between rounded-lg border border-[#deded6] px-3 py-2 text-sm text-[#343c36]">
                    Text
                    <input
                      aria-label="Custom text color"
                      type="color"
                      value={textColor}
                      onChange={(event) => chooseTextColor(event.target.value)}
                      className="h-10 w-14 cursor-pointer rounded border-0 bg-transparent"
                    />
                  </label>
                </div>
                <div
                  className="rounded-lg border border-current/15 p-4 shadow-sm"
                  style={{ backgroundColor, color: textColor }}
                  aria-label="Live storefront theme preview"
                >
                  <p className="text-xs font-semibold uppercase tracking-wider opacity-75">Store preview</p>
                  <p className="mt-2 text-xl font-black">Your shop name</p>
                  <p className="mt-1 text-sm">Featured products · Find us at Kamukunji Market</p>
                </div>
                <p className={`text-xs ${themeFeedback ? "text-red-700" : "text-emerald-800"}`} role="status">
                  {themeFeedback || `${getContrastRatio(backgroundColor, textColor).toFixed(2)}:1 contrast · WCAG AA`}
                </p>
                <button
                  type="button"
                  disabled={busy || getContrastRatio(backgroundColor, textColor) < 4.5}
                  onClick={saveTheme}
                  className="w-full rounded-lg border border-[#176b45] px-5 py-3 font-semibold text-[#176b45] hover:bg-[#f1f8f3] disabled:opacity-60"
                >
                  Save theme
                </button>
              </div>
              <div className="mt-8 space-y-4 border-t border-slate-200 pt-6">
                <h3 className="font-semibold text-[#0B192C]">Storefront media &amp; contact</h3>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-3">
                  <ImageUploadPicker
                    key={logoUrl}
                    label="Store Profile Picture / Logo"
                    value={logoUrl}
                    file={logoFile}
                    onChange={(file) => selectStoreImage(file, setLogoFile)}
                  />
                  <ImageUploadPicker
                    key={storefrontImageUrl}
                    label="Storefront Photo"
                    value={storefrontImageUrl}
                    file={storefrontImageFile}
                    onChange={(file) => selectStoreImage(file, setStorefrontImageFile)}
                  />
                  <ImageUploadPicker
                    key={heroBannerUrl}
                    label="Hero Banner"
                    value={heroBannerUrl}
                    file={heroBannerFile}
                    onChange={(file) => selectStoreImage(file, setHeroBannerFile)}
                  />
                </div>
                {!storefrontImageUrl && <p className="border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">Add a storefront photo so buyers can recognize your stall.</p>}
                {!heroBannerUrl && <p className="border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">Add a wide hero banner to make your storefront stand out.</p>}
                <label className="block text-sm font-medium">Store slogan<input maxLength={180} value={slogan} onChange={(event) => setSlogan(event.target.value)} className="mt-1 w-full border border-slate-300 px-3 py-2" placeholder="Your Kamukunji promise" /></label>
                <label className="block text-sm font-medium">WhatsApp number<input type="tel" value={whatsappNumber} onChange={(event) => setWhatsappNumber(event.target.value)} className="mt-1 w-full border border-slate-300 px-3 py-2" placeholder="+254…" /></label>
                <button type="button" disabled={busy} onClick={() => void saveStorefrontDetails()} className="w-full bg-[#0B192C] px-4 py-3 font-semibold text-white disabled:opacity-50">Save storefront details</button>
              </div>
            </section>
          </div>
          <div className="mt-6 grid w-full min-w-0 max-w-full gap-6 lg:grid-cols-2">
            <ShopMapPinSettings
              shopId={shop.id}
              initialLatitude={shop.map_latitude}
              initialLongitude={shop.map_longitude}
            />
            <PayoutSettings
              existingCode={shop.paystack_subaccount_code}
              onConfigured={(code) =>
                setShop((current) =>
                  current ? { ...current, paystack_subaccount_code: code } : current,
                )
              }
            />
          </div>
          <div className="w-full min-w-0 max-w-full">
            <ProductManager shopId={shop.id} />
          </div>
          </>}
          {activeTab === "admin" && (
            <SellerAdminPanel
              shop={shop}
              storefront={{
                backgroundColor,
                textColor,
                heroBannerUrl,
                logoUrl,
              }}
            />
          )}
          </>
        ) : role === "super_admin" ? (
          <section className="mt-8 rounded-lg border border-[#e9e4d8] bg-white p-8 shadow-sm">
            <h2 className="text-xl font-semibold text-[#20251f]">Platform administration</h2>
            <p className="mt-2 text-sm leading-6 text-[#68716a]">
              Manage subscription settings, product verification, and registered shops.
            </p>
          </section>
        ) : role === "buyer" ? (
          <section className="mt-8 rounded-lg border border-[#e9e4d8] bg-white p-8 shadow-sm">
            <h2 className="text-xl font-semibold text-[#20251f]">You’re all set to shop</h2>
            <p className="mt-2 text-sm leading-6 text-[#68716a]">
              This account is set up as a Buyer. Create a Buyer &amp; Seller account
              to open a digital storefront.
            </p>
            <Link
              href="/"
              className="mt-5 inline-flex rounded-lg bg-[#176b45] px-5 py-3 font-semibold text-white hover:bg-[#115638]"
            >
              Explore Kamukunji Market
            </Link>
          </section>
        ) : (
          <section className="mt-8 rounded-lg border border-[#e9e4d8] bg-white p-8 shadow-sm">
            <h2 className="text-xl font-semibold text-[#20251f]">No storefront yet</h2>
            <p className="mt-2 text-sm leading-6 text-[#68716a]">
              Set up your Kamukunji stall to create your public shop page.
            </p>
            <Link
              href="/onboarding/shop"
              className="mt-5 inline-flex rounded-lg bg-[#176b45] px-5 py-3 font-semibold text-white hover:bg-[#115638]"
            >
              Create a storefront
            </Link>
          </section>
        )}

        {(error || notice) && (
          <p
            role={error ? "alert" : "status"}
            className={`mt-6 rounded-lg px-4 py-3 text-sm ${
              error ? "bg-red-50 text-red-700" : "bg-green-50 text-green-800"
            }`}
          >
            {error || notice}
          </p>
        )}
      </div>
    </main>
  );
}
