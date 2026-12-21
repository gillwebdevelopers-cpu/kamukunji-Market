"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ShoppingCart } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { addCartLine } from "@/lib/cart";

export default function AddToCartButton({
  productId,
  compact = false,
}: {
  productId: string;
  compact?: boolean;
}) {
  const router = useRouter();
  const [notice, setNotice] = useState("");

  async function addToCart() {
    const { data, error } = await supabase.auth.getSession();
    if (error) {
      setNotice(error.message);
      return;
    }
    if (!data.session?.user) {
      router.push(`/login?next=${encodeURIComponent(window.location.pathname)}`);
      return;
    }
    addCartLine(productId);
    setNotice("Added to your cart.");
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => void addToCart()}
        className={`inline-flex w-full items-center justify-center gap-2 bg-[#0B192C] font-semibold text-white transition hover:bg-slate-800 ${
          compact ? "px-3 py-2 text-xs" : "px-4 py-3 text-sm"
        }`}
      >
        <ShoppingCart aria-hidden="true" className="h-4 w-4" />
        Add to Cart
      </button>
      {notice && <p role="status" className="mt-2 text-xs text-slate-600">{notice}</p>}
    </div>
  );
}
