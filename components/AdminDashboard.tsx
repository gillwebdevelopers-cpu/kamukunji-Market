"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type AdminProduct = {
  id: string;
  shop_id: string;
  title: string;
  category: string;
  retail_price: number;
  wholesale_price: number;
  minimum_order_quantity: number;
  images: string[];
  verification_video_url: string;
  verification_status: string;
  in_stock: boolean;
  created_at: string;
};

type AdminShop = {
  id: string;
  name: string;
  slug: string;
  is_verified: boolean;
  is_sponsored: boolean;
  paystack_subaccount_code: string | null;
};

type PendingPayout = {
  shop_id: string;
  method: string;
  account: string;
  settlement_bank: string;
  status: string;
  updated_at: string;
};

type PlatformSettings = {
  id: number;
  free_shops_remaining: number;
  free_trial_days: number;
  home_hero_image_url: string | null;
  platform_commission_percent: number;
  launch_promo_active: boolean;
};

type AdminNotification = {
  id: string;
  title: string;
  message: string;
  created_at: string;
  read_at: string | null;
};

export default function AdminDashboard() {
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [shops, setShops] = useState<AdminShop[]>([]);
  const [pendingPayouts, setPendingPayouts] = useState<PendingPayout[]>([]);
  const [payoutStatuses, setPayoutStatuses] = useState<Record<string, string>>({});
  const [notifications, setNotifications] = useState<AdminNotification[]>([]);
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [freeShops, setFreeShops] = useState("0");
  const [trialDays, setTrialDays] = useState("30");
  const [heroImageUrl, setHeroImageUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;

    async function loadNotifications() {
      const { data, error: notificationError } = await supabase
        .from("platform_admin_notifications")
        .select("id,title,message,created_at,read_at")
        .order("created_at", { ascending: false })
        .limit(30);
      if (notificationError) throw notificationError;
      if (active) setNotifications((data ?? []) as AdminNotification[]);
    }

    async function loadAdminData() {
      const [productResult, shopResult, settingsResult, payoutResult, payoutStatusResult] = await Promise.all([
        supabase
          .from("products")
          .select(
            "id,shop_id,title,category,retail_price,wholesale_price,minimum_order_quantity,images,verification_video_url,verification_status,in_stock,created_at",
          )
          .order("created_at", { ascending: false }),
        supabase
          .from("shops")
          .select("id,name,slug,is_verified,is_sponsored,paystack_subaccount_code")
          .order("name"),
        supabase
          .from("platform_settings")
          .select("id,free_shops_remaining,free_trial_days,home_hero_image_url,platform_commission_percent,launch_promo_active")
          .eq("id", 1)
          .single(),
        supabase
          .from("shop_payout_details")
          .select("shop_id,method,account,settlement_bank,status,updated_at")
          .in("status", ["pending", "processing"])
          .order("updated_at", { ascending: true }),
        supabase
          .from("shop_payout_details")
          .select("shop_id,status"),
      ]);
      if (productResult.error) throw productResult.error;
      if (shopResult.error) throw shopResult.error;
      if (settingsResult.error) throw settingsResult.error;
      if (payoutResult.error) throw payoutResult.error;
      if (payoutStatusResult.error) throw payoutStatusResult.error;
      if (!active) return;

      setProducts((productResult.data ?? []) as AdminProduct[]);
      setShops((shopResult.data ?? []) as AdminShop[]);
      setPendingPayouts((payoutResult.data ?? []) as PendingPayout[]);
      setPayoutStatuses(Object.fromEntries(
        (payoutStatusResult.data ?? []).map((payout) => [payout.shop_id, payout.status]),
      ));
      const currentSettings = settingsResult.data as PlatformSettings;
      setSettings(currentSettings);
      setFreeShops(String(currentSettings.free_shops_remaining));
      setTrialDays(String(currentSettings.free_trial_days));
      setHeroImageUrl(currentSettings.home_hero_image_url ?? "");
      setLoading(false);
      await loadNotifications();
    }

    loadAdminData().catch((loadError: unknown) => {
      if (active) {
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Could not load the admin dashboard.",
        );
        setLoading(false);
      }
    });

    const notificationRefresh = window.setInterval(() => {
      void loadNotifications().catch((loadError: unknown) => {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : "Could not refresh admin notifications.");
        }
      });
    }, 30_000);
    return () => {
      active = false;
      window.clearInterval(notificationRefresh);
    };
  }, []);

  async function markNotificationRead(notification: AdminNotification) {
    if (notification.read_at) return;
    const readAt = new Date().toISOString();
    const { error: updateError } = await supabase
      .from("platform_admin_notifications")
      .update({ read_at: readAt })
      .eq("id", notification.id);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setNotifications((current) => current.map((item) =>
      item.id === notification.id ? { ...item, read_at: readAt } : item,
    ));
  }

  async function saveSettings() {
    if (!settings) return;
    const freeShopsCount = Number(freeShops);
    const freeTrialDays = Number(trialDays);
    if (
      !Number.isInteger(freeShopsCount) ||
      freeShopsCount < 0 ||
      !Number.isInteger(freeTrialDays) ||
      freeTrialDays < 0
    ) {
      setError("Enter valid free-shop and trial-day settings.");
      return;
    }

    setBusy("settings");
    setError("");
    setNotice("");
    const { data, error: updateError } = await supabase
      .from("platform_settings")
      .update({
        free_shops_remaining: freeShopsCount,
        free_trial_days: freeTrialDays,
      })
      .eq("id", settings.id)
      .select("id,free_shops_remaining,free_trial_days,home_hero_image_url,platform_commission_percent,launch_promo_active")
      .single();

    if (updateError) {
      setError(updateError.message);
    } else {
      const updatedSettings = data as PlatformSettings;
      setSettings(updatedSettings);
      setFreeShops(String(updatedSettings.free_shops_remaining));
      setTrialDays(String(updatedSettings.free_trial_days));
      setHeroImageUrl(updatedSettings.home_hero_image_url ?? "");
      setNotice("Subscription settings saved.");
    }
    setBusy("");
  }

  async function activateLaunchPromo() {
    if (!settings) return;
    setBusy("promo");
    setError("");
    setNotice("");
    const { data, error: updateError } = await supabase
      .from("platform_settings")
      .update({
        free_shops_remaining: 200,
        free_trial_days: 365,
        launch_promo_active: true,
      })
      .eq("id", settings.id)
      .select("id,free_shops_remaining,free_trial_days,home_hero_image_url,platform_commission_percent,launch_promo_active")
      .single();
    if (updateError) {
      setError(updateError.message);
    } else {
      const updatedSettings = data as PlatformSettings;
      setSettings(updatedSettings);
      setFreeShops(String(updatedSettings.free_shops_remaining));
      setTrialDays(String(updatedSettings.free_trial_days));
      setNotice("The 200-stall, 12-month launch promotion is active.");
    }
    setBusy("");
  }

  async function uploadHeroImage(file: File) {
    if (!settings) return;
    if (!file.type.startsWith("image/") || file.size > 10 * 1024 * 1024) {
      setError("Choose an image no larger than 10 MB.");
      return;
    }

    setBusy("hero");
    setError("");
    setNotice("");
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) throw new Error("Sign in again before uploading the homepage image.");

      const path = `${authData.user.id}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "-")}`;
      const { error: uploadError } = await supabase.storage
        .from("product-images")
        .upload(path, file, { contentType: file.type, upsert: false });
      if (uploadError) throw uploadError;

      const imageUrl = supabase.storage.from("product-images").getPublicUrl(path).data.publicUrl;
      const { data, error: updateError } = await supabase
        .from("platform_settings")
        .update({ home_hero_image_url: imageUrl })
        .eq("id", settings.id)
        .select("id,free_shops_remaining,free_trial_days,home_hero_image_url,platform_commission_percent,launch_promo_active")
        .single();
      if (updateError) throw updateError;

      const updatedSettings = data as PlatformSettings;
      setSettings(updatedSettings);
      setHeroImageUrl(updatedSettings.home_hero_image_url ?? "");
      setNotice("Homepage hero image uploaded and saved.");
    } catch (uploadError) {
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : "Could not upload and save the homepage hero image.",
      );
    } finally {
      setBusy("");
    }
  }

  async function updateProductStatus(productId: string, status: "approved" | "rejected") {
    setBusy(productId);
    setError("");
    setNotice("");
    const { data, error: updateError } = await supabase
      .from("products")
      .update({ verification_status: status })
      .eq("id", productId)
      .select("id,verification_status")
      .single();

    if (updateError) {
      setError(updateError.message);
    } else {
      setProducts((current) =>
        current.map((product) =>
          product.id === productId
            ? { ...product, verification_status: data.verification_status }
            : product,
        ),
      );
      setNotice(`Product ${status}.`);
    }
    setBusy("");
  }

  async function toggleShopFlag(shop: AdminShop, flag: "is_verified" | "is_sponsored") {
    setBusy(`${shop.id}-${flag}`);
    setError("");
    setNotice("");
    const { data, error: updateError } = await supabase
      .from("shops")
      .update({ [flag]: !shop[flag] })
      .eq("id", shop.id)
      .select("id,name,slug,is_verified,is_sponsored,paystack_subaccount_code")
      .single();

    if (updateError) {
      setError(updateError.message);
    } else {
      setShops((current) =>
        current.map((item) => item.id === shop.id ? data as AdminShop : item),
      );
    }
    setBusy("");
  }

  async function createPayoutAccount(payout: PendingPayout) {
    setBusy(`payout-${payout.shop_id}`);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/paystack/subaccount", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shopId: payout.shop_id }),
      });
      const result = await response.json() as { error?: string; subaccountCode?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not create the payout account.");
      setPendingPayouts((current) => current.filter((item) => item.shop_id !== payout.shop_id));
      setShops((current) => current.map((shop) => shop.id === payout.shop_id
        ? { ...shop, paystack_subaccount_code: result.subaccountCode ?? null }
        : shop));
      setPayoutStatuses((current) => ({ ...current, [payout.shop_id]: "approved" }));
      setNotice(`Paystack subaccount created for ${shopNames.get(payout.shop_id) ?? "shop"}.`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not create the payout account.");
    } finally {
      setBusy("");
    }
  }

  const shopNames = new Map(shops.map((shop) => [shop.id, shop.name]));

  return (
    <main className="min-h-screen bg-[#f7f5ef] px-5 py-8 sm:px-8 sm:py-10">
      <div className="mx-auto max-w-7xl">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <Link href="/dashboard" className="text-sm font-bold tracking-wide text-[#176b45]">
            ← Seller dashboard
          </Link>
          <span className="rounded-full bg-[#20251f] px-4 py-2 text-xs font-semibold uppercase tracking-wide text-white">
            Super admin
          </span>
        </header>
        <div className="mt-8">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#c36c37]">
            Platform controls
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#20251f]">
            Admin dashboard
          </h1>
          <p className="mt-2 text-sm text-[#68716a]">
            Manage platform payments and free trials, review product verification, and curate registered shops.
          </p>
        </div>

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

        {loading ? (
          <p className="mt-8 text-sm text-[#68716a]">Loading admin data…</p>
        ) : (
          <>
            <section className="mt-8 rounded-lg border border-[#e9e4d8] bg-white p-6 shadow-sm sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-semibold text-[#20251f]">Notifications</h2>
                  <p className="mt-1 text-sm text-[#68716a]">
                    Seller subscription payments and the first-200 offer status.
                  </p>
                </div>
                <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">
                  {notifications.filter((item) => !item.read_at).length} unread
                </span>
              </div>
              {notifications.length === 0 ? (
                <p className="mt-5 rounded-lg bg-[#f7f5ef] p-5 text-sm text-[#68716a]">
                  No platform notifications yet.
                </p>
              ) : (
                <div className="mt-4 divide-y divide-[#ece9e1]">
                  {notifications.map((notification) => (
                    <article key={notification.id} className={`flex flex-wrap items-start justify-between gap-3 py-4 ${notification.read_at ? "opacity-70" : ""}`}>
                      <div>
                        <h3 className="font-semibold text-[#20251f]">{notification.title}</h3>
                        <p className="mt-1 text-sm text-[#68716a]">{notification.message}</p>
                        <time className="mt-1 block text-xs text-slate-500" dateTime={notification.created_at}>
                          {new Date(notification.created_at).toLocaleString()}
                        </time>
                      </div>
                      {!notification.read_at && (
                        <button type="button" onClick={() => void markNotificationRead(notification)}
                          className="rounded border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                          Mark read
                        </button>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>
            <section className="mt-8 rounded-lg border border-[#e9e4d8] bg-white p-6 shadow-sm sm:p-8">
              <h2 className="text-xl font-semibold text-[#20251f]">Platform settings</h2>
              <p className="mt-1 text-sm text-[#68716a]">
                Set existing free trials. Product orders use a fixed 3% platform commission.
              </p>
              <div className="mt-5 grid gap-4 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
                <label className="block text-sm font-medium text-[#343c36]">
                  Free shops remaining
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={freeShops}
                    onChange={(event) => setFreeShops(event.target.value)}
                    className="mt-2 w-full rounded-lg border border-[#deded6] px-4 py-3"
                  />
                </label>
                <label className="block text-sm font-medium text-[#343c36]">
                  Free trial days
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={trialDays}
                    onChange={(event) => setTrialDays(event.target.value)}
                    className="mt-2 w-full rounded-lg border border-[#deded6] px-4 py-3"
                  />
                </label>
                <label className="block text-sm font-medium text-[#343c36]">
                  Platform commission (%)
                  <input value="3" readOnly
                    className="mt-2 w-full rounded-lg border border-[#deded6] bg-slate-50 px-4 py-3" />
                </label>
                <button
                  type="button"
                  disabled={busy === "settings"}
                  onClick={() => void saveSettings()}
                  className="rounded-lg bg-[#176b45] px-5 py-3 font-semibold text-white disabled:opacity-60"
                >
                  {busy === "settings" ? "Saving…" : "Save settings"}
                </button>
              </div>
              <button
                type="button"
                disabled={busy === "promo"}
                onClick={() => void activateLaunchPromo()}
                className="mt-4 rounded-lg border-2 border-amber-600 bg-amber-100 px-5 py-3 text-sm font-black text-[#0B192C] disabled:opacity-60"
              >
                {busy === "promo" ? "Activating promotion…" : "Activate 200 Free Stalls (12 Months / 365 Days)"}
              </button>
              <div className="mt-6 border-t border-slate-200 pt-5">
                <label className="block text-sm font-medium text-[#343c36]">
                  Homepage hero image
                  <input
                    type="file"
                    accept="image/*"
                    disabled={busy === "hero" || loading}
                    onChange={(event) => {
                      const file = event.currentTarget.files?.[0];
                      event.currentTarget.value = "";
                      if (file) void uploadHeroImage(file);
                    }}
                    className="mt-2 w-full rounded-lg border border-slate-300 px-4 py-3 disabled:opacity-60"
                  />
                </label>
                {busy === "hero" && (
                  <p role="status" className="mt-2 text-sm text-[#68716a]">
                    Uploading and saving homepage image…
                  </p>
                )}
                {heroImageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={heroImageUrl}
                    alt="Homepage hero preview"
                    className="mt-3 max-h-48 w-full object-cover"
                  />
                )}
              </div>
            </section>

            <section className="mt-8 rounded-lg border border-[#e9e4d8] bg-white p-6 shadow-sm sm:p-8">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="text-xl font-semibold text-[#20251f]">Product verification queue</h2>
                  <p className="mt-1 text-sm text-[#68716a]">
                    Review gallery photos beside the seller’s camera verification video.
                  </p>
                </div>
                <span className="text-sm text-[#68716a]">{products.length} products</span>
              </div>
              {products.length === 0 ? (
                <p className="mt-5 rounded-lg bg-[#f7f5ef] p-5 text-sm text-[#68716a]">
                  No products have been submitted yet.
                </p>
              ) : (
                <div className="mt-5 space-y-5">
                  {products.map((product) => (
                    <article key={product.id} className="rounded-lg border border-[#ece9e1] p-4 sm:p-5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <h3 className="font-semibold text-[#20251f]">{product.title}</h3>
                          <p className="mt-1 text-sm text-[#68716a]">
                            {shopNames.get(product.shop_id) ?? "Shop"} · {product.category} ·
                            {" "}KES {Number(product.retail_price).toLocaleString()} retail
                          </p>
                        </div>
                        <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold capitalize text-amber-800">
                          {product.verification_status}
                        </span>
                      </div>
                      <div className="mt-4 grid gap-4 lg:grid-cols-2">
                        <div>
                          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#68716a]">
                            Product gallery
                          </p>
                          <div className="grid grid-cols-3 gap-2">
                            {product.images?.map((image, index) => (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                key={`${product.id}-${index}`}
                                src={image}
                                alt={`${product.title} photo ${index + 1}`}
                                className="aspect-square w-full rounded-lg object-cover"
                              />
                            ))}
                          </div>
                        </div>
                        <div>
                          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#68716a]">
                            Live camera verification
                          </p>
                          <video
                            controls
                            playsInline
                            preload="metadata"
                            src={product.verification_video_url}
                            className="max-h-80 w-full rounded-lg bg-black"
                          >
                            Your browser does not support video playback.
                          </video>
                        </div>
                      </div>
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                        <p className="text-xs text-[#68716a]">
                          Shop: {shopNames.get(product.shop_id) ?? "Unknown shop"}
                        </p>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={busy === product.id || product.verification_status === "approved"}
                            onClick={() => void updateProductStatus(product.id, "approved")}
                            className="rounded-lg bg-green-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={busy === product.id || product.verification_status === "rejected"}
                            onClick={() => void updateProductStatus(product.id, "rejected")}
                            className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            <section className="mt-8 rounded-lg border border-[#e9e4d8] bg-white p-6 shadow-sm sm:p-8">
              <h2 className="text-xl font-semibold text-[#20251f]">Payout approvals</h2>
              <p className="mt-1 text-sm text-[#68716a]">
                Sellers are connected automatically when they save payout details. Use this queue for setup retries.
              </p>
              {pendingPayouts.length === 0 ? (
                <p className="mt-5 rounded-lg bg-[#f7f5ef] p-5 text-sm text-[#68716a]">
                  No payout requests are waiting for approval.
                </p>
              ) : (
                <div className="mt-5 divide-y divide-[#ece9e1]">
                  {pendingPayouts.map((payout) => (
                    <article key={payout.shop_id} className="flex flex-wrap items-center justify-between gap-4 py-4">
                      <div>
                        <h3 className="font-semibold text-[#20251f]">
                          {shopNames.get(payout.shop_id) ?? "Shop payout request"}
                        </h3>
                        <p className="mt-1 text-sm capitalize text-[#68716a]">
                          {payout.method.replace("_", " ")} · {payout.account} · provider {payout.settlement_bank}
                        </p>
                        {payout.status === "processing" && (
                          <span className="mt-1 inline-block text-xs font-semibold text-amber-800">Processing</span>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={busy === `payout-${payout.shop_id}` || payout.status !== "pending"}
                        onClick={() => void createPayoutAccount(payout)}
                        className="rounded-lg bg-[#0B192C] px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
                      >
                        {busy === `payout-${payout.shop_id}` ? "Creating…" : "Approve & create Paystack account"}
                      </button>
                    </article>
                  ))}
                </div>
              )}
            </section>

            <section className="mt-8 rounded-lg border border-[#e9e4d8] bg-white p-6 shadow-sm sm:p-8">
              <h2 className="text-xl font-semibold text-[#20251f]">Registered shops</h2>
              <div className="mt-5 divide-y divide-[#ece9e1]">
                {shops.map((shop) => (
                  <article key={shop.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
                    <div>
                      <h3 className="font-semibold text-[#20251f]">{shop.name}</h3>
                      <Link href={`/shop/${shop.slug}`} className="text-sm text-[#176b45] hover:underline">
                        /shop/{shop.slug}
                      </Link>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                          payoutStatuses[shop.id] === "approved"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-900"
                        }`}>
                          Payout {payoutStatuses[shop.id] ?? "not submitted"}
                        </span>
                        {shop.paystack_subaccount_code && (
                          <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                            {shop.paystack_subaccount_code}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy === `${shop.id}-is_verified`}
                        onClick={() => void toggleShopFlag(shop, "is_verified")}
                        className={`rounded-lg px-3 py-2 text-sm font-semibold ${
                          shop.is_verified ? "bg-green-100 text-green-800" : "bg-[#f1f0eb] text-[#343c36]"
                        }`}
                      >
                        {shop.is_verified ? "Verified" : "Verify shop"}
                      </button>
                      <button
                        type="button"
                        disabled={busy === `${shop.id}-is_sponsored`}
                        onClick={() => void toggleShopFlag(shop, "is_sponsored")}
                        className={`rounded-lg px-3 py-2 text-sm font-semibold ${
                          shop.is_sponsored ? "bg-amber-100 text-amber-900" : "bg-[#f1f0eb] text-[#343c36]"
                        }`}
                      >
                        {shop.is_sponsored ? "Sponsored" : "Sponsor shop"}
                      </button>
                    </div>
                  </article>
                ))}
                {shops.length === 0 && (
                  <p className="py-4 text-sm text-[#68716a]">No shops are registered yet.</p>
                )}
              </div>
            </section>
          </>
        )}
      </div>
    </main>
  );
}
