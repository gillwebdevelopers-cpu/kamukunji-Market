"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MapPin, MessageCircle, Store } from "lucide-react";
import ReviewSection from "@/components/ReviewSection";
import AddToCartButton from "@/components/AddToCartButton";
import EngagementButtons from "@/components/EngagementButtons";
import { supabase } from "@/lib/supabase";
import { getKenyaWhatsAppUrl } from "@/lib/whatsapp";

type Product = {
  id: string;
  shop_id: string;
  title: string;
  category: string;
  retail_price: number;
  wholesale_price: number;
  minimum_order_quantity: number;
  images: string[];
  verification_video_url: string | null;
  verification_status: string;
  in_stock: boolean;
};

type Shop = {
  id: string;
  name: string;
  slug: string;
  street: string;
  building_name: string;
  floor_number: string;
  stall_number: string;
  owner_id: string;
  whatsapp_number: string | null;
  map_latitude: number | null;
  map_longitude: number | null;
};

export default function ProductDetail({ productId }: { productId: string }) {
  const [product, setProduct] = useState<Product | null>(null);
  const [shop, setShop] = useState<Shop | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadProduct() {
      const { data: productData, error: productError } = await supabase
        .from("products")
        .select(
          "id,shop_id,title,category,retail_price,wholesale_price,minimum_order_quantity,images,verification_video_url,verification_status,in_stock",
        )
        .eq("id", productId)
        .eq("verification_status", "approved")
        .maybeSingle();
      if (productError) throw productError;
      if (!productData) {
        if (active) setLoading(false);
        return;
      }

      const { data: shopData, error: shopError } = await supabase
        .from("shops")
        .select("id,name,slug,street,building_name,floor_number,stall_number,owner_id,whatsapp_number,map_latitude,map_longitude")
        .eq("id", productData.shop_id)
        .maybeSingle();
      if (shopError) throw shopError;
      if (!active) return;
      setProduct(productData as Product);
      setShop(shopData as Shop | null);
      setLoading(false);
    }

    void loadProduct().catch((loadError: unknown) => {
      if (active) {
        setError(
          loadError instanceof Error ? loadError.message : "Could not load this product.",
        );
        setLoading(false);
      }
    });

    return () => {
      active = false;
    };
  }, [productId]);

  if (loading) {
    return (
      <main className="flex min-h-[60vh] items-center justify-center bg-slate-50 px-5">
        <p className="text-sm text-slate-600">Loading product…</p>
      </main>
    );
  }

  if (error || !product || !shop) {
    return (
      <main className="flex min-h-[60vh] flex-col items-center justify-center bg-slate-50 px-5 text-center">
        <h1 className="text-2xl font-bold text-[#0B192C]">
          {error ? "Product unavailable" : "Product not found"}
        </h1>
        <p className="mt-2 max-w-md text-sm text-slate-600">
          {error || "This product may have been removed or is not approved for public viewing."}
        </p>
        <Link href="/" className="mt-5 font-semibold text-amber-700 hover:underline">
          Back to the market
        </Link>
      </main>
    );
  }

  const qualityChecksPassed = product.verification_status === "approved"
    && product.title.trim().length >= 2
    && Number(product.retail_price) > 0
    && Number(product.wholesale_price) > 0
    && product.images.length > 0;
  const whatsAppUrl = getKenyaWhatsAppUrl(shop.whatsapp_number);

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 sm:px-7 sm:py-12">
      <div className="mx-auto max-w-6xl">
        <Link href="/" className="text-sm font-semibold text-amber-700 hover:underline">
          ← Back to products
        </Link>
        <div className="mt-5 grid gap-8 lg:grid-cols-[1.15fr_0.85fr]">
          <section className="space-y-4">
            {product.images.length ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {product.images.map((image, index) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={`${image}-${index}`}
                    src={image}
                    alt={`${product.title} photo ${index + 1}`}
                    className={`w-full rounded-lg bg-white object-cover shadow-sm ${
                      index === 0 ? "aspect-[4/3] sm:col-span-2" : "aspect-square"
                    }`}
                  />
                ))}
              </div>
            ) : (
              <div className="flex aspect-[4/3] items-center justify-center rounded-lg bg-white text-sm text-slate-500">
                No product photos available
              </div>
            )}
            {product.verification_status === "approved" && product.verification_video_url && (
              <div className="overflow-hidden rounded-lg bg-[#0B192C]">
                <video
                  src={product.verification_video_url}
                  poster={product.images[0]}
                  controls
                  playsInline
                  preload="metadata"
                  className="max-h-[34rem] w-full"
                  aria-label={`Live verification video for ${product.title}`}
                />
              </div>
            )}
          </section>

          <section className="self-start rounded-lg border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-600">
              {product.category}
            </p>
            <h1 className="mt-3 text-3xl font-bold tracking-tight text-[#0B192C] sm:text-4xl">
              {product.title}
            </h1>
            <span
              className={`mt-4 inline-flex rounded-full px-3 py-1.5 text-xs font-semibold ${
                product.in_stock ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"
              }`}
            >
              {product.in_stock ? "In stock" : "Currently out of stock"}
            </span>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg bg-slate-50 p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Retail</p>
                <p className="mt-1 text-xl font-bold text-[#0B192C]">
                  KES {Number(product.retail_price).toLocaleString()}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Wholesale</p>
                <p className="mt-1 text-xl font-bold text-[#0B192C]">
                  KES {Number(product.wholesale_price).toLocaleString()}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  MOQ {product.minimum_order_quantity}
                </p>
              </div>
            </div>
            <Link
              href={`/shop/${shop.slug}`}
              className="mt-6 flex items-center gap-2 rounded-lg bg-[#0B192C] px-4 py-4 font-semibold text-white transition hover:bg-slate-800"
            >
              <Store aria-hidden="true" className="h-5 w-5 text-amber-400" />
              Visit {shop.name}
            </Link>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <AddToCartButton productId={product.id} />
              <Link
                href="/cart"
                className="flex items-center justify-center border border-[#0B192C] px-4 py-3 text-sm font-semibold text-[#0B192C] hover:bg-slate-50"
              >
                View Cart
              </Link>
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {whatsAppUrl && (
                <a
                  href={whatsAppUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-800"
                >
                  <MessageCircle aria-hidden="true" className="h-4 w-4" />
                  WhatsApp Seller
                </a>
              )}
              <Link
                href={`/chat?to=${encodeURIComponent(shop.owner_id)}`}
                className="flex items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 py-3 text-sm font-bold text-[#0B192C] hover:bg-amber-400"
              >
                <MessageCircle aria-hidden="true" className="h-4 w-4" />
                In-App Chat with Seller
              </Link>
            </div>
            <div className="mt-4">
              <EngagementButtons productId={product.id} productTitle={product.title} category={product.category} />
            </div>
            <p className={`mt-4 inline-flex items-center gap-2 border px-3 py-2 text-xs font-semibold ${qualityChecksPassed ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
              {qualityChecksPassed ? "✓ Automated quality check passed" : "Automated quality check pending"}
            </p>
            <p className="mt-4 flex items-start gap-2 text-sm leading-6 text-slate-600">
              <MapPin aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-amber-600" />
              {shop.street} · {shop.building_name} · Floor {shop.floor_number} · Stall {shop.stall_number}
            </p>
            <Link
              href={`/map?shopId=${encodeURIComponent(shop.id)}&directions=1`}
              className="mt-3 flex items-center justify-center gap-2 border border-[#0B192C] px-4 py-3 text-sm font-semibold text-[#0B192C] hover:bg-slate-50"
            >
              <MapPin aria-hidden="true" className="h-4 w-4" />
              Get Location
            </Link>
          </section>
        </div>
        <div className="mt-10">
          <ReviewSection key={product.id} target="product" targetId={product.id} productCategory={product.category} />
        </div>
      </div>
    </main>
  );
}
