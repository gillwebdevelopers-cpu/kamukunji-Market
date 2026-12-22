"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Product = {
  id: string;
  title: string;
  category: string;
  retail_price: number;
  wholesale_price: number;
  minimum_order_quantity: number;
  images: string[];
  verification_status: string;
  in_stock: boolean;
};

export default function ProductManager({ shopId }: { shopId: string }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | undefined;

    async function loadProducts() {
      const { data, error: queryError } = await supabase
        .from("products")
        .select(
          "id,title,category,retail_price,wholesale_price,minimum_order_quantity,images,verification_status,in_stock",
        )
        .eq("shop_id", shopId)
        .order("created_at", { ascending: false });
      if (queryError) throw queryError;
      if (!active) return;
      setProducts((data ?? []) as Product[]);
      setLoading(false);

      channel = supabase
        .channel(`seller-products-${shopId}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "products",
            filter: `shop_id=eq.${shopId}`,
          },
          (payload) => {
            if (!active) return;
            if (payload.eventType === "DELETE") {
              setProducts((current) => current.filter((product) => product.id !== payload.old.id));
            } else {
              setProducts((current) => {
                const nextProduct = payload.new as Product;
                const exists = current.some((product) => product.id === nextProduct.id);
                return exists
                  ? current.map((product) => product.id === nextProduct.id ? nextProduct : product)
                  : [nextProduct, ...current];
              });
            }
          },
        )
        .subscribe();
    }

    loadProducts().catch((queryError: unknown) => {
      if (active) {
        setError(
          queryError instanceof Error ? queryError.message : "Could not load products.",
        );
        setLoading(false);
      }
    });

    return () => {
      active = false;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [shopId]);

  async function toggleStock(product: Product) {
    setUpdating(product.id);
    setError("");
    const { data, error: updateError } = await supabase
      .from("products")
      .update({ in_stock: !product.in_stock })
      .eq("id", product.id)
      .select(
        "id,title,category,retail_price,wholesale_price,minimum_order_quantity,images,verification_status,in_stock",
      )
      .single();

    if (updateError) {
      setError(updateError.message);
    } else {
      setProducts((current) =>
        current.map((item) => item.id === product.id ? data as Product : item),
      );
    }
    setUpdating(null);
  }

  return (
    <section className="mt-8 rounded-lg border border-[#e9e4d8] bg-white p-6 shadow-sm sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#20251f]">Your products</h2>
          <p className="mt-1 text-sm text-[#68716a]">
            Stock availability is reflected on your public storefront.
          </p>
        </div>
        <Link
          href="/dashboard/products/new"
          className="rounded-lg bg-amber-500 px-5 py-3 text-sm font-bold text-[#0B192C] shadow-sm hover:bg-amber-400"
        >
          + Add New Product
        </Link>
      </div>

      {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
      {loading ? (
        <p className="mt-6 text-sm text-[#68716a]">Loading products…</p>
      ) : products.length === 0 ? (
        <p className="mt-6 rounded-lg bg-[#f7f5ef] p-5 text-sm text-[#68716a]">
          Your product list is empty. Add your first product to start selling online.
        </p>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((product) => (
            <article key={product.id} className="overflow-hidden rounded-lg border border-[#ece9e1]">
              {product.images?.[0] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={product.images[0]}
                  alt={product.title}
                  className="aspect-[4/3] w-full object-cover"
                />
              ) : (
                <div className="flex aspect-[4/3] items-center justify-center bg-[#f7f5ef] text-sm text-[#68716a]">
                  No product photo
                </div>
              )}
              <div className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-[#20251f]">{product.title}</h3>
                    <p className="mt-1 text-xs text-[#68716a]">{product.category}</p>
                  </div>
                  <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">
                    {product.verification_status}
                  </span>
                </div>
                <p className="mt-3 text-sm font-medium text-[#343c36]">
                  Retail KES {Number(product.retail_price).toLocaleString()}
                </p>
                <button
                  type="button"
                  disabled={updating === product.id}
                  onClick={() => void toggleStock(product)}
                  className={`mt-4 w-full rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-60 ${
                    product.in_stock
                      ? "bg-red-50 text-red-700 hover:bg-red-100"
                      : "bg-green-50 text-green-800 hover:bg-green-100"
                  }`}
                >
                  {updating === product.id
                    ? "Updating…"
                    : product.in_stock ? "Mark Out of Stock" : "Mark In Stock"}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
