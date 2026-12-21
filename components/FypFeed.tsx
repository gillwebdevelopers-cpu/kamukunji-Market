"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { MapPin, MessageCircle } from "lucide-react";
import { supabase } from "@/lib/supabase";
import BuyNowButton from "@/components/BuyNowButton";
import FollowShopButton from "@/components/FollowShopButton";
import EngagementButtons from "@/components/EngagementButtons";
import { getMarketVisitorKey, recordMarketInterest } from "@/lib/interest";
import { useMarketInterest } from "@/lib/useMarketInterest";
import { getKenyaWhatsAppUrl } from "@/lib/whatsapp";

type Shop = {
  id: string;
  name: string;
  slug: string;
  street: string;
  building_name: string;
  floor_number: string;
  stall_number: string;
  owner_id: string;
  storefront_image_url: string | null;
  hero_banner_url: string | null;
  whatsapp_number: string | null;
  map_latitude: number | null;
  map_longitude: number | null;
};

type Product = {
  id: string;
  shop_id: string;
  title: string;
  category: string;
  retail_price: number;
  wholesale_price: number;
  minimum_order_quantity: number;
  images: string[] | null;
  verification_video_url: string;
  verification_status: string;
  in_stock: boolean;
  is_fyp_post: boolean;
};

type EngagementSummary = {
  product_id: string;
  view_count: number;
  like_count: number;
  comment_count: number;
  follow_count: number;
};

function VideoSlide({
  product,
  shop,
}: {
  product: Product;
  shop: Shop;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let tracked = false;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          void video.play().catch(() => undefined);
          if (!tracked) {
            tracked = true;
            recordMarketInterest("viewedCategories", product.category);
            const visitorKey = getMarketVisitorKey();
            if (visitorKey) {
              void supabase.rpc("track_product_video_view", {
                p_product_id: product.id,
                p_visitor_key: visitorKey,
              }).then(({ error }) => {
                if (error) console.error("Could not record FYP view:", error.message);
              });
            }
          }
        } else {
          video.pause();
        }
      },
      { threshold: 0.65 },
    );
    observer.observe(video);
    return () => observer.disconnect();
  }, [product.category, product.id]);

  const whatsAppUrl = getKenyaWhatsAppUrl(shop.whatsapp_number);
  const images = product?.images ?? [];

  return (
    <article className="relative flex h-full snap-start snap-always items-center justify-center overflow-hidden bg-[#0B192C] px-2 py-3 sm:px-5">
      {shop.hero_banner_url && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={shop.hero_banner_url} alt="" className="absolute inset-0 h-full w-full object-cover opacity-40 blur-sm" />
          <div className="absolute inset-0 bg-[#0B192C]/55" />
        </>
      )}
      <div className="relative z-10 flex h-full w-full max-w-5xl items-center justify-center gap-2 sm:gap-6">
        <div className="relative aspect-[9/16] w-[min(43vw,320px)] max-h-full shrink-0 overflow-hidden rounded-lg bg-black shadow-2xl ring-1 ring-white/25">
          <video
            ref={videoRef}
            src={product.verification_video_url}
            poster={images[0]}
            className="absolute inset-0 h-full w-full bg-black object-cover"
            autoPlay
            muted={muted}
            loop
            playsInline
            preload="metadata"
            aria-label={`${product.title} at ${shop.name}`}
            onClick={() => setMuted((current) => !current)}
          />
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/55 to-transparent p-2 pb-2.5 pt-16 text-white sm:p-4 sm:pt-24">
            <div className="flex min-w-0 items-center gap-1.5">
              {shop.storefront_image_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={shop.storefront_image_url} alt="" className="h-7 w-7 shrink-0 rounded-full border border-white/60 object-cover sm:h-9 sm:w-9" />
              ) : <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-400 text-xs font-black text-[#0B192C] sm:h-9 sm:w-9">{shop.name.slice(0, 1)}</span>}
              <Link href={`/shop/${shop.slug}`} className="truncate text-[11px] font-bold hover:underline sm:text-sm">{shop.name}</Link>
            </div>
            <p className="mt-1 flex items-start gap-1 text-[9px] leading-3 text-white/85 sm:text-[11px] sm:leading-4">
              <MapPin aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0" />
              <span>{shop.building_name} · Floor {shop.floor_number} · Stall {shop.stall_number}</span>
            </p>
            <p className="mt-1 text-xs font-bold text-amber-300 sm:text-sm">
              KES {Number(product.retail_price).toLocaleString()}
            </p>
            <div className="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-3 sm:gap-2">
              <BuyNowButton productId={product.id} compact />
              <Link
                href={`/shop/${shop.slug}`}
                className="flex min-w-0 items-center justify-center border border-white/60 px-1 py-1.5 text-center text-[9px] font-semibold text-white backdrop-blur transition hover:bg-white/10 sm:px-2 sm:py-2 sm:text-[11px]"
              >
                Visit Stall
              </Link>
              <Link
                href={`/map?shopId=${encodeURIComponent(shop.id)}&directions=1`}
                className="flex min-w-0 items-center justify-center border border-white/60 px-1 py-1.5 text-center text-[9px] font-semibold text-white sm:px-2 sm:py-2 sm:text-[11px]"
              >
                Get Location
              </Link>
            </div>
          </div>
        </div>
        <div className="flex max-h-full min-w-0 flex-1 flex-col items-center justify-center gap-2 sm:gap-4">
          <FollowShopButton shopId={shop.id} shopSlug={shop.slug} iconOnly />
          <EngagementButtons
            productId={product.id}
            productTitle={product.title}
            category={product.category}
            compact
            vertical
          />
          {whatsAppUrl && (
            <a
              href={whatsAppUrl}
              target="_blank"
              rel="noreferrer"
              aria-label="WhatsApp shop"
              title="WhatsApp"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-700 text-white shadow backdrop-blur hover:bg-emerald-800 sm:h-10 sm:w-10"
            >
              <MessageCircle aria-hidden="true" className="h-5 w-5" />
            </a>
          )}
        </div>
      </div>
    </article>
  );
}

