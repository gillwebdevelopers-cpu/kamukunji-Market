"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BadgeCheck, MapPin, Star } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { getKenyaWhatsAppUrl } from "@/lib/whatsapp";
import ReviewSection from "@/components/ReviewSection";
import FollowShopButton from "@/components/FollowShopButton";
import AddToCartButton from "@/components/AddToCartButton";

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
    textColor?: string;
  } | null;
  is_physically_open: boolean;
  is_verified: boolean;
  logo_url: string | null;
  storefront_image_url: string | null;
  hero_banner_url: string | null;
  slogan: string | null;
  whatsapp_number: string | null;
  map_latitude: number | null;
  map_longitude: number | null;
};

type Product = {
  id: string;
  title: string;
  category: string;
  retail_price: number;
  wholesale_price: number;
  minimum_order_quantity: number;
  images: string[] | null;
  verification_video_url: string | null;
  is_fyp_post: boolean;
  verification_status: string;
  in_stock: boolean;
};

type Rating = { average: number; count: number };
type ProductRatingRow = {
  target_id: string;
  average_rating: number;
  review_count: number;
};

function isColor(value: string | undefined, fallback: string) {
  return value && /^#[\da-f]{6}$/i.test(value) ? value : fallback;
}

export default function PublicStorefront({ slug }: { slug: string }) {
  const [shop, setShop] = useState<Shop | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [rating, setRating] = useState<Rating | null>(null);
  const [productRatings, setProductRatings] = useState<Record<string, Rating>>({});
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
          "id,owner_id,name,slug,street,building_name,floor_number,stall_number,theme_config,is_physically_open,is_verified,logo_url,storefront_image_url,hero_banner_url,slogan,whatsapp_number,map_latitude,map_longitude",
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
      const ownerView = authData.session?.user?.id === data.owner_id;
      setIsOwner(ownerView);

      const productsQuery = supabase
        .from("products")
        .select(
          "id,title,category,retail_price,wholesale_price,minimum_order_quantity,images,verification_video_url,is_fyp_post,verification_status,in_stock",
        )
        .eq("shop_id", data.id)
        .order("created_at", { ascending: false });
      const [
        { data: productData, error: productError },
        { data: ratingData, error: ratingError },
      ] = await Promise.all([
        ownerView
          ? productsQuery
          : productsQuery.eq("verification_status", "approved"),
        supabase
          .from("shop_rating_summaries")
          .select("average_rating,review_count")
          .eq("target_id", data.id)
          .maybeSingle(),
      ]);
      if (productError) throw productError;
      if (ratingError) throw ratingError;
      const visibleProducts = (productData ?? []) as Product[];
      const { data: productRatingData, error: productRatingError } = visibleProducts.length
        ? await supabase
          .from("product_rating_summaries")
          .select("target_id,average_rating,review_count")
          .in("target_id", visibleProducts.map((product) => product.id))
        : { data: [], error: null };
      if (productRatingError) throw productRatingError;
      if (!active) return;
      setProducts(visibleProducts);
      setProductRatings(Object.fromEntries(
        ((productRatingData ?? []) as ProductRatingRow[]).map((row) => [
          row.target_id,
          { average: Number(row.average_rating), count: Number(row.review_count) },
        ]),
      ));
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
              setProducts((current) => current.filter((product) => product.id !== payload.old.id));
            } else {
              const nextProduct = payload.new as Product;
              if (!ownerView && nextProduct.verification_status !== "approved") {
                setProducts((current) => current.filter((product) => product.id !== nextProduct.id));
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
        setError(queryError instanceof Error ? queryError.message : "Could not load this storefront.");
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

  const background = isColor(shop.theme_config?.backgroundColor, "#F8FAFC");
  const textColor = isColor(shop.theme_config?.textColor, "#0B192C");
  const whatsAppUrl = getKenyaWhatsAppUrl(shop.whatsapp_number);
  const fypVideoProduct = products.find(
    (product) => product.is_fyp_post && Boolean(product.verification_video_url),
  );
  const featureProduct = fypVideoProduct
    ?? products.find((product) => Boolean(product.verification_video_url))
    ?? products[0];
  const featureVideoUrl = fypVideoProduct?.verification_video_url
    ?? featureProduct?.verification_video_url;
  const categories = [...new Set(products.map((product) => product.category))].slice(0, 5);
  const locationHref = `/map?shopId=${encodeURIComponent(shop.id)}&directions=1`;
  const banner = shop.hero_banner_url;

  return (
    <main className="min-h-screen px-3 py-4 pb-24 sm:px-6" style={{ backgroundColor: background, color: textColor }}>
      <div className="mx-auto max-w-6xl">
        <section
          className="relative grid min-h-[22rem] grid-cols-[minmax(0,1.1fr)_minmax(8.5rem,0.8fr)] overflow-hidden rounded-lg md:min-h-[36rem] md:grid-cols-[minmax(0,1fr)_minmax(19rem,0.78fr)]"
          style={{ backgroundColor: background }}
        >
          {banner && (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={banner} alt="" className="absolute inset-0 h-full w-full object-cover opacity-45 blur-[1px]" />
              <div className="absolute inset-0 bg-gradient-to-r from-black/50 via-black/15 to-transparent" />
            </>
          )}
          <div className="relative z-10 flex min-w-0 flex-col justify-center gap-2 p-3 sm:gap-4 sm:p-7 md:p-10">
            <div className="flex flex-wrap gap-1">
              {shop.is_verified && (
                <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-1 text-[10px] font-semibold text-blue-800">
                  <BadgeCheck aria-hidden="true" className="h-3.5 w-3.5" /> Verified
                </span>
              )}
              <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${shop.is_physically_open ? "bg-green-100 text-green-800" : "bg-slate-100 text-slate-600"}`}>
                Physically {shop.is_physically_open ? "Open" : "Closed"}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/90 px-2 py-1 text-[10px] font-semibold text-slate-800">
                <Star aria-hidden="true" className="h-3 w-3 fill-amber-400 text-amber-500" />
                {rating ? `${rating.average.toFixed(1)} (${rating.count})` : "Unrated"}
              </span>
            </div>
            <div className="flex min-w-0 items-center gap-3">
              {shop.logo_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={shop.logo_url} alt={`${shop.name} profile`} className="h-12 w-12 shrink-0 rounded-full border-2 border-white/80 object-cover sm:h-16 sm:w-16" />
              ) : (
                <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-white/80 bg-black/40 text-lg font-black text-white sm:h-16 sm:w-16">
                  {shop.name.slice(0, 1).toUpperCase()}
                </span>
              )}
              <h1
                className="min-w-0 rounded-md px-2 py-1 text-xl font-black leading-tight shadow-lg sm:text-3xl md:text-5xl"
                style={{ backgroundColor: background, color: textColor }}
              >
                {shop.name}
              </h1>
            </div>
            <div>
              <p className="mt-1 text-[11px] leading-4 text-white drop-shadow sm:text-sm">
                {shop.slogan || "Find this stall in person at Kamukunji Market."}
              </p>
            </div>
            <p className="flex items-start gap-1 text-[10px] font-semibold leading-4 text-white drop-shadow sm:text-sm">
              <MapPin aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{shop.building_name} · Floor {shop.floor_number} · Stall {shop.stall_number}</span>
            </p>
            <div className="flex flex-wrap gap-1">
              {categories.map((category) => (
                <span key={category} className="rounded-full border border-white/70 bg-black/20 px-2 py-1 text-[9px] font-medium text-white sm:text-xs">
                  {category}
                </span>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap sm:gap-2">
              <a href="#featured-products" className="rounded-md bg-white px-2 py-2 text-center text-[10px] font-bold text-slate-900 sm:px-4 sm:text-sm">
                Explore
              </a>
              {whatsAppUrl && (
                <a href={whatsAppUrl} target="_blank" rel="noreferrer" className="rounded-md bg-emerald-700 px-2 py-2 text-center text-[10px] font-bold text-white sm:px-4 sm:text-sm">
                  WhatsApp
                </a>
              )}
              <Link href={locationHref} className="col-span-2 rounded-md border border-white/80 bg-black/20 px-2 py-2 text-center text-[10px] font-bold text-white sm:col-span-1 sm:px-4 sm:text-sm">
                Get Location
              </Link>
              <FollowShopButton shopId={shop.id} shopSlug={shop.slug} compact />
            </div>
          </div>

          <div className="relative z-10 flex items-center justify-center p-2 sm:p-5 md:p-8">
            {featureProduct ? (
              <article className="relative aspect-[9/16] w-full max-w-[330px] overflow-hidden rounded-lg bg-black shadow-2xl ring-1 ring-white/30">
                {featureVideoUrl ? (
                  <video
                    src={featureVideoUrl}
                    poster={featureProduct.images?.[0] ?? undefined}
                    className="absolute inset-0 h-full w-full object-cover"
                    autoPlay
                    muted
                    loop
                    playsInline
                    preload="metadata"
                    aria-label={`${featureProduct.title} at ${shop.name}`}
                  />
                ) : featureProduct.images?.[0] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={featureProduct.images[0]} alt={featureProduct.title} className="absolute inset-0 h-full w-full object-cover" />
                ) : (
                  <div className="absolute inset-0 flex items-center justify-center bg-slate-800 p-3 text-center text-xs text-white">Featured product</div>
                )}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/65 to-transparent p-2 pt-12 text-white sm:p-4 sm:pt-16">
                  <span className="text-[9px] font-bold uppercase tracking-wider text-amber-300 sm:text-xs">
                    {fypVideoProduct ? "For You" : "Product preview"}
                  </span>
                  <h2 className="mt-1 line-clamp-2 text-xs font-bold sm:text-base">{featureProduct.title}</h2>
                  <p className="mt-1 text-[10px] font-bold text-amber-300 sm:text-sm">
                    KES {Number(featureProduct.retail_price).toLocaleString()}
                  </p>
                  <Link href={`/product/${featureProduct.id}`} className="mt-2 block rounded bg-white px-2 py-1.5 text-center text-[10px] font-bold text-slate-900 sm:text-xs">
                    View product
                  </Link>
                  {fypVideoProduct && (
                    <Link href={`/fyp?videoId=${fypVideoProduct.id}`} className="mt-1 block text-center text-[9px] font-semibold text-white underline sm:text-xs">
                      Watch in FYP
                    </Link>
                  )}
                </div>
              </article>
            ) : (
              <div className="flex aspect-[9/16] w-full max-w-[330px] items-center justify-center rounded-lg border border-white/30 bg-black/50 p-3 text-center text-xs text-white">
                Add an approved product to feature it here.
              </div>
            )}
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-28 backdrop-blur-md"
            style={{ background: `linear-gradient(to bottom, transparent, ${background})` }}
          />
        </section>

        <section id="featured-products" className="relative -mt-16 scroll-mt-24 pt-20">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 -top-4 h-24 backdrop-blur-md"
            style={{ background: `linear-gradient(to bottom, transparent, ${background})` }}
          />
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] opacity-70">Shop the stall</p>
              <h2 className="mt-1 text-xl font-black sm:text-2xl">Featured Products</h2>
            </div>
            <p className="text-xs opacity-70">{products.length} products</p>
          </div>
          {products.length === 0 ? (
            <p className="mt-4 rounded-lg border border-current/10 bg-white/70 p-6 text-sm">
              This shop hasn’t added approved products yet.
            </p>
          ) : (
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              {products.map((product) => {
                const productRating = productRatings[product.id];
                return (
                  <article key={product.id} className="overflow-hidden rounded-lg bg-white shadow-sm">
                    <Link href={`/product/${product.id}`} className="block">
                      {product.images?.[0] ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={product.images[0]} alt={product.title} className="aspect-[4/3] w-full object-cover" />
                      ) : (
                        <div className="flex aspect-[4/3] items-center justify-center bg-slate-100 text-xs text-slate-500">No photo available</div>
                      )}
                    </Link>
                    <div className="p-2.5 text-slate-900 sm:p-3">
                      <h3 className="line-clamp-2 text-xs font-bold sm:text-sm">
                        <Link href={`/product/${product.id}`} className="hover:underline">{product.title}</Link>
                      </h3>
                      <p className="mt-1 flex items-center gap-1 text-[10px] font-semibold text-slate-700 sm:text-xs">
                        <Star aria-hidden="true" className="h-3 w-3 fill-amber-400 text-amber-500" />
                        {productRating ? `${productRating.average.toFixed(1)} (${productRating.count})` : "No ratings yet"}
                      </p>
                      <p className="mt-1 text-[10px] text-slate-500">{product.category}</p>
                      <p className="mt-2 text-sm font-bold text-emerald-800 sm:text-base">
                        KES {Number(product.retail_price).toLocaleString()}
                      </p>
                      {!product.in_stock && <p className="mb-1 text-[10px] font-semibold text-red-700">Out of stock</p>}
                      <AddToCartButton productId={product.id} compact />
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <div className="mt-5">
          <ReviewSection key={shop.id} target="shop" targetId={shop.id} />
        </div>
      </div>
      {isOwner && (
        <Link
          href="/dashboard"
          className="fixed bottom-20 right-4 z-30 rounded-lg bg-[#0B192C] px-5 py-3 text-sm font-semibold text-white shadow-lg transition hover:bg-slate-800 sm:right-6"
        >
          Edit in Seller Admin
        </Link>
      )}
    </main>
  );
}
