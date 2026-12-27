"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { MapPin, MessageCircle } from "lucide-react";
import { supabase } from "@/lib/supabase";
import BuyNowButton from "@/components/BuyNowButton";
import FollowShopButton from "@/components/FollowShopButton";
import EngagementButtons from "@/components/EngagementButtons";
import { getMarketVisitorKey, recordMarketInterest } from "@/lib/interest";
import { useMarketInterest } from "@/lib/useMarketInterest";
import { getKenyaWhatsAppUrl } from "@/lib/whatsapp";
import { recordProductInteraction } from "@/lib/interactions";

type Shop = {
  id: string;
  name: string;
  slug: string;
  street: string;
  building_name: string;
  floor_number: string;
  stall_number: string;
  owner_id: string;
  logo_url: string | null;
  storefront_image_url: string | null;
  hero_banner_url: string | null;
  whatsapp_number: string | null;
  subscription_expires_at: string | null;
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
  share_count: number;
  favorite_count: number;
};

type VideoPost = {
  id: string;
  shop_id: string;
  product_id: string;
  video_url: string;
  hashtags: string[];
  created_at: string;
  thumbnail_url: string | null;
  audio_url: string | null;
  featured_type: string;
  featured_text: string | null;
};

function VideoSlide({
  post,
  product,
  shop,
}: {
  post: VideoPost;
  product: Product;
  shop: Shop;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [paused, setPaused] = useState(false);
  const [showAllHashtags, setShowAllHashtags] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const audio = audioRef.current;
    let tracked = false;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          void video.play().then(() => setPaused(false)).catch(() => setPaused(true));
          if (audio) {
            audio.currentTime = video.currentTime;
            void audio.play().catch(() => setPaused(true));
          }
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
            void recordProductInteraction(product.id, "video_watch").catch((interactionError: unknown) =>
              console.error("Could not record video interaction:", interactionError),
            );
          }
        } else {
          video.pause();
          audio?.pause();
        }
      },
      { threshold: 0.65 },
    );
    observer.observe(video);
    return () => {
      observer.disconnect();
      video.pause();
      if (video.readyState > 0) video.currentTime = 0;
      if (audio) {
        audio.pause();
        if (audio.readyState > 0) audio.currentTime = 0;
      }
    };
  }, [product.category, product.id]);

  const whatsAppUrl = getKenyaWhatsAppUrl(shop.whatsapp_number);

  return (
    <article className="relative h-[calc(100dvh-4rem)] w-full snap-start snap-always overflow-hidden bg-black">
      <video
        ref={videoRef}
        src={post.video_url}
        poster={post.thumbnail_url ?? undefined}
        onLoadedMetadata={(event) => {
          if (!post.thumbnail_url && event.currentTarget.duration > 0.1) event.currentTarget.currentTime = 0.1;
        }}
        className="absolute inset-0 h-[calc(100dvh-4rem)] w-full bg-black object-cover"
        muted={Boolean(post.audio_url)}
        loop
        playsInline
        preload="metadata"
        aria-label={`${product.title} at ${shop.name}`}
        onClick={() => {
          const video = videoRef.current;
          if (!video) return;
          if (video.paused) {
            void video.play().then(() => setPaused(false)).catch(() => setPaused(true));
            if (audioRef.current) {
              if (audioRef.current.readyState > 0) audioRef.current.currentTime = video.currentTime;
              void audioRef.current.play().catch(() => setPaused(true));
            }
          }
          else {
            video.pause();
            audioRef.current?.pause();
            setPaused(true);
          }
        }}
        onPlay={() => setPaused(false)}
        onPause={() => setPaused(true)}
      />
      {post.audio_url && <audio ref={audioRef} src={post.audio_url} loop preload="metadata" />}
      {paused && (
        <button type="button" aria-label="Play video" onClick={() => {
          const video = videoRef.current;
          if (video) {
            void video.play().then(() => setPaused(false)).catch(() => setPaused(true));
            if (audioRef.current) {
              if (audioRef.current.readyState > 0) audioRef.current.currentTime = video.currentTime;
              void audioRef.current.play().catch(() => setPaused(true));
            }
          }
        }} className="absolute left-1/2 top-1/2 z-20 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-3xl text-white">
          ▶
        </button>
      )}
      <div className="absolute bottom-4 left-3 right-16 z-20 rounded-lg bg-gradient-to-t from-black/90 via-black/55 to-transparent p-2 pb-2.5 text-white sm:bottom-6 sm:left-6 sm:right-24 sm:p-4">
        <Link href={`/shop/${shop.slug}`} className="block truncate text-xs font-bold hover:underline sm:text-sm">
          {shop.name}
        </Link>
        <p className="mt-1 flex items-center gap-1 truncate text-[9px] leading-3 text-white/85 sm:text-[11px] sm:leading-4">
          <MapPin aria-hidden="true" className="h-3 w-3 shrink-0" />
          <span className="truncate">{shop.street} · {shop.building_name} · Floor {shop.floor_number} · Stall {shop.stall_number}</span>
        </p>
        <p className="mt-1 text-xs font-bold text-amber-300 sm:text-sm">
          KES {Number(product.retail_price).toLocaleString()}
        </p>
        {post.featured_type !== "product" && (
          <span className="mt-1 inline-flex rounded bg-amber-400 px-2 py-0.5 text-[9px] font-black uppercase text-[#0B192C]">
            {post.featured_type === "new_arrival" ? "New Arrival" : "Featured"}
          </span>
        )}
        {post.hashtags.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1">
            {(showAllHashtags ? post.hashtags : post.hashtags.slice(0, 5)).map((hashtag) => (
              <span key={hashtag} className="text-[9px] font-semibold text-amber-200">#{hashtag}</span>
            ))}
            {post.hashtags.length > 5 && (
              <button type="button" onClick={() => setShowAllHashtags((value) => !value)}
                className="text-[9px] font-bold text-white underline">
                {showAllHashtags ? "Show less" : "Show more"}
              </button>
            )}
          </div>
        )}
        <div className="mt-2 grid grid-cols-3 gap-1.5 sm:gap-2">
          <BuyNowButton productId={product.id} compact disabled={!product.in_stock} />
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
      <div className="absolute right-3 bottom-28 z-20 flex flex-col items-center gap-3">
        <FollowShopButton shopId={shop.id} shopSlug={shop.slug} iconOnly avatarUrl={shop.logo_url} />
        <EngagementButtons
          productId={product.id}
          productTitle={product.title}
          category={product.category}
          compact
          vertical
          commentsInDrawer
        />
        <Link
          href={`/chat?to=${encodeURIComponent(shop.owner_id)}`}
          aria-label={`Chat with ${shop.name}`}
          title="In-App Chat"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-[#F59E0B] text-[#0B192C] shadow backdrop-blur hover:bg-amber-300"
        >
          <MessageCircle aria-hidden="true" className="h-5 w-5" />
        </Link>
        {whatsAppUrl && (
          <a href={whatsAppUrl} target="_blank" rel="noreferrer" aria-label="WhatsApp shop" title="WhatsApp" className="flex h-10 w-10 items-center justify-center rounded-full bg-[#25D366] text-white shadow backdrop-blur hover:bg-[#1fb855]">
            <svg aria-hidden="true" viewBox="0 0 32 32" className="h-6 w-6" fill="currentColor">
              <path d="M16 4.2a11.7 11.7 0 0 0-10 17.8l-1.2 4.4 4.5-1.2A11.7 11.7 0 1 0 16 4.2Z" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
              <path d="m11.1 8.6-1.4.1c-.5.1-.9.5-1 1-.2 1.6.4 3.7 2.3 5.7 2 2.2 4.4 3.3 6.1 3.4.6 0 1-.3 1.2-.8l.5-1.4-2.6-1.3-1 1.1c-1.5-.5-2.8-1.7-3.5-3.2l.9-1.1-1.5-2.5Z" />
            </svg>
          </a>
        )}
      </div>
    </article>
  );
}

