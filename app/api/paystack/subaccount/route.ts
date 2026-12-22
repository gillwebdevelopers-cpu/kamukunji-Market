import { createClient } from "@/lib/supabase-server";
import { createAdminClient } from "@/lib/supabase-admin";
import { errorMessage, paystackRequest } from "@/lib/paystack";

type SubaccountResult = {
  subaccount_code?: string;
};

function isSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) {
    return Response.json({ error: "This request is not allowed." }, { status: 403 });
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    return Response.json({ error: "Sign in to review payout details." }, { status: 401 });
  }
  if (authData.user.email?.trim().toLowerCase() !== "gillwebdevelopers@gmail.com") {
    return Response.json({ error: "Only the Super Admin can create payout accounts." }, { status: 403 });
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", authData.user.id)
    .maybeSingle();
  if (profileError) {
    return Response.json({ error: profileError.message }, { status: 500 });
  }
  if (profile?.role !== "super_admin") {
    return Response.json({ error: "Only the Super Admin can create payout accounts." }, { status: 403 });
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: "Send valid JSON with the shop ID." }, { status: 400 });
  }
  const shopId = input && typeof input === "object" && "shopId" in input
    ? (input as { shopId?: unknown }).shopId
    : null;
  if (typeof shopId !== "string" || !/^[0-9a-f-]{36}$/i.test(shopId)) {
    return Response.json({ error: "Enter a valid shop ID." }, { status: 400 });
  }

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
  if (shopError) {
    return Response.json({ error: shopError.message }, { status: 500 });
  }
  if (payoutError) {
    return Response.json({ error: payoutError.message }, { status: 500 });
  }
  if (!shop || !payout) {
    return Response.json({ error: "Payout details were not found for this shop." }, { status: 404 });
  }
  if (shop.paystack_subaccount_code || payout.status === "approved") {
    return Response.json({ error: "A payout account is already linked to this shop." }, { status: 409 });
  }
  if (payout.status !== "pending") {
    return Response.json({ error: "Only payout details awaiting approval can be processed." }, { status: 409 });
  }
  if (!/^[A-Za-z0-9_-]{2,40}$/.test(payout.settlement_bank)) {
    return Response.json({ error: "The payout details need a valid Paystack settlement bank/provider code." }, { status: 400 });
  }
  const accountNumber = payout.account.replace(/[\s-]/g, "");
  if (!/^\+?[0-9]{6,20}$/.test(accountNumber)) {
    return Response.json({ error: "The payout details need a valid account or mobile number." }, { status: 400 });
  }

  const { data: claimedPayout, error: claimError } = await admin
    .from("shop_payout_details")
    .update({ status: "processing", updated_at: new Date().toISOString() })
    .eq("shop_id", shop.id)
    .eq("status", "pending")
    .select("shop_id")
    .maybeSingle();
  if (claimError) {
    return Response.json({ error: claimError.message }, { status: 500 });
  }
  if (!claimedPayout) {
    return Response.json({ error: "These payout details are already being processed." }, { status: 409 });
  }

  const [{ data: ownerProfile, error: ownerProfileError }, { data: ownerAuth, error: ownerAuthError }] =
    await Promise.all([
      admin.from("profiles").select("full_name,phone_number").eq("id", shop.owner_id).maybeSingle(),
      admin.auth.admin.getUserById(shop.owner_id),
    ]);
  if (ownerProfileError || ownerAuthError || !ownerAuth.user?.email) {
    await admin.from("shop_payout_details")
      .update({ status: "pending", updated_at: new Date().toISOString() })
      .eq("shop_id", shop.id)
      .eq("status", "processing");
    const error = ownerProfileError ?? ownerAuthError;
    return Response.json(
      { error: error?.message ?? "The shop owner needs a valid email address." },
      { status: 400 },
    );
  }

  let subaccount: SubaccountResult;
  try {
    subaccount = await paystackRequest<SubaccountResult>("/subaccount", {
      method: "POST",
      body: {
        business_name: shop.name,
        settlement_bank: payout.settlement_bank,
        account_number: accountNumber,
        percentage_charge: 100,
        description: `Payouts for Kamukunji shop ${shop.slug}`,
        primary_contact_email: ownerAuth.user.email,
        primary_contact_name: ownerProfile?.full_name || shop.name,
        primary_contact_phone: ownerProfile?.phone_number || undefined,
        currency: "KES",
      },
    });
  } catch (requestError) {
    await admin.from("shop_payout_details")
      .update({ status: "pending", updated_at: new Date().toISOString() })
      .eq("shop_id", shop.id)
      .eq("status", "processing");
    return Response.json({ error: errorMessage(requestError) }, { status: 502 });
  }
  if (!subaccount.subaccount_code) {
    await admin.from("shop_payout_details")
      .update({ status: "pending", updated_at: new Date().toISOString() })
      .eq("shop_id", shop.id)
      .eq("status", "processing");
    return Response.json({ error: "Paystack did not return a subaccount code." }, { status: 502 });
  }

  const { data: savedShop, error: saveShopError } = await admin
    .from("shops")
    .update({ paystack_subaccount_code: subaccount.subaccount_code })
    .eq("id", shop.id)
    .is("paystack_subaccount_code", null)
    .select("id")
    .maybeSingle();
  if (saveShopError || !savedShop) {
    console.error("Could not save Paystack subaccount code:", saveShopError?.message ?? "No shop row was updated.");
    return Response.json(
      { error: "Paystack created the subaccount, but it could not be linked to this shop. Contact support." },
      { status: 500 },
    );
  }
  const { error: approveError } = await admin
    .from("shop_payout_details")
    .update({ status: "approved", updated_at: new Date().toISOString() })
    .eq("shop_id", shop.id)
    .eq("status", "processing");
  if (approveError) {
    console.error("Could not approve payout details:", approveError.message);
    return Response.json(
      { error: "The payout account was linked, but its approval status could not be saved." },
      { status: 500 },
    );
  }

  return Response.json({ subaccountCode: subaccount.subaccount_code }, { status: 201 });
}
