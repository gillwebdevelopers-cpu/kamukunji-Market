import "server-only";
import { createAdminClient } from "@/lib/supabase-admin";
import { paystackRequest } from "@/lib/paystack";

type PayoutDetails = {
  method: string;
  account: string;
  settlement_bank: string;
  status: string;
};

type SubaccountResult = {
  subaccount_code?: string;
};

function normalizePayout(details: PayoutDetails) {
  const account = details.account.replace(/[\s-]/g, "");
  if (details.method === "mobile_money") {
    const phone = account.replace(/^\+/, "");
    if (!/^(?:254|0)[17]\d{8}$/.test(phone)) {
      throw new Error("Enter a valid Kenyan M-Pesa or Pochi phone number.");
    }
    return { settlementBank: "MPESA", accountNumber: phone };
  }
  if (details.method === "till" || details.method === "paybill") {
    if (!/^\d{2,20}$/.test(account)) {
      throw new Error(`Enter a valid M-Pesa ${details.method} number.`);
    }
    return {
      settlementBank: details.method === "till" ? "MPTILL" : "MPPAYBILL",
      accountNumber: account,
    };
  }
  if (details.method === "bank") {
    if (!/^[A-Za-z0-9_-]{2,40}$/.test(details.settlement_bank)) {
      throw new Error("Select a valid Kenyan bank.");
    }
    if (!/^\d{2,20}$/.test(account)) {
      throw new Error("Enter a valid bank account number.");
    }
    return { settlementBank: details.settlement_bank, accountNumber: account };
  }
  throw new Error("Choose a supported Kenyan payout method.");
}

export async function ensurePaystackSubaccount(shopId: string) {
  const admin = createAdminClient();
  const [{ data: shop, error: shopError }, { data: payout, error: payoutError }] = await Promise.all([
    admin.from("shops")
      .select("id,name,slug,owner_id,paystack_subaccount_code")
      .eq("id", shopId)
      .maybeSingle(),
    admin.from("shop_payout_details")
      .select("method,account,settlement_bank,status")
      .eq("shop_id", shopId)
      .maybeSingle(),
  ]);
  if (shopError) throw new Error(shopError.message);
  if (payoutError) throw new Error(payoutError.message);
  if (!shop) throw new Error("The shop was not found.");
  if (shop.paystack_subaccount_code) {
    if (payout && payout.status !== "approved") {
      const { error: approveError } = await admin.from("shop_payout_details")
        .update({ status: "approved", updated_at: new Date().toISOString() })
        .eq("shop_id", shop.id);
      if (approveError) throw new Error(approveError.message);
    }
    return shop.paystack_subaccount_code;
  }
  if (!payout) throw new Error("Save payout details before creating a Paystack subaccount.");
  if (!["pending", "approved"].includes(payout.status)) {
    throw new Error("These payout details are already being processed or need changes.");
  }
  const payoutDetails = payout;
  const payoutShop = shop;
  const { settlementBank, accountNumber } = normalizePayout(payoutDetails);

  const { data: claimedPayout, error: claimError } = await admin
    .from("shop_payout_details")
    .update({ status: "processing", updated_at: new Date().toISOString() })
    .eq("shop_id", payoutShop.id)
    .eq("status", payoutDetails.status)
    .select("shop_id")
    .maybeSingle();
  if (claimError) throw new Error(claimError.message);
  if (!claimedPayout) throw new Error("These payout details are already being processed.");

  async function restorePayoutStatus() {
    const { error } = await admin.from("shop_payout_details")
      .update({ status: payoutDetails.status, updated_at: new Date().toISOString() })
      .eq("shop_id", payoutShop.id)
      .eq("status", "processing");
    if (error) {
      console.error("Could not restore payout status after Paystack setup failed:", error.message);
      throw new Error("Payout setup failed and its status could not be reset. Contact support.");
    }
  }

  const [{ data: ownerProfile, error: ownerProfileError }, { data: ownerAuth, error: ownerAuthError }] =
    await Promise.all([
      admin.from("profiles").select("full_name,phone_number").eq("id", payoutShop.owner_id).maybeSingle(),
      admin.auth.admin.getUserById(payoutShop.owner_id),
    ]);
  if (ownerProfileError || ownerAuthError || !ownerAuth.user?.email) {
    await restorePayoutStatus();
    const error = ownerProfileError ?? ownerAuthError;
    throw new Error(error?.message ?? "The shop owner needs a valid email address.");
  }

  let subaccount: SubaccountResult;
  try {
    subaccount = await paystackRequest<SubaccountResult>("/subaccount", {
      method: "POST",
      body: {
        business_name: payoutShop.name,
        settlement_bank: settlementBank,
        account_number: accountNumber,
        percentage_charge: 3,
        description: `Payouts for Kamukunji shop ${payoutShop.slug}`,
        primary_contact_email: ownerAuth.user.email,
        primary_contact_name: ownerProfile?.full_name || payoutShop.name,
        primary_contact_phone: ownerProfile?.phone_number || undefined,
        currency: "KES",
      },
    });
  } catch (error) {
    await restorePayoutStatus();
    throw error;
  }
  if (!subaccount.subaccount_code) {
    await restorePayoutStatus();
    throw new Error("Paystack did not return a subaccount code.");
  }

  const { data: savedShop, error: saveShopError } = await admin
    .from("shops")
    .update({ paystack_subaccount_code: subaccount.subaccount_code })
    .eq("id", payoutShop.id)
    .is("paystack_subaccount_code", null)
    .select("id")
    .maybeSingle();
  if (saveShopError || !savedShop) {
    console.error("Could not save Paystack subaccount code:", saveShopError?.message ?? "No shop row was updated.");
    await restorePayoutStatus();
    throw new Error("Paystack created the subaccount, but it could not be linked to this shop. Contact support.");
  }

  const { error: approveError } = await admin
    .from("shop_payout_details")
    .update({ status: "approved", updated_at: new Date().toISOString() })
    .eq("shop_id", payoutShop.id)
    .eq("status", "processing");
  if (approveError) {
    console.error("Could not approve payout details:", approveError.message);
    throw new Error("The payout account was linked, but its approval status could not be saved.");
  }
  return subaccount.subaccount_code;
}
