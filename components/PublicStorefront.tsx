"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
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
};

function isColor(value: string | undefined, fallback: string) {
  return value && /^#[\da-f]{6}$/i.test(value) ? value : fallback;
}

export default function PublicStorefront({ slug }: { slug: string }) {
  const [shop, setShop] = useState<Shop | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | undefined;

    async function loadShop() {
      const { data, error: queryError } = await supabase
        .from("shops")
        .select(
          "id,name,slug,street,building_name,floor_number,stall_number,theme_config,is_physically_open",
        )
        .eq("slug", slug)
        .maybeSingle();
      if (queryError) throw queryError;
      if (!active) return;
      if (!data) {
        setLoading(false);
        return;
      }

      setShop(data as Shop);
      channel = supabase
        .channel(`public-shop-${data.id}`)
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "shops",
            filter: `id=eq.${data.id}`,
          },
          (payload) => {
            if (active) setShop((current) => ({ ...current!, ...payload.new } as Shop));
          },
        )
        .subscribe();
      setLoading(false);
    }

    loadShop().catch((queryError: unknown) => {
      if (active) {
        setError(
          queryError instanceof Error
            ? queryError.message
            : "Could not load this storefront.",
        );
        setLoading(false);
      }
    });

    return () => {
      active = false;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [slug]);

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f7f5ef] px-5">
        <p className="text-sm text-[#68716a]">Loading storefront…</p>
      </main>
    );
  }

  if (error || !shop) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-[#f7f5ef] px-5 text-center">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#c36c37]">
          Kamukunji Market
        </p>
        <h1 className="mt-3 text-2xl font-semibold text-[#20251f]">
          {error ? "Storefront unavailable" : "Shop not found"}
        </h1>
        <p className="mt-2 max-w-md text-sm leading-6 text-[#68716a]">
          {error || "This shop link may be incorrect or the storefront is no longer available."}
        </p>
        <Link href="/" className="mt-5 font-semibold text-[#176b45] hover:underline">
          Back to Kamukunji Market
        </Link>
      </main>
    );
  }

  const background = isColor(shop.theme_config?.backgroundColor, "#f7f5ef");
  const accent = isColor(shop.theme_config?.accentColor, "#176b45");

  return (
    <main
      className="min-h-screen px-5 py-8 sm:px-8 sm:py-12"
      style={{ backgroundColor: background }}
    >
      <div className="mx-auto max-w-5xl">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <Link href="/" className="text-sm font-bold tracking-wide" style={{ color: accent }}>
            KAMUKUNJI MARKET
          </Link>
          <Link
            href="/login"
            className="rounded-full border border-black/10 px-4 py-2 text-sm font-medium text-[#343c36] hover:bg-white/60"
          >
            Seller sign in
          </Link>
        </header>

        <section className="mt-10 overflow-hidden rounded-[2rem] bg-white/80 shadow-sm">
          <div className="p-7 sm:p-12">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#c36c37]">
                Kamukunji digital storefront
              </p>
              <span
                className={`rounded-full px-4 py-2 text-sm font-semibold ${
                  shop.is_physically_open
                    ? "bg-green-100 text-green-800"
                    : "bg-red-100 text-red-800"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`mr-2 inline-block h-2 w-2 rounded-full ${
                    shop.is_physically_open ? "bg-green-600" : "bg-red-600"
                  }`}
                />
                {shop.is_physically_open ? "Physically Open" : "Physically Closed"}
              </span>
            </div>
            <h1
              className="mt-5 max-w-3xl text-4xl font-semibold tracking-tight text-[#20251f] sm:text-6xl"
              style={{ textDecorationColor: accent }}
            >
              {shop.name}
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-7 text-[#68716a]">
              Find this stall in person at Kamukunji Market. Check the location details
              below before you visit.
            </p>
          </div>
          <div className="px-7 pb-7 sm:px-12 sm:pb-12">
            <div
              className="rounded-2xl p-6 text-white sm:p-8"
              style={{ backgroundColor: accent }}
            >
              <p className="text-sm font-semibold uppercase tracking-[0.16em] text-white/75">
                Find our stall
              </p>
              <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  ["Street", shop.street],
                  ["Building", shop.building_name],
                  ["Floor", shop.floor_number],
                  ["Stall", shop.stall_number],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-xl bg-white/15 p-4">
                    <p className="text-xs font-medium uppercase tracking-wide text-white/75">
                      {label}
                    </p>
                    <p className="mt-2 text-lg font-semibold">{value}</p>
                  </div>
                ))}
              </div>
            </div>
            <p className="mt-5 text-xs text-[#68716a]">
              Shop URL: kamukunji.market/shop/{shop.slug}
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