export default function FypFeed({ videoId = "", query = "" }: { videoId?: string; query?: string }) {
  const pathname = usePathname();
  const [products, setProducts] = useState<Product[]>([]);
  const [posts, setPosts] = useState<VideoPost[]>([]);
  const [shops, setShops] = useState<Shop[]>([]);
  const [engagement, setEngagement] = useState<Record<string, EngagementSummary>>({});
  const interest = useMarketInterest();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const stopVideos = () => {
      document.querySelectorAll("video").forEach((video) => {
        video.pause();
        if (video.readyState > 0) video.currentTime = 0;
      });
      document.querySelectorAll("audio").forEach((audio) => {
        audio.pause();
        if (audio.readyState > 0) audio.currentTime = 0;
      });
    };
    const stopWhenHidden = () => {
      if (document.visibilityState === "hidden") stopVideos();
    };
    window.addEventListener("beforeunload", stopVideos);
    document.addEventListener("visibilitychange", stopWhenHidden);
    if (pathname !== "/fyp") stopVideos();
    return () => {
      window.removeEventListener("beforeunload", stopVideos);
      document.removeEventListener("visibilitychange", stopWhenHidden);
      stopVideos();
    };
  }, [pathname]);

  useEffect(() => {
    let active = true;
    async function loadFeed() {
      const [{ data: productData, error: productError }, { data: postData, error: postError }, { data: authData, error: authError }] = await Promise.all([
        supabase
        .from("products")
        .select(
          "id,shop_id,title,category,retail_price,wholesale_price,minimum_order_quantity,images,verification_status,in_stock,is_fyp_post",
        )
        .eq("verification_status", "approved")
        .order("created_at", { ascending: false }),
        supabase.from("video_posts")
          .select("id,shop_id,product_id,video_url,hashtags,created_at,thumbnail_url,audio_url,featured_type,featured_text")
          .eq("status", "published").order("created_at", { ascending: false }),
        supabase.auth.getSession(),
      ]);
      if (productError) throw productError;
      if (postError) throw postError;
      if (authError) throw authError;
      const shopIds = [...new Set((postData ?? []).map((post) => post.shop_id))];
      if (shopIds.length === 0) {
        if (active) {
          setProducts([]);
          setPosts([]);
          setShops([]);
          setLoading(false);
        }
        return;
      }
      const { data: shopData, error: shopError } = await supabase
        .from("shops")
        .select("id,owner_id,name,slug,street,building_name,floor_number,stall_number,logo_url,storefront_image_url,hero_banner_url,whatsapp_number,map_latitude,map_longitude,subscription_expires_at")
        .in("id", shopIds);
      if (shopError) throw shopError;
      const currentUserId = authData.session?.user?.id ?? "";
      const visibleShopData = (shopData ?? []).filter((shop) =>
        !shop.subscription_expires_at
        || new Date(shop.subscription_expires_at) >= new Date()
        || shop.owner_id === currentUserId,
      );
      const visibleShopIds = new Set(visibleShopData.map((shop) => shop.id));
      const { data: engagementData, error: engagementError } = await supabase
        .from("product_engagement_summaries")
        .select("product_id,view_count,like_count,comment_count,follow_count,share_count,favorite_count")
        .in("product_id", (productData ?? []).map((product) => product.id));
      if (engagementError) throw engagementError;
      if (!active) return;
      setProducts((productData ?? []) as Product[]);
      setPosts(((postData ?? []) as VideoPost[]).filter((post) => visibleShopIds.has(post.shop_id)));
      setShops(visibleShopData as Shop[]);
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
  const productsById = new Map(products.map((product) => [product.id, product]));
  const searchTerm = query.trim().toLocaleLowerCase();
  const feedPosts = posts.filter((post) => productsById.has(post.product_id) && shopById.has(post.shop_id))
    .map((post) => ({ post, product: productsById.get(post.product_id)! }))
    .filter(({ post, product }) => {
      if (!searchTerm) return true;
      const shop = shopById.get(post.shop_id);
      return `${product.title} ${product.category} ${shop?.name ?? ""} ${post.hashtags.join(" ")}`
        .toLocaleLowerCase().includes(searchTerm);
    })
    .sort((left, right) => {
    const rank = ({ post, product }: { post: VideoPost; product: Product }) => {
      const summary = engagement[product.id];
      const shop = shopById.get(post.shop_id);
      const searchableText = `${product.title} ${product.category} ${shop?.name ?? ""} ${shop?.slug ?? ""} ${post.hashtags.join(" ")}`.toLocaleLowerCase();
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
  const requestedPost = feedPosts.find(({ post }) => post.id === videoId);
  const orderedFeedPosts = requestedPost
    ? [requestedPost, ...feedPosts.filter(({ post }) => post.id !== videoId)]
    : feedPosts;

  useEffect(() => {
    if (requestedPost) {
      document.getElementById(`fyp-${videoId}`)?.scrollIntoView({
        block: "start",
        behavior: "smooth",
      });
    }
  }, [feedPosts.length, requestedPost, videoId]);

  if (loading) {
    return (
      <main className="flex h-[calc(100dvh-4rem)] items-center justify-center bg-black text-white">
        Loading market videos…
      </main>
    );
  }

  if (error || feedPosts.length === 0) {
    return (
      <main className="flex h-[calc(100dvh-4rem)] flex-col items-center justify-center gap-3 bg-black px-5 text-center text-white">
        <form action="/fyp" role="search" className="fixed left-3 right-3 top-20 z-30 mx-auto flex max-w-lg gap-2">
          <label htmlFor="fyp-search-empty" className="sr-only">Search videos and hashtags</label>
          <input id="fyp-search-empty" name="q" defaultValue={query} placeholder="Search videos or #hashtags"
            className="min-w-0 flex-1 border border-white/30 bg-black/70 px-3 py-2 text-sm text-white" />
          <button className="bg-[#F59E0B] px-4 text-sm font-bold text-[#0B192C]">Search</button>
        </form>
        <h1 className="text-2xl font-semibold">Kamukunji FYP</h1>
        <p className="max-w-md text-sm text-white/70">
          {error || "No public video posts are available yet. Check back soon."}
        </p>
        <Link href="/shops" className="font-semibold text-amber-300 hover:underline">
          Explore all stalls
        </Link>
      </main>
    );
  }

  return (
    <main className="h-[calc(100dvh-4rem)] w-full snap-y snap-mandatory overflow-y-scroll overscroll-contain bg-black">
      <form action="/fyp" role="search" className="fixed left-3 right-3 top-20 z-30 mx-auto flex max-w-lg gap-2">
        <label htmlFor="fyp-search" className="sr-only">Search videos and hashtags</label>
        <input id="fyp-search" name="q" defaultValue={query} placeholder="Search videos or #hashtags"
          className="min-w-0 flex-1 border border-white/30 bg-black/70 px-3 py-2 text-sm text-white" />
        <button className="bg-[#F59E0B] px-4 text-sm font-bold text-[#0B192C]">Search</button>
      </form>
      {orderedFeedPosts.map(({ post, product }) => {
        const shop = shopById.get(post.shop_id);
        return shop ? (
          <div
            key={post.id}
            id={`fyp-${post.id}`}
            className="h-full snap-start snap-always"
          >
            <VideoSlide post={post} product={product} shop={shop} />
          </div>
        ) : null;
      })}
    </main>
  );
}
