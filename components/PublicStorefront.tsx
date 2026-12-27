"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BadgeCheck, Copy, Download, MapPin, Star } from "lucide-react";
import QRCode from "qrcode";
import { supabase } from "@/lib/supabase";
import { getKenyaWhatsAppUrl } from "@/lib/whatsapp";
import ReviewSection from "@/components/ReviewSection";
import FollowShopButton from "@/components/FollowShopButton";
import AddToCartButton from "@/components/AddToCartButton";

type Shop = {
  id: string;
  owner_id: string;
  subscription_expires_at: string | null;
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
  verification_status: string;
  in_stock: boolean;
};

type Rating = { average: number; count: number };
type SocialSummary = {
  follower_count: number;
  following_count: number;
  total_like_count: number;
};
type EngagementSummary = {
  product_id: string;
  like_count: number;
  share_count: number;
  favorite_count: number;
  comment_count: number;
};
type StorefrontVideoPost = {
  id: string;
  product_id: string;
  video_url: string;
  thumbnail_url: string | null;
  featured_text: string | null;
  created_at: string;
};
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
  const [engagement, setEngagement] = useState<Record<string, EngagementSummary>>({});
  const [publicVideoPosts, setPublicVideoPosts] = useState<StorefrontVideoPost[]>([]);
  const [publicVideoPost, setPublicVideoPost] = useState<StorefrontVideoPost | null>(null);
  const [social, setSocial] = useState<SocialSummary>({
    follower_count: 0,
    following_count: 0,
    total_like_count: 0,
  });
  const [loading, setLoading] = useState(true);
  const [isOwner, setIsOwner] = useState(false);
  const [error, setError] = useState("");
  const [counterError, setCounterError] = useState("");
  const [linkNotice, setLinkNotice] = useState("");

  useEffect(() => {
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    let counterTimer: number | undefined;

    async function refreshCounters(shopId: string, productIds: string[]) {
      const [{ data: socialData, error: socialError }, { data: engagementData, error: engagementError }] =
        await Promise.all([
          supabase.from("shop_social_summaries")
            .select("follower_count,following_count,total_like_count").eq("shop_id", shopId).maybeSingle(),
          productIds.length
            ? supabase.from("product_engagement_summaries")
              .select("product_id,like_count,share_count,favorite_count,comment_count")
              .in("product_id", productIds)
            : Promise.resolve({ data: [], error: null }),
        ]);
      if (socialError) throw socialError;
      if (engagementError) throw engagementError;
      if (!active) return;
      setSocial({
        follower_count: Number(socialData?.follower_count ?? 0),
        following_count: Number(socialData?.following_count ?? 0),
        total_like_count: Number(socialData?.total_like_count ?? 0),
      });
      setEngagement(Object.fromEntries(
        ((engagementData ?? []) as EngagementSummary[]).map((row) => [row.product_id, row]),
      ));
      setCounterError("");
    }

    async function loadShop() {
      const { data, error: queryError } = await supabase
        .from("shops")
        .select(
          "id,owner_id,name,slug,street,building_name,floor_number,stall_number,theme_config,is_physically_open,is_verified,subscription_expires_at,logo_url,storefront_image_url,hero_banner_url,slogan,whatsapp_number,map_latitude,map_longitude",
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
      if (data.subscription_expires_at && new Date(data.subscription_expires_at) < new Date() && !ownerView) {
        setError("This stall is currently hidden while its subscription is expired.");
        setLoading(false);
        return;
      }
      if (authData.session?.user && !ownerView) {
        const { error: viewError } = await supabase.rpc("record_profile_view", {
          p_profile_id: data.owner_id,
        });
        if (viewError) console.error("Could not record this storefront view:", viewError.message);
      }

      const productsQuery = supabase
        .from("products")
        .select(
          "id,title,category,retail_price,wholesale_price,minimum_order_quantity,images,verification_status,in_stock",
        )
        .eq("shop_id", data.id)
        .order("created_at", { ascending: false });
      const [
        { data: productData, error: productError },
        { data: ratingData, error: ratingError },
        { data: socialData, error: socialError },
      ] = await Promise.all([
        ownerView
          ? productsQuery
          : productsQuery.eq("verification_status", "approved"),
        supabase
          .from("shop_rating_summaries")
          .select("average_rating,review_count")
          .eq("target_id", data.id)
          .maybeSingle(),
        supabase
          .from("shop_social_summaries")
          .select("follower_count,following_count,total_like_count")
          .eq("shop_id", data.id)
          .maybeSingle(),
      ]);
      if (productError) throw productError;
      if (ratingError) throw ratingError;
      if (socialError) throw socialError;
      const visibleProducts = (productData ?? []) as Product[];
      const { data: productRatingData, error: productRatingError } = visibleProducts.length
        ? await supabase
          .from("product_rating_summaries")
          .select("target_id,average_rating,review_count")
          .in("target_id", visibleProducts.map((product) => product.id))
        : { data: [], error: null };
      if (productRatingError) throw productRatingError;
      const { data: videoPostData, error: videoPostError } = await supabase.from("video_posts")
        .select("id,product_id,video_url,thumbnail_url,featured_text,created_at").eq("shop_id", data.id).eq("status", "published")
        .order("created_at", { ascending: false });
      if (videoPostError) throw videoPostError;
      const { data: engagementData, error: engagementError } = visibleProducts.length
        ? await supabase
          .from("product_engagement_summaries")
          .select("product_id,like_count,share_count,favorite_count,comment_count")
          .in("product_id", visibleProducts.map((product) => product.id))
        : { data: [], error: null };
      if (engagementError) throw engagementError;
      if (!active) return;
      setProducts(visibleProducts);
      const publishedPosts = (videoPostData ?? []) as StorefrontVideoPost[];
      setPublicVideoPosts(publishedPosts);
      setPublicVideoPost(publishedPosts[0] ?? null);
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
      setSocial({
        follower_count: Number(socialData?.follower_count ?? 0),
        following_count: Number(socialData?.following_count ?? 0),
        total_like_count: Number(socialData?.total_like_count ?? 0),
      });
      setEngagement(Object.fromEntries(
        ((engagementData ?? []) as EngagementSummary[]).map((row) => [row.product_id, row]),
      ));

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
      counterTimer = window.setInterval(() => {
        void refreshCounters(data.id, visibleProducts.map((product) => product.id)).catch((counterError: unknown) => {
          if (active) setCounterError(counterError instanceof Error ? counterError.message : "Could not refresh storefront activity.");
        });
      }, 15000);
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
      if (counterTimer) window.clearInterval(counterTimer);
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
    (product) => product.id === publicVideoPost?.product_id,
  );
  const featureProduct = fypVideoProduct ?? products[0];
  const featureVideoUrl = publicVideoPost?.video_url;
  const categories = [...new Set(products.map((product) => product.category))].slice(0, 5);
  const locationHref = `/map?shopId=${encodeURIComponent(shop.id)}&directions=1`;
  const banner = shop.hero_banner_url;
  const mostLikedVideo = [...publicVideoPosts].sort((left, right) =>
    (engagement[right.product_id]?.like_count ?? 0) - (engagement[left.product_id]?.like_count ?? 0),
  )[0];

  async function copyShopLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setLinkNotice("Shop link copied.");
    } catch (copyError) {
      setLinkNotice(copyError instanceof Error ? copyError.message : "Could not copy the shop link.");
    }
  }

  async function downloadQrCode() {
    if (!shop) return;
    try {
      const dataUrl = await QRCode.toDataURL(window.location.href, {
        errorCorrectionLevel: "M",
        margin: 2,
        width: 512,
        color: { dark: "#0B192C", light: "#FFFFFF" },
      });
      const link = document.createElement("a");
      link.href = dataUrl;
      link.download = `${shop.slug}-qr.png`;
      link.click();
      setLinkNotice("Shop QR code downloaded.");
    } catch (qrError) {
      setLinkNotice(qrError instanceof Error ? qrError.message : "Could not generate the shop QR code.");
    }
  }

  return (
    <main className="min-h-screen px-3 py-4 pb-24 sm:px-6" style={{ backgroundColor: background, color: textColor }}>
      <div className="mx-auto max-w-6xl">
        {isOwner && shop.subscription_expires_at && new Date(shop.subscription_expires_at) < new Date() && (
          <div role="alert" className="mb-4 rounded-lg border-2 border-red-700 bg-red-50 px-4 py-3 text-sm font-bold text-red-900">
            Your subscription has expired — your stall is currently hidden from public buyers until you renew.
            <Link href="/dashboard#billing" className="ml-2 underline">Renew subscription</Link>
          </div>
        )}
        {counterError && (
          <p role="status" className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
            Live counters could not refresh: {counterError}
          </p>
        )}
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
              <span>{shop.street} · {shop.building_name} · Floor {shop.floor_number} · Stall {shop.stall_number}</span>
            </p>
            <div className="flex flex-wrap gap-1">
              {categories.map((category) => (
                <span key={category} className="rounded-full border border-white/70 bg-black/20 px-2 py-1 text-[9px] font-medium text-white sm:text-xs">
                  {category}
                </span>
              ))}
            </div>
            {!isOwner && (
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
            )}
            <div className="rounded-lg border border-white/30 bg-black/40 p-3 text-white">
              <div className="grid grid-cols-3 gap-2 text-center">
                <p className="text-xs"><strong className="block text-base">{social.follower_count}</strong>Followers</p>
                <p className="text-xs"><strong className="block text-base">{social.following_count}</strong>Following</p>
                <p className="text-xs"><strong className="block text-base">{social.total_like_count}</strong>Total Likes</p>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => void copyShopLink()} className="inline-flex items-center gap-1 rounded bg-white px-3 py-2 text-xs font-bold text-[#0B192C]">
                  <Copy className="h-3.5 w-3.5" /> Copy Link
                </button>
                <button type="button" onClick={() => void downloadQrCode()} className="inline-flex items-center gap-1 rounded bg-amber-400 px-3 py-2 text-xs font-bold text-[#0B192C]">
                  <Download className="h-3.5 w-3.5" /> Download QR Code
                </button>
              </div>
              {linkNotice && <p role="status" className="mt-2 text-xs">{linkNotice}</p>}
              {isOwner && mostLikedVideo && (
                  <p className="mt-2 inline-flex rounded-full bg-amber-300 px-2 py-1 text-[10px] font-black text-[#0B192C]">
                    Most Liked Video · {engagement[mostLikedVideo.product_id]?.like_count ?? 0} likes
                  </p>
              )}
            </div>
          </div>

          <div className="relative z-10 flex items-center justify-center p-2 sm:p-5 md:p-8">
            {featureProduct ? (
              <article className="relative aspect-[9/16] w-full max-w-[330px] overflow-hidden rounded-lg bg-black shadow-2xl ring-1 ring-white/30">
                {featureVideoUrl ? (
                  <video
                    src={featureVideoUrl}
                    poster={publicVideoPost?.thumbnail_url ?? undefined}
                    onLoadedMetadata={(event) => {
                      if (publicVideoPost && !publicVideoPost.thumbnail_url && event.currentTarget.duration > 0.1) {
                        event.currentTarget.currentTime = 0.1;
                      }
                    }}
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
                  <h2 className="mt-1 line-clamp-2 text-xs font-bold sm:text-base">{publicVideoPost?.featured_text || featureProduct.title}</h2>
                  <p className="mt-1 text-[10px] font-bold text-amber-300 sm:text-sm">
                    KES {Number(featureProduct.retail_price).toLocaleString()}
                  </p>
                  <Link href={`/product/${featureProduct.id}`} className="mt-2 block rounded bg-white px-2 py-1.5 text-center text-[10px] font-bold text-slate-900 sm:text-xs">
                    View product
                  </Link>
                  {fypVideoProduct && (
                    <>
                      <p className="mt-2 flex flex-wrap justify-center gap-x-2 text-[9px] font-semibold text-white sm:text-xs">
                        <span>♥ {engagement[fypVideoProduct.id]?.like_count ?? 0}</span>
                        <span>↗ {engagement[fypVideoProduct.id]?.share_count ?? 0}</span>
                        <span>★ {engagement[fypVideoProduct.id]?.favorite_count ?? 0}</span>
                        <span>▤ {engagement[fypVideoProduct.id]?.comment_count ?? 0}</span>
                      </p>
                      <Link href={`/fyp?videoId=${fypVideoProduct.id}`} className="mt-1 block text-center text-[9px] font-semibold text-white underline sm:text-xs">
                        Watch in FYP
                      </Link>
                    </>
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
                      <p className="mt-1 flex items-start gap-1 text-[10px] text-slate-500">
                        <MapPin aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0" />
                        <span>{shop.street} · {shop.building_name} · Floor {shop.floor_number} · Stall {shop.stall_number}</span>
                      </p>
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

        {!isOwner && (
          <div className="mt-5">
            <ReviewSection key={shop.id} target="shop" targetId={shop.id} />
          </div>
        )}
      </div>
      {isOwner && (
        <div className="fixed bottom-20 right-3 z-30 flex max-w-[calc(100vw-1.5rem)] flex-wrap justify-end gap-2 sm:right-6">
          <Link href="/dashboard/products/new" className="rounded-lg bg-[#F59E0B] px-3 py-2.5 text-xs font-black text-[#0B192C] shadow-lg sm:px-4 sm:text-sm">
            + Add Product
          </Link>
          <Link href="/dashboard/videos/new" className="rounded-lg bg-[#F59E0B] px-3 py-2.5 text-xs font-black text-[#0B192C] shadow-lg sm:px-4 sm:text-sm">
            + Add Video Post
          </Link>
          <Link href="/dashboard" className="rounded-lg bg-[#0B192C] px-3 py-2.5 text-xs font-semibold text-white shadow-lg sm:px-4 sm:text-sm">
            Edit in Seller Admin
          </Link>
        </div>
      )}
    </main>
  );
}
