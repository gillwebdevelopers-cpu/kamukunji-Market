"use client";

import { FormEvent, useState } from "react";

export default function PayoutSettings({
  existingCode,
  onConfigured,
}: {
  existingCode: string | null;
  onConfigured: (code: string) => void;
}) {
  const [method, setMethod] = useState("mobile_money");
  const [settlementBank, setSettlementBank] = useState("M-PESA");
  const [accountNumber, setAccountNumber] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/paystack/subaccount", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ settlementBank, accountNumber }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not configure payouts.");
      onConfigured(result.subaccountCode);
      setNotice("Your Paystack payout account is connected.");
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : "Could not configure payouts.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-3xl border border-[#e9e4d8] bg-white p-7 shadow-sm">
      <h2 className="text-xl font-semibold text-[#20251f]">Payout settings</h2>
      <p className="mt-1 text-sm leading-6 text-[#68716a]">
        Connect a Paystack-supported destination to receive split checkout payments.
      </p>
      {existingCode ? (
        <p className="mt-5 rounded-xl bg-green-50 px-4 py-3 text-sm font-medium text-green-800">
          Payout account connected · {existingCode}
        </p>
      ) : (
        <form className="mt-5 space-y-4" onSubmit={(event) => void submit(event)}>
          <label className="block text-sm font-medium text-[#343c36]">
            Destination type
            <select
              value={method}
              onChange={(event) => {
                setMethod(event.target.value);
                if (event.target.value === "mobile_money") setSettlementBank("M-PESA");
                else setSettlementBank("");
              }}
              className="mt-2 w-full rounded-xl border border-[#deded6] bg-white px-3 py-3"
            >
              <option value="mobile_money">M-Pesa</option>
              <option value="till">Till or Paybill</option>
              <option value="bank">Bank account</option>
            </select>
          </label>
          <label className="block text-sm font-medium text-[#343c36]">
            Paystack settlement bank/provider code
            <input
              required
              value={settlementBank}
              onChange={(event) => setSettlementBank(event.target.value)}
              placeholder={method === "mobile_money" ? "M-PESA" : "Enter code from Paystack"}
              className="mt-2 w-full rounded-xl border border-[#deded6] px-3 py-3"
            />
          </label>
          <label className="block text-sm font-medium text-[#343c36]">
            {method === "mobile_money"
              ? "M-Pesa number"
              : method === "till"
                ? "Till or Paybill number"
                : "Bank account number"}
            <input
              required
              inputMode="numeric"
              autoComplete="off"
              value={accountNumber}
              onChange={(event) => setAccountNumber(event.target.value)}
              className="mt-2 w-full rounded-xl border border-[#deded6] px-3 py-3"
              placeholder={method === "mobile_money" ? "2547XXXXXXXX" : "Account or Till number"}
            />
          </label>
          <p className="text-xs leading-5 text-[#68716a]">
            Use a settlement destination enabled for your Paystack account. Till and Paybill
            support depends on the settlement codes Paystack provides for your account.
          </p>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          {notice && <p role="status" className="text-sm text-green-800">{notice}</p>}
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-[#176b45] px-4 py-3 font-semibold text-white hover:bg-[#115638] disabled:opacity-60"
          >
            {busy ? "Connecting Paystack…" : "Connect payout account"}
          </button>
        </form>
      )}
    </section>
  );
}
