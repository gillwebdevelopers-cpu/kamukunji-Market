"use client";

import { FormEvent, useState } from "react";
import { supabase } from "@/lib/supabase";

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
  const [method, setMethod] = useState(initialMethod ?? "till");
  const [account, setAccount] = useState(initialAccount ?? "");
  const [settlementBank, setSettlementBank] = useState(initialSettlementBank ?? "");
  const [status, setStatus] = useState(initialStatus);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    const { data: savedDetails, error: saveError } = await supabase
      .from("shop_payout_details")
      .upsert({
        shop_id: shopId,
        method,
        account: account.trim(),
        settlement_bank: settlementBank.trim(),
        status: "pending",
        updated_at: new Date().toISOString(),
      }, { onConflict: "shop_id" })
      .select("status")
      .single();
    if (saveError) {
      setError(saveError.message);
    } else {
      setStatus(savedDetails.status);
      setNotice("Payout details saved for admin review.");
    }
    setBusy(false);
  }

  return (
    <section className="rounded-lg border border-[#e9e4d8] bg-white p-5 shadow-sm sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold text-[#20251f]">Payout details</h2>
        <span className={`rounded-full px-3 py-1 text-xs font-bold ${status === "approved" || existingCode ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"}`}>
          {existingCode ? "Paystack connected" : status === "processing" ? "Admin processing" : status === "pending" ? "Pending Admin Approval" : status === "rejected" ? "Needs changes" : "Not submitted"}
        </span>
      </div>
      <p className="mt-1 text-sm leading-6 text-[#68716a]">
        Submit a Till, Paybill, mobile money, or bank destination. A Super Admin reviews the details and creates the Paystack subaccount.
      </p>
      {existingCode && <p className="mt-3 text-xs text-emerald-800">Connected account · {existingCode}</p>}
      {!existingCode && (
        <form className="mt-5 space-y-4" onSubmit={(event) => void submit(event)}>
          <label className="block text-sm font-medium text-[#343c36]">
            Payout method
            <select value={method} onChange={(event) => setMethod(event.target.value)}
              className="mt-2 w-full rounded-lg border border-[#deded6] bg-white px-3 py-3">
              <option value="till">Till</option>
              <option value="paybill">Paybill</option>
              <option value="mobile_money">Mobile money</option>
              <option value="bank">Bank account</option>
            </select>
          </label>
          <label className="block text-sm font-medium text-[#343c36]">
            Paystack settlement bank/provider code
            <input required value={settlementBank} onChange={(event) => setSettlementBank(event.target.value)}
              placeholder="To be supplied by your administrator"
              className="mt-2 w-full rounded-lg border border-[#deded6] px-3 py-3" />
          </label>
          <label className="block text-sm font-medium text-[#343c36]">
            {method === "bank" ? "Bank account number" : method === "mobile_money" ? "Mobile money number" : `${method === "paybill" ? "Paybill" : "Till"} number`}
            <input required inputMode={method === "bank" ? "text" : "numeric"} autoComplete="off"
              value={account} onChange={(event) => setAccount(event.target.value)}
              className="mt-2 w-full rounded-lg border border-[#deded6] px-3 py-3" />
          </label>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          {notice && <p role="status" className="text-sm text-green-800">{notice}</p>}
          <button type="submit" disabled={busy}
            className="w-full rounded-lg bg-[#0B192C] px-4 py-3 font-semibold text-white hover:bg-slate-800 disabled:opacity-60">
            {busy ? "Saving details…" : status === "pending" ? "Update payout details" : "Submit for admin approval"}
          </button>
        </form>
      )}
    </section>
  );
}
