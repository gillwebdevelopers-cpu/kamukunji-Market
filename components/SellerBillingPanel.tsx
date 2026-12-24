"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

export default function SellerBillingPanel({
  shopId,
  subscriptionExpiresAt,
}: {
  shopId: string;
  subscriptionExpiresAt: string | null;
}) {
  const [adAmount, setAdAmount] = useState("500");
  const [walletBalance, setWalletBalance] = useState(0);
  const [busy, setBusy] = useState<"subscription" | "ad_budget" | "">("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void (async () => {
      const { data, error: walletError } = await supabase.from("shop_ad_wallets")
        .select("balance_kes").eq("shop_id", shopId).maybeSingle();
      if (walletError) throw walletError;
      if (active) setWalletBalance(Number(data?.balance_kes ?? 0));
    })().catch((loadError: unknown) => {
      if (active) setError(loadError instanceof Error ? loadError.message : "Could not load your ad balance.");
    });
    return () => { active = false; };
  }, [shopId]);

  async function startPayment(billingType: "subscription" | "ad_budget") {
    setBusy(billingType);
    setError("");
    try {
      const response = await fetch("/api/paystack/billing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          billing_type: billingType,
          ...(billingType === "ad_budget" ? { amountKes: Number(adAmount) } : {}),
        }),
      });
      const result = await response.json() as { authorization_url?: string; error?: string };
      if (!response.ok || !result.authorization_url) {
        throw new Error(result.error ?? "Could not start your payment.");
      }
      window.location.assign(result.authorization_url);
    } catch (paymentError) {
      setError(paymentError instanceof Error ? paymentError.message : "Could not start your payment.");
      setBusy("");
    }
  }

  return (
    <section id="billing" className="mt-6 scroll-mt-24 rounded-lg border border-[#e9e4d8] bg-white p-5 shadow-sm sm:p-7">
      <h2 className="text-xl font-semibold text-[#20251f]">Subscriptions &amp; ad budget</h2>
      <p className="mt-1 text-sm leading-6 text-[#68716a]">
        Paystack checkout sends these payments directly to Kamukunji Market. They are not split with a seller payout account.
      </p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div className="rounded-lg border border-slate-200 p-4">
          <h3 className="font-semibold text-[#0B192C]">Shop subscription</h3>
          <p className="mt-1 text-sm text-slate-600">
            {subscriptionExpiresAt
              ? `Access through ${new Date(subscriptionExpiresAt).toLocaleDateString()}`
              : "No active subscription"}
          </p>
          <button type="button" disabled={busy !== ""}
            onClick={() => void startPayment("subscription")}
            className="mt-4 w-full rounded-lg bg-[#0B192C] px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">
            {busy === "subscription" ? "Connecting to Paystack…" : "Pay Subscription (KES 650 / month)"}
          </button>
        </div>
        <div className="rounded-lg border border-slate-200 p-4">
          <h3 className="font-semibold text-[#0B192C]">CPC ad wallet</h3>
          <p className="mt-1 text-sm text-slate-600">Available balance: KES {walletBalance.toLocaleString()}</p>
          <label className="mt-3 block text-sm font-medium text-slate-700">
            Amount to add (KES)
            <input type="number" min="1" max="1000000" step="1" value={adAmount}
              onChange={(event) => setAdAmount(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <button type="button" disabled={busy !== ""}
            onClick={() => void startPayment("ad_budget")}
            className="mt-3 w-full rounded-lg bg-amber-500 px-4 py-3 text-sm font-semibold text-[#0B192C] disabled:opacity-60">
            {busy === "ad_budget" ? "Connecting to Paystack…" : "Fund Ad Budget (KES)"}
          </button>
        </div>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    </section>
  );
}
