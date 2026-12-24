"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { readCart, writeCart } from "@/lib/cart";

export default function BuyNowButton({
  productId,
  compact = false,
  disabled = false,
}: {
  productId: string;
  compact?: boolean;
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();

  async function beginCheckout() {
    setBusy(true);
    setError("");
    try {
      const { data: authData, error: authError } = await supabase.auth.getSession();
      if (authError) throw authError;
      if (!authData.session?.user) {
        router.push(`/login?next=${encodeURIComponent(window.location.pathname)}`);
        return;
      }
      const { data: profile, error: profileError } = await supabase.from("profiles")
        .select("delivery_county,delivery_sub_county,delivery_town,privacy_consent_at")
        .eq("id", authData.session.user.id)
        .maybeSingle();
      if (profileError) throw profileError;
      if (
        !profile?.delivery_county?.trim()
        || !profile.delivery_town?.trim()
        || !profile.privacy_consent_at
      ) {
        const cart = readCart();
        if (!cart.some((line) => line.productId === productId)) {
          writeCart([...cart, { productId, quantity: 1, transportPriceKes: 0 }]);
        }
        setBusy(false);
        router.push("/cart");
        return;
      }
      const response = await fetch("/api/paystack/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: [{ productId, quantity: 1, transportPriceKes: 0 }],
          deliveryCounty: profile.delivery_county.trim(),
          deliverySubCounty: profile.delivery_sub_county?.trim() ?? "",
          deliveryTown: profile.delivery_town.trim(),
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Could not start checkout.");
      }
      if (typeof result.authorization_url !== "string") {
        throw new Error("Paystack did not return a checkout link.");
      }
      window.location.href = result.authorization_url;
    } catch (checkoutError) {
      setError(
        checkoutError instanceof Error ? checkoutError.message : "Could not start checkout.",
      );
      setBusy(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        disabled={busy || disabled}
        onClick={() => void beginCheckout()}
        className={`w-full ${
          compact ? "min-h-12 rounded-md px-2 py-2 text-xs" : "rounded-lg px-4 py-3"
        } bg-[#f1b287] font-bold text-[#253128] transition hover:bg-[#ffc69e] disabled:cursor-not-allowed disabled:opacity-60`}
      >
        {busy ? "Connecting to Paystack M-Pesa..." : compact ? "Buy Now" : "Buy Now (M-Pesa)"}
      </button>
      {error && <p role="alert" className="mt-2 text-sm text-red-200">{error}</p>}
    </div>
  );
}
