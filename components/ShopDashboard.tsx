"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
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
  subscription_expires_at: string | null;
  map_latitude: number | null;
  map_longitude: number | null;
  paystack_subaccount_code: string | null;
  storefront_image_url: string;
  hero_banner_url: string;
  slogan: string;
  whatsapp_number: string;
};

function isColor(value: string | undefined, fallback: string) {
  return value && /^#[\da-f]{6}$/i.test(value) ? value : fallback;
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
  const [storefrontImageUrl, setStorefrontImageUrl] = useState("");
  const [heroBannerUrl, setHeroBannerUrl] = useState("");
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
          "id,name,slug,street,building_name,floor_number,stall_number,theme_config,is_physically_open,subscription_expires_at,map_latitude,map_longitude,paystack_subaccount_code,storefront_image_url,hero_banner_url,slogan,whatsapp_number",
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

  async function saveTheme() {
    if (!shop) return;
    setBusy(true);
    setError("");
    setNotice("");
    const { data, error: updateError } = await supabase
      .from("shops")
      .update({ theme_config: { backgroundColor, textColor, accentColor: textColor } })
      .eq("id", shop.id)
      .select(
        "id,name,slug,street,building_name,floor_number,stall_number,theme_config,is_physically_open,subscription_expires_at,map_latitude,map_longitude,paystack_subaccount_code,storefront_image_url,hero_banner_url,slogan,whatsapp_number",
      )
      .single();

    if (updateError) {
      setError(updateError.message);
    } else {
      setShop(data as Shop);
      setNotice("Your storefront colors have been updated.");
    }
    setBusy(false);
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
        "id,name,slug,street,building_name,floor_number,stall_number,theme_config,is_physically_open,subscription_expires_at,map_latitude,map_longitude,paystack_subaccount_code,storefront_image_url,hero_banner_url,slogan,whatsapp_number",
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
    const savedImage = storefrontImageUrl.trim();
    let savedBanner = heroBannerUrl.trim();
    const savedSlogan = slogan.trim();
    const savedPhone = whatsappNumber.trim();
    try {
      if (heroBannerFile) {
        if (!heroBannerFile.type.startsWith("image/") || heroBannerFile.size > 10 * 1024 * 1024) {
          throw new Error("Choose an image no larger than 10 MB.");
        }
        const path = `${ownerId}/${crypto.randomUUID()}-${heroBannerFile.name.replace(/[^a-zA-Z0-9._-]/g, "-")}`;
        const { error: uploadError } = await supabase.storage
          .from("product-images")
          .upload(path, heroBannerFile, { contentType: heroBannerFile.type, upsert: false });
        if (uploadError) throw uploadError;
        savedBanner = supabase.storage.from("product-images").getPublicUrl(path).data.publicUrl;
      }

      const { data, error: updateError } = await supabase
        .from("shops")
        .update({
          storefront_image_url: savedImage || null,
          hero_banner_url: savedBanner || null,
          slogan: savedSlogan,
          whatsapp_number: savedPhone,
        })
        .eq("id", shop.id)
        .select(
          "id,name,slug,street,building_name,floor_number,stall_number,theme_config,is_physically_open,subscription_expires_at,map_latitude,map_longitude,paystack_subaccount_code,storefront_image_url,hero_banner_url,slogan,whatsapp_number",
        )
        .single();
      if (updateError) throw updateError;
      setShop(data as Shop);
      setHeroBannerUrl(savedBanner);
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
    <main className="min-h-screen bg-[#f7f5ef] px-5 py-10">
      <div className="mx-auto max-w-5xl">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <Link href="/" className="text-sm font-bold tracking-wide text-[#176b45]">
            KAMUKUNJI MARKET
          </Link>
          <div className="flex items-center gap-3">
            {role === "super_admin" && (
              <Link
                href="/admin"
                className="rounded-lg bg-[#20251f] px-4 py-2 text-sm font-semibold text-white hover:bg-black"
              >
                Admin dashboard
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
          <div className="mt-8 grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
            <section className="rounded-lg border border-[#e9e4d8] bg-white p-7 shadow-sm">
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

            <section className="rounded-lg border border-[#e9e4d8] bg-white p-7 shadow-sm">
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
                <h3 className="font-semibold text-[#343c36]">Theme colors</h3>
                <label className="flex items-center justify-between rounded-lg border border-[#deded6] px-4 py-3 text-sm text-[#343c36]">
                  Background color
                  <input
                    aria-label="Background color"
                    type="color"
                    value={backgroundColor}
                    onChange={(event) => setBackgroundColor(event.target.value)}
                    className="h-10 w-14 cursor-pointer rounded border-0 bg-transparent"
                  />
                </label>
                <label className="flex items-center justify-between rounded-lg border border-[#deded6] px-4 py-3 text-sm text-[#343c36]">
                  Text color
                  <input
                    aria-label="Text color"
                    type="color"
                    value={textColor}
                    onChange={(event) => setTextColor(event.target.value)}
                    className="h-10 w-14 cursor-pointer rounded border-0 bg-transparent"
                  />
                </label>
                <button
                  type="button"
                  disabled={busy}
                  onClick={saveTheme}
                  className="w-full rounded-lg border border-[#176b45] px-5 py-3 font-semibold text-[#176b45] hover:bg-[#f1f8f3] disabled:opacity-60"
                >
                  Save theme
                </button>
              </div>
              <div className="mt-8 space-y-4 border-t border-slate-200 pt-6">
                <h3 className="font-semibold text-[#0B192C]">Storefront media &amp; contact</h3>
                {!storefrontImageUrl && <p className="border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">Add a storefront photo so buyers can recognize your stall.</p>}
                {!heroBannerUrl && <p className="border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">Add a wide hero banner to make your storefront stand out.</p>}
                <label className="block text-sm font-medium">Storefront photo URL<input type="url" value={storefrontImageUrl} onChange={(event) => setStorefrontImageUrl(event.target.value)} className="mt-1 w-full border border-slate-300 px-3 py-2" placeholder="https://…" /></label>
                <label className="block text-sm font-medium">Upload hero banner<input type="file" accept="image/*" onChange={(event) => {
                  const file = event.target.files?.[0] ?? null;
                  if (file && (!file.type.startsWith("image/") || file.size > 10 * 1024 * 1024)) {
                    setError("Choose an image no larger than 10 MB.");
                    setHeroBannerFile(null);
                    event.target.value = "";
                    return;
                  }
                  setError("");
                  setHeroBannerFile(file);
                }} className="mt-1 block w-full border border-slate-300 px-3 py-2" /></label>
                <label className="block text-sm font-medium">Hero banner URL<input type="url" value={heroBannerUrl} onChange={(event) => setHeroBannerUrl(event.target.value)} className="mt-1 w-full border border-slate-300 px-3 py-2" placeholder="https://…" /></label>
                <label className="block text-sm font-medium">Store slogan<input maxLength={180} value={slogan} onChange={(event) => setSlogan(event.target.value)} className="mt-1 w-full border border-slate-300 px-3 py-2" placeholder="Your Kamukunji promise" /></label>
                <label className="block text-sm font-medium">WhatsApp number<input type="tel" value={whatsappNumber} onChange={(event) => setWhatsappNumber(event.target.value)} className="mt-1 w-full border border-slate-300 px-3 py-2" placeholder="+254…" /></label>
                <button type="button" disabled={busy} onClick={() => void saveStorefrontDetails()} className="w-full bg-[#0B192C] px-4 py-3 font-semibold text-white disabled:opacity-50">Save storefront details</button>
              </div>
            </section>
          </div>
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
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
          <ProductManager shopId={shop.id} />
          </>}
          {activeTab === "admin" && (
            <SellerAdminPanel shopId={shop.id} storefrontImageUrl={storefrontImageUrl} />
          )}
          </>
        ) : role === "super_admin" ? (
          <section className="mt-8 rounded-lg border border-[#e9e4d8] bg-white p-8 shadow-sm">
            <h2 className="text-xl font-semibold text-[#20251f]">Platform administration</h2>
            <p className="mt-2 text-sm leading-6 text-[#68716a]">
              Manage subscription settings, product verification, and registered shops.
            </p>
            <Link
              href="/admin"
              className="mt-5 inline-flex rounded-lg bg-[#176b45] px-5 py-3 font-semibold text-white hover:bg-[#115638]"
            >
              Open admin dashboard
            </Link>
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
