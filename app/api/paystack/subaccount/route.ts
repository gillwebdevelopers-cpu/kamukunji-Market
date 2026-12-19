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
    return Response.json({ error: "Sign in to configure shop payouts." }, { status: 401 });
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: "Send valid JSON payout details." }, { status: 400 });
  }
  if (!input || typeof input !== "object") {
    return Response.json({ error: "Send valid payout details." }, { status: 400 });
  }

  const body = input as Record<string, unknown>;
  const settlementBank =
    typeof body.settlementBank === "string" ? body.settlementBank.trim() : "";
  const accountNumber =
    typeof body.accountNumber === "string" ? body.accountNumber.replace(/[\s-]/g, "") : "";
  if (!/^[A-Za-z0-9_-]{2,40}$/.test(settlementBank)) {
    return Response.json({ error: "Enter a valid Paystack settlement bank or M-Pesa code." }, { status: 400 });
  }
  if (!/^\+?[0-9]{6,20}$/.test(accountNumber)) {
    return Response.json({ error: "Enter a valid M-Pesa number or account number." }, { status: 400 });
  }
  if (!authData.user.email) {
    return Response.json({ error: "Add an email address to your account before configuring payouts." }, { status: 400 });
  }

  const [{ data: profile, error: profileError }, { data: shop, error: shopError }] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("role,full_name,phone_number")
        .eq("id", authData.user.id)
        .maybeSingle(),
      supabase
        .from("shops")
        .select("id,name,slug,paystack_subaccount_code")
        .eq("owner_id", authData.user.id)
        .limit(1)
        .maybeSingle(),
    ]);
  if (profileError) {
    return Response.json({ error: profileError.message }, { status: 500 });
  }
  if (shopError) {
    return Response.json({ error: shopError.message }, { status: 500 });
  }
  if (!profile || !["buyer_seller", "super_admin"].includes(profile.role)) {
    return Response.json({ error: "A seller account is required to configure payouts." }, { status: 403 });
  }
  if (!shop) {
    return Response.json({ error: "Create a storefront before configuring payouts." }, { status: 404 });
  }
  if (shop.paystack_subaccount_code) {
    return Response.json({ error: "A Paystack payout account is already linked to this shop." }, { status: 409 });
  }

  const admin = createAdminClient();
  let subaccount: SubaccountResult;
  try {
    subaccount = await paystackRequest<SubaccountResult>("/subaccount", {
      method: "POST",
      body: {
        business_name: shop.name,
        settlement_bank: settlementBank,
        account_number: accountNumber,
        percentage_charge: 100,
        description: `Payouts for Kamukunji shop ${shop.slug}`,
        primary_contact_email: authData.user.email,
        primary_contact_name: profile.full_name || shop.name,
        primary_contact_phone: profile.phone_number || undefined,
        currency: "KES",
      },
    });
  } catch (requestError) {
    return Response.json({ error: errorMessage(requestError) }, { status: 502 });
  }
  if (!subaccount.subaccount_code) {
    return Response.json({ error: "Paystack did not return a subaccount code." }, { status: 502 });
  }

  const { error: saveError } = await admin
    .from("shops")
    .update({ paystack_subaccount_code: subaccount.subaccount_code })
    .eq("id", shop.id);
  if (saveError) {
    console.error("Could not save Paystack subaccount code:", saveError.message);
    return Response.json(
      { error: "Paystack created the subaccount, but it could not be linked to this shop. Contact support." },
      { status: 500 },
    );
  }

  return Response.json({ subaccountCode: subaccount.subaccount_code }, { status: 201 });
}
