"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

export default function PaymentReturn({ reference }: { reference: string }) {
  const [status, setStatus] = useState<"checking" | "paid" | "pending" | "failed" | "error">(
    "checking",
  );
  const [message, setMessage] = useState("");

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
            if (active) setStatus(result.status);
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
      <section className="w-full max-w-lg rounded-3xl border border-[#e9e4d8] bg-white p-8 text-center shadow-sm">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#c36c37]">
          Kamukunji Market checkout
        </p>
        <h1 className="mt-3 text-2xl font-semibold text-[#20251f]">{content[0]}</h1>
        <p role={status === "error" ? "alert" : "status"} className="mt-3 text-sm leading-6 text-[#68716a]">
          {content[1]}
        </p>
        {status === "pending" && (
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 rounded-xl border border-[#176b45] px-4 py-2.5 text-sm font-semibold text-[#176b45]"
          >
            Check again
          </button>
        )}
        <Link
          href="/"
          className="mt-6 inline-block rounded-xl bg-[#176b45] px-5 py-3 font-semibold text-white hover:bg-[#115638]"
        >
          Return to market
        </Link>
      </section>
    </main>
  );
}