export default function FypFeed({ videoId = "" }: { videoId?: string }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [shops, setShops] = useState<Shop[]>([]);
  const [engagement, setEngagement] = useState<Record<string, EngagementSummary>>({});
  const interest = useMarketInterest();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function loadFeed() {
      const { data: productData, error: productError } = await supabase
        .from("products")
        .select(
          "id,shop_id,title,category,retail_price,wholesale_price,minimum_order_quantity,images,verification_video_url,verification_status,in_stock,is_fyp_post",
        )
        .eq("verification_status", "approved")
        .eq("is_fyp_post", true)
        .not("verification_video_url", "is", null)
        .order("created_at", { ascending: false });
      if (productError) throw productError;

      const shopIds = [...new Set((productData ?? []).map((product) => product.shop_id))];
      if (shopIds.length === 0) {
        if (active) {
          setProducts([]);
          setShops([]);
          setLoading(false);
        }
        return;
      }
      const { data: shopData, error: shopError } = await supabase
        .from("shops")
        .select("id,owner_id,name,slug,street,building_name,floor_number,stall_number,storefront_image_url,hero_banner_url,whatsapp_number,map_latitude,map_longitude")
        .in("id", shopIds);
      if (shopError) throw shopError;
      const { data: engagementData, error: engagementError } = await supabase
        .from("product_engagement_summaries")
        .select("product_id,view_count,like_count,comment_count,follow_count")
        .in("product_id", (productData ?? []).map((product) => product.id));
      if (engagementError) throw engagementError;
      if (!active) return;
      setProducts((productData ?? []) as Product[]);
      setShops((shopData ?? []) as Shop[]);
      setEngagement(Object.fromEntries(((engagementData ?? []) as EngagementSummary[]).map((row) => [row.product_id, row])));
      setLoading(false);
    }

    void loadFeed().catch((loadError: unknown) => {
      if (active) {
        setError(loadError instanceof Error ? loadError.message : "Could not load the video feed.");
        setLoading(false);
      }
    });

    return () => {
      active = false;
    };
  }, []);

  const shopById = new Map(shops.map((shop) => [shop.id, shop]));
  const feedProducts = products.filter(
    (product) => shopById.has(product.shop_id) && product.verification_status === "approved",
  ).sort((left, right) => {
    const rank = (product: Product) => {
      const summary = engagement[product.id];
      const shop = shopById.get(product.shop_id);
      const searchableText = `${product.title} ${product.category} ${shop?.name ?? ""} ${shop?.slug ?? ""}`.toLocaleLowerCase();
      const interestScore = (interest.viewedCategories.includes(product.category) ? 5 : 0)
        + (interest.likedCategories.includes(product.category) ? 10 : 0)
        + (interest.purchasedCategories.includes(product.category) ? 12 : 0)
        + (interest.commentedCategories.includes(product.category) ? 7 : 0)
        + [...interest.searches, ...interest.followedShops, ...interest.clickedShops].reduce((score, term) =>
          score + (searchableText.includes(term.toLocaleLowerCase()) ? 2 : 0), 0);
      return interestScore
        + (summary?.view_count ?? 0) * 0.1
        + (summary?.like_count ?? 0) * 3
        + (summary?.comment_count ?? 0) * 2
        + (summary?.follow_count ?? 0) * 4;
    };
    return rank(right) - rank(left);
  });
  const requestedProduct = feedProducts.find((product) => product.id === videoId);
  const orderedFeedProducts = requestedProduct
    ? [requestedProduct, ...feedProducts.filter((product) => product.id !== videoId)]
    : feedProducts;

  useEffect(() => {
    if (requestedProduct) {
      document.getElementById(`fyp-${videoId}`)?.scrollIntoView({
        block: "start",
        behavior: "smooth",
      });
    }
  }, [feedProducts.length, requestedProduct, videoId]);

  if (loading) {
    return (
      <main className="flex h-[calc(100dvh-4rem)] items-center justify-center bg-black text-white">
        Loading market videos…
      </main>
    );
  }

  if (error || feedProducts.length === 0) {
    return (
      <main className="flex h-[calc(100dvh-4rem)] flex-col items-center justify-center gap-3 bg-black px-5 text-center text-white">
        <h1 className="text-2xl font-semibold">Kamukunji FYP</h1>
        <p className="max-w-md text-sm text-white/70">
          {error || "No approved product videos are available yet. Check back soon."}
        </p>
        <Link href="/shops" className="font-semibold text-amber-300 hover:underline">
          Explore all stalls
        </Link>
      </main>
    );
  }

  return (
    <main className="h-[calc(100dvh-4rem)] w-full snap-y snap-mandatory overflow-y-scroll overscroll-contain bg-black">
      {orderedFeedProducts.map((product) => {
        const shop = shopById.get(product.shop_id);
        return shop ? (
          <div
            key={product.id}
            id={`fyp-${product.id}`}
            className="h-full snap-start snap-always"
          >
            <VideoSlide product={product} shop={shop} />
          </div>
        ) : null;
      })}
    </main>
  );
}
