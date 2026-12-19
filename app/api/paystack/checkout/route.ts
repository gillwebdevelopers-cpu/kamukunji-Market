import { createClient } from "@/lib/supabase-server";
import { createAdminClient } from "@/lib/supabase-admin";
import { errorMessage, paystackRequest } from "@/lib/paystack";

type CheckoutResult = {
  authorization_url?: string;
  reference?: string;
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
  const publicKey = process.env.NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY;
  if (!publicKey) {
    return Response.json({ error: "Online checkout is not configured yet." }, { status: 503 });
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    return Response.json({ error: "Sign in before starting checkout." }, { status: 401 });
  }
  if (!authData.user.email) {
    return Response.json({ error: "Add an email address to your account before checkout." }, { status: 400 });
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: "Send valid JSON checkout details." }, { status: 400 });
  }
  const productId =
    input && typeof input === "object" && "productId" in input
      ? input.productId
      : undefined;
  if (typeof productId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(productId)) {
    return Response.json({ error: "Choose a valid product to purchase." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: product, error: productError } = await admin
    .from("products")
    .select("id,shop_id,title,retail_price,verification_status,in_stock")
    .eq("id", productId)
    .maybeSingle();
  if (productError) {
    return Response.json({ error: productError.message }, { status: 500 });
  }
  if (!product || product.verification_status !== "approved") {
    return Response.json({ error: "This product is not available for purchase." }, { status: 404 });
  }
  if (!product.in_stock) {
    return Response.json({ error: "This product is currently out of stock." }, { status: 409 });
  }

  const { data: shop, error: shopError } = await admin
    .from("shops")
    .select("id,paystack_subaccount_code")
    .eq("id", product.shop_id)
    .maybeSingle();
  if (shopError) {
    return Response.json({ error: shopError.message }, { status: 500 });
  }
  if (!shop?.paystack_subaccount_code) {
    return Response.json({ error: "This stall has not configured online payouts yet." }, { status: 409 });
  }

  const amountMinor = Math.round(Number(product.retail_price) * 100);
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    return Response.json({ error: "This product has an invalid retail price." }, { status: 500 });
  }
  const reference = `KM-${crypto.randomUUID()}`;
  const { error: orderError } = await admin.from("product_orders").insert({
    reference,
    buyer_id: authData.user.id,
    product_id: product.id,
    shop_id: shop.id,
    amount_minor: amountMinor,
    currency: "KES",
    status: "pending",
  });
  if (orderError) {
    return Response.json({ error: orderError.message }, { status: 500 });
  }

  try {
    const callbackUrl = new URL("/payment/return", request.url);
    callbackUrl.searchParams.set("reference", reference);
    const checkout = await paystackRequest<CheckoutResult>("/transaction/initialize", {
      method: "POST",
      body: {
        email: authData.user.email,
        amount: String(amountMinor),
        currency: "KES",
        reference,
        subaccount: shop.paystack_subaccount_code,
        bearer: "subaccount",
        channels: ["mobile_money", "card"],
        callback_url: callbackUrl.toString(),
        metadata: {
          product_id: product.id,
          shop_id: shop.id,
          buyer_id: authData.user.id,
        },
      },
    });
    if (!checkout.authorization_url) {
      throw new Error("Paystack did not return a checkout link.");
    }

    return Response.json({
      authorizationUrl: checkout.authorization_url,
      publicKey,
    });
  } catch (checkoutError) {
    const { error: updateError } = await admin
      .from("product_orders")
      .update({ status: "failed" })
      .eq("reference", reference)
      .eq("status", "pending");
    if (updateError) {
      console.error("Could not mark failed Paystack checkout:", updateError.message);
    }
    return Response.json({ error: errorMessage(checkoutError) }, { status: 502 });
  }
}
