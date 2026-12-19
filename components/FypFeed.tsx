"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { MapPin, Volume2, VolumeX } from "lucide-react";
import { supabase } from "@/lib/supabase";
import BuyNowButton from "@/components/BuyNowButton";

type Shop = {
  id: string;
  name: string;
  slug: string;
  street: string;
  building_name: string;
  floor_number: string;
  stall_number: string;
};

type Product = {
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
  is_fyp_post: boolean;
};

function VideoSlide({ product, shop }: { product: Product; shop: Shop }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          void video.play().catch(() => undefined);
        } else {
          video.pause();
        }
      },
      { threshold: 0.65 },
    );
    observer.observe(video);
    return () => observer.disconnect();
  }, []);

  function toggleSound() {
    setMuted((current) => !current);
  }

  return (
    <article className="relative flex h-full snap-start snap-always items-end justify-center overflow-hidden bg-[#101713]">
      <video
        ref={videoRef}
        src={product.verification_video_url}
        poster={product.images?.[0]}
        className="absolute inset-0 h-full w-full object-contain"
        autoPlay
        muted={muted}
        loop
        playsInline
        preload="metadata"
        aria-label={`${product.title} at ${shop.name}`}
        onClick={toggleSound}
      />
      <button
        type="button"
        onClick={toggleSound}
        aria-label={muted ? "Turn video sound on" : "Mute video"}
        className="absolute right-4 top-4 z-10 rounded-full bg-black/55 p-3 text-white backdrop-blur"
      >
        {muted ? <VolumeX aria-hidden="true" /> : <Volume2 aria-hidden="true" />}
      </button>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-black/90 via-black/45 to-transparent" />
      <div className="relative z-10 w-full max-w-3xl px-5 pb-7 pt-24 text-white sm:px-8 sm:pb-10">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold backdrop-blur">
            {product.category}
          </span>
          {!product.in_stock && (
            <span className="rounded-full bg-red-600/90 px-3 py-1 text-xs font-semibold">
              Out of stock
            </span>
          )}
        </div>
        <h2 className="mt-3 text-2xl font-bold sm:text-4xl">{product.title}</h2>
        <Link href={`/shop/${shop.slug}`} className="mt-2 inline-block text-lg font-semibold hover:underline">
          {shop.name}
        </Link>
        <p className="mt-2 flex items-center gap-1.5 text-sm text-white/85">
          <MapPin aria-hidden="true" className="h-4 w-4" />
          {shop.building_name} · Floor {shop.floor_number} · Stall {shop.stall_number}
        </p>
        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1">
          <p className="font-bold">Retail KES {Number(product.retail_price).toLocaleString()}</p>
          <p className="text-sm text-white/80">
            Wholesale KES {Number(product.wholesale_price).toLocaleString()} · MOQ{" "}
            {product.minimum_order_quantity}
          </p>
        </div>
        <div className="pointer-events-auto mt-5 grid gap-3 sm:grid-cols-2">
          <Link
            href={`/shop/${shop.slug}`}
            className="rounded-xl border border-white/60 px-4 py-3 text-center font-semibold text-white backdrop-blur transition hover:bg-white/10"
          >
            Visit Stall
          </Link>
          <BuyNowButton productId={product.id} />
        </div>
      </div>
    </article>
  );
}

export default function FypFeed({ videoId = "" }: { videoId?: string }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [shops, setShops] = useState<Shop[]>([]);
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
        .select("id,name,slug,street,building_name,floor_number,stall_number")
        .in("id", shopIds);
      if (shopError) throw shopError;
      if (!active) return;
      setProducts((productData ?? []) as Product[]);
      setShops((shopData ?? []) as Shop[]);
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
  );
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
      <main className="flex min-h-[calc(100dvh-12rem)] items-center justify-center bg-[#0B192C] text-white md:min-h-[calc(100dvh-9rem)]">
        Loading market videos…
      </main>
    );
  }

  if (error || feedProducts.length === 0) {
    return (
      <main className="flex min-h-[calc(100dvh-12rem)] flex-col items-center justify-center gap-3 bg-[#0B192C] px-5 text-center text-white md:min-h-[calc(100dvh-9rem)]">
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
    <main className="h-[calc(100dvh-12rem)] snap-y snap-mandatory overflow-y-scroll overscroll-contain bg-[#0B192C] md:h-[calc(100dvh-9rem)]">
      {orderedFeedProducts.map((product) => {
        const shop = shopById.get(product.shop_id);
        return shop ? (
          <div
            key={product.id}
            id={`fyp-${product.id}`}
            className="h-full min-h-[calc(100dvh-12rem)] snap-start snap-always md:min-h-[calc(100dvh-9rem)]"
          >
            <VideoSlide product={product} shop={shop} />
          </div>
        ) : null;
      })}
    </main>
  );
}
