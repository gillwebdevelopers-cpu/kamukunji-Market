"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import StorefrontAdSnapshot from "@/components/StorefrontAdSnapshot";

const adCategories = [
  "Utensils & Kitchenware",
  "Household Plastics",
  "Carpets & Beddings",
  "Footwear & Bags",
  "Electronics",
  "Hardware & Jua Kali",
  "Cosmetics & Hair",
  "Baby Items & Toys",
];
const carriers = [
  "Easy Coach", "Guardian Angel", "North Rift Shuttle", "Modern Coast", "Mash Poa",
  "Ena Coach", "Greenline Royal", "Latema Travellers", "2NK Sacco", "Neno Sacco",
  "G4S", "Wells Fargo", "Pick-Up Mtaani", "EMS Kenya",
];

type StoreAd = {
  id: string;
  headline: string;
  category: string;
  max_cpc_kes: number;
  daily_budget_kes: number;
  search_keywords: string[];
  featured_product_ids: string[];
  is_active: boolean;
  daily_spend_kes: number;
  spend_day: string;
  click_count: number;
};
type FeaturedProduct = {
  id: string;
  title: string;
  retail_price: number;
  images: string[] | null;
};

type Shipment = {
  id: string;
  order_id: string;
  carrier: string;
  stage: "packing" | "ready_for_dispatch" | "loaded";
  transit_towns: string[];
  reached_towns: string[];
  delivery_county: string;
  delivery_town: string;
  combined_seller_notice: string;
  created_at: string;
  items: Array<{
    title: string;
    quantity: number;
    unit_price_kes: number;
    transport_price_kes: number;
  }>;
};

type ShipmentRow = {
  id: string;
  order_id: string;
  carrier: string;
  stage: Shipment["stage"];
  transit_towns: string[];
  reached_towns: string[];
  updated_at: string;
};

type OrderRow = {
  id: string;
  delivery_county: string;
  delivery_town: string;
  combined_seller_notice: string;
  status: string;
  created_at: string;
};

