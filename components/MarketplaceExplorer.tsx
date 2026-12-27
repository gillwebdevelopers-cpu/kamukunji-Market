"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, MapPin, Play, Star } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useMarketplaceUI } from "@/components/MarketplaceUIProvider";
import AddToCartButton from "@/components/AddToCartButton";
import FollowShopButton from "@/components/FollowShopButton";
import StorefrontAdSnapshot from "@/components/StorefrontAdSnapshot";
import { getAdClickVisitorKey, recordMarketInterest } from "@/lib/interest";
import { useMarketInterest } from "@/lib/useMarketInterest";
import { getKenyaWhatsAppUrl } from "@/lib/whatsapp";

const streets = ["Landhies Rd", "Sakwa Rd", "Digo Rd", "Mfangano St"];
const categories = [
  "Utensils & Kitchenware",
  "Household Plastics",
  "Carpets & Beddings",
  "Footwear & Bags",
  "Electronics",
  "Hardware & Jua Kali",
  "Cosmetics & Hair",
  "Baby Items & Toys",
];
const buildings = [
  "Kamukunji Business Centre",
  "Kamukunji Gateway Mall",
  "Star Shopping Mall",
  "Jubilee Complex",
  "Ngecha Market Building",
  "Chui Arcade",
  "Mukore Shopping Complex",
  "Hirson Plaza",
];

function getBuildingName(shop: Pick<Shop, "building_name">) {
  return shop.building_name.trim() || "Kamukunji Stall Block (Street)";
}

type Shop = {
  id: string;
  owner_id: string;
  name: string;
  slug: string;
  street: string;
  building_name: string;
  floor_number: string;
  stall_number: string;
  is_physically_open: boolean;
  is_verified: boolean;
  is_sponsored: boolean;
  subscription_expires_at: string | null;
  storefront_image_url: string | null;
  hero_banner_url: string | null;
  logo_url: string | null;
  theme_config: { backgroundColor?: string; textColor?: string } | null;
  slogan: string | null;
  whatsapp_number: string | null;
};

function deduplicateSponsoredShops(shops: Shop[]) {
  const seenNames = new Set<string>();
  const seenSlugs = new Set<string>();
  return shops.filter((shop) => {
    const name = shop.name.trim().toLocaleLowerCase();
    const slug = shop.slug.trim().toLocaleLowerCase();
    if ((name && seenNames.has(name)) || (slug && seenSlugs.has(slug))) return false;
    if (name) seenNames.add(name);
    if (slug) seenSlugs.add(slug);
    return true;
  });
}

type Product = {
  id: string;
  shop_id: string;
  title: string;
  category: string;
  retail_price: number;
  wholesale_price: number;
  minimum_order_quantity: number;
  images: string[] | null;
  in_stock: boolean;
};

type StoreAd = {
  id: string;
  shop_id: string;
  headline: string;
  category: string;
  max_cpc_kes: number;
  daily_budget_kes: number;
  daily_spend_kes: number;
  spend_day: string;
  search_keywords: string[];
  featured_product_ids: string[];
};
type VideoPost = {
  id: string;
  shop_id: string;
  product_id: string;
  video_url: string;
  hashtags: string[];
  thumbnail_url: string | null;
  featured_text: string | null;
};
type ProductEngagement = {
  product_id: string;
  view_count: number;
  like_count: number;
  comment_count: number;
  follow_count: number;
};

type RatingSummary = {
  average: number;
  count: number;
};

type RatingSummaryRow = {
  target_id: string;
  average_rating: number;
  review_count: number;
};

type Filters = {
  street: string;
  building: string;
  floor: string;
  category: string;
  inStock: boolean;
  minPrice: string;
  maxPrice: string;
};

