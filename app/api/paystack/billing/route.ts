import { createClient } from "@/lib/supabase-server";
import { createAdminClient } from "@/lib/supabase-admin";
import { errorMessage, paystackRequest } from "@/lib/paystack";

type CheckoutResult = { authorization_url?: string };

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
  if (!process.env.PAYSTACK_SECRET_KEY) {
    return Response.json({ error: "Paystack is not configured on the server." }, { status: 503 });
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    return Response.json({ error: "Sign in before starting a payment." }, { status: 401 });
  }
  if (!authData.user.email) {
    return Response.json({ error: "Add an email address before starting a payment." }, { status: 400 });
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: "Send valid billing details." }, { status: 400 });
  }
  if (!input || typeof input !== "object") {
    return Response.json({ error: "Send valid billing details." }, { status: 400 });
  }
  const { billing_type: billingType, amountKes } = input as {
    billing_type?: unknown;
    amountKes?: unknown;
  };
  if (billingType !== "subscription" && billingType !== "ad_budget") {
    return Response.json({ error: "Choose a valid billing type." }, { status: 400 });
  }
  const amount = billingType === "subscription" ? 650 : amountKes;
  if (
    typeof amount !== "number"
    || !Number.isSafeInteger(amount)
    || amount < 1
    || amount > 1_000_000
  ) {
    return Response.json({ error: "Enter an amount between KES 1 and KES 1,000,000." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: shop, error: shopError } = await admin
    .from("shops")
    .select("id")
    .eq("owner_id", authData.user.id)
    .limit(1)
    .maybeSingle();
  if (shopError) {
    return Response.json({ error: shopError.message }, { status: 500 });
  }
  if (!shop) {
    return Response.json({ error: "Create a shop before starting a seller payment." }, { status: 404 });
  }

  const reference = `BILL_${Date.now()}_${crypto.randomUUID().replaceAll("-", "").slice(0, 8)}`;
  const { error: insertError } = await admin.from("platform_billing_payments").insert({
    shop_id: shop.id,
    user_id: authData.user.id,
    owner_id: authData.user.id,
    billing_type: billingType,
    amount_kes: amount,
    reference,
    paystack_reference: reference,
    status: "pending",
  });
  if (insertError) {
    return Response.json({ error: insertError.message }, { status: 500 });
  }

  try {
    const checkout = await paystackRequest<CheckoutResult>("/transaction/initialize", {
      method: "POST",
      body: {
        email: authData.user.email,
        amount: amount * 100,
        currency: "KES",
        channels: ["mobile_money", "card"],
        reference,
        callback_url: new URL("/payment/callback", request.url).toString(),
        metadata: {
          billing_type: billingType,
          shop_id: shop.id,
          owner_id: authData.user.id,
        },
      },
    });
    if (!checkout.authorization_url) {
      throw new Error("Paystack did not return a checkout link.");
    }
    return Response.json({ authorization_url: checkout.authorization_url, reference });
  } catch (checkoutError) {
    const { error: updateError } = await admin
      .from("platform_billing_payments")
      .update({ status: "failed" })
      .eq("reference", reference)
      .eq("status", "pending");
    if (updateError) {
      console.error("Could not mark failed platform billing initialization:", updateError.message);
    }
    return Response.json({ error: errorMessage(checkoutError) }, { status: 502 });
  }
}
