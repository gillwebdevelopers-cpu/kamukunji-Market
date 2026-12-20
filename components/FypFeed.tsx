"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { MapPin } from "lucide-react";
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

  return (
    <article className="relative flex h-full snap-start snap-always items-end justify-center overflow-hidden bg-black">
      <video
        ref={videoRef}
        src={product.verification_video_url}
        poster={product.images?.[0]}
        className="absolute inset-0 h-full w-full object-cover"
        autoPlay
        muted={muted}
        loop
        playsInline
        preload="metadata"
        aria-label={`${product.title} at ${shop.name}`}
        onClick={() => setMuted((current) => !current)}
      />
      <div className="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/80 via-black/30 to-transparent p-4 text-white">
        <Link
          href={`/shop/${shop.slug}`}
          className="inline-block text-sm font-bold hover:underline"
        >
          {shop.name}
        </Link>
        <p className="mt-1 flex items-center gap-1.5 text-xs text-white/85">
          <MapPin aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">
            {shop.building_name} · Floor {shop.floor_number} · Stall {shop.stall_number}
          </span>
        </p>
        <p className="mt-1 text-xs font-semibold text-amber-300">
          Retail KES {Number(product.retail_price).toLocaleString()} · Wholesale KES{" "}
          {Number(product.wholesale_price).toLocaleString()}
        </p>
        <div className="pointer-events-auto mt-3 grid grid-cols-2 gap-2">
          <Link
            href={`/shop/${shop.slug}`}
            className="rounded-md border border-white/60 px-3 py-2 text-center text-xs font-semibold text-white backdrop-blur transition hover:bg-white/10"
          >
            Visit Stall
          </Link>
          <BuyNowButton productId={product.id} compact />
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
