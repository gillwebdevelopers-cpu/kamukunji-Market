"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Minus, Plus, Trash2 } from "lucide-react";
import { readCart, writeCart, type CartLine } from "@/lib/cart";
import { supabase } from "@/lib/supabase";
import BuyerOrders from "@/components/BuyerOrders";

type CartProduct = {
  id: string;
  shop_id: string;
  title: string;
  retail_price: number;
  images: string[];
  in_stock: boolean;
};

type CartShop = {
  id: string;
  name: string;
  slug: string;
  building_name: string;
  floor_number: string;
  stall_number: string;
  whatsapp_number: string;
};
type TransportRate = {
  id: string;
  product_id: string;
  county: string;
  sub_county: string;
  town: string;
  price_kes: number;
};

export default function CartPage() {
  const router = useRouter();
  const [lines, setLines] = useState<CartLine[]>([]);
  const [products, setProducts] = useState<CartProduct[]>([]);
  const [shops, setShops] = useState<CartShop[]>([]);
  const [county, setCounty] = useState("");
  const [subCounty, setSubCounty] = useState("");
  const [town, setTown] = useState("");
  const [transportRates, setTransportRates] = useState<TransportRate[]>([]);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const loadCart = useCallback(async () => {
    const cart = readCart();
    setLines(cart);
    if (!cart.length) {
      setProducts([]);
      setShops([]);
      setLoading(false);
      return;
    }
    const [{ data: productData, error: productError }, { data: userData, error: userError }] =
      await Promise.all([
        supabase.from("products")
          .select("id,shop_id,title,retail_price,images,in_stock")
          .in("id", cart.map((line) => line.productId))
          .eq("verification_status", "approved"),
        supabase.auth.getSession(),
      ]);
    if (productError) throw productError;
    if (userError) throw userError;
    const productRows = (productData ?? []) as CartProduct[];
    setProducts(productRows);
    if (productRows.length) {
      const { data: rateData, error: rateError } = await supabase.from("product_transport_rates")
        .select("id,product_id,county,sub_county,town,price_kes")
        .in("product_id", productRows.map((product) => product.id));
      if (rateError) throw rateError;
      setTransportRates((rateData ?? []) as TransportRate[]);
    } else {
      setTransportRates([]);
    }
    if (productRows.length) {
      const { data: shopData, error: shopError } = await supabase.from("shops")
        .select("id,name,slug,building_name,floor_number,stall_number,whatsapp_number")
        .in("id", [...new Set(productRows.map((product) => product.shop_id))]);
      if (shopError) throw shopError;
      setShops((shopData ?? []) as CartShop[]);
    }
    if (userData.session?.user) {
      const { data: profile, error: profileError } = await supabase.from("profiles")
        .select("delivery_county,delivery_sub_county,delivery_town,privacy_consent_at")
        .eq("id", userData.session.user.id)
        .maybeSingle();
      if (profileError) throw profileError;
      setCounty(profile?.delivery_county ?? "");
      setSubCounty(profile?.delivery_sub_county ?? "");
      setTown(profile?.delivery_town ?? "");
      setPrivacyAccepted(Boolean(profile?.privacy_consent_at));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    async function initialLoad() {
      try {
        await loadCart();
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Could not load cart.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void initialLoad();
    const onCartUpdate = () => void loadCart().catch((loadError: unknown) => {
      if (active) setError(loadError instanceof Error ? loadError.message : "Could not update cart.");
    });
    window.addEventListener("kamukunji-cart-updated", onCartUpdate);
    return () => {
      active = false;
      window.removeEventListener("kamukunji-cart-updated", onCartUpdate);
    };
  }, [loadCart]);

  function updateLine(productId: string, patch: Partial<CartLine>) {
    const updated = lines.map((line) => line.productId === productId ? { ...line, ...patch } : line);
    setLines(updated);
    writeCart(updated);
  }

  function removeLine(productId: string) {
    const updated = lines.filter((line) => line.productId !== productId);
    setLines(updated);
    writeCart(updated);
  }

  const shopById = new Map(shops.map((shop) => [shop.id, shop]));
  const productById = new Map(products.map((product) => [product.id, product]));
  const total = lines.reduce((sum, line) => {
    const product = productById.get(line.productId);
    return sum + (product ? Number(product.retail_price) * line.quantity + line.transportPriceKes : 0);
  }, 0);

  async function placeOrder() {
    setBusy(true);
    setError("");
    try {
      const { data: authData, error: authError } = await supabase.auth.getSession();
      if (authError) throw authError;
      if (!authData.session?.user) {
        router.push(`/login?next=${encodeURIComponent("/cart")}`);
        return;
      }
      if (!county.trim() || !subCounty.trim() || !town.trim()) throw new Error("Enter your delivery county, sub-county, and town.");
      if (!privacyAccepted) throw new Error("Accept the privacy and data handling notice before ordering.");
      if (lines.length === 0 || lines.some((line) => !productById.has(line.productId))) {
        throw new Error("Remove unavailable products before placing your order.");
      }
      if (lines.some((line) => !productById.get(line.productId)?.in_stock)) {
        throw new Error("A product is out of stock. Remove it before placing your order.");
      }
      const { error: profileError } = await supabase.from("profiles").update({
        delivery_county: county.trim(),
        delivery_sub_county: subCounty.trim(),
        delivery_town: town.trim(),
        privacy_consent_at: new Date().toISOString(),
      }).eq("id", authData.session.user.id);
      if (profileError) throw profileError;
      const response = await fetch("/api/paystack/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: lines.map(({ productId, quantity, transportPriceKes }) => ({
            productId,
            quantity,
            transportPriceKes,
          })),
          deliveryCounty: county.trim(),
          deliverySubCounty: subCounty.trim(),
          deliveryTown: town.trim(),
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Could not start Paystack checkout.");
      }
      if (typeof result.authorization_url !== "string") {
        throw new Error("Paystack did not return a checkout link.");
      }
      window.location.href = result.authorization_url;
    } catch (orderError) {
      setError(orderError instanceof Error ? orderError.message : "Could not place your order.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 pb-24 sm:px-7">
      <div className="mx-auto max-w-4xl">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-700">Your order</p>
        <h1 className="mt-2 text-3xl font-bold text-[#0B192C]">Shopping cart</h1>
        {error && <p role="alert" className="mt-5 border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {loading ? <p className="mt-6 text-sm text-slate-600">Loading cart…</p> : lines.length === 0 ? (
          <section className="mt-6 border border-slate-200 bg-white p-7">
            <p className="text-slate-600">Your cart is empty.</p>
            <Link href="/" className="mt-4 inline-block font-semibold text-amber-800 hover:underline">Browse the market</Link>
          </section>
        ) : (
          <>
            <div className="mt-6 space-y-3">
              {lines.map((line) => {
                const product = productById.get(line.productId);
                const shop = product ? shopById.get(product.shop_id) : null;
                const ratesForProduct = transportRates.filter((rate) =>
                  rate.product_id === line.productId
                  && rate.county.toLocaleLowerCase() === county.trim().toLocaleLowerCase()
                  && rate.sub_county.toLocaleLowerCase() === subCounty.trim().toLocaleLowerCase()
                  && rate.town.toLocaleLowerCase() === town.trim().toLocaleLowerCase(),
                );
                if (!product || !shop) {
                  return (
                    <div key={line.productId} className="flex items-center justify-between border border-amber-200 bg-amber-50 p-4 text-sm">
                      <span>This product is no longer available.</span>
                      <button type="button" onClick={() => removeLine(line.productId)} className="font-semibold underline">Remove</button>
                    </div>
                  );
                }
                return (
                  <article key={line.productId} className="grid gap-4 border border-slate-200 bg-white p-4 sm:grid-cols-[6rem_1fr_auto]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={product.images?.[0] ?? "/demo-products/sufuria-set.svg"} alt="" className="h-24 w-full object-cover sm:w-24" />
                    <div className="min-w-0">
                      <Link href={`/product/${product.id}`} className="font-semibold text-[#0B192C] hover:underline">{product.title}</Link>
                              <p className="mt-1 text-sm text-slate-600">{shop.name} · {shop.building_name}, Floor {shop.floor_number}, Stall {shop.stall_number}</p>
                      <p className="mt-1 text-sm font-bold text-[#0B192C]">KES {Number(product.retail_price).toLocaleString()} each</p>
                      {!product.in_stock && <p className="mt-1 text-sm font-semibold text-red-700">Out of stock</p>}
                    </div>
                    <div className="flex flex-col items-start gap-2 sm:items-end">
                      <div className="flex items-center border border-slate-300">
                        <button aria-label="Decrease quantity" type="button" onClick={() => line.quantity > 1 ? updateLine(product.id, { quantity: line.quantity - 1 }) : removeLine(product.id)} className="p-2"><Minus className="h-4 w-4" /></button>
                        <span className="min-w-8 text-center text-sm">{line.quantity}</span>
                        <button aria-label="Increase quantity" type="button" onClick={() => updateLine(product.id, { quantity: line.quantity + 1 })} className="p-2"><Plus className="h-4 w-4" /></button>
                      </div>
                      {ratesForProduct.length > 0 ? (
                        <label className="text-xs text-slate-600">Transport route
                          <select value={ratesForProduct.some((rate) => Number(rate.price_kes) === line.transportPriceKes) ? line.transportPriceKes : ""}
                            onChange={(event) => updateLine(product.id, { transportPriceKes: Number(event.target.value) })}
                            className="mt-1 w-full border border-slate-300 bg-white px-2 py-1 text-right text-sm">
                            <option value="">Choose destination fee</option>
                            {ratesForProduct.map((rate) => (
                              <option key={rate.id} value={Number(rate.price_kes)}>
                                {rate.county} · {rate.sub_county} · {rate.town} — KES {Number(rate.price_kes).toLocaleString()}
                              </option>
                            ))}
                          </select>
                        </label>
                      ) : (
                        <label className="text-xs text-slate-600">
                          Transport (KES)
                          <input type="number" min="0" step="1" value={line.transportPriceKes} onChange={(event) => updateLine(product.id, { transportPriceKes: Math.max(0, Number(event.target.value)) })} className="mt-1 w-full border border-slate-300 px-2 py-1 text-right text-sm" />
                        </label>
                      )}
                      <button type="button" onClick={() => removeLine(product.id)} className="inline-flex items-center gap-1 text-xs font-semibold text-red-700"><Trash2 className="h-3.5 w-3.5" /> Remove</button>
                    </div>
                  </article>
                );
              })}
            </div>
            <section className="mt-6 border border-slate-200 bg-white p-5">
              <h2 className="font-bold text-[#0B192C]">Delivery details</h2>
              <p className="mt-1 text-sm text-slate-600">Your county and town help sellers coordinate parcel dispatch.</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <label className="text-sm font-medium">County<input required value={county} onChange={(event) => setCounty(event.target.value)} className="mt-1 w-full border border-slate-300 px-3 py-2" /></label>
                <label className="text-sm font-medium">Sub-county<input required value={subCounty} onChange={(event) => setSubCounty(event.target.value)} className="mt-1 w-full border border-slate-300 px-3 py-2" /></label>
                <label className="text-sm font-medium">Town<input required value={town} onChange={(event) => setTown(event.target.value)} className="mt-1 w-full border border-slate-300 px-3 py-2" /></label>
              </div>
              <label className="mt-4 flex items-start gap-3 text-xs leading-5 text-slate-600">
                <input type="checkbox" checked={privacyAccepted} onChange={(event) => setPrivacyAccepted(event.target.checked)} className="mt-1 h-4 w-4 accent-amber-500" />
                <span>I agree to the handling of my delivery and order details to coordinate fulfilment with the participating sellers.</span>
              </label>
              <p className="mt-5 flex justify-between border-t border-slate-200 pt-4 font-bold text-[#0B192C]">
                <span>Order estimate</span><span>KES {total.toLocaleString()}</span>
              </p>
              <p className="mt-2 text-xs leading-5 text-slate-500">A single order group will notify every participating stall. Product prices and transport costs remain itemized for sellers.</p>
              <button type="button" disabled={busy || lines.length === 0} onClick={() => void placeOrder()} className="mt-4 w-full bg-[#F59E0B] px-5 py-3 font-bold text-[#0B192C] disabled:opacity-60">
                {busy ? "Connecting to Paystack M-Pesa..." : "Pay with M-Pesa or Card"}
              </button>
            </section>
          </>
        )}
        <BuyerOrders embedded />
      </div>
    </main>
  );
}
