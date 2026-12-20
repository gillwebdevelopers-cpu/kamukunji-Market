"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { BadgeCheck, MapPin, Play, Store, Star } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useMarketplaceUI } from "@/components/MarketplaceUIProvider";

const streets = ["Landhies Rd", "Sakwa Rd", "Digo Rd", "Mfangano St"];
const categories = [
  "Household Plastics",
  "Carpets & Beddings",
  "Footwear & Bags",
  "Electronics",
  "Utensils",
  "Stationery",
  "Hardware",
];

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
  images: string[];
  in_stock: boolean;
  verification_video_url: string | null;
  is_fyp_post: boolean;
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
  return (
    <article className="overflow-hidden rounded-lg border border-[#e9e4d8] bg-white shadow-sm">
      <Link href={`/product/${product.id}`} className="block">
        {product.images?.[0] ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={product.images[0]}
            alt={product.title}
            className="aspect-[4/3] w-full object-cover"
          />
        ) : (
          <div className="flex aspect-[4/3] items-center justify-center bg-[#f1f0eb] text-sm text-[#68716a]">
            Product photo coming soon
          </div>
        )}
      </Link>
      <div className="p-6">
        <div className="flex flex-wrap items-center gap-2">
          {ownShop && (
            <span className="rounded-full bg-[#f1f0eb] px-2.5 py-1 text-[11px] font-semibold text-[#566057]">
              Your Stall
            </span>
          )}
          {!product.in_stock && (
            <span className="rounded-full bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700">
              Out of stock
            </span>
          )}
        </div>
        <h3 className="mt-3 line-clamp-2 text-lg font-semibold text-[#20251f]">
          {product.title}
        </h3>
        <p className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-slate-700">
          <Star aria-hidden="true" className="h-4 w-4 fill-amber-400 text-amber-500" />
          {rating ? `${rating.average.toFixed(1)} (${rating.count})` : "No ratings yet"}
        </p>
        <p className="mt-1 text-sm text-[#68716a]">{product.category}</p>
        <p className="mt-4 font-bold text-[#176b45]">
          KES {Number(product.retail_price).toLocaleString()}
        </p>
        <p className="mt-1 text-xs text-[#68716a]">
          Wholesale KES {Number(product.wholesale_price).toLocaleString()} · MOQ{" "}
          {product.minimum_order_quantity}
        </p>
        <p className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700">
          <MapPin aria-hidden="true" className="h-3.5 w-3.5" />
          {shop.building_name} · Floor {shop.floor_number} · Stall {shop.stall_number}
        </p>
        <Link
          href={`/shop/${shop.slug}`}
          className="mt-4 flex items-center gap-1 text-sm font-semibold text-[#176b45] hover:underline"
        >
          <Store aria-hidden="true" className="h-4 w-4" />
          {shop.name}
        </Link>
        <Link
          href={`/product/${product.id}`}
          className="mt-3 inline-flex text-sm font-semibold text-amber-700 hover:underline"
        >
          View product &amp; reviews
        </Link>
      </div>
    </article>
  );
}

