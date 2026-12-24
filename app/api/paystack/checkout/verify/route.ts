import { createAdminClient } from "@/lib/supabase-admin";
import { createClient } from "@/lib/supabase-server";
import { errorMessage, paystackRequest } from "@/lib/paystack";

type VerifiedTransaction = {
  reference?: string;
  status?: string;
  amount?: number;
  currency?: string;
};

async function verifyMarketplaceOrder(
  reference: string,
  buyerId: string,
  admin: ReturnType<typeof createAdminClient>,
) {
  const { data: order, error: orderError } = await admin
    .from("marketplace_orders")
    .select("id,buyer_id,status")
    .eq("paystack_reference", reference)
    .eq("buyer_id", buyerId)
    .maybeSingle();
  if (orderError) {
    return Response.json({ error: orderError.message }, { status: 500 });
  }
  if (!order) {
    return Response.json({ error: "Payment order was not found." }, { status: 404 });
  }
  if (order.status === "cancelled") return Response.json({ status: "failed" });

  const { data: items, error: itemsError } = await admin
    .from("marketplace_order_items")
    .select("quantity,unit_price_kes,transport_price_kes")
    .eq("order_id", order.id);
  if (itemsError || !items?.length) {
    return Response.json({ error: itemsError?.message ?? "The order has no payable items." }, { status: 500 });
  }
  const amountMinor = Math.round(items.reduce(
    (total, item) =>
      total + Number(item.unit_price_kes) * item.quantity + Number(item.transport_price_kes),
    0,
  ) * 100);
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    return Response.json({ error: "The stored order total is invalid." }, { status: 500 });
  }
  if (order.status !== "pending") {
    return Response.json({ status: "paid", orderId: order.id, amountKes: amountMinor / 100 });
  }

  let transaction: VerifiedTransaction;
  try {
    transaction = await paystackRequest<VerifiedTransaction>(
      `/transaction/verify/${encodeURIComponent(reference)}`,
    );
  } catch (verifyError) {
    return Response.json({ error: errorMessage(verifyError) }, { status: 502 });
  }
  if (transaction.reference !== reference) {
    return Response.json({ error: "The Paystack transaction reference did not match." }, { status: 400 });
  }
  if (transaction.status === "failed") {
    const { error: updateError } = await admin
      .from("marketplace_orders")
      .update({ status: "cancelled" })
      .eq("id", order.id)
      .eq("status", "pending");
    if (updateError) {
      return Response.json({ error: updateError.message }, { status: 500 });
    }
    return Response.json({ status: "failed" });
  }
  if (transaction.status !== "success") {
    return Response.json({ status: "pending" });
  }
  if (transaction.amount !== amountMinor || transaction.currency !== "KES") {
    return Response.json({ error: "Payment details do not match the stored order." }, { status: 400 });
  }

  const { data: updatedOrder, error: updateError } = await admin
    .from("marketplace_orders")
    .update({ status: "paid", paid_at: new Date().toISOString() })
    .eq("id", order.id)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();
  if (updateError) {
    return Response.json({ error: updateError.message }, { status: 500 });
  }
  if (!updatedOrder) {
    const { data: currentOrder, error: reloadError } = await admin
      .from("marketplace_orders")
      .select("status")
      .eq("id", order.id)
      .maybeSingle();
    if (reloadError || !currentOrder || currentOrder.status === "pending" || currentOrder.status === "cancelled") {
      return Response.json({ error: "Could not confirm payment status." }, { status: 409 });
    }
  }
  return Response.json({ status: "paid", orderId: order.id, amountKes: amountMinor / 100 });
}

