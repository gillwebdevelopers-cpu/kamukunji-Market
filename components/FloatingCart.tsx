"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { ShoppingCart } from "lucide-react";
import { readCart } from "@/lib/cart";
import { supabase } from "@/lib/supabase";

export default function FloatingCart() {
  return (
    <Suspense fallback={null}>
      <FloatingCartContent />
    </Suspense>
  );
}

function FloatingCartContent() {
  const pathname = usePathname();
  const [visible, setVisible] = useState(false);
  const [itemCount, setItemCount] = useState(0);

  useEffect(() => {
    let active = true;
    async function checkSeller() {
      const { data: authData, error: authError } = await supabase.auth.getSession();
      if (authError) throw authError;
      const user = authData.session?.user;
      if (!user) return;
      const { data: profile, error: profileError } = await supabase.from("profiles")
        .select("role").eq("id", user.id).maybeSingle();
      if (profileError) throw profileError;
      if (active) setVisible(profile?.role === "buyer_seller" || profile?.role === "super_admin");
    }

    void checkSeller().catch((loadError: unknown) => {
      console.error("Could not check the seller cart shortcut:", loadError);
    });
    const updateCount = () => setItemCount(readCart().reduce((sum, line) => sum + line.quantity, 0));
    updateCount();
    window.addEventListener("kamukunji-cart-updated", updateCount);
    return () => {
      active = false;
      window.removeEventListener("kamukunji-cart-updated", updateCount);
    };
  }, []);

  if (!visible || pathname === "/fyp") return null;

  return (
    <Link
      href="/cart"
      aria-label={`Open cart${itemCount ? `, ${itemCount} items` : ""}`}
      className="fixed bottom-20 left-4 z-40 flex h-12 items-center gap-2 rounded-full bg-[#F59E0B] px-4 font-bold text-[#0B192C] shadow-lg ring-2 ring-white transition hover:bg-amber-300"
    >
      <ShoppingCart aria-hidden="true" className="h-5 w-5" />
      <span>Cart</span>
      {itemCount > 0 && <span className="rounded-full bg-[#0B192C] px-2 py-0.5 text-xs text-white">{itemCount}</span>}
    </Link>
  );
}