function ShopCard({
  shop,
  sponsored = false,
  rating,
}: {
  shop: Shop;
  sponsored?: boolean;
  rating?: RatingSummary;
}) {
  return (
    <Link
      href={`/shop/${shop.slug}`}
      className={`block rounded-lg border p-5 transition hover:-translate-y-0.5 hover:shadow-md ${
        sponsored
          ? "border-[#f0c798] bg-[#fff8ed]"
          : "border-[#e9e4d8] bg-white"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold text-[#20251f]">{shop.name}</h3>
          <p className="mt-1 text-sm text-[#68716a]">
            {shop.building_name} · Floor {shop.floor_number} · Stall {shop.stall_number}
          </p>
        </div>
        {sponsored ? (
          <span className="rounded-full bg-[#f3dfc5] px-2.5 py-1 text-[11px] font-bold text-[#804514]">
            Sponsored
          </span>
        ) : shop.is_verified ? (
          <BadgeCheck aria-label="Verified stall" className="h-5 w-5 shrink-0 text-[#176b45]" />
        ) : null}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
        <span className="inline-flex items-center gap-1 text-[#68716a]">
          <MapPin aria-hidden="true" className="h-3.5 w-3.5" />
          {shop.street}
        </span>
        <span
          className={`rounded-full px-2.5 py-1 font-semibold ${
            shop.is_physically_open
              ? "bg-green-50 text-green-800"
              : "bg-[#f1f0eb] text-[#68716a]"
          }`}
        >
          {shop.is_physically_open ? "Open now" : "Closed"}
        </span>
      </div>
      <p className="mt-3 flex items-center gap-1.5 text-sm font-semibold text-slate-700">
        <Star aria-hidden="true" className="h-4 w-4 fill-amber-400 text-amber-500" />
        {rating ? `${rating.average.toFixed(1)} (${rating.count})` : "No ratings yet"}
      </p>
    </Link>
  );
}

export default function MarketplaceExplorer({
  mode = "home",
}: {
  mode?: "home" | "directory";
}) {
  const [shops, setShops] = useState<Shop[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [userId, setUserId] = useState("");
  const [shopRatings, setShopRatings] = useState<Record<string, RatingSummary>>({});
  const [productRatings, setProductRatings] = useState<Record<string, RatingSummary>>({});
  const { searchQuery: search, setSearchQuery, filtersOpen } = useMarketplaceUI();
  const [filters, setFilters] = useState<Filters>({
    street: "",
    building: "",
    floor: "",
    category: "",
    inStock: false,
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
      ] = await Promise.all([
        supabase
          .from("shops")
          .select(
            "id,owner_id,name,slug,street,building_name,floor_number,stall_number,is_physically_open,is_verified,is_sponsored",
          )
          .order("name"),
        supabase
          .from("products")
          .select(
            "id,shop_id,title,category,retail_price,wholesale_price,minimum_order_quantity,images,in_stock,verification_video_url,is_fyp_post",
          )
          .eq("verification_status", "approved")
          .order("created_at", { ascending: false }),
        supabase.auth.getUser(),
        supabase
          .from("shop_rating_summaries")
          .select("target_id,average_rating,review_count"),
        supabase
          .from("product_rating_summaries")
          .select("target_id,average_rating,review_count"),
      ]);
      if (shopError) throw shopError;
      if (productError) throw productError;
      if (authError) throw authError;
      if (shopRatingError) throw shopRatingError;
      if (productRatingError) throw productRatingError;
      if (!active) return;
      setShops([...new Map(((shopData ?? []) as Shop[]).map((shop) => [shop.id, shop])).values()]);
      setProducts((productData ?? []) as Product[]);
      setUserId(authData.user?.id ?? "");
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

  const filtered = useMemo(() => {
    const shopById = new Map(shops.map((shop) => [shop.id, shop]));
    const productsByShop = new Map<string, Product[]>();
    for (const product of products) {
      const current = productsByShop.get(product.shop_id) ?? [];
      current.push(product);
      productsByShop.set(product.shop_id, current);
    }
    const term = search.trim().toLocaleLowerCase();

    const visibleShops = shops.filter((shop) => {
      if (filters.street && shop.street !== filters.street) return false;
      if (filters.building && shop.building_name !== filters.building) return false;
      if (filters.floor && shop.floor_number !== filters.floor) return false;
      const shopProducts = productsByShop.get(shop.id) ?? [];
      const matchingProducts = shopProducts.filter((product) =>
        (!filters.category || product.category === filters.category)
        && (!filters.inStock || product.in_stock),
      );
      if ((filters.category || filters.inStock) && matchingProducts.length === 0) return false;
      if (!term) return true;
      return shop.name.toLocaleLowerCase().includes(term)
        || shopProducts.some((product) =>
          (!filters.category || product.category === filters.category)
          && (!filters.inStock || product.in_stock)
          && product.title.toLocaleLowerCase().includes(term),
        );
    });
    const visibleShopIds = new Set(visibleShops.map((shop) => shop.id));
    const visibleProducts = products.filter((product) => {
      const shop = shopById.get(product.shop_id);
      if (!shop || !visibleShopIds.has(shop.id)) return false;
      if (filters.category && product.category !== filters.category) return false;
      if (filters.inStock && !product.in_stock) return false;
      if (!term) return true;
      return shop.name.toLocaleLowerCase().includes(term)
        || product.title.toLocaleLowerCase().includes(term);
    });

    return {
      shopById,
      visibleShops,
      visibleProducts,
      sponsored: deduplicateSponsoredShops(visibleShops.filter((shop) => shop.is_sponsored)),
      verifiedOpen: visibleShops.filter(
        (shop) => !shop.is_sponsored && shop.is_verified && shop.is_physically_open,
      ),
      otherShops: visibleShops.filter(
        (shop) => !shop.is_sponsored && !(shop.is_verified && shop.is_physically_open),
      ),
    };
  }, [filters, products, search, shops]);

  const buildingOptions = useMemo(
    () => [...new Set(shops.map((shop) => shop.building_name).filter(Boolean))].sort(),
    [shops],
  );
  const floorOptions = useMemo(
    () => [...new Set(shops.map((shop) => shop.floor_number).filter(Boolean))].sort(),
    [shops],
  );
  const directory = mode === "directory";

  function updateFilter(key: keyof Filters, value: string | boolean) {
    setFilters((current) => ({ ...current, [key]: value }));
  }

  return (
    <main className="min-h-screen bg-[#f7f5ef] px-4 py-8 sm:px-7 sm:py-12">
      <div className="mx-auto max-w-7xl">
        <header className="mb-8">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#c36c37]">
            {directory ? "Explore Kamukunji" : "Your market, one tap away"}
          </p>
          <h1 className="mt-3 max-w-4xl text-3xl font-semibold tracking-tight text-[#20251f] sm:text-5xl">
            {directory ? "Find your next favorite stall." : "Kamukunji stalls, open to everyone."}
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-[#68716a] sm:text-base">
            Search products and traders, then narrow your visit by street, building, or floor.
          </p>
        </header>

        {filtersOpen && (
          <section
            aria-label="Marketplace filters"
            className="mb-6 rounded-lg border border-slate-200 bg-white p-4 shadow-lg sm:p-6"
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="font-semibold text-[#0B192C]">Filter stalls and products</h2>
              <button
                type="button"
                onClick={() => setFilters({ street: "", building: "", floor: "", category: "", inStock: false })}
                className="text-sm font-semibold text-amber-700 hover:underline"
              >
                Clear filters
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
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
                {categories.map((category) => <option key={category}>{category}</option>)}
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
            {filtered.sponsored.length > 0 && (
              <section className="mt-9">
                <div className="mb-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#a6652e]">
                    Featured traders
                  </p>
                  <h2 className="mt-1 text-2xl font-semibold text-[#20251f]">Sponsored Stalls</h2>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {filtered.sponsored.map((shop) => (
                    <ShopCard
                      key={shop.id}
                      shop={shop}
                      sponsored
                      rating={shopRatings[shop.id]}
                    />
                  ))}
                </div>
              </section>
            )}

            {filtered.verifiedOpen.length > 0 && (
              <section className="mt-9">
                <div className="mb-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#176b45]">
                    Ready to welcome you
                  </p>
                  <h2 className="mt-1 text-2xl font-semibold text-[#20251f]">
                    Verified &amp; open now
                  </h2>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {filtered.verifiedOpen.map((shop) => (
                    <ShopCard key={shop.id} shop={shop} rating={shopRatings[shop.id]} />
                  ))}
                </div>
              </section>
            )}

            {(directory || filtered.otherShops.length > 0) && (
              <section className="mt-9">
                <div className="mb-4">
                  <h2 className="text-2xl font-semibold text-[#20251f]">
                    {directory ? "All storefronts" : "More Kamukunji stalls"}
                  </h2>
                  {directory && (
                    <p className="mt-1 text-sm text-[#68716a]">
                      Visit each trader’s customizable mini-website.
                    </p>
                  )}
                </div>
                {filtered.otherShops.length > 0 ? (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {filtered.otherShops.map((shop) => (
                      <ShopCard key={shop.id} shop={shop} rating={shopRatings[shop.id]} />
                    ))}
                  </div>
                ) : !directory ? (
                  <p className="rounded-lg border border-dashed border-[#d6d3c9] p-5 text-sm text-[#68716a]">
                    No other stalls match these filters.
                  </p>
                ) : null}
              </section>
            )}

            {!directory && (
              <section className="mt-10">
                <div className="mb-4 flex items-end justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#c36c37]">
                      Approved products from every stall
                    </p>
                    <h2 className="mt-1 text-2xl font-semibold text-[#20251f]">Shop the market</h2>
                  </div>
                  <Link href="/shops" className="text-sm font-semibold text-[#176b45] hover:underline">
                    Browse all shops
                  </Link>
                </div>
                {filtered.visibleProducts.length > 0 ? (
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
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

            {!directory && filtered.visibleProducts.some(
              (product) => product.is_fyp_post && product.verification_video_url,
            ) && (
              <section className="mt-10">
                <div className="mb-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-amber-700">
                    From the stalls right now
                  </p>
                  <h2 className="mt-1 text-2xl font-semibold text-[#20251f]">FYP Live Videos</h2>
                </div>
                <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-4">
                  {filtered.visibleProducts
                    .filter((product) => product.is_fyp_post && product.verification_video_url)
                    .map((product) => {
                      const shop = filtered.shopById.get(product.shop_id);
                      return shop ? (
                        <Link
                          key={product.id}
                          href={`/fyp?videoId=${encodeURIComponent(product.id)}`}
                          className="group relative aspect-[9/16] w-40 shrink-0 snap-start overflow-hidden rounded-lg bg-[#0B192C] shadow-md sm:w-48"
                        >
                          <video
                            src={product.verification_video_url ?? undefined}
                            poster={product.images?.[0]}
                            muted
                            loop
                            playsInline
                            preload="metadata"
                            aria-label={`${product.title} video`}
                            className="absolute inset-0 h-full w-full object-cover transition group-hover:scale-105"
                          />
                          <span className="absolute right-3 top-3 rounded-md bg-white/90 p-2 text-[#0B192C] shadow">
                            <Play aria-hidden="true" className="h-4 w-4 fill-current" />
                          </span>
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent p-3 pt-12 text-white">
                            <p className="line-clamp-2 text-sm font-bold">{product.title}</p>
                            <p className="mt-1 truncate text-xs text-white/75">{shop.name}</p>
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

            {!directory && filtered.visibleProducts.length > 6 && (
              <section className="mt-10">
                <h2 className="mb-4 text-2xl font-semibold text-[#20251f]">More products</h2>
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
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
