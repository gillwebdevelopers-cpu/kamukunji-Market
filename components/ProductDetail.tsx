"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Heart,
  MapPin,
  MessageCircle,
  Share2,
  ShoppingCart,
  Star,
  Store,
} from "lucide-react";
import ReviewSection from "@/components/ReviewSection";
import { addCartLine } from "@/lib/cart";
import { supabase } from "@/lib/supabase";
import { recordProductInteraction } from "@/lib/interactions";

type Product = {
  id: string;
  shop_id: string;
  title: string;
  category: string;
  retail_price: number;
  wholesale_price: number;
  minimum_order_quantity: number;
  images: string[] | null;
  description: string | null;
  specifications: Record<string, string> | null;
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
  logo_url: string | null;
  storefront_image_url: string | null;
  is_verified: boolean;
};

export default function ProductDetail({ productId }: { productId: string }) {
  const router = useRouter();
  const galleryRef = useRef<HTMLDivElement>(null);
  const [product, setProduct] = useState<Product | null>(null);
  const [shop, setShop] = useState<Shop | null>(null);
  const [imageIndex, setImageIndex] = useState(0);
  const [delivery, setDelivery] = useState("");
  const [productRating, setProductRating] = useState<{ average: number; count: number } | null>(null);
  const [shopRating, setShopRating] = useState<{ average: number; count: number } | null>(null);
  const [shopProductCount, setShopProductCount] = useState(0);
  const [saved, setSaved] = useState(false);
  const [shareNotice, setShareNotice] = useState("");
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadProduct() {
      const [{ data: authData, error: authError }, { data: productData, error: productError }] =
        await Promise.all([
          supabase.auth.getSession(),
          supabase
            .from("products")
            .select("id,shop_id,title,category,retail_price,wholesale_price,minimum_order_quantity,images,description,specifications,verification_status,in_stock")
            .eq("id", productId)
            .maybeSingle(),
        ]);
      if (authError) throw authError;
      if (productError) throw productError;
      if (!productData) {
        if (active) setLoading(false);
        return;
      }

      const [
        { data: shopData, error: shopError },
        { data: productRatingData, error: productRatingError },
        { data: shopRatingData, error: shopRatingError },
        { count, error: productCountError },
      ] = await Promise.all([
        supabase
          .from("shops")
          .select("id,name,slug,street,building_name,floor_number,stall_number,owner_id,logo_url,storefront_image_url,is_verified")
          .eq("id", productData.shop_id)
          .maybeSingle(),
        supabase
          .from("product_rating_summaries")
          .select("average_rating,review_count")
          .eq("target_id", productId)
          .maybeSingle(),
        supabase
          .from("shop_rating_summaries")
          .select("average_rating,review_count")
          .eq("target_id", productData.shop_id)
          .maybeSingle(),
        supabase
          .from("products")
          .select("id", { count: "exact", head: true })
          .eq("shop_id", productData.shop_id)
          .eq("verification_status", "approved"),
      ]);
      if (shopError) throw shopError;
      if (productRatingError) throw productRatingError;
      if (shopRatingError) throw shopRatingError;
      if (productCountError) throw productCountError;
      if (!active) return;

      const currentUserId = authData.session?.user.id;
      if (currentUserId) {
        const [
          { data: profile, error: profileError },
          { data: savedProduct, error: savedError },
        ] = await Promise.all([
          supabase.from("profiles").select("delivery_county,delivery_town").eq("id", currentUserId).maybeSingle(),
          supabase.from("saved_products").select("product_id").eq("user_id", currentUserId).eq("product_id", productId).maybeSingle(),
        ]);
        if (profileError) throw profileError;
        if (savedError) throw savedError;
        if (!active) return;
        setDelivery([profile?.delivery_town, profile?.delivery_county].filter(Boolean).join(", "));
        setSaved(Boolean(savedProduct));
      }
      setProduct(productData as Product);
      setShop(shopData as Shop | null);
      setProductRating(productRatingData
        ? { average: Number(productRatingData.average_rating), count: Number(productRatingData.review_count) }
        : null);
      setShopRating(shopRatingData
        ? { average: Number(shopRatingData.average_rating), count: Number(shopRatingData.review_count) }
        : null);
      setShopProductCount(count ?? 0);
      setLoading(false);
      void recordProductInteraction(productId, "product_open").catch((interactionError: unknown) =>
        console.error("Could not record product open:", interactionError),
      );
    }

    void loadProduct().catch((loadError: unknown) => {
      if (active) {
        setError(loadError instanceof Error ? loadError.message : "Could not load this product.");
        setLoading(false);
      }
    });

    return () => {
      active = false;
    };
  }, [productId]);

  async function toggleSaved() {
    const { data: authData, error: authError } = await supabase.auth.getSession();
    if (authError) {
      setActionError(authError.message);
      return;
    }
    const userId = authData.session?.user.id;
    if (!userId) {
      router.push(`/login?next=${encodeURIComponent(`/product/${productId}`)}`);
      return;
    }
    const result = saved
      ? await supabase.from("saved_products").delete().eq("user_id", userId).eq("product_id", productId)
      : await supabase.from("saved_products").insert({ user_id: userId, product_id: productId });
    if (result.error) {
      setActionError(result.error.message);
      return;
    }
    setActionError("");
    setSaved(!saved);
    if (!saved) {
      void recordProductInteraction(productId, "favorite").catch((interactionError: unknown) =>
        setActionError(interactionError instanceof Error ? interactionError.message : "Could not record this favorite."),
      );
    }
  }

  async function shareProduct() {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: product?.title, url });
      } else {
        await navigator.clipboard.writeText(url);
        setShareNotice("Product link copied.");
      }
      await recordProductInteraction(productId, "share");
    } catch (shareError) {
      if (shareError instanceof Error && shareError.name !== "AbortError") {
        setShareNotice("Could not share this product.");
      }
    }
  }

  async function orderNow() {
    const { data, error: authError } = await supabase.auth.getSession();
    if (authError) {
      setActionError(authError.message);
      return;
    }
    if (!data.session?.user) {
      router.push(`/login?next=${encodeURIComponent("/cart")}`);
      return;
    }
    if (!product) return;
    addCartLine(product.id);
    router.push("/cart");
  }

  async function addToCart() {
    const { data, error: authError } = await supabase.auth.getSession();
    if (authError) {
      setActionError(authError.message);
      return;
    }
    if (!data.session?.user) {
      router.push(`/login?next=${encodeURIComponent(`/product/${productId}`)}`);
      return;
    }
    if (!product) return;
    addCartLine(product.id);
    setActionError("");
    setNotice("Added to your cart.");
  }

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

  const images = product.images ?? [];
  const specifications = Object.entries(product.specifications ?? {}).filter(
    ([key, value]) => key.trim() && typeof value === "string" && value.trim(),
  );
  const chatHref = `/chat?to=${encodeURIComponent(shop.owner_id)}`;
  const storeHref = `/shop/${shop.slug}`;

  function moveGallery(direction: -1 | 1) {
    const nextIndex = Math.max(0, Math.min(images.length - 1, imageIndex + direction));
    galleryRef.current?.scrollTo({ left: nextIndex * galleryRef.current.clientWidth, behavior: "smooth" });
    setImageIndex(nextIndex);
  }

  return (
    <main className="relative isolate min-h-screen overflow-hidden bg-slate-50 px-3 pb-48 pt-4 sm:px-6 sm:pt-8">
      {shop.storefront_image_url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={shop.storefront_image_url}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 h-full w-full scale-110 object-cover opacity-20 blur-2xl"
        />
      )}
      <div className="relative z-10 mx-auto max-w-6xl">
        <Link href="/" className="text-sm font-semibold text-amber-700 hover:underline">
          ← Back to products
        </Link>
        <div className="mt-4 grid gap-5 lg:grid-cols-[1.05fr_0.95fr]">
          <section className="min-w-0">
            <div className="relative overflow-hidden rounded-xl bg-[#0B192C]">
              <div
                ref={galleryRef}
                onScroll={(event) => {
                  const element = event.currentTarget;
                  setImageIndex(Math.round(element.scrollLeft / Math.max(element.clientWidth, 1)));
                }}
                className="flex aspect-square snap-x snap-mandatory overflow-x-auto scroll-smooth"
                aria-label="Product image gallery"
              >
                {images.length ? images.map((image, index) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    key={`${image}-${index}`}
                    src={image}
                    alt={`${product.title} photo ${index + 1}`}
                    className="h-full w-full shrink-0 snap-center object-contain"
                  />
                )) : (
                  <div className="flex h-full w-full shrink-0 items-center justify-center text-sm text-white/70">No product photos available</div>
                )}
              </div>
              <span className="absolute bottom-3 left-3 rounded-full bg-black/70 px-3 py-1 text-xs font-bold text-white">
                {images.length ? `${imageIndex + 1}/${images.length}` : "0/0"}
              </span>
              <div className="absolute right-3 top-3 flex gap-2">
                <button type="button" onClick={() => void shareProduct()} aria-label="Share product" className="flex h-10 w-10 items-center justify-center rounded-full bg-white/95 text-[#0B192C] shadow">
                  <Share2 className="h-5 w-5" />
                </button>
                <button type="button" onClick={() => void toggleSaved()} aria-label={saved ? "Remove from wishlist" : "Save to wishlist"} className="flex h-10 w-10 items-center justify-center rounded-full bg-white/95 text-[#0B192C] shadow">
                  <Heart className={`h-5 w-5 ${saved ? "fill-red-500 text-red-500" : ""}`} />
                </button>
              </div>
              {images.length > 1 && (
                <>
                  <button type="button" onClick={() => moveGallery(-1)} disabled={imageIndex === 0} aria-label="Previous product image" className="absolute left-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-xl text-white disabled:opacity-30">‹</button>
                  <button type="button" onClick={() => moveGallery(1)} disabled={imageIndex === images.length - 1} aria-label="Next product image" className="absolute right-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-xl text-white disabled:opacity-30">›</button>
                </>
              )}
            </div>
            {shareNotice && <p role="status" className="mt-2 text-xs text-slate-600">{shareNotice}</p>}
          </section>

          <section className="self-start rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-amber-700">{product.category}</p>
            <h1 className="mt-2 text-2xl font-black tracking-tight text-[#0B192C] sm:text-3xl">{product.title}</h1>
            <a href="#reviews" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-[#0B192C] hover:underline">
              <Star aria-hidden="true" className="h-4 w-4 fill-[#F59E0B] text-[#F59E0B]" />
              {productRating ? `${productRating.average.toFixed(1)} · ${productRating.count} reviews` : "0 reviews · Be the first"}
            </a>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-lg bg-[#0B192C] p-4 text-white">
                <p className="text-xs font-semibold uppercase tracking-wide text-white/70">Retail price</p>
                <p className="mt-1 text-xl font-black text-[#F59E0B]">KES {Number(product.retail_price).toLocaleString()}</p>
              </div>
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-[#0B192C]">
                <p className="text-xs font-semibold uppercase tracking-wide text-amber-900">Wholesale</p>
                <p className="mt-1 text-xl font-black">KES {Number(product.wholesale_price).toLocaleString()}</p>
                <p className="mt-1 text-xs text-slate-600">MOQ {product.minimum_order_quantity}</p>
              </div>
            </div>
            <span className={`mt-4 inline-flex rounded-full px-3 py-1.5 text-xs font-bold ${product.in_stock ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800"}`}>
              {product.in_stock ? "In stock" : "Currently out of stock"}
            </span>
            <p className="mt-4 flex items-center gap-2 border-y border-slate-100 py-3 text-sm text-slate-700">
              <MapPin aria-hidden="true" className="h-4 w-4 shrink-0 text-amber-600" />
              <span>Shipping to <strong>{delivery || "your delivery county/town"}</strong></span>
            </p>

            {actionError && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{actionError}</p>}
            <section className="mt-5 rounded-xl border border-slate-200 p-4">
              <div className="flex items-center gap-3">
                {shop.logo_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={shop.logo_url} alt="" className="h-14 w-14 rounded-full border border-slate-200 object-cover" />
                ) : (
                  <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[#0B192C] text-xl font-black text-[#F59E0B]">{shop.name.slice(0, 1).toLocaleUpperCase()}</span>
                )}
                <div className="min-w-0">
                  <p className="flex items-center gap-1 truncate font-bold text-[#0B192C]">
                    {shop.name}
                    {shop.is_verified && <span className="text-xs font-bold text-emerald-700">✓ Verified</span>}
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    ★ {shopRating ? shopRating.average.toFixed(1) : "New"} · {shopProductCount} products
                  </p>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Link href={storeHref} className="flex items-center justify-center gap-1.5 rounded-lg border border-[#0B192C] px-3 py-2.5 text-sm font-bold text-[#0B192C] hover:bg-slate-50">
                  <Store className="h-4 w-4" /> Visit Store
                </Link>
                <Link href={chatHref} className="flex items-center justify-center gap-1.5 rounded-lg bg-[#0B192C] px-3 py-2.5 text-sm font-bold text-white hover:bg-slate-800">
                  <MessageCircle className="h-4 w-4" /> Chat Seller
                </Link>
              </div>
            </section>
            {notice && <p role="status" className="mt-3 text-xs text-emerald-700">{notice}</p>}
          </section>
        </div>

        <section className="mt-6 grid gap-5 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
            <h2 className="text-xl font-black text-[#0B192C]">Product Specifications</h2>
            {specifications.length ? (
              <dl className="mt-4 divide-y divide-slate-100">
                {specifications.map(([key, value]) => (
                  <div key={key} className="grid grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] gap-4 py-3 text-sm">
                    <dt className="font-semibold text-slate-500">{key}</dt>
                    <dd className="break-words font-medium text-[#0B192C]">{value}</dd>
                  </div>
                ))}
              </dl>
            ) : <p className="mt-3 text-sm text-slate-500">No specifications have been added.</p>}
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
            <h2 className="text-xl font-black text-[#0B192C]">Description</h2>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-slate-700">
              {product.description?.trim() || "The seller has not added a product description."}
            </p>
            <p className="mt-4 flex items-start gap-2 border-t border-slate-100 pt-4 text-xs leading-5 text-slate-600">
              <MapPin aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              {shop.street} · {shop.building_name} · Floor {shop.floor_number} · Stall {shop.stall_number}
            </p>
          </div>
        </section>

        <div className="mt-6">
          <ReviewSection key={product.id} target="product" targetId={product.id} productCategory={product.category} />
        </div>
      </div>

      <nav aria-label="Product actions" className="fixed inset-x-0 bottom-16 z-40 border-t border-slate-200 bg-white/95 px-2 py-2 shadow-[0_-8px_24px_rgba(11,25,44,0.12)] backdrop-blur">
        <div className="mx-auto grid max-w-5xl grid-cols-5 gap-1">
          <Link href={chatHref} className="flex min-h-12 flex-col items-center justify-center gap-0.5 text-[10px] font-bold text-[#0B192C]">
            <MessageCircle className="h-4 w-4" /> Chat
          </Link>
          <Link href={storeHref} className="flex min-h-12 flex-col items-center justify-center gap-0.5 text-[10px] font-bold text-[#0B192C]">
            <Store className="h-4 w-4" /> Store
          </Link>
          <Link href="/cart" className="flex min-h-12 flex-col items-center justify-center gap-0.5 text-[10px] font-bold text-[#0B192C]">
            <ShoppingCart className="h-4 w-4" /> Cart
          </Link>
          <button
            type="button"
            disabled={!product.in_stock}
            onClick={() => void addToCart()}
            className="flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg bg-[#0B192C] text-[10px] font-bold text-white disabled:opacity-50"
          >
            <ShoppingCart className="h-4 w-4" /> Add To Cart
          </button>
          <button
            type="button"
            disabled={!product.in_stock}
            onClick={() => void orderNow()}
            className="flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-lg bg-[#F59E0B] text-[10px] font-black text-[#0B192C] disabled:opacity-50"
          >
            Order Now
          </button>
        </div>
      </nav>
    </main>
  );
}