export default function SellerAdminPanel({
  shop,
  storefront,
}: {
  shop: {
    id: string;
    name: string;
    slug: string;
    street: string;
    building_name: string;
    floor_number: string;
    stall_number: string;
    is_physically_open: boolean;
    is_verified: boolean;
  };
  storefront: {
    backgroundColor: string;
    textColor: string;
    heroBannerUrl: string;
    storefrontImageUrl: string;
    logoUrl: string;
  };
}) {
  const [ads, setAds] = useState<StoreAd[]>([]);
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [selectedAd, setSelectedAd] = useState("");
  const [headline, setHeadline] = useState("");
  const [category, setCategory] = useState(adCategories[0]);
  const [maxCpc, setMaxCpc] = useState("10");
  const [dailyBudget, setDailyBudget] = useState("500");
  const [keywords, setKeywords] = useState("");
  const [featuredProductIds, setFeaturedProductIds] = useState<string[]>([]);
  const [products, setProducts] = useState<FeaturedProduct[]>([]);
  const [featureVideoUrl, setFeatureVideoUrl] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadPanel() {
      const [
        { data: adData, error: adError },
        { data: productData, error: productError },
        { data: videoData, error: videoError },
      ] = await Promise.all([
        supabase.from("store_ads")
          .select("id,headline,category,max_cpc_kes,daily_budget_kes,search_keywords,featured_product_ids,is_active,daily_spend_kes,spend_day,click_count")
          .eq("shop_id", shop.id).order("created_at", { ascending: false }),
        supabase.from("products").select("id,title,retail_price,images")
          .eq("shop_id", shop.id).eq("verification_status", "approved")
          .order("created_at", { ascending: false }),
        supabase.from("video_posts").select("video_url").eq("shop_id", shop.id)
          .eq("status", "published").order("created_at", { ascending: false }).limit(1).maybeSingle(),
      ]);
      if (adError) throw adError;
      if (productError) throw productError;
      if (videoError) throw videoError;
      setProducts((productData ?? []) as FeaturedProduct[]);
      setFeatureVideoUrl(videoData?.video_url ?? "");
      const { data: itemData, error: itemError } = await supabase.from("marketplace_order_items")
        .select("order_id,product_id,quantity,unit_price_kes,transport_price_kes").eq("shop_id", shop.id);
      if (itemError) throw itemError;
      const orderIds = [...new Set((itemData ?? []).map((item) => item.order_id))];
      let orderData: OrderRow[] = [];
      let shipmentData: ShipmentRow[] = [];
      if (orderIds.length) {
        const [{ data: orders, error: ordersError }, { data: shipmentsResult, error: shipmentsError }] =
          await Promise.all([
            supabase.from("marketplace_orders")
              .select("id,delivery_county,delivery_town,combined_seller_notice,status,created_at")
              .in("id", orderIds).order("created_at", { ascending: false }),
            supabase.from("order_shipments")
              .select("id,order_id,carrier,stage,transit_towns,reached_towns,updated_at")
              .eq("shop_id", shop.id).in("order_id", orderIds),
          ]);
        if (ordersError) throw ordersError;
        if (shipmentsError) throw shipmentsError;
        orderData = (orders ?? []) as OrderRow[];
        shipmentData = (shipmentsResult ?? []) as ShipmentRow[];
      }
      const paidOrderIds = new Set(orderData
        .filter((order) => order.status !== "pending" && order.status !== "cancelled")
        .map((order) => order.id));
      const paidItems = (itemData ?? []).filter((item) => paidOrderIds.has(item.order_id));
      const productIds = [...new Set(paidItems.map((item) => item.product_id))];
      let productTitles = new Map<string, string>();
      if (productIds.length) {
        const { data: productData, error: productError } = await supabase.from("products")
          .select("id,title").in("id", productIds);
        if (productError) throw productError;
        productTitles = new Map((productData ?? []).map((product) => [product.id, product.title]));
      }
      if (!active) return;
      const adRows = (adData ?? []) as StoreAd[];
      setAds(adRows);
      const shipmentByOrder = new Map(shipmentData.map((shipment) => [shipment.order_id, shipment]));
      setShipments(orderData.filter((order) => paidOrderIds.has(order.id)).flatMap((order) => {
        const shipment = shipmentByOrder.get(order.id);
        return shipment ? [{
          ...shipment,
          delivery_county: order.delivery_county,
          delivery_town: order.delivery_town,
          combined_seller_notice: order.combined_seller_notice,
          created_at: order.created_at,
          items: paidItems
            .filter((item) => item.order_id === order.id)
            .map((item) => ({
              title: productTitles.get(item.product_id) ?? "Product",
              quantity: item.quantity,
              unit_price_kes: Number(item.unit_price_kes),
              transport_price_kes: Number(item.transport_price_kes),
            })),
        }] : [];
      }));
      if (adRows[0]) selectAd(adRows[0]);
    }
    void loadPanel().catch((loadError: unknown) => {
      if (active) setError(loadError instanceof Error ? loadError.message : "Could not load ads and delivery tasks.");
    });
    return () => { active = false; };
  }, [shop.id]);

  function selectAd(ad: StoreAd) {
    setSelectedAd(ad.id);
    setHeadline(ad.headline);
    setCategory(ad.category);
    setMaxCpc(String(ad.max_cpc_kes));
    setDailyBudget(String(ad.daily_budget_kes));
    setKeywords(ad.search_keywords.join(", "));
    setFeaturedProductIds(ad.featured_product_ids ?? []);
  }

  function newAd() {
    setSelectedAd("");
    setHeadline("");
    setCategory(adCategories[0]);
    setMaxCpc("10");
    setDailyBudget("500");
    setKeywords("");
    setFeaturedProductIds([]);
  }

  async function saveAd() {
    const cpc = Number(maxCpc);
    const budget = Number(dailyBudget);
    if (!headline.trim() || !Number.isFinite(cpc) || cpc <= 0 || !Number.isFinite(budget) || budget <= 0 || cpc > budget) {
      setError("Enter a headline and valid positive budgets; max CPC cannot exceed the daily budget.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    const values = {
      shop_id: shop.id,
      headline: headline.trim(),
      category,
      max_cpc_kes: cpc,
      daily_budget_kes: budget,
      search_keywords: keywords.split(",").map((keyword) => keyword.trim()).filter(Boolean).slice(0, 20),
      featured_product_ids: featuredProductIds.slice(0, 5),
    };
    const result = selectedAd
      ? await supabase.from("store_ads").update(values).eq("id", selectedAd)
        .select("id,headline,category,max_cpc_kes,daily_budget_kes,search_keywords,featured_product_ids,is_active,daily_spend_kes,spend_day,click_count").single()
      : await supabase.from("store_ads").insert(values)
        .select("id,headline,category,max_cpc_kes,daily_budget_kes,search_keywords,featured_product_ids,is_active,daily_spend_kes,spend_day,click_count").single();
    if (result.error) {
      setError(result.error.message);
    } else {
      const saved = result.data as StoreAd;
      setAds((current) => selectedAd
        ? current.map((ad) => ad.id === saved.id ? saved : ad)
        : [saved, ...current]);
      selectAd(saved);
      setNotice("Storefront ad saved. Activate it when you are ready to run it.");
    }
    setBusy(false);
  }

  async function toggleAd(ad: StoreAd) {
    setBusy(true);
    setError("");
    const { data, error: updateError } = await supabase.from("store_ads")
      .update({ is_active: !ad.is_active }).eq("id", ad.id)
      .select("id,headline,category,max_cpc_kes,daily_budget_kes,search_keywords,featured_product_ids,is_active,daily_spend_kes,spend_day,click_count").single();
    if (updateError) setError(updateError.message);
    else setAds((current) => current.map((item) => item.id === ad.id ? data as StoreAd : item));
    setBusy(false);
  }

  async function updateShipment(shipment: Shipment, patch: Partial<ShipmentRow>) {
    setBusy(true);
    setError("");
    const { data, error: updateError } = await supabase.from("order_shipments")
      .update(patch).eq("id", shipment.id)
      .select("id,order_id,carrier,stage,transit_towns,reached_towns,updated_at").single();
    if (updateError) {
      setError(updateError.message);
    } else {
      setShipments((current) => current.map((item) => item.id === shipment.id ? {
        ...item,
        ...(data as ShipmentRow),
      } : item));
      setNotice("Parcel tracking updated.");
    }
    setBusy(false);
  }

  return (
    <div id="advertise" className="mt-6 w-full min-w-0 max-w-full space-y-6 scroll-mt-24">
      <section className="w-full min-w-0 max-w-full border border-slate-200 bg-white p-4 shadow-sm sm:p-7">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-amber-700">CPC storefront ads</p>
          <h2 className="mt-1 text-xl font-bold text-[#0B192C]">Promote your stall</h2>
        </div>
        {(error || notice) && <p role={error ? "alert" : "status"} className={`mt-4 p-3 text-sm ${error ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-800"}`}>{error || notice}</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          {ads.map((ad) => <button key={ad.id} type="button" onClick={() => selectAd(ad)} className={`border px-3 py-2 text-sm ${selectedAd === ad.id ? "border-[#0B192C] bg-slate-100" : "border-slate-300"}`}>{ad.headline}</button>)}
          <button type="button" onClick={newAd} className="border border-amber-500 px-3 py-2 text-sm font-semibold text-amber-900">New ad</button>
        </div>
        {ads.filter((ad) => ad.id === selectedAd).map((ad) => (
          <p key={`metrics-${ad.id}`} className="mt-3 text-xs text-slate-600">
            {ad.click_count.toLocaleString()} clicks · KES {(
              ad.spend_day === new Date().toISOString().slice(0, 10) ? Number(ad.daily_spend_kes) : 0
            ).toLocaleString()} spend today of KES {Number(ad.daily_budget_kes).toLocaleString()}
          </p>
        ))}
        <div className="mt-5 grid w-full min-w-0 max-w-full gap-5 lg:grid-cols-[1fr_0.85fr]">
          <div className="w-full min-w-0 max-w-full space-y-3">
            <label className="block text-sm font-medium">Headline<input value={headline} maxLength={120} onChange={(event) => setHeadline(event.target.value)} className="mt-1 w-full border border-slate-300 px-3 py-2" /></label>
            <label className="block text-sm font-medium">Category<select value={category} onChange={(event) => setCategory(event.target.value)} className="mt-1 w-full border border-slate-300 bg-white px-3 py-2">{adCategories.map((item) => <option key={item}>{item}</option>)}</select></label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-medium">Max CPC (KES)<input type="number" min="1" step="1" value={maxCpc} onChange={(event) => setMaxCpc(event.target.value)} className="mt-1 w-full border border-slate-300 px-3 py-2" /></label>
              <label className="block text-sm font-medium">Daily budget (KES)<input type="number" min="1" step="1" value={dailyBudget} onChange={(event) => setDailyBudget(event.target.value)} className="mt-1 w-full border border-slate-300 px-3 py-2" /></label>
            </div>
            <label className="block text-sm font-medium">Search keywords (comma separated)<input value={keywords} onChange={(event) => setKeywords(event.target.value)} placeholder="pots, kitchen, wholesale" className="mt-1 w-full border border-slate-300 px-3 py-2" /></label>
            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold">Featured products · select up to 5</legend>
              {products.map((product) => (
                <label key={product.id} className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" checked={featuredProductIds.includes(product.id)}
                    disabled={!featuredProductIds.includes(product.id) && featuredProductIds.length >= 5}
                    onChange={(event) => setFeaturedProductIds((current) => event.target.checked
                      ? [...current, product.id].slice(0, 5)
                      : current.filter((id) => id !== product.id))}
                    className="h-4 w-4 accent-amber-500" />
                  <span className="truncate">{product.title}</span>
                </label>
              ))}
              {products.length === 0 && <p className="text-xs text-slate-500">Add approved products to feature them.</p>}
            </fieldset>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={() => void saveAd()} className="bg-[#0B192C] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{busy ? "Saving…" : "Save ad"}</button>
              {ads.filter((ad) => ad.id === selectedAd).map((ad) => <button key={ad.id} type="button" disabled={busy} onClick={() => void toggleAd(ad)} className="border border-amber-600 px-4 py-2.5 text-sm font-semibold text-amber-900">{ad.is_active ? "Pause ad" : "Activate ad"}</button>)}
            </div>
          </div>
          <aside className="w-full min-w-0 max-w-full border border-amber-200 bg-amber-50 p-3 sm:p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-amber-900">Live ad preview</p>
            <div className="mt-3 w-full min-w-0 max-w-full overflow-hidden rounded-lg border border-amber-200">
              <StorefrontAdSnapshot
                name={shop.name}
                slug={shop.slug}
                heroBannerUrl={storefront.heroBannerUrl || null}
                storefrontImageUrl={storefront.storefrontImageUrl || null}
                logoUrl={storefront.logoUrl || null}
                headline={headline}
                categories={[category, ...keywords.split(",").map((keyword) => keyword.trim()).filter(Boolean).slice(0, 3)]}
                backgroundColor={storefront.backgroundColor}
                textColor={storefront.textColor}
                verified={shop.is_verified}
                open={shop.is_physically_open}
                building={shop.building_name}
                street={shop.street}
                floor={shop.floor_number}
                stall={shop.stall_number}
                featureVideoUrl={featureVideoUrl || null}
                featuredProducts={products
                  .filter((product) => featuredProductIds.includes(product.id))
                  .map((product) => ({
                    id: product.id,
                    title: product.title,
                    retail_price: product.retail_price,
                    image: product.images?.[0] ?? null,
                  }))}
              />
            </div>
            <p className="mt-3 text-xs text-slate-600">Up to KES {maxCpc || "0"} per click · KES {dailyBudget || "0"} daily limit</p>
          </aside>
        </div>
      </section>

      <section className="w-full min-w-0 max-w-full border border-slate-200 bg-white p-4 shadow-sm sm:p-7">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-amber-700">Parcel delivery &amp; order tracking</p>
          <h2 className="mt-1 text-xl font-bold text-[#0B192C]">Seller dispatch desk</h2>
        </div>
        <p className="mt-2 text-sm text-slate-600">Update the carrier, loading stage, and each town checkpoint for your orders.</p>
        <div className="mt-5 space-y-4">
          {shipments.map((shipment) => {
            const nextTown = shipment.transit_towns.find((town) => !shipment.reached_towns.includes(town));
            return (
              <article key={shipment.id} className="w-full min-w-0 max-w-full overflow-hidden border border-slate-200 p-3 sm:p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-[#0B192C]">Order {shipment.order_id.slice(0, 8)}</p>
                    <p className="mt-1 text-sm text-slate-600">Deliver to {shipment.delivery_town}, {shipment.delivery_county}</p>
                    <p className="mt-1 text-xs text-slate-500">{new Date(shipment.created_at).toLocaleDateString()}</p>
                  </div>
                  <span className="bg-amber-100 px-2.5 py-1 text-xs font-bold capitalize text-amber-900">{shipment.stage.replaceAll("_", " ")}</span>
                </div>
                <ul className="mt-3 space-y-1 border-t border-slate-100 pt-3">
                  {shipment.items.map((item, index) => (
                    <li key={`${shipment.id}-${index}`} className="flex justify-between gap-3 text-xs text-slate-600">
                      <span>{item.quantity} × {item.title}</span>
                      <span>KES {(item.unit_price_kes * item.quantity + item.transport_price_kes).toLocaleString()}</span>
                    </li>
                  ))}
                </ul>
                {shipment.combined_seller_notice && <details className="mt-3 text-xs text-slate-600"><summary className="cursor-pointer font-semibold">Combined seller dispatch notice</summary><pre className="mt-2 whitespace-pre-wrap font-sans">{shipment.combined_seller_notice}</pre></details>}
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-semibold text-slate-600">Parcel carrier
                    <select value={shipment.carrier} onChange={(event) => void updateShipment(shipment, { carrier: event.target.value })} className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm">
                      <option value="">Select carrier</option>{carriers.map((carrier) => <option key={carrier}>{carrier}</option>)}
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-slate-600">Loading stage
                    <select value={shipment.stage} onChange={(event) => void updateShipment(shipment, { stage: event.target.value as Shipment["stage"] })} className="mt-1 w-full border border-slate-300 bg-white px-3 py-2 text-sm">
                      <option value="packing">Packing</option><option value="ready_for_dispatch">Ready for Dispatch</option><option value="loaded">Loaded on Vehicle</option>
                    </select>
                  </label>
                </div>
                <label className="mt-3 block text-xs font-semibold text-slate-600">Transit towns (comma separated)
                  <input defaultValue={shipment.transit_towns.join(" → ")} key={`${shipment.id}-${shipment.transit_towns.join("|")}`} onBlur={(event) => {
                    const towns = event.currentTarget.value.split(/[→,]/).map((town) => town.trim()).filter(Boolean);
                    void updateShipment(shipment, { transit_towns: towns, reached_towns: shipment.reached_towns.filter((town) => towns.includes(town)) });
                  }} placeholder="Nairobi → Nakuru → Eldoret" className="mt-1 w-full border border-slate-300 px-3 py-2 text-sm" />
                </label>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-slate-600">Reached: {shipment.reached_towns.join(" → ") || "No checkpoint marked"}</p>
                  <button type="button" disabled={!nextTown || busy} onClick={() => void updateShipment(shipment, { reached_towns: [...shipment.reached_towns, nextTown!] })} className="bg-[#0B192C] px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{nextTown ? `Mark ${nextTown} Reached` : "All towns reached"}</button>
                </div>
              </article>
            );
          })}
          {shipments.length === 0 && <p className="w-full min-w-0 max-w-full border border-dashed border-slate-300 p-4 text-sm text-slate-500">No marketplace orders require dispatch yet.</p>}
        </div>
      </section>
    </div>
  );
}
