"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import ReviewSection from "@/components/ReviewSection";

type Order = {
  id: string;
  order_group_id: string;
  delivery_county: string;
  delivery_town: string;
  combined_seller_notice: string;
  status: string;
  created_at: string;
  delivery_confirmed_at: string | null;
};
type Item = {
  id: string;
  order_id: string;
  product_id: string;
  shop_id: string;
  quantity: number;
  unit_price_kes: number;
  transport_price_kes: number;
};
type Shipment = {
  id: string;
  order_id: string;
  shop_id: string;
  carrier: string;
  stage: string;
  transit_towns: string[];
  reached_towns: string[];
  updated_at: string;
};
type Shop = { id: string; name: string; slug: string; building_name: string; floor_number: string; stall_number: string };
type Product = { id: string; title: string };

export default function BuyerOrders({ embedded = false }: { embedded?: boolean }) {
  const router = useRouter();
  const [orders, setOrders] = useState<Order[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [shops, setShops] = useState<Shop[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [ratingOrderId, setRatingOrderId] = useState("");
  const [signedIn, setSignedIn] = useState(false);

  const loadOrders = useCallback(async (buyerId: string) => {
    const { data: orderData, error: orderError } = await supabase.from("marketplace_orders")
      .select("id,order_group_id,delivery_county,delivery_town,combined_seller_notice,status,created_at,delivery_confirmed_at")
      .eq("buyer_id", buyerId).neq("status", "pending").order("created_at", { ascending: false });
    if (orderError) throw orderError;
    const rows = (orderData ?? []) as Order[];
    setOrders(rows);
    const ids = rows.map((order) => order.id);
    if (!ids.length) {
      setItems([]);
      setShipments([]);
      setShops([]);
      setProducts([]);
      return;
    }
    const [{ data: itemData, error: itemError }, { data: shipmentData, error: shipmentError }] =
      await Promise.all([
        supabase.from("marketplace_order_items")
          .select("id,order_id,product_id,shop_id,quantity,unit_price_kes,transport_price_kes")
          .in("order_id", ids),
        supabase.from("order_shipments")
          .select("id,order_id,shop_id,carrier,stage,transit_towns,reached_towns,updated_at")
          .in("order_id", ids),
      ]);
    if (itemError) throw itemError;
    if (shipmentError) throw shipmentError;
    const orderItems = (itemData ?? []) as Item[];
    const shopIds = [...new Set(orderItems.map((item) => item.shop_id))];
    const productIds = [...new Set(orderItems.map((item) => item.product_id))];
    if (shopIds.length) {
      const { data, error: shopError } = await supabase.from("shops")
        .select("id,name,slug,building_name,floor_number,stall_number").in("id", shopIds);
      if (shopError) throw shopError;
      setShops((data ?? []) as Shop[]);
    }
    if (productIds.length) {
      const { data, error: productError } = await supabase.from("products")
        .select("id,title").in("id", productIds);
      if (productError) throw productError;
      setProducts((data ?? []) as Product[]);
    }
    setItems(orderItems);
    setShipments((shipmentData ?? []) as Shipment[]);
  }, []);

  useEffect(() => {
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    async function initialize() {
      const { data, error: authError } = await supabase.auth.getSession();
      if (authError) throw authError;
      const user = data.session?.user;
      if (!user) {
        if (embedded) {
          setLoading(false);
          return;
        }
        router.replace(`/login?next=${encodeURIComponent("/orders")}`);
        return;
      }
      setSignedIn(true);
      await loadOrders(user.id);
      channel = supabase.channel(`buyer-orders-${user.id}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "order_shipments" }, () => {
          void loadOrders(user.id).catch((loadError: unknown) =>
            setError(loadError instanceof Error ? loadError.message : "Could not refresh parcel tracking."),
          );
        })
        .subscribe();
    }
    void initialize().catch((loadError: unknown) => {
      if (active) setError(loadError instanceof Error ? loadError.message : "Could not load orders.");
    }).finally(() => { if (active) setLoading(false); });
    return () => {
      active = false;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [embedded, loadOrders, router]);

  const shopById = new Map(shops.map((shop) => [shop.id, shop]));
  const productById = new Map(products.map((product) => [product.id, product]));
  const shipmentsByOrder = new Map<string, Shipment[]>();
  for (const shipment of shipments) {
    const current = shipmentsByOrder.get(shipment.order_id) ?? [];
    current.push(shipment);
    shipmentsByOrder.set(shipment.order_id, current);
  }

  return (
    <section className={`min-w-0 bg-slate-50 px-4 py-8 sm:px-7 ${embedded ? "mt-8 border border-slate-200" : "min-h-screen pb-24"}`}>
      <div className="mx-auto max-w-5xl">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-700">Buyer account</p>
        <h1 className="mt-2 text-3xl font-bold text-[#0B192C]">{embedded ? "Purchased Products" : "Orders &amp; parcel tracking"}</h1>
        {error && <p role="alert" className="mt-5 border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {loading ? <p className="mt-6 text-sm text-slate-600">Loading orders…</p> : orders.length === 0 ? (
          <section className="mt-6 border border-slate-200 bg-white p-6">
            <p className="text-sm text-slate-600">{embedded && !signedIn ? "Sign in to see your past purchases and confirm deliveries." : "You haven’t placed a market order yet."}</p>
            {embedded && <Link href="/login?next=%2Fcart" className="mt-3 inline-block font-semibold text-amber-800 hover:underline">Sign in</Link>}
            <Link href="/" className="mt-3 inline-block font-semibold text-amber-800 hover:underline">Browse products</Link>
          </section>
        ) : (
          <div className="mt-6 space-y-5">
            {orders.map((order) => {
              const orderItems = items.filter((item) => item.order_id === order.id);
              const orderShipments = shipmentsByOrder.get(order.id) ?? [];
              const estimate = orderItems.reduce((sum, item) => sum + Number(item.unit_price_kes) * item.quantity + Number(item.transport_price_kes), 0);
              return (
                <article key={order.id} className="border border-slate-200 bg-white p-5 shadow-sm">
                  <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
                    <div>
                      <h2 className="font-bold text-[#0B192C]">Order group {order.order_group_id.slice(0, 8)}</h2>
                      <p className="mt-1 text-xs text-slate-500">{new Date(order.created_at).toLocaleString()} · To {order.delivery_town}, {order.delivery_county}</p>
                    </div>
                    <p className="font-bold text-[#0B192C]">KES {estimate.toLocaleString()}</p>
                  </header>
                  <div className="divide-y divide-slate-100">
                    {orderItems.map((item) => {
                      const shop = shopById.get(item.shop_id);
                      const product = productById.get(item.product_id);
                      return (
                        <div key={item.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                          <div>
                            <Link href={`/product/${item.product_id}`} className="font-semibold text-[#0B192C] hover:underline">{product?.title ?? "Product"}</Link>
                            <p className="mt-1 text-xs text-slate-600">{shop?.name ?? "Seller"} · {shop?.building_name}, Floor {shop?.floor_number}, Stall {shop?.stall_number}</p>
                          </div>
                          <p className="text-right text-xs text-slate-600">{item.quantity} × KES {Number(item.unit_price_kes).toLocaleString()}<br />Transport: KES {Number(item.transport_price_kes).toLocaleString()}</p>
                        </div>
                      );
                    })}
                  </div>
                  {order.combined_seller_notice && <details className="mt-3 border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600"><summary className="cursor-pointer font-semibold text-[#0B192C]">Combined seller dispatch notice</summary><pre className="mt-2 whitespace-pre-wrap font-sans">{order.combined_seller_notice}</pre></details>}
                  <section className="mt-4 border-t border-slate-200 pt-4">
                    <h3 className="font-semibold text-[#0B192C]">Parcel checkpoints</h3>
                    <div className="mt-3 space-y-3">
                      {orderShipments.map((shipment) => {
                        const shop = shopById.get(shipment.shop_id);
                        return (
                          <div key={shipment.id} className="border border-slate-200 p-3">
                            <p className="text-sm font-semibold text-[#0B192C]">{shop?.name ?? "Seller"} · {shipment.carrier || "Carrier not selected"}</p>
                            <p className="mt-1 text-xs capitalize text-slate-600">Stage: {shipment.stage.replaceAll("_", " ")}</p>
                            {shipment.transit_towns.length ? (
                              <ol className="mt-3 flex flex-wrap gap-2">
                                {shipment.transit_towns.map((town) => {
                                  const reached = shipment.reached_towns.includes(town);
                                  return <li key={town} className={`border px-2.5 py-1 text-xs font-semibold ${reached ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-slate-300 bg-slate-50 text-slate-600"}`}>{reached ? "✓ " : ""}{town}</li>;
                                })}
                              </ol>
                            ) : <p className="mt-2 text-xs text-slate-500">Seller is preparing the route.</p>}
                            <p className="mt-2 text-[10px] text-slate-400">Updated {new Date(shipment.updated_at).toLocaleString()}</p>
                          </div>
                        );
                      })}
                      {orderShipments.length === 0 && <p className="text-sm text-slate-500">Seller tracking is not available yet.</p>}
                    </div>
                  </section>
                  {order.status === "complete" && (
                    <p className="mt-4 rounded-lg bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
                      Delivery received{order.delivery_confirmed_at ? ` · ${new Date(order.delivery_confirmed_at).toLocaleDateString()}` : ""}
                    </p>
                  )}
                  {order.status === "cancelled" && (
                    <p className="mt-4 rounded-lg bg-slate-100 px-4 py-3 text-sm font-semibold text-slate-700">
                      This order was cancelled.
                    </p>
                  )}
                  {order.status !== "complete" && order.status !== "cancelled" && (
                    <button
                      type="button"
                      onClick={async () => {
                        const confirmedAt = new Date().toISOString();
                        const { error: confirmError } = await supabase.from("marketplace_orders")
                          .update({ status: "complete", delivery_confirmed_at: confirmedAt })
                          .eq("id", order.id);
                        if (confirmError) {
                          setError(confirmError.message);
                          return;
                        }
                        setOrders((current) => current.map((item) => item.id === order.id
                          ? { ...item, status: "complete", delivery_confirmed_at: confirmedAt }
                          : item));
                        setRatingOrderId(order.id);
                      }}
                      className="mt-4 rounded-lg bg-[#0B192C] px-4 py-3 text-sm font-bold text-white"
                    >
                      Confirm Delivery Received
                    </button>
                  )}
                  {ratingOrderId === order.id && (
                    <div className="mt-4 space-y-3">
                      <p className="font-bold text-[#0B192C]">Rate the stalls in this delivery</p>
                      {[...new Set(orderItems.map((item) => item.shop_id))].map((shopId) => (
                        <ReviewSection key={`${order.id}-${shopId}`} target="shop" targetId={shopId} />
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
