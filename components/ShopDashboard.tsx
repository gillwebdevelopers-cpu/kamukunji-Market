"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { ChevronDown } from "lucide-react";
import ProductManager from "@/components/ProductManager";
import PayoutSettings from "@/components/PayoutSettings";
import SellerBillingPanel from "@/components/SellerBillingPanel";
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
  payout_method: string | null;
  payout_account: string | null;
  payout_settlement_bank: string | null;
  payout_status: string;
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
const TEXT_COLOR_OPTIONS = [
  { name: "White", value: "#FFFFFF" },
  { name: "Near-black", value: "#0B192C" },
  { name: "Charcoal", value: "#111827" },
  { name: "Slate", value: "#334155" },
  { name: "Gold", value: "#F59E0B" },
];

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
  const [themeFeedback, setThemeFeedback] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [storefrontImageUrl, setStorefrontImageUrl] = useState("");
  const [heroBannerUrl, setHeroBannerUrl] = useState("");
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [storefrontImageFile, setStorefrontImageFile] = useState<File | null>(null);
  const [slogan, setSlogan] = useState("");
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [street, setStreet] = useState("");
  const [buildingName, setBuildingName] = useState("");
  const [floorNumber, setFloorNumber] = useState("");
  const [stallNumber, setStallNumber] = useState("");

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

      const { data: payoutDetails, error: payoutError } = await supabase
        .from("shop_payout_details")
        .select("method,account,settlement_bank,status")
        .eq("shop_id", data.id)
        .maybeSingle();
      if (payoutError) throw payoutError;

      const currentShop = {
        ...data,
        payout_method: payoutDetails?.method ?? null,
        payout_account: payoutDetails?.account ?? null,
        payout_settlement_bank: payoutDetails?.settlement_bank ?? null,
        payout_status: payoutDetails?.status ?? "not_submitted",
      } as Shop;
      setShop(currentShop);
      setLogoUrl(currentShop.logo_url ?? "");
      setStorefrontImageUrl(currentShop.storefront_image_url ?? "");
      setHeroBannerUrl(currentShop.hero_banner_url ?? "");
      setSlogan(currentShop.slogan ?? "");
      setWhatsappNumber((currentShop.whatsapp_number ?? "").replace(/\D/g, "").replace(/^254/, ""));
      setStreet(currentShop.street);
      setBuildingName(currentShop.building_name);
      setFloorNumber(currentShop.floor_number);
      setStallNumber(currentShop.stall_number);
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
    const availableTextColors = TEXT_COLOR_OPTIONS.filter((option) => getContrastRatio(color, option.value) >= 4.5);
    if (!availableTextColors.some((option) => option.value === textColor)) {
      setTextColor(availableTextColors[0]?.value ?? "#FFFFFF");
    }
    setThemeFeedback("");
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

  async function saveLocationDetails() {
    if (!shop) return;
    setBusy(true);
    setError("");
    setNotice("");
    const { data, error: updateError } = await supabase.from("shops").update({
      street: street.trim(),
      building_name: buildingName.trim(),
      floor_number: floorNumber.trim(),
      stall_number: stallNumber.trim(),
    }).eq("id", shop.id).select("*").single();
    if (updateError) {
      setError(updateError.message);
    } else {
      setShop((current) => current ? { ...current, ...data } as Shop : current);
      setNotice("Stall location details saved.");
    }
    setBusy(false);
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
      setShop({ ...shop, ...data } as Shop);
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
      setShop({ ...shop, ...data } as Shop);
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
    const savedPhone = whatsappNumber.replace(/\D/g, "").replace(/^254/, "");
    try {
      const savedLogo = logoFile ? await uploadStoreImage(ownerId, logoFile) : logoUrl;
      const savedImage = storefrontImageFile
        ? await uploadStoreImage(ownerId, storefrontImageFile)
        : storefrontImageUrl;
      const { data, error: updateError } = await supabase
        .from("shops")
        .update({
          logo_url: savedLogo || null,
          storefront_image_url: savedImage || null,
          slogan: savedSlogan,
          whatsapp_number: savedPhone ? `+254${savedPhone}` : "",
        })
        .eq("id", shop.id)
        .select(
          "id,name,slug,street,building_name,floor_number,stall_number,theme_config,is_physically_open,is_verified,subscription_expires_at,map_latitude,map_longitude,paystack_subaccount_code,logo_url,storefront_image_url,hero_banner_url,slogan,whatsapp_number",
        )
        .single();
      if (updateError) throw updateError;
      setShop({ ...shop, ...data } as Shop);
      setLogoUrl(savedLogo);
      setStorefrontImageUrl(savedImage);
      setLogoFile(null);
      setStorefrontImageFile(null);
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

  const locationFields = [
    { label: "Street", value: street, setValue: setStreet },
    { label: "Building", value: buildingName, setValue: setBuildingName },
    { label: "Floor", value: floorNumber, setValue: setFloorNumber },
    { label: "Stall", value: stallNumber, setValue: setStallNumber },
  ];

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
          {shop.subscription_expires_at && new Date(shop.subscription_expires_at) < new Date() && (
            <div role="alert" className="mt-6 rounded-lg border-2 border-red-700 bg-red-50 px-4 py-3 text-sm font-bold text-red-900">
              Your subscription has expired — your stall is currently hidden from public buyers until you renew.
              <Link href="/dashboard#billing" className="ml-2 underline">Renew subscription</Link>
            </div>
          )}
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
              <details open className="mt-5 rounded-lg border border-[#ece9e1] p-4">
                <summary className="flex cursor-pointer list-none items-center justify-between font-semibold text-[#0B192C]">
                  Location Details <ChevronDown aria-hidden="true" className="h-4 w-4" />
                </summary>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {locationFields.map(({ label, value, setValue }) => (
                    <label key={label} className="text-sm font-medium text-slate-700">
                      {label}
                      <input value={value} onChange={(event) => setValue(event.target.value)}
                        className="mt-1 w-full border border-slate-300 px-3 py-2" />
                    </label>
                  ))}
                </div>
                <button type="button" disabled={busy} onClick={() => void saveLocationDetails()}
                  className="mt-3 rounded-lg bg-[#0B192C] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">
                  Save location
                </button>
              </details>
              {shop.subscription_expires_at && (
                <p className="mt-5 text-xs text-[#68716a]">
                  Subscription access through{" "}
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

              <details open className="mt-8 space-y-4">
                <summary className="flex cursor-pointer list-none items-center justify-between font-semibold text-[#343c36]">
                  Theme Color <ChevronDown aria-hidden="true" className="h-4 w-4" />
                </summary>
                <div>
                  <p className="mt-1 text-xs leading-5 text-slate-600">
                    Choose the background first. Text options are limited to colors with at least 4.5:1 contrast.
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
                    <select
                      aria-label="Text color"
                      value={textColor}
                      onChange={(event) => chooseTextColor(event.target.value)}
                      className="max-w-40 rounded border border-slate-300 bg-white px-2 py-2">
                      {TEXT_COLOR_OPTIONS
                        .filter((option) => getContrastRatio(backgroundColor, option.value) >= 4.5)
                        .map((option) => <option key={option.value} value={option.value}>{option.name}</option>)}
                    </select>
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
              </details>
              <details className="mt-6 border-t border-slate-200 pt-6">
                <summary className="flex cursor-pointer list-none items-center justify-between font-semibold text-[#0B192C]">
                  Storefront Media &amp; Contact <ChevronDown aria-hidden="true" className="h-4 w-4" />
                </summary>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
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
                </div>
                {!storefrontImageUrl && <p className="border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">Add a storefront photo so buyers can recognize your stall.</p>}
                <label className="mt-4 block text-sm font-medium">Store slogan<input maxLength={180} value={slogan} onChange={(event) => setSlogan(event.target.value)} className="mt-1 w-full border border-slate-300 px-3 py-2" placeholder="Your Kamukunji promise" /></label>
                <label className="mt-4 block text-sm font-medium">WhatsApp number
                  <span className="mt-1 flex border border-slate-300">
                    <span className="flex items-center border-r border-slate-300 bg-slate-50 px-3 text-sm font-semibold text-slate-700">+254</span>
                    <input type="tel" inputMode="tel" value={whatsappNumber} onChange={(event) => setWhatsappNumber(event.target.value.replace(/\D/g, "").replace(/^254/, ""))}
                      className="min-w-0 flex-1 px-3 py-2 outline-none" placeholder="0712… or 712…" />
                  </span>
                </label>
                <button type="button" disabled={busy} onClick={() => void saveStorefrontDetails()} className="w-full bg-[#0B192C] px-4 py-3 font-semibold text-white disabled:opacity-50">Save storefront details</button>
              </details>
            </section>
          </div>
          <SellerBillingPanel
            shopId={shop.id}
            subscriptionExpiresAt={shop.subscription_expires_at}
          />
          <div className="mt-6 grid w-full min-w-0 max-w-full gap-6 lg:grid-cols-2">
            <details className="rounded-lg border border-[#e9e4d8] bg-white p-5 shadow-sm sm:p-7">
              <summary className="flex cursor-pointer list-none items-center justify-between font-semibold text-[#0B192C]">
                Interactive Map Pin <ChevronDown aria-hidden="true" className="h-4 w-4" />
              </summary>
              <div className="mt-4">
                <ShopMapPinSettings
                  shopId={shop.id}
                  initialLatitude={shop.map_latitude}
                  initialLongitude={shop.map_longitude}
                />
              </div>
            </details>
            <details className="rounded-lg border border-[#e9e4d8] bg-white p-5 shadow-sm sm:p-7">
              <summary className="flex cursor-pointer list-none items-center justify-between font-semibold text-[#0B192C]">
                Payout Details <ChevronDown aria-hidden="true" className="h-4 w-4" />
              </summary>
              <div className="mt-4">
                <PayoutSettings
                  shopId={shop.id}
                  existingCode={shop.paystack_subaccount_code}
                  initialMethod={shop.payout_method}
                  initialAccount={shop.payout_account}
                  initialSettlementBank={shop.payout_settlement_bank}
                  initialStatus={shop.payout_status}
                />
              </div>
            </details>
          </div>
          <div className="w-full min-w-0 max-w-full">
            <ProductManager shopId={shop.id} />
          </div>
          <div className="mt-6">
            <SellerAdminPanel
              shop={shop}
              storefront={{
                backgroundColor,
                textColor,
                heroBannerUrl,
                storefrontImageUrl,
                logoUrl,
              }}
            />
          </div>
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