function ProductCard({
  product,
  shop,
  ownShop,
  rating,
}: {
  product: Product;
  shop: Shop;
  ownShop: boolean;
  rating?: RatingSummary;
}) {
  const images = product?.images ?? [];
  return (
    <article className="overflow-hidden rounded-md border border-slate-200 bg-white shadow-sm">
      <Link
        href={`/product/${product.id}`}
        className="block"
        onClick={() => {
          recordMarketInterest("viewedCategories", product.category);
          recordMarketInterest("clickedShops", shop.slug);
        }}
      >
        {images[0] ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={images[0]}
            alt={product.title}
            className="aspect-[4/3] w-full object-cover"
          />
        ) : (
          <div className="flex aspect-[4/3] items-center justify-center bg-[#f1f0eb] text-sm text-[#68716a]">
            Product photo coming soon
          </div>
        )}
      </Link>
      <div className="p-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {ownShop && (
            <span className="rounded-full bg-[#f1f0eb] px-2 py-0.5 text-[10px] font-semibold text-[#566057]">
              Your Stall
            </span>
          )}
          {!product.in_stock && (
            <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-700">
              Out of stock
            </span>
          )}
        </div>
        <h3 className="mt-2 line-clamp-2 text-sm font-semibold text-[#20251f]">
          {product.title}
        </h3>
        <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-slate-700">
          <Star aria-hidden="true" className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
          {rating ? `${rating.average.toFixed(1)} (${rating.count})` : "No ratings yet"}
        </p>
        <p className="mt-1 truncate text-xs text-[#68716a]">{product.category}</p>
        <p className="mt-2 text-sm font-bold text-[#176b45]">
          KES {Number(product.retail_price).toLocaleString()}
        </p>
        <p className="mt-0.5 text-[10px] text-[#68716a]">
          Wholesale KES {Number(product.wholesale_price).toLocaleString()} · MOQ{" "}
          {product.minimum_order_quantity}
        </p>
        <Link
          href={`/shop/${shop.slug}`}
          onClick={() => recordMarketInterest("clickedShops", shop.slug)}
          className="mt-2 flex min-w-0 items-center gap-1 rounded bg-slate-100 px-1.5 py-1 text-[10px] font-medium text-slate-700 hover:underline"
        >
          <MapPin aria-hidden="true" className="h-3 w-3 shrink-0" />
          <span className="truncate">{shop.street} · {shop.building_name} · Floor {shop.floor_number} · Stall {shop.stall_number}</span>
        </Link>
        <div className="mt-2">
          <AddToCartButton productId={product.id} compact />
        </div>
        <Link
          href={`/product/${product.id}`}
          className="mt-2 inline-flex text-xs font-semibold text-amber-700 hover:underline"
        >
          View product &amp; reviews
        </Link>
      </div>
    </article>
  );
}

