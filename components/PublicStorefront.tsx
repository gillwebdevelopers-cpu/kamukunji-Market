"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BadgeCheck, Star } from "lucide-react";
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
  is_verified: boolean;
  storefront_image_url: string | null;
  hero_banner_url: string | null;
  slogan: string | null;
  whatsapp_number: string | null;
};

type Product = {
  id: string;
  title: string;
  category: string;
  retail_price: number;
  wholesale_price: number;
  minimum_order_quantity: number;
  images: string[] | null;
  verification_status: string;
  in_stock: boolean;
};

type ShopRating = { average: number; count: number };

function isColor(value: string | undefined, fallback: string) {
  return value && /^#[\da-f]{6}$/i.test(value) ? value : fallback;
}

export default function PublicStorefront({ slug }: { slug: string }) {
  const [shop, setShop] = useState<Shop | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [rating, setRating] = useState<ShopRating | null>(null);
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
          "id,owner_id,name,slug,street,building_name,floor_number,stall_number,theme_config,is_physically_open,is_verified,storefront_image_url,hero_banner_url,slogan,whatsapp_number",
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
      const [
        { data: productData, error: productError },
        { data: ratingData, error: ratingError },
      ] = await Promise.all([
        supabase
          .from("products")
          .select(
            "id,title,category,retail_price,wholesale_price,minimum_order_quantity,images,verification_status,in_stock",
          )
          .eq("shop_id", data.id)
          .eq("verification_status", "approved")
          .order("created_at", { ascending: false }),
        supabase
          .from("shop_rating_summaries")
          .select("average_rating,review_count")
          .eq("target_id", data.id)
          .maybeSingle(),
      ]);
      if (productError) throw productError;
      if (ratingError) throw ratingError;
      if (!active) return;
      setProducts((productData ?? []) as Product[]);
      setRating(ratingData ? {
        average: Number(ratingData.average_rating),
        count: Number(ratingData.review_count),
      } : null);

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
  const phone = (shop?.whatsapp_number ?? "").replace(/\D/g, "");

  return (
    <main
      className="min-h-screen px-3 py-4 pb-24 sm:px-6"
      style={{ backgroundColor: background }}
    >
      <div className="mx-auto max-w-5xl">
        <section className="overflow-hidden rounded-lg bg-white shadow-sm">
          <div className="relative h-24 bg-[#0B192C] sm:h-32" style={{ backgroundColor: accent }}>
            {shop.hero_banner_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={shop.hero_banner_url} alt={`${shop.name} banner`} className="absolute inset-0 h-full w-full object-cover" />
            )}
          </div>
          <div className="px-3 pb-4 sm:px-5">
            <div className="-mt-8 flex items-end gap-3">
              {shop.storefront_image_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={shop.storefront_image_url} alt={`${shop.name} logo`} className="h-16 w-16 rounded-full border-4 border-white bg-white object-cover" />
              ) : (
                <div className="flex h-16 w-16 items-center justify-center rounded-full border-4 border-white bg-[#0B192C] text-xl font-black text-[#F59E0B]">
                  {shop.name.slice(0, 1)}
                </div>
              )}
              <div className="mb-1 flex flex-wrap items-center gap-1.5">
                {shop.is_verified && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-1 text-[10px] font-semibold text-blue-800">
                    <BadgeCheck aria-hidden="true" className="h-3.5 w-3.5" /> Verified
                  </span>
                )}
                <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${shop.is_physically_open ? "bg-green-100 text-green-800" : "bg-slate-100 text-slate-600"}`}>
                  {shop.is_physically_open ? "Open" : "Closed"}
                </span>
              </div>
            </div>
            <h1 className="mt-2 text-lg font-bold text-[#0B192C]">{shop.name}</h1>
            <p className="mt-1 text-xs text-[#68716a]">
              {(shop?.slogan ?? "") || "Find this stall in person at Kamukunji Market."}
            </p>
            <p className="mt-2 flex items-center gap-1 text-xs font-semibold text-slate-700">
              <Star aria-hidden="true" className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
              {rating ? `${rating.average.toFixed(1)} (${rating.count} reviews)` : "No ratings yet"}
            </p>
            {products.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {[...new Set(products.map((product) => product.category))].slice(0, 6).map((category) => (
                  <span key={category} className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-900">
                    {category}
                  </span>
                ))}
              </div>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <FollowShopButton shopId={shop.id} shopSlug={shop.slug} compact />
              {!isOwner && (
                <Link href={`/chat?to=${encodeURIComponent(shop.owner_id)}&name=${encodeURIComponent(shop.name)}`} className="border border-[#0B192C] px-2.5 py-1 text-xs font-semibold text-[#0B192C]">Chat</Link>
              )}
              {phone && (
                <a href={`https://wa.me/${phone}`} target="_blank" rel="noreferrer" className="bg-emerald-700 px-2.5 py-1 text-xs font-semibold text-white">WhatsApp</a>
              )}
            </div>
            <div className="mt-3 rounded-md border-l-4 bg-[#0B192C] px-3 py-2 text-white" style={{ borderColor: accent }}>
              <p className="text-[10px] font-semibold uppercase tracking-wide text-white/70">Find our stall</p>
              <p className="mt-1 text-xs">
                {shop.street} · {shop.building_name} · Floor {shop.floor_number} · Stall {shop.stall_number}
              </p>
            </div>
          </div>
        </section>

        <div className="mt-4">
          <ReviewSection key={shop.id} target="shop" targetId={shop.id} />
        </div>

        <section className="mt-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#c36c37]">
                Available from this shop
              </p>
              <h2 className="mt-1 text-lg font-bold text-[#0B192C]">Products</h2>
            </div>
            <p className="text-sm text-[#68716a]">{products.length} products</p>
          </div>
          {products.length === 0 ? (
            <p className="mt-5 rounded-lg bg-white p-6 text-sm text-[#68716a]">
              This shop hasn’t added products yet.
            </p>
          ) : (
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              {products.map((product) => {
                const images = product?.images ?? [];
                return (
                  <article key={product.id} className="overflow-hidden rounded-lg bg-white shadow-sm">
                    <Link href={`/product/${product.id}`} className="block">
                      {images[0] ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={images[0]}
                          alt={product.title}
                          className="aspect-[4/3] w-full object-cover"
                        />
                      ) : (
                        <div className="flex aspect-[4/3] items-center justify-center bg-white text-sm text-[#68716a]">
                          No photo available
                        </div>
                      )}
                    </Link>
                    <div className="p-2.5">
                      <div className="flex flex-wrap gap-2">
                        {!product.in_stock && (
                          <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-800">
                            Out of Stock
                          </span>
                        )}
                        {product.verification_status === "approved" && (
                          <span className="rounded-full bg-green-100 px-2 py-0.5 text-[10px] font-semibold text-green-800">
                            Verified Video
                          </span>
                        )}
                      </div>
                      <h3 className="mt-2 line-clamp-2 text-sm font-semibold text-[#20251f]">
                        <Link href={`/product/${product.id}`} className="hover:underline">
                          {product.title}
                        </Link>
                      </h3>
                      <p className="mt-1 truncate text-xs text-[#68716a]">{product.category}</p>
                      <p className="mt-2 text-sm font-semibold text-[#176b45]">
                        KES {Number(product.retail_price).toLocaleString()}
                      </p>
                      <p className="mt-0.5 text-[10px] text-[#68716a]">
                        Wholesale KES {Number(product.wholesale_price).toLocaleString()} · MOQ{" "}
                        {product.minimum_order_quantity}
                      </p>
                    </div>
                  </article>
                );
              })}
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
