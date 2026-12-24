"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { writeCart } from "@/lib/cart";

export default function PaymentReturn({ reference }: { reference: string }) {
  const [status, setStatus] = useState<"checking" | "paid" | "pending" | "failed" | "error">(
    "checking",
  );
  const [message, setMessage] = useState("");
  const [receipt, setReceipt] = useState<{ orderId: string; amountKes: number } | null>(null);

  useEffect(() => {
    let active = true;
    let attempt = 0;

    async function verifyPayment() {
      while (active && attempt < 5) {
        attempt += 1;
        try {
          const response = await fetch(
            `/api/paystack/checkout/verify?reference=${encodeURIComponent(reference)}`,
            { cache: "no-store" },
          );
          const result = await response.json();
          if (!response.ok) throw new Error(result.error || "Could not verify payment.");
          if (result.status === "paid" || result.status === "failed") {
            if (active) {
              setStatus(result.status);
              if (result.status === "paid") {
                writeCart([]);
                if (typeof result.orderId === "string" && typeof result.amountKes === "number") {
                  setReceipt({ orderId: result.orderId, amountKes: result.amountKes });
                }
              }
            }
            return;
          }
          if (attempt < 5) {
            await new Promise((resolve) => setTimeout(resolve, 2000));
          }
        } catch (verifyError) {
          if (active) {
            setStatus("error");
            setMessage(
              verifyError instanceof Error ? verifyError.message : "Could not verify payment.",
            );
          }
          return;
        }
      }
      if (active) setStatus("pending");
    }

    void verifyPayment();
    return () => {
      active = false;
    };
  }, [reference]);

  const content = {
    checking: ["Checking payment", "We’re confirming your transaction with Paystack."],
    paid: ["Payment received", "Your payment was verified successfully."],
    pending: ["Payment processing", "Your payment is still processing. You can check again shortly."],
    failed: ["Payment not completed", "No successful payment was recorded for this checkout."],
    error: ["Could not verify payment", message],
  }[status];

  return (
    <main className="flex min-h-[calc(100dvh-9rem)] items-center justify-center bg-[#f7f5ef] px-5 py-12 md:min-h-[calc(100dvh-4.25rem)]">
      <section className="w-full max-w-lg rounded-lg border border-[#e9e4d8] bg-white p-8 text-center shadow-sm">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#c36c37]">
          Kamukunji Market checkout
        </p>
        <h1 className="mt-3 text-2xl font-semibold text-[#20251f]">{content[0]}</h1>
        <p role={status === "error" ? "alert" : "status"} className="mt-3 text-sm leading-6 text-[#68716a]">
          {content[1]}
        </p>
        {status === "paid" && receipt && (
          <div className="mt-5 border-y border-[#e9e4d8] py-4 text-sm text-[#20251f]">
            <p>Order {receipt.orderId.slice(0, 8).toUpperCase()}</p>
            <p className="mt-1 font-semibold">Paid: KES {receipt.amountKes.toLocaleString()}</p>
          </div>
        )}
        {status === "pending" && (
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 rounded-lg border border-[#176b45] px-4 py-2.5 text-sm font-semibold text-[#176b45]"
          >
            Check again
          </button>
        )}
        {status === "paid" && (
          <Link
            href="/orders"
            className="mt-6 inline-block rounded-lg bg-[#176b45] px-5 py-3 font-semibold text-white hover:bg-[#115638]"
          >
            Track your parcel
          </Link>
        )}
        <Link
          href="/"
          className={`inline-block rounded-lg px-5 py-3 font-semibold ${status === "paid" ? "mt-3 border border-[#176b45] text-[#176b45]" : "mt-6 bg-[#176b45] text-white hover:bg-[#115638]"}`}
        >
          Return to market
        </Link>
      </section>
    </main>
  );
}