function ShopDirectoryCard({
  shop,
  products,
  rating,
  featureVideo,
}: {
  shop: Shop;
  products: Product[];
  rating?: RatingSummary;
  featureVideo?: Pick<VideoPost, "id" | "video_url">;
}) {
  const categoriesForShop = [...new Set(products.map((product) => product.category))].slice(0, 5);
  const whatsAppUrl = getKenyaWhatsAppUrl(shop.whatsapp_number);
  const backgroundColor = shop.theme_config?.backgroundColor
    && /^#[\da-f]{6}$/i.test(shop.theme_config.backgroundColor)
    ? shop.theme_config.backgroundColor
    : "#0B192C";
  const textColor = shop.theme_config?.textColor
    && /^#[\da-f]{6}$/i.test(shop.theme_config.textColor)
    ? shop.theme_config.textColor
    : "#FFFFFF";
  const previewProducts = products.slice(0, 3);
  return (
    <article className="w-full min-w-0 max-w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div
        className="relative flex min-h-56 w-full min-w-0 flex-col justify-end overflow-hidden bg-cover bg-center p-3 sm:min-h-64 sm:p-4"
        style={{
          backgroundColor,
          backgroundImage: shop.hero_banner_url || shop.storefront_image_url
            ? `linear-gradient(180deg,rgba(11,25,44,.12),rgba(11,25,44,.86)),url("${shop.hero_banner_url || shop.storefront_image_url}")`
            : undefined,
        }}
      >
        {shop.is_sponsored && (
          <span className="absolute left-3 top-3 rounded bg-[#F59E0B] px-2 py-1 text-[9px] font-black uppercase tracking-wide text-[#0B192C]">
            Sponsored
          </span>
        )}
        <div
          className="relative w-full min-w-0 max-w-full rounded-lg border border-white/25 p-3 shadow-lg backdrop-blur-sm sm:p-4"
          style={{ backgroundColor: `${backgroundColor}dd`, color: textColor }}
        >
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            {shop.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={shop.logo_url} alt="" className="h-11 w-11 shrink-0 rounded-full border-2 border-[#F59E0B] object-cover sm:h-14 sm:w-14" />
            ) : (
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-[#F59E0B] bg-[#0B192C] text-base font-black text-[#F59E0B] sm:h-14 sm:w-14">
                {shop.name.slice(0, 1).toLocaleUpperCase()}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <Link
                href={`/shop/${shop.slug}`}
                onClick={() => recordMarketInterest("clickedShops", shop.slug)}
                className="block truncate text-sm font-black hover:underline sm:text-lg"
              >
                {shop.name}
              </Link>
              <div className="mt-1 flex flex-wrap items-center gap-1 text-[9px] font-bold sm:gap-1.5 sm:text-[10px]">
                {shop.is_verified && (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-blue-100 px-2 py-0.5 text-blue-900">
                    <BadgeCheck aria-hidden="true" className="h-3 w-3" /> Verified
                  </span>
                )}
                <span className={`rounded-full px-2 py-0.5 ${shop.is_physically_open ? "bg-emerald-500 text-white" : "bg-slate-500 text-white"}`}>
                  {shop.is_physically_open ? "Open" : "Closed"}
                </span>
              </div>
            </div>
          </div>
          <p className="mt-2 flex min-w-0 items-start gap-1 text-[10px] font-semibold leading-4 sm:text-xs">
            <MapPin aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
            <span className="min-w-0 break-words">{shop.street} · {getBuildingName(shop)} · Floor {shop.floor_number} · Stall {shop.stall_number}</span>
          </p>
          <p className="mt-1 line-clamp-2 text-[10px] opacity-90 sm:text-xs">
            {shop.slogan || "Quality goods from Kamukunji Market."}
          </p>
          <div className="mt-2 flex flex-wrap gap-1">
            {categoriesForShop.length ? categoriesForShop.map((category) => (
              <Link
                key={category}
                href={`/?q=${encodeURIComponent(category)}`}
                className="max-w-full truncate rounded-full border border-[#F59E0B]/70 bg-[#F59E0B] px-2 py-1 text-[9px] font-bold text-[#0B192C] hover:bg-amber-300 sm:text-[10px]"
              >
                {category}
              </Link>
            )) : <span className="text-[10px] opacity-80">Products coming soon</span>}
          </div>
        </div>
      </div>
      <div className="w-full min-w-0 max-w-full p-3">
        {featureVideo && (
          <Link href={`/fyp?videoId=${encodeURIComponent(featureVideo.id)}`} className="mb-3 block overflow-hidden rounded-md bg-black">
            <video
              src={featureVideo.video_url}
              muted
              loop
              playsInline
              preload="metadata"
              aria-label={`${shop.name} public FYP preview`}
              className="aspect-video max-h-40 w-full object-cover"
            />
          </Link>
        )}
        <div className="flex items-center gap-1 text-xs font-semibold text-slate-700">
          <Star aria-hidden="true" className="h-4 w-4 fill-amber-400 text-amber-500" />
          {rating ? `${rating.average.toFixed(1)} (${rating.count})` : "No ratings yet"}
        </div>
        {previewProducts.length > 0 && (
          <div className="mt-3 grid grid-cols-3 gap-2">
            {previewProducts.map((product) => (
              <Link key={product.id} href={`/product/${product.id}`} className="min-w-0 overflow-hidden rounded-md border border-slate-100 bg-slate-50">
                {product.images?.[0] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={product.images[0]} alt={product.title} className="aspect-square w-full object-cover" />
                ) : (
                  <span className="flex aspect-square items-center justify-center bg-slate-100 text-[9px] text-slate-500">No photo</span>
                )}
                <span className="block truncate px-1.5 pt-1 text-[9px] font-semibold text-slate-700">{product.title}</span>
                <span className="block truncate px-1.5 pb-1 text-[9px] font-bold text-emerald-800">KES {Number(product.retail_price).toLocaleString()}</span>
              </Link>
            ))}
          </div>
        )}
        <div className="mt-3 flex min-w-0 flex-wrap items-center justify-between gap-2">
          <FollowShopButton shopId={shop.id} shopSlug={shop.slug} compact />
          <Link href={`/shop/${shop.slug}`} className="text-xs font-semibold text-[#0B192C] hover:underline">Visit stall</Link>
          {whatsAppUrl && (
            <a href={whatsAppUrl} target="_blank" rel="noreferrer" className="rounded border border-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-emerald-800">
              WhatsApp
            </a>
          )}
        </div>
      </div>
    </article>
  );
}

export default function MarketplaceExplorer({
  mode = "home",
}: {
  mode?: "home" | "directory";
}) {
  const router = useRouter();
  const [shops, setShops] = useState<Shop[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [videoPosts, setVideoPosts] = useState<VideoPost[]>([]);
  const [productEngagement, setProductEngagement] = useState<Record<string, ProductEngagement>>({});
  const [storeAds, setStoreAds] = useState<StoreAd[]>([]);
  const [heroImageUrl, setHeroImageUrl] = useState("");
  const [userId, setUserId] = useState("");
  const interest = useMarketInterest();
  const [shopRatings, setShopRatings] = useState<Record<string, RatingSummary>>({});
  const [productRatings, setProductRatings] = useState<Record<string, RatingSummary>>({});
  const { searchQuery: search, setSearchQuery, filtersOpen, setFiltersOpen } = useMarketplaceUI();
  const filterDrawerRef = useRef<HTMLElement>(null);
  const [filters, setFilters] = useState<Filters>({
    street: "",
    building: "",
    floor: "",
    category: "",
    inStock: false,
    minPrice: "",
    maxPrice: "",
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    setSearchQuery(new URLSearchParams(window.location.search).get("q") ?? "");
  }, [setSearchQuery]);

  useEffect(() => {
    let active = true;

    async function loadMarketplace() {
      const [
        { data: shopData, error: shopError },
        { data: productData, error: productError },
        { data: authData, error: authError },
        { data: shopRatingData, error: shopRatingError },
        { data: productRatingData, error: productRatingError },
        { data: adData, error: adError },
        { data: settingsData, error: settingsError },
        { data: engagementData, error: engagementError },
        { data: videoPostData, error: videoPostError },
      ] = await Promise.all([
        supabase
          .from("shops")
          .select(
            "id,owner_id,name,slug,street,building_name,floor_number,stall_number,is_physically_open,is_verified,is_sponsored,subscription_expires_at,storefront_image_url,hero_banner_url,logo_url,theme_config,slogan,whatsapp_number",
          )
          .order("name"),
        supabase
          .from("products")
          .select(
            "id,shop_id,title,category,retail_price,wholesale_price,minimum_order_quantity,images,in_stock",
          )
          .eq("verification_status", "approved")
          .order("created_at", { ascending: false }),
        supabase.auth.getSession(),
        supabase
          .from("shop_rating_summaries")
          .select("target_id,average_rating,review_count"),
        supabase
          .from("product_rating_summaries")
          .select("target_id,average_rating,review_count"),
        supabase
          .from("store_ads")
          .select("id,shop_id,headline,category,max_cpc_kes,daily_budget_kes,daily_spend_kes,spend_day,search_keywords,featured_product_ids")
          .eq("is_active", true),
        supabase.from("homepage_settings").select("home_hero_image_url").maybeSingle(),
        supabase.from("product_engagement_summaries")
          .select("product_id,view_count,like_count,comment_count,follow_count"),
        supabase.from("video_posts").select("id,shop_id,product_id,video_url,hashtags,thumbnail_url,featured_text")
          .eq("status", "published"),
      ]);
      if (shopError) throw shopError;
      if (productError) throw productError;
      if (authError) throw authError;
      if (shopRatingError) throw shopRatingError;
      if (productRatingError) throw productRatingError;
      if (adError) throw adError;
      if (settingsError) throw settingsError;
      if (engagementError) throw engagementError;
      if (videoPostError) throw videoPostError;
      if (!active) return;
      const currentUserId = authData.session?.user?.id ?? "";
      setShops([...new Map(((shopData ?? []) as Shop[])
        .filter((shop) => !shop.subscription_expires_at
          || new Date(shop.subscription_expires_at) >= new Date()
          || shop.owner_id === currentUserId)
        .map((shop) => [shop.id, shop])).values()]);
      setProducts((productData ?? []) as Product[]);
      setVideoPosts((videoPostData ?? []) as VideoPost[]);
      setProductEngagement(Object.fromEntries(
        ((engagementData ?? []) as ProductEngagement[]).map((summary) => [summary.product_id, summary]),
      ));
      setStoreAds((adData ?? []) as StoreAd[]);
      setHeroImageUrl(settingsData?.home_hero_image_url ?? "");
      setUserId(authData.session?.user?.id ?? "");
      setShopRatings(
        Object.fromEntries(
          ((shopRatingData ?? []) as RatingSummaryRow[]).map((row) => [
            row.target_id,
            { average: Number(row.average_rating), count: Number(row.review_count) },
          ]),
        ),
      );
      setProductRatings(
        Object.fromEntries(
          ((productRatingData ?? []) as RatingSummaryRow[]).map((row) => [
            row.target_id,
            { average: Number(row.average_rating), count: Number(row.review_count) },
          ]),
        ),
      );
      setLoading(false);
    }

    void loadMarketplace().catch((loadError: unknown) => {
      if (active) {
        setError(
          loadError instanceof Error ? loadError.message : "Could not load Kamukunji Market.",
        );
        setLoading(false);
      }
    });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!filtersOpen) return;
    const closeOnOutside = (event: MouseEvent | TouchEvent) => {
      if (event.target instanceof Node && !filterDrawerRef.current?.contains(event.target)) {
        setFiltersOpen(false);
      }
    };
    document.addEventListener("mousedown", closeOnOutside);
    document.addEventListener("touchstart", closeOnOutside);
    return () => {
      document.removeEventListener("mousedown", closeOnOutside);
      document.removeEventListener("touchstart", closeOnOutside);
    };
  }, [filtersOpen, setFiltersOpen]);

  const filtered = useMemo(() => {
    const shopById = new Map(shops.map((shop) => [shop.id, shop]));
    const productsByShop = new Map<string, Product[]>();
    for (const product of products) {
      const current = productsByShop.get(product.shop_id) ?? [];
      current.push(product);
      productsByShop.set(product.shop_id, current);
    }
    const term = search.trim().toLocaleLowerCase();
    const videosByProduct = new Map<string, VideoPost[]>();
    for (const post of videoPosts) {
      const current = videosByProduct.get(post.product_id) ?? [];
      current.push(post);
      videosByProduct.set(post.product_id, current);
    }

    const visibleShops = shops.filter((shop) => {
      if (filters.street && shop.street !== filters.street) return false;
      if (filters.building && getBuildingName(shop) !== filters.building) return false;
      if (filters.floor && shop.floor_number !== filters.floor) return false;
      const shopProducts = productsByShop.get(shop.id) ?? [];
      const matchingProducts = shopProducts.filter((product) =>
        (!filters.category || product.category === filters.category)
        && (!filters.inStock || product.in_stock)
        && (!filters.minPrice || Number(product.retail_price) >= Number(filters.minPrice))
        && (!filters.maxPrice || Number(product.retail_price) <= Number(filters.maxPrice)),
      );
      if ((filters.category || filters.inStock || filters.minPrice || filters.maxPrice) && matchingProducts.length === 0) return false;
      if (!term) return true;
      return shop.name.toLocaleLowerCase().includes(term)
        || shopProducts.some((product) =>
          (!filters.category || product.category === filters.category)
          && (!filters.inStock || product.in_stock)
          && (!filters.minPrice || Number(product.retail_price) >= Number(filters.minPrice))
          && (!filters.maxPrice || Number(product.retail_price) <= Number(filters.maxPrice))
          && product.title.toLocaleLowerCase().includes(term),
        )
        || shopProducts.some((product) =>
          (videosByProduct.get(product.id) ?? []).some((post) =>
            post.hashtags.some((hashtag) => hashtag.toLocaleLowerCase().includes(term.replace(/^#/, ""))),
          ),
        );
    });
    const visibleShopIds = new Set(visibleShops.map((shop) => shop.id));
    const visibleProducts = products.filter((product) => {
      const shop = shopById.get(product.shop_id);
      if (!shop || !visibleShopIds.has(shop.id)) return false;
      if (filters.category && product.category !== filters.category) return false;
      if (filters.inStock && !product.in_stock) return false;
      if (filters.minPrice && Number(product.retail_price) < Number(filters.minPrice)) return false;
      if (filters.maxPrice && Number(product.retail_price) > Number(filters.maxPrice)) return false;
      if (!term) return true;
      return shop.name.toLocaleLowerCase().includes(term)
        || product.title.toLocaleLowerCase().includes(term)
        || product.category.toLocaleLowerCase().includes(term)
        || (videosByProduct.get(product.id) ?? []).some((post) =>
          post.hashtags.some((hashtag) => hashtag.toLocaleLowerCase().includes(term.replace(/^#/, ""))),
        );
    });
    const interestTerms = [...interest.searches, ...interest.followedShops, ...interest.clickedShops].map((item) => item.toLocaleLowerCase());
    visibleProducts.sort((left, right) => {
      const score = (product: Product) => {
        const shop = shopById.get(product.shop_id);
        const title = `${product.title} ${product.category} ${shop?.name ?? ""} ${shop?.slug ?? ""}`.toLocaleLowerCase();
        return (interest.viewedCategories.includes(product.category) ? 5 : 0)
          + (interest.likedCategories.includes(product.category) ? 10 : 0)
          + (interest.purchasedCategories.includes(product.category) ? 12 : 0)
          + (interest.commentedCategories.includes(product.category) ? 7 : 0)
          + interestTerms.reduce((total, term) => total + (term && title.includes(term) ? 2 : 0), 0)
          + (productEngagement[product.id]?.view_count ?? 0) * 0.1
          + (productEngagement[product.id]?.like_count ?? 0) * 3
          + (productEngagement[product.id]?.comment_count ?? 0) * 2
          + (productEngagement[product.id]?.follow_count ?? 0) * 4
      };
      return score(right) - score(left);
    });

    const visibleProductIds = new Set(visibleProducts.map((product) => product.id));
    const visibleVideoPosts = videoPosts.filter((post) =>
      visibleProductIds.has(post.product_id)
      && (!term || post.hashtags.some((hashtag) => hashtag.toLocaleLowerCase().includes(term.replace(/^#/, "")))
        || (productsByShop.get(post.shop_id) ?? []).some((product) =>
          product.id === post.product_id
          && `${product.title} ${product.category}`.toLocaleLowerCase().includes(term),
        )),
    ).map((post) => ({
      post,
      product: products.find((product) => product.id === post.product_id)!,
    })).filter(({ product }) => Boolean(product));

    return {
      shopById,
      visibleShops,
      visibleProducts,
      visibleVideoPosts,
      sponsored: deduplicateSponsoredShops(visibleShops.filter((shop) => shop.is_sponsored)),
      verifiedOpen: visibleShops.filter(
        (shop) => !shop.is_sponsored && shop.is_verified && shop.is_physically_open,
      ),
      otherShops: visibleShops.filter(
        (shop) => !shop.is_sponsored && !(shop.is_verified && shop.is_physically_open),
      ),
    };
  }, [filters, interest, productEngagement, products, search, shops, videoPosts]);

  const buildingOptions = useMemo(
    () => [...new Set([...buildings, ...shops.map(getBuildingName)])].sort(),
    [shops],
  );
  const categoryOptions = useMemo(
    () => [...new Set([...categories, ...products.map((product) => product.category).filter(Boolean)])].sort(),
    [products],
  );
  const floorOptions = useMemo(
    () => [...new Set(shops.map((shop) => shop.floor_number).filter(Boolean))].sort(),
    [shops],
  );
  const directory = mode === "directory";

  function updateFilter(key: keyof Filters, value: string | boolean) {
    setFilters((current) => ({ ...current, [key]: value }));
    if (key === "category" && typeof value === "string" && value) {
      recordMarketInterest("viewedCategories", value);
    }
  }

  const sponsoredAds = storeAds
    .filter((ad) => {
      const shop = shops.find((item) => item.id === ad.shop_id);
      const dailySpend = ad.spend_day === new Date().toISOString().slice(0, 10)
        ? Number(ad.daily_spend_kes)
        : 0;
      const matchesQuery = Boolean(search.trim())
        && [ad.headline, ad.category, ...(ad.search_keywords ?? [])]
          .some((value) => value.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
      const interestedCategories = [
        ...interest.viewedCategories,
        ...interest.likedCategories,
        ...interest.purchasedCategories,
        ...interest.commentedCategories,
      ];
      const matchesInterest = interestedCategories.includes(ad.category)
        || interest.clickedShops.includes(shop?.slug ?? "")
        || interest.followedShops.includes(shop?.slug ?? "")
        || interestedCategories.some((category) =>
          (ad.search_keywords ?? []).some((keyword) => keyword.toLocaleLowerCase() === category.toLocaleLowerCase()),
        );
      const noTargetingSignal = !search.trim() && interestedCategories.length === 0;
      return Boolean(shop)
        && dailySpend + Number(ad.max_cpc_kes) <= Number(ad.daily_budget_kes)
        && Number(ad.max_cpc_kes) <= Number(ad.daily_budget_kes)
        && (matchesQuery || matchesInterest || noTargetingSignal);
    })
    .sort((left, right) => Number(right.max_cpc_kes) - Number(left.max_cpc_kes))
    .slice(0, 2);

  async function visitSponsoredAd(ad: StoreAd, slug: string) {
    const { error: clickError } = await supabase.rpc("track_store_ad_click", {
      p_ad_id: ad.id,
      p_visitor_key: getAdClickVisitorKey(),
    });
    if (clickError) {
      setError(clickError.message);
      return;
    }
    recordMarketInterest("clickedShops", slug);
    router.push(`/shop/${slug}`);
  }

  return (
    <main className={`min-h-screen bg-[#f7f5ef] px-3 sm:px-7 ${directory ? "py-4 sm:py-6" : "py-3 sm:py-4"}`}>
      <div className="mx-auto max-w-7xl">
        {directory && (
          <header className="mb-4">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#c36c37]">
              Explore Kamukunji
            </p>
            <h1 className="mt-1 text-lg font-bold text-[#0B192C]">Shops &amp; Stalls</h1>
            <p className="mt-1 text-xs text-[#68716a]">
              Find a trader by name, location, or category.
            </p>
          </header>
        )}

        {!directory && heroImageUrl && (
          <section className="relative mb-3 min-h-28 overflow-hidden bg-[#0B192C] sm:min-h-36">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={heroImageUrl} alt="Kamukunji Market" className="absolute inset-0 h-full w-full object-cover opacity-65" />
            <div className="relative flex min-h-28 max-w-2xl flex-col justify-center bg-gradient-to-r from-[#0B192C]/90 to-transparent p-4 text-white sm:min-h-36 sm:p-6">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-amber-300">Kamukunji wholesale market</p>
              <Link href="/shops" className="mt-2 inline-flex w-fit bg-[#F59E0B] px-3 py-1.5 text-xs font-bold text-[#0B192C]">Explore storefronts</Link>
            </div>
          </section>
        )}

        {filtersOpen && (
          <section
            ref={filterDrawerRef}
            aria-label="Marketplace filters"
            className="mb-6 rounded-lg border border-slate-200 bg-white p-4 shadow-lg sm:p-6"
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="font-semibold text-[#0B192C]">Filter stalls and products</h2>
              <button
                type="button"
                onClick={() => setFilters({ street: "", building: "", floor: "", category: "", inStock: false, minPrice: "", maxPrice: "" })}
                className="text-sm font-semibold text-amber-700 hover:underline"
              >
                Clear filters
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-7">
              <select
                aria-label="Filter by street"
                value={filters.street}
                onChange={(event) => updateFilter("street", event.target.value)}
                className="rounded-lg border border-[#deded6] bg-white px-3 py-3 text-sm text-[#343c36]"
              >
                <option value="">All streets</option>
                {streets.map((street) => <option key={street}>{street}</option>)}
              </select>
              <select
                aria-label="Filter by building name"
                value={filters.building}
                onChange={(event) => updateFilter("building", event.target.value)}
                className="rounded-lg border border-[#deded6] bg-white px-3 py-3 text-sm text-[#343c36]"
              >
                <option value="">All buildings</option>
                {buildingOptions.map((building) => <option key={building}>{building}</option>)}
              </select>
              <select
                aria-label="Filter by floor number"
                value={filters.floor}
                onChange={(event) => updateFilter("floor", event.target.value)}
                className="rounded-lg border border-[#deded6] bg-white px-3 py-3 text-sm text-[#343c36]"
              >
                <option value="">All floors</option>
                {floorOptions.map((floor) => <option key={floor}>{floor}</option>)}
              </select>
              <select
                aria-label="Filter by product category"
                value={filters.category}
                onChange={(event) => updateFilter("category", event.target.value)}
                className="rounded-lg border border-[#deded6] bg-white px-3 py-3 text-sm text-[#343c36]"
              >
                <option value="">All categories</option>
                {categoryOptions.map((category) => <option key={category}>{category}</option>)}
              </select>
              <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-[#deded6] px-3 py-3 text-sm font-medium text-[#343c36]">
                <input
                  type="checkbox"
                  checked={filters.inStock}
                  onChange={(event) => updateFilter("inStock", event.target.checked)}
                  className="h-4 w-4 accent-amber-500"
                />
                In stock only
              </label>
              <label className="text-sm font-medium text-[#343c36]">Min price (KES)
                <input type="number" min="0" value={filters.minPrice} onChange={(event) => updateFilter("minPrice", event.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#deded6] px-3 py-2.5" />
              </label>
              <label className="text-sm font-medium text-[#343c36]">Max price (KES)
                <input type="number" min="0" value={filters.maxPrice} onChange={(event) => updateFilter("maxPrice", event.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#deded6] px-3 py-2.5" />
              </label>
            </div>
          </section>
        )}

        {error && (
          <p role="alert" className="mt-6 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </p>
        )}
        {loading ? (
          <p className="mt-8 text-sm text-[#68716a]">Finding Kamukunji stalls…</p>
        ) : (
          <>
            {directory && filtered.sponsored.length > 0 && (
              <section className="mt-9">
                <div className="mb-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#a6652e]">
                    Featured traders
                  </p>
                  <h2 className="mt-1 text-2xl font-semibold text-[#20251f]">Sponsored Stalls</h2>
                </div>
                <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-3">
                  {filtered.sponsored.map((shop) => (
                    <ShopDirectoryCard
                      key={shop.id}
                      shop={shop}
                      products={filtered.visibleProducts.filter((product) => product.shop_id === shop.id)}
                      rating={shopRatings[shop.id]}
                      featureVideo={videoPosts.find((post) => post.shop_id === shop.id)}
                    />
                  ))}
                </div>
              </section>
            )}

            {directory && filtered.verifiedOpen.length > 0 && (
              <section className="mt-9">
                <div className="mb-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#176b45]">
                    Ready to welcome you
                  </p>
                  <h2 className="mt-1 text-2xl font-semibold text-[#20251f]">
                    Verified &amp; open now
                  </h2>
                </div>
                <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-3">
                  {filtered.verifiedOpen.map((shop) => (
                    <ShopDirectoryCard
                      key={shop.id}
                      shop={shop}
                      products={filtered.visibleProducts.filter((product) => product.shop_id === shop.id)}
                      rating={shopRatings[shop.id]}
                      featureVideo={videoPosts.find((post) => post.shop_id === shop.id)}
                    />
                  ))}
                </div>
              </section>
            )}

            {directory && filtered.otherShops.length > 0 && (
              <section className="mt-9">
                <div className="mb-4">
                  <h2 className="text-2xl font-semibold text-[#20251f]">All storefronts</h2>
                  {directory && (
                    <p className="mt-1 text-sm text-[#68716a]">
                      Visit each trader’s customizable mini-website.
                    </p>
                  )}
                </div>
                {filtered.otherShops.length > 0 ? (
                  <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-3">
                    {filtered.otherShops.map((shop) => (
                      <ShopDirectoryCard
                        key={shop.id}
                        shop={shop}
                        products={filtered.visibleProducts.filter((product) => product.shop_id === shop.id)}
                        rating={shopRatings[shop.id]}
                        featureVideo={videoPosts.find((post) => post.shop_id === shop.id)}
                      />
                    ))}
                  </div>
                ) : null}
              </section>
            )}

            {!directory && (
              <section className="mt-3">
                <div className="mb-4 flex items-end justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#c36c37]">
                      Approved products from every stall
                    </p>
                    <h2 className="mt-1 text-lg font-bold text-[#0B192C]">Shop the market</h2>
                  </div>
                  <Link href="/shops" className="text-sm font-semibold text-[#176b45] hover:underline">
                    Browse all shops
                  </Link>
                </div>
                {filtered.visibleProducts.length > 0 ? (
                  <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
                    {filtered.visibleProducts.slice(0, 6).map((product) => {
                      const shop = filtered.shopById.get(product.shop_id);
                      return shop ? (
                        <ProductCard
                          key={product.id}
                          product={product}
                          shop={shop}
                          ownShop={Boolean(userId && shop.owner_id === userId)}
                          rating={productRatings[product.id]}
                        />
                      ) : null;
                    })}
                  </div>
                ) : (
                  <p className="rounded-lg border border-dashed border-[#d6d3c9] p-6 text-sm text-[#68716a]">
                    No approved products match your search yet.
                  </p>
                )}
              </section>
            )}

            {!directory && filtered.visibleVideoPosts.length > 0 && (
              <section className="mt-5">
                <div className="mb-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-amber-700">
                    From the stalls right now
                  </p>
                  <h2 className="mt-1 text-lg font-bold text-[#0B192C]">FYP Shorts</h2>
                </div>
                <div className="flex flex-nowrap gap-2.5 overflow-x-auto pb-2">
                  {filtered.visibleVideoPosts
                    .map(({ post, product }) => {
                      const shop = filtered.shopById.get(post.shop_id);
                      return shop ? (
                        <Link
                          key={post.id}
                          href={`/fyp?videoId=${encodeURIComponent(post.id)}`}
                          className="group relative aspect-[9/16] w-32 shrink-0 overflow-hidden rounded-md bg-[#0B192C] shadow-md"
                        >
                          <video
                            src={post.video_url}
                            poster={post.thumbnail_url ?? undefined}
                            muted
                            loop
                            playsInline
                            preload="metadata"
                            onLoadedMetadata={(event) => {
                              if (!post.thumbnail_url && event.currentTarget.duration > 0.1) event.currentTarget.currentTime = 0.1;
                            }}
                            onSeeked={(event) => {
                              if (!post.thumbnail_url) event.currentTarget.pause();
                            }}
                            aria-label={`${product.title} video`}
                            className="absolute inset-0 h-full w-full object-cover transition group-hover:scale-105"
                          />
                          <span className="absolute right-3 top-3 rounded-md bg-white/90 p-2 text-[#0B192C] shadow">
                            <Play aria-hidden="true" className="h-4 w-4 fill-current" />
                          </span>
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent p-3 pt-12 text-white">
                            <p className="line-clamp-2 text-sm font-bold">{post.featured_text || product.title}</p>
                            <p className="mt-1 truncate text-xs text-white/75">{shop.name}</p>
                            <p className="mt-1 truncate text-[9px] text-white/65">{shop.street} · {shop.building_name} · Floor {shop.floor_number} · Stall {shop.stall_number}</p>
                            {post.hashtags.length > 0 && <p className="mt-1 truncate text-[9px] font-semibold text-amber-200">{post.hashtags.slice(0, 3).map((tag) => `#${tag}`).join(" ")}</p>}
                            <p className="mt-1 text-xs font-semibold text-amber-300">
                              KES {Number(product.retail_price).toLocaleString()}
                            </p>
                          </div>
                        </Link>
                      ) : null;
                    })}
                </div>
              </section>
            )}

            {!directory
              && filtered.visibleProducts.length > 0
              && sponsoredAds.length > 0 && (
                <section className="mt-5">
                  <div className="mb-4 flex items-end justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-[0.16em] text-amber-700">Paid placement</p>
                      <h2 className="mt-1 text-2xl font-bold text-[#0B192C]">Sponsored storefronts</h2>
                    </div>
                    <span className="text-xs text-slate-500">Up to two matched stalls</span>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    {sponsoredAds.map((ad) => {
                      const shop = shops.find((item) => item.id === ad.shop_id);
                      if (!shop) return null;
                      return (
                        <article key={ad.id} className="overflow-hidden border border-amber-300 bg-white shadow-sm">
                          <StorefrontAdSnapshot
                            name={shop.name}
                            slug={shop.slug}
                            heroBannerUrl={shop.hero_banner_url}
                            storefrontImageUrl={shop.storefront_image_url}
                            logoUrl={shop.logo_url}
                            headline={ad.headline}
                            categories={[ad.category, ...(ad.search_keywords ?? []).slice(0, 3)]}
                            backgroundColor={shop.theme_config?.backgroundColor}
                            textColor={shop.theme_config?.textColor}
                            verified={shop.is_verified}
                            open={shop.is_physically_open}
                            building={getBuildingName(shop)}
                            street={shop.street}
                            floor={shop.floor_number}
                            stall={shop.stall_number}
                            featureVideoUrl={videoPosts.find((post) => post.shop_id === shop.id)?.video_url}
                            featuredProducts={products
                              .filter((product) => product.shop_id === shop.id && (ad.featured_product_ids ?? []).includes(product.id))
                              .map((product) => ({
                                id: product.id,
                                title: product.title,
                                retail_price: product.retail_price,
                                image: product.images?.[0] ?? null,
                              }))}
                          />
                          <div className="p-4">
                            <button type="button" onClick={() => void visitSponsoredAd(ad, shop.slug)} className="w-full bg-[#0B192C] px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800">
                              Visit storefront
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              )}

            {!directory && filtered.visibleProducts.length > 6 && (
              <section className="mt-5">
                <h2 className="mb-4 text-2xl font-semibold text-[#20251f]">More products</h2>
                <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
                  {filtered.visibleProducts.slice(6).map((product) => {
                    const shop = filtered.shopById.get(product.shop_id);
                    return shop ? (
                      <ProductCard
                        key={product.id}
                        product={product}
                        shop={shop}
                        ownShop={Boolean(userId && shop.owner_id === userId)}
                        rating={productRatings[product.id]}
                      />
                    ) : null;
                  })}
                </div>
              </section>
            )}

            {directory && filtered.visibleShops.length === 0 && (
              <p className="mt-8 rounded-lg border border-dashed border-[#d6d3c9] p-6 text-sm text-[#68716a]">
                No shops match your search and filters.
              </p>
            )}
          </>
        )}
      </div>
    </main>
  );
}
