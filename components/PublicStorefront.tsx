"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import ReviewSection from "@/components/ReviewSection";
import FollowShopButton from "@/components/FollowShopButton";

type Shop = {
  id: string;
  owner_id: string;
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
  storefront_image_url: string | null;
  hero_banner_url: string | null;
  slogan: string;
  whatsapp_number: string;
};

type Product = {
  id: string;
  title: string;
  category: string;
  retail_price: number;
  wholesale_price: number;
  minimum_order_quantity: number;
  images: string[];
  verification_status: string;
  in_stock: boolean;
};

function isColor(value: string | undefined, fallback: string) {
  return value && /^#[\da-f]{6}$/i.test(value) ? value : fallback;
}

export default function PublicStorefront({ slug }: { slug: string }) {
  const [shop, setShop] = useState<Shop | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [isOwner, setIsOwner] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | undefined;

    async function loadShop() {
      const { data, error: queryError } = await supabase
        .from("shops")
        .select(
          "id,owner_id,name,slug,street,building_name,floor_number,stall_number,theme_config,is_physically_open,storefront_image_url,hero_banner_url,slogan,whatsapp_number",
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
      const { data: authData, error: authError } = await supabase.auth.getSession();
      if (authError) throw authError;
      setIsOwner(authData.session?.user?.id === data.owner_id);
      const { data: productData, error: productError } = await supabase
        .from("products")
        .select(
          "id,title,category,retail_price,wholesale_price,minimum_order_quantity,images,verification_status,in_stock",
        )
        .eq("shop_id", data.id)
        .eq("verification_status", "approved")
        .order("created_at", { ascending: false });
      if (productError) throw productError;
      if (!active) return;
      setProducts((productData ?? []) as Product[]);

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
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "products",
            filter: `shop_id=eq.${data.id}`,
          },
          (payload) => {
            if (!active) return;
            if (payload.eventType === "DELETE") {
              setProducts((current) =>
                current.filter((product) => product.id !== payload.old.id),
              );
            } else {
              const nextProduct = payload.new as Product;
              if (nextProduct.verification_status !== "approved") {
                setProducts((current) =>
                  current.filter((product) => product.id !== nextProduct.id),
                );
                return;
              }
              setProducts((current) => {
                const exists = current.some((product) => product.id === nextProduct.id);
                return exists
                  ? current.map((product) => product.id === nextProduct.id ? nextProduct : product)
                  : [nextProduct, ...current];
              });
            }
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

  const background = isColor(shop.theme_config?.backgroundColor, "#f8fafc");
  const accent = isColor(shop.theme_config?.accentColor, "#F59E0B");

  return (
    <main
      className="min-h-screen px-5 py-8 sm:px-8 sm:py-12"
      style={{ backgroundColor: background }}
    >
      <div className="mx-auto max-w-5xl">
        <section className="mt-10 overflow-hidden rounded-lg bg-white shadow-sm">
          {shop.hero_banner_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={shop.hero_banner_url} alt={`${shop.name} banner`} className="max-h-80 w-full object-cover" />
          ) : shop.storefront_image_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={shop.storefront_image_url} alt={`${shop.name} storefront`} className="max-h-80 w-full object-cover" />
          ) : null}
          <div className="p-7 sm:p-12">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#c36c37]">
                Kamukunji digital storefront
              </p>
              <span
                className={`rounded-lg px-4 py-2 text-sm font-semibold ${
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
              {shop.slogan || "Find this stall in person at Kamukunji Market. Check the location details below before you visit."}
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <FollowShopButton shopId={shop.id} shopSlug={shop.slug} />
              {!isOwner && (
                <Link href={`/chat?to=${encodeURIComponent(shop.owner_id)}&name=${encodeURIComponent(shop.name)}`} className="border border-[#0B192C] px-4 py-2 text-sm font-semibold text-[#0B192C]">Chat with seller</Link>
              )}
              {shop.whatsapp_number.replace(/\D/g, "") && (
                <a href={`https://wa.me/${shop.whatsapp_number.replace(/\D/g, "")}`} target="_blank" rel="noreferrer" className="bg-emerald-700 px-4 py-2 text-sm font-semibold text-white">WhatsApp</a>
              )}
            </div>
          </div>
          <div className="px-7 pb-7 sm:px-12 sm:pb-12">
            <div
              className="rounded-lg border-2 bg-[#0B192C] p-6 text-white sm:p-8"
              style={{ borderColor: accent }}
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
                  <div key={label} className="rounded-lg bg-white/15 p-4">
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

        <div className="mt-8">
          <ReviewSection key={shop.id} target="shop" targetId={shop.id} />
        </div>

        <section className="mt-10">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.16em] text-[#c36c37]">
                Available from this shop
              </p>
              <h2 className="mt-2 text-2xl font-semibold text-[#20251f]">Products</h2>
            </div>
            <p className="text-sm text-[#68716a]">{products.length} products</p>
          </div>
          {products.length === 0 ? (
            <p className="mt-5 rounded-lg bg-white p-6 text-sm text-[#68716a]">
              This shop hasn’t added products yet.
            </p>
          ) : (
            <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {products.map((product) => (
                <article key={product.id} className="overflow-hidden rounded-lg bg-white shadow-sm">
                  <Link href={`/product/${product.id}`} className="block">
                    {product.images?.[0] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={product.images[0]}
                        alt={product.title}
                        className="aspect-[4/3] w-full object-cover"
                      />
                    ) : (
                      <div className="flex aspect-[4/3] items-center justify-center bg-white text-sm text-[#68716a]">
                        No photo available
                      </div>
                    )}
                  </Link>
                  <div className="p-5">
                    <div className="flex flex-wrap gap-2">
                      {!product.in_stock && (
                        <span className="rounded-full bg-red-100 px-3 py-1 text-xs font-semibold text-red-800">
                          Out of Stock
                        </span>
                      )}
                      {product.verification_status === "approved" && (
                        <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-800">
                          Verified Video
                        </span>
                      )}
                    </div>
                    <h3 className="mt-3 text-lg font-semibold text-[#20251f]">
                      <Link href={`/product/${product.id}`} className="hover:underline">
                        {product.title}
                      </Link>
                    </h3>
                    <p className="mt-1 text-sm text-[#68716a]">{product.category}</p>
                    <p className="mt-4 font-semibold text-[#176b45]">
                      KES {Number(product.retail_price).toLocaleString()}
                    </p>
                    <p className="mt-1 text-xs text-[#68716a]">
                      Wholesale KES {Number(product.wholesale_price).toLocaleString()} · MOQ{" "}
                      {product.minimum_order_quantity}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
      {isOwner && (
        <Link
          href="/dashboard"
          className="fixed bottom-20 right-4 z-30 rounded-lg bg-[#0B192C] px-5 py-3 text-sm font-semibold text-white shadow-lg transition hover:bg-slate-800 sm:right-6"
        >
          Edit in Store Dashboard
        </Link>
      )}
    </main>
  );
}
