"use client";

import { FormEvent, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type BankOption = { name: string; code: string };

function formatKenyanPhone(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 12);
  if (digits.startsWith("254")) {
    return [digits.slice(0, 3), digits.slice(3, 6), digits.slice(6, 9), digits.slice(9)]
      .filter(Boolean)
      .join(" ");
  }
  return [digits.slice(0, 4), digits.slice(4, 7), digits.slice(7, 10)]
    .filter(Boolean)
    .join(" ");
}

export default function PayoutSettings({
  shopId,
  existingCode,
  initialMethod,
  initialAccount,
  initialSettlementBank,
  initialStatus,
}: {
  shopId: string;
  existingCode: string | null;
  initialMethod: string | null;
  initialAccount: string | null;
  initialSettlementBank: string | null;
  initialStatus: string;
}) {
  const [method, setMethod] = useState(initialMethod ?? "mobile_money");
  const [account, setAccount] = useState(initialMethod === "mobile_money"
    ? formatKenyanPhone(initialAccount ?? "")
    : initialAccount ?? "");
  const [settlementBank, setSettlementBank] = useState(initialSettlementBank ?? "");
  const [banks, setBanks] = useState<BankOption[] | null>(null);
  const [connectedCode, setConnectedCode] = useState(existingCode);
  const [status, setStatus] = useState(initialStatus);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const bankOptions = (banks ?? [])
    .filter((bank) => !["MPESA", "MPTILL", "MPPAYBILL"].includes(bank.code.toUpperCase()));
  const mobileMoneyOptions = (banks ?? []).filter((bank) => bank.code.toUpperCase() === "MPESA");
  const needsProviderOptions = method === "bank" || method === "mobile_money";
  const hasProviderOptions = method === "bank"
    ? bankOptions.length > 0
    : mobileMoneyOptions.length > 0;
  const selectedSettlementBank = method === "mobile_money"
    ? mobileMoneyOptions[0]?.code ?? ""
    : bankOptions.some((bank) => bank.code === settlementBank)
      ? settlementBank
      : bankOptions[0]?.code ?? "";

  useEffect(() => {
    if ((method !== "bank" && method !== "mobile_money") || banks !== null) return;
    let active = true;
    void fetch("/api/paystack/banks", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as { banks?: BankOption[]; error?: string };
        if (!response.ok) throw new Error(result.error ?? "Could not load Kenyan banks.");
        if (active) {
          setBanks(result.banks ?? []);
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setBanks([]);
          setError(loadError instanceof Error ? loadError.message : "Could not load Kenyan banks.");
        }
      });
    return () => { active = false; };
  }, [method, banks]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const fixedBank = method === "mobile_money" ? "MPESA"
        : method === "till" ? "MPTILL"
          : method === "paybill" ? "MPPAYBILL"
            : selectedSettlementBank;
      const { error: saveError } = await supabase
        .from("shop_payout_details")
        .upsert({
          shop_id: shopId,
          method,
          account: account.trim(),
          settlement_bank: fixedBank,
          status: "pending",
          updated_at: new Date().toISOString(),
        }, { onConflict: "shop_id" });
      if (saveError) throw saveError;
      setStatus("pending");

      const response = await fetch("/api/paystack/subaccount", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shopId }),
      });
      const result = await response.json() as { subaccountCode?: string; error?: string };
      if (!response.ok || !result.subaccountCode) {
        throw new Error(result.error ?? "Could not connect your payout destination.");
      }
      setConnectedCode(result.subaccountCode);
      setStatus("approved");
      setNotice("Payout destination connected and approved. Product sales will be split automatically.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save payout details.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-lg border border-[#e9e4d8] bg-white p-5 shadow-sm sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold text-[#20251f]">Payout details</h2>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded-full px-3 py-1 text-xs font-bold ${status === "approved" || connectedCode ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"}`}>
            {status === "approved" || connectedCode ? "Approved" : status === "processing" ? "Connecting" : status === "pending" ? "Details saved" : status === "rejected" ? "Needs changes" : "Not submitted"}
          </span>
          {connectedCode && (
            <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
              {connectedCode}
            </span>
          )}
        </div>
      </div>
      <p className="mt-1 text-sm leading-6 text-[#68716a]">
        Save an M-Pesa, Pochi la Biashara, Till, Paybill, or Kenyan bank destination. We connect it securely; you do not need a Paystack account or API keys.
      </p>
      {!connectedCode && (
        <form className="mt-5 space-y-4" onSubmit={(event) => void submit(event)}>
          <label className="block text-sm font-medium text-[#343c36]">
            Payout method
            <select value={method} onChange={(event) => {
              setMethod(event.target.value);
              if (event.target.value === "mobile_money") setAccount(formatKenyanPhone(account));
              setError("");
            }}
              className="mt-2 w-full rounded-lg border border-[#deded6] bg-white px-3 py-3">
              <option value="mobile_money">M-Pesa / Pochi la Biashara</option>
              <option value="till">M-Pesa Till</option>
              <option value="paybill">M-Pesa Paybill</option>
              <option value="bank">Bank account</option>
            </select>
          </label>
          {method === "bank" && (
            <label className="block text-sm font-medium text-[#343c36]">
              Kenyan bank
              <select required value={selectedSettlementBank} onChange={(event) => setSettlementBank(event.target.value)}
                className="mt-2 w-full rounded-lg border border-[#deded6] bg-white px-3 py-3">
                <option value="">{banks === null ? "Loading banks…" : "Select a bank"}</option>
                {bankOptions.map((bank) => <option key={bank.code} value={bank.code}>{bank.name}</option>)}
              </select>
            </label>
          )}
          {method === "mobile_money" && (
            <label className="block text-sm font-medium text-[#343c36]">
              Mobile money provider
              <select required value={selectedSettlementBank} onChange={(event) => setSettlementBank(event.target.value)}
                className="mt-2 w-full rounded-lg border border-[#deded6] bg-white px-3 py-3">
                <option value="">{banks === null ? "Loading providers…" : "Select a provider"}</option>
                {mobileMoneyOptions.map((bank) => <option key={bank.code} value={bank.code}>{bank.name}</option>)}
              </select>
            </label>
          )}
          <label className="block text-sm font-medium text-[#343c36]">
            {method === "bank" ? "Bank account number"
              : method === "mobile_money" ? "M-Pesa / Pochi phone number"
                : `M-Pesa ${method === "paybill" ? "Paybill" : "Till"} number`}
            <input required inputMode="numeric" autoComplete="off"
              value={account} onChange={(event) => setAccount(method === "mobile_money"
                ? formatKenyanPhone(event.target.value)
                : event.target.value)}
              placeholder={method === "mobile_money" ? "0712 345 678 or 254712345678" : ""}
              className="mt-2 w-full rounded-lg border border-[#deded6] px-3 py-3" />
          </label>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          {needsProviderOptions && banks !== null && !hasProviderOptions && (
            <p role="alert" className="text-sm text-red-700">
              {method === "bank" ? "No Kenyan bank providers were returned." : "M-Pesa is not available from Paystack right now."}
            </p>
          )}
          {needsProviderOptions && banks !== null && !hasProviderOptions && (
            <button type="button" onClick={() => { setError(""); setBanks(null); }}
              className="text-sm font-semibold text-[#176b45] underline">
              Retry loading payout providers
            </button>
          )}
          {notice && <p role="status" className="text-sm text-green-800">{notice}</p>}
          <button type="submit" disabled={busy || (needsProviderOptions && (banks === null || !hasProviderOptions))}
            className="w-full rounded-lg bg-[#0B192C] px-4 py-3 font-semibold text-white hover:bg-slate-800 disabled:opacity-60">
            {busy ? "Connecting payout destination…" : "Save & connect payout details"}
          </button>
        </form>
      )}
      {connectedCode && notice && <p role="status" className="mt-3 text-sm text-green-800">{notice}</p>}
      {connectedCode && error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    </section>
  );
}
