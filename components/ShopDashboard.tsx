"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import ProductManager from "@/components/ProductManager";
import PayoutSettings from "@/components/PayoutSettings";
import ShopMapPinSettings from "@/components/ShopMapPinSettings";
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
    accentColor?: string;
  } | null;
  is_physically_open: boolean;
  subscription_expires_at: string | null;
  map_latitude: number | null;
  map_longitude: number | null;
  paystack_subaccount_code: string | null;
};

function isColor(value: string | undefined, fallback: string) {
  return value && /^#[\da-f]{6}$/i.test(value) ? value : fallback;
}

export default function ShopDashboard() {
  const router = useRouter();
  const [shop, setShop] = useState<Shop | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [backgroundColor, setBackgroundColor] = useState("#f7f5ef");
  const [accentColor, setAccentColor] = useState("#176b45");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | undefined;

    async function loadShop() {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) {
        router.replace("/login");
        return;
      }

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", authData.user.id)
        .maybeSingle();
      if (profileError) throw profileError;
      if (!active) return;
      setRole(profile?.role ?? "buyer");

      const { data, error: shopError } = await supabase
        .from("shops")
        .select(
          "id,name,slug,street,building_name,floor_number,stall_number,theme_config,is_physically_open,subscription_expires_at,map_latitude,map_longitude,paystack_subaccount_code",
        )
        .eq("owner_id", authData.user.id)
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
      setBackgroundColor(
        isColor(currentShop.theme_config?.backgroundColor, "#f7f5ef"),
      );
      setAccentColor(isColor(currentShop.theme_config?.accentColor, "#176b45"));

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
      .update({ theme_config: { backgroundColor, accentColor } })
      .eq("id", shop.id)
      .select(
        "id,name,slug,street,building_name,floor_number,stall_number,theme_config,is_physically_open,subscription_expires_at,map_latitude,map_longitude,paystack_subaccount_code",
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
        "id,name,slug,street,building_name,floor_number,stall_number,theme_config,is_physically_open,subscription_expires_at,map_latitude,map_longitude,paystack_subaccount_code",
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
                className="rounded-full bg-[#20251f] px-4 py-2 text-sm font-semibold text-white hover:bg-black"
              >
                Admin dashboard
              </Link>
            )}
            <button
              type="button"
              onClick={signOut}
              className="rounded-full border border-[#dcded6] px-4 py-2 text-sm font-medium text-[#343c36] hover:bg-white"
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
          <div className="mt-8 grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
            <section className="rounded-3xl border border-[#e9e4d8] bg-white p-7 shadow-sm">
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
              <div className="mt-6 rounded-2xl bg-[#f7f5ef] p-5">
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
                  <div key={label} className="rounded-xl border border-[#ece9e1] p-4">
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

            <section className="rounded-3xl border border-[#e9e4d8] bg-white p-7 shadow-sm">
              <h2 className="text-xl font-semibold text-[#20251f]">Storefront controls</h2>
              <p className="mt-1 text-sm leading-6 text-[#68716a]">
                Your availability and color changes are published to the public shop.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={toggleOpenStatus}
                className={`mt-6 w-full rounded-xl px-5 py-3.5 font-semibold text-white transition disabled:opacity-60 ${
                  shop.is_physically_open
                    ? "bg-red-600 hover:bg-red-700"
                    : "bg-green-700 hover:bg-green-800"
                }`}
              >
                Mark physically {shop.is_physically_open ? "closed" : "open"}
              </button>

              <div className="mt-8 space-y-4">
                <h3 className="font-semibold text-[#343c36]">Theme colors</h3>
                <label className="flex items-center justify-between rounded-xl border border-[#deded6] px-4 py-3 text-sm text-[#343c36]">
                  Background color
                  <input
                    aria-label="Background color"
                    type="color"
                    value={backgroundColor}
                    onChange={(event) => setBackgroundColor(event.target.value)}
                    className="h-10 w-14 cursor-pointer rounded border-0 bg-transparent"
                  />
                </label>
                <label className="flex items-center justify-between rounded-xl border border-[#deded6] px-4 py-3 text-sm text-[#343c36]">
                  Accent color
                  <input
                    aria-label="Accent color"
                    type="color"
                    value={accentColor}
                    onChange={(event) => setAccentColor(event.target.value)}
                    className="h-10 w-14 cursor-pointer rounded border-0 bg-transparent"
                  />
                </label>
                <button
                  type="button"
                  disabled={busy}
                  onClick={saveTheme}
                  className="w-full rounded-xl border border-[#176b45] px-5 py-3 font-semibold text-[#176b45] hover:bg-[#f1f8f3] disabled:opacity-60"
                >
                  Save theme
                </button>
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
          </>
        ) : role === "super_admin" ? (
          <section className="mt-8 rounded-3xl border border-[#e9e4d8] bg-white p-8 shadow-sm">
            <h2 className="text-xl font-semibold text-[#20251f]">Platform administration</h2>
            <p className="mt-2 text-sm leading-6 text-[#68716a]">
              Manage subscription settings, product verification, and registered shops.
            </p>
            <Link
              href="/admin"
              className="mt-5 inline-flex rounded-xl bg-[#176b45] px-5 py-3 font-semibold text-white hover:bg-[#115638]"
            >
              Open admin dashboard
            </Link>
          </section>
        ) : role === "buyer" ? (
          <section className="mt-8 rounded-3xl border border-[#e9e4d8] bg-white p-8 shadow-sm">
            <h2 className="text-xl font-semibold text-[#20251f]">You’re all set to shop</h2>
            <p className="mt-2 text-sm leading-6 text-[#68716a]">
              This account is set up as a Buyer. Create a Buyer &amp; Seller account
              to open a digital storefront.
            </p>
            <Link
              href="/"
              className="mt-5 inline-flex rounded-xl bg-[#176b45] px-5 py-3 font-semibold text-white hover:bg-[#115638]"
            >
              Explore Kamukunji Market
            </Link>
          </section>
        ) : (
          <section className="mt-8 rounded-3xl border border-[#e9e4d8] bg-white p-8 shadow-sm">
            <h2 className="text-xl font-semibold text-[#20251f]">No storefront yet</h2>
            <p className="mt-2 text-sm leading-6 text-[#68716a]">
              Set up your Kamukunji stall to create your public shop page.
            </p>
            <Link
              href="/onboarding/shop"
              className="mt-5 inline-flex rounded-xl bg-[#176b45] px-5 py-3 font-semibold text-white hover:bg-[#115638]"
            >
              Create a storefront
            </Link>
          </section>
        )}

        {(error || notice) && (
          <p
            role={error ? "alert" : "status"}
            className={`mt-6 rounded-xl px-4 py-3 text-sm ${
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
