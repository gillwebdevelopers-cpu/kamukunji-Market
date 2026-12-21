"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function BuyNowButton({
  productId,
  compact = false,
}: {
  productId: string;
  compact?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  const publicKey = process.env.NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY;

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
      if (!publicKey) {
        throw new Error("Online checkout is not configured yet.");
      }
      const response = await fetch("/api/paystack/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Could not start checkout.");
      }
      if (result.publicKey !== publicKey || typeof result.authorizationUrl !== "string") {
        throw new Error("Paystack checkout configuration does not match.");
      }
      window.location.assign(result.authorizationUrl);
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
        disabled={busy}
        onClick={() => void beginCheckout()}
        className={`w-full ${
          compact ? "rounded-md px-3 py-2 text-xs" : "rounded-lg px-4 py-3"
        } bg-[#f1b287] font-bold text-[#253128] transition hover:bg-[#ffc69e] disabled:cursor-not-allowed disabled:opacity-60`}
      >
        {busy ? "Starting secure checkout…" : compact ? "Buy Now" : "Buy Now (M-Pesa)"}
      </button>
      {error && <p role="alert" className="mt-2 text-sm text-red-200">{error}</p>}
    </div>
  );
}