async function verifyPlatformBilling(
  reference: string,
  ownerId: string,
  admin: ReturnType<typeof createAdminClient>,
) {
  const { data: payment, error: paymentError } = await admin
    .from("platform_billing_payments")
    .select("reference,shop_id,owner_id,billing_type,amount_kes,status")
    .eq("reference", reference)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (paymentError) {
    return Response.json({ error: paymentError.message }, { status: 500 });
  }
  if (!payment) {
    return Response.json({ error: "Billing payment was not found." }, { status: 404 });
  }
  const amountKes = Number(payment.amount_kes);
  if (payment.status === "paid") {
    return Response.json({
      status: "paid",
      billingType: payment.billing_type,
      shopId: payment.shop_id,
      amountKes,
    });
  }
  if (payment.status === "failed") return Response.json({ status: "failed" });

  let transaction: VerifiedTransaction;
  try {
    transaction = await paystackRequest<VerifiedTransaction>(
      `/transaction/verify/${encodeURIComponent(reference)}`,
    );
  } catch (verifyError) {
    return Response.json({ error: errorMessage(verifyError) }, { status: 502 });
  }
  if (transaction.reference !== reference) {
    return Response.json({ error: "The Paystack transaction reference did not match." }, { status: 400 });
  }
  if (transaction.status === "failed") {
    const { error: updateError } = await admin
      .from("platform_billing_payments")
      .update({ status: "failed" })
      .eq("reference", reference)
      .eq("status", "pending");
    if (updateError) return Response.json({ error: updateError.message }, { status: 500 });
    return Response.json({ status: "failed" });
  }
  if (transaction.status !== "success") {
    return Response.json({ status: "pending" });
  }
  if (transaction.amount !== Math.round(amountKes * 100) || transaction.currency !== "KES") {
    return Response.json({ error: "Payment details do not match the stored billing request." }, { status: 400 });
  }

  const { data: applied, error: applyError } = await admin.rpc("apply_platform_billing_payment", {
    p_reference: reference,
  });
  if (applyError || applied !== true) {
    return Response.json(
      { error: applyError?.message ?? "The billing payment is no longer payable." },
      { status: 409 },
    );
  }
  return Response.json({
    status: "paid",
    billingType: payment.billing_type,
    shopId: payment.shop_id,
    amountKes,
  });
}

export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    return Response.json({ error: "Sign in to verify your payment." }, { status: 401 });
  }

  const reference = new URL(request.url).searchParams.get("reference");
  if (!reference || !/^KM_(\d+_[0-9a-f]{8}|[0-9a-f-]{36})$/i.test(reference)
    && !/^KM-[0-9a-f-]{36}$/i.test(reference)
    && !/^BILL_\d+_[0-9a-f]{8}$/i.test(reference)) {
    return Response.json({ error: "A valid payment reference is required." }, { status: 400 });
  }

  const admin = createAdminClient();
  if (reference.startsWith("BILL_")) {
    return verifyPlatformBilling(reference, authData.user.id, admin);
  }
  if (reference.startsWith("KM_")) {
    return verifyMarketplaceOrder(reference, authData.user.id, admin);
  }
  const { data: order, error: orderError } = await admin
    .from("product_orders")
    .select("reference,buyer_id,amount_minor,currency,status")
    .eq("reference", reference)
    .eq("buyer_id", authData.user.id)
    .maybeSingle();
  if (orderError) {
    return Response.json({ error: orderError.message }, { status: 500 });
  }
  if (!order) {
    return Response.json({ error: "Payment order was not found." }, { status: 404 });
  }
  if (order.status === "paid") return Response.json({ status: "paid" });
  if (order.status === "failed") return Response.json({ status: "failed" });

  let transaction: VerifiedTransaction;
  try {
    transaction = await paystackRequest<VerifiedTransaction>(
      `/transaction/verify/${encodeURIComponent(reference)}`,
    );
  } catch (verifyError) {
    return Response.json({ error: errorMessage(verifyError) }, { status: 502 });
  }

  if (transaction.reference !== reference) {
    return Response.json({ error: "The Paystack transaction reference did not match." }, { status: 400 });
  }
  if (transaction.status === "failed") {
    const { error: updateError } = await admin
      .from("product_orders")
      .update({ status: "failed" })
      .eq("reference", reference)
      .eq("status", "pending");
    if (updateError) {
      return Response.json({ error: updateError.message }, { status: 500 });
    }
    return Response.json({ status: "failed" });
  }
  if (transaction.status !== "success") {
    return Response.json({ status: "pending" });
  }
  if (transaction.amount !== order.amount_minor || transaction.currency !== order.currency) {
    return Response.json({ error: "Payment details do not match the stored order." }, { status: 400 });
  }

  const { error: updateError } = await admin
    .from("product_orders")
    .update({ status: "paid", paid_at: new Date().toISOString() })
    .eq("reference", reference)
    .eq("status", "pending");
  if (updateError) {
    return Response.json({ error: updateError.message }, { status: 500 });
  }
  return Response.json({ status: "paid" });
}
