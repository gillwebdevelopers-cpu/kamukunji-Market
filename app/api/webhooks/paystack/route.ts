import { createHmac, timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase-admin";

type PaystackEvent = {
  event?: unknown;
  data?: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function hasValidSignature(body: string, signature: string, secret: string) {
  if (!/^[a-f0-9]{128}$/i.test(signature)) return false;
  const expected = createHmac("sha512", secret).update(body).digest();
  const received = Buffer.from(signature, "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
}

export async function POST(request: Request) {
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret) {
    console.error("PAYSTACK_SECRET_KEY is not configured for webhooks.");
    return Response.json({ error: "Webhook processing is not configured." }, { status: 500 });
  }

  const rawBody = await request.text();
  const signature = request.headers.get("x-paystack-signature") ?? "";
  if (!hasValidSignature(rawBody, signature, secret)) {
    return Response.json({ error: "Invalid webhook signature." }, { status: 401 });
  }

  let event: PaystackEvent;
  try {
    event = JSON.parse(rawBody) as PaystackEvent;
  } catch {
    return Response.json({ error: "Invalid webhook payload." }, { status: 400 });
  }
  if (!isRecord(event.data)) {
    return Response.json({ error: "Invalid webhook event data." }, { status: 400 });
  }

  const eventName = event.event;
  const reference = event.data.reference;
  if (
    typeof reference !== "string"
    || (!reference.startsWith("KM-") && !reference.startsWith("KM_") && !reference.startsWith("BILL_"))
  ) {
    return Response.json({ error: "Unknown payment reference." }, { status: 400 });
  }
  const admin = createAdminClient();

  if (reference.startsWith("BILL_")) {
    if (eventName === "charge.failed") {
      const { error } = await admin
        .from("platform_billing_payments")
        .update({ status: "failed" })
        .eq("reference", reference)
        .eq("status", "pending");
      if (error) {
        console.error("Could not record failed platform billing payment:", error.message);
        return Response.json({ error: "Could not record payment status." }, { status: 500 });
      }
      return Response.json({ received: true });
    }
    if (eventName !== "charge.success") {
      return Response.json({ received: true });
    }
    if (event.data.status !== "success") {
      return Response.json({ error: "Payment is not successful." }, { status: 400 });
    }

    const { data: payment, error: paymentError } = await admin
      .from("platform_billing_payments")
      .select("reference,amount_kes,status")
      .eq("reference", reference)
      .maybeSingle();
    if (paymentError) {
      console.error("Could not find platform billing payment:", paymentError.message);
      return Response.json({ error: "Could not verify billing payment." }, { status: 500 });
    }
    if (!payment) {
      return Response.json({ error: "Billing payment was not found." }, { status: 404 });
    }
    if (payment.status === "paid") return Response.json({ received: true });
    if (payment.status === "failed") {
      return Response.json({ error: "The billing payment is no longer payable." }, { status: 409 });
    }
    if (
      typeof event.data.amount !== "number"
      || event.data.amount !== Math.round(Number(payment.amount_kes) * 100)
      || event.data.currency !== "KES"
    ) {
      console.error("Paystack payment amount or currency did not match the billing payment.");
      return Response.json({ error: "Payment details do not match the billing request." }, { status: 400 });
    }
    const { data: applied, error: applyError } = await admin.rpc("apply_platform_billing_payment", {
      p_reference: reference,
    });
    if (applyError || applied !== true) {
      console.error("Could not apply platform billing payment:", applyError?.message ?? "Payment is no longer pending.");
      return Response.json({ error: "Could not apply successful payment." }, { status: 500 });
    }
    return Response.json({ received: true });
  }

  if (reference.startsWith("KM_")) {
    if (eventName === "charge.failed") {
      const { error } = await admin
        .from("marketplace_orders")
        .update({ status: "cancelled" })
        .eq("paystack_reference", reference)
        .eq("status", "pending");
      if (error) {
        console.error("Could not record failed marketplace payment:", error.message);
        return Response.json({ error: "Could not record payment status." }, { status: 500 });
      }
      return Response.json({ received: true });
    }
    if (eventName !== "charge.success") {
      return Response.json({ received: true });
    }
    if (event.data.status !== "success") {
      return Response.json({ error: "Payment is not successful." }, { status: 400 });
    }

    const { data: order, error: orderError } = await admin
      .from("marketplace_orders")
      .select("id,status")
      .eq("paystack_reference", reference)
      .maybeSingle();
    if (orderError) {
      console.error("Could not find Paystack marketplace order:", orderError.message);
      return Response.json({ error: "Could not verify payment order." }, { status: 500 });
    }
    if (!order) {
      return Response.json({ error: "Payment order was not found." }, { status: 404 });
    }
    if (order.status !== "pending") {
      return order.status === "cancelled"
        ? Response.json({ error: "The marketplace order is no longer payable." }, { status: 409 })
        : Response.json({ received: true });
    }
    const { data: items, error: itemsError } = await admin
      .from("marketplace_order_items")
      .select("quantity,unit_price_kes,transport_price_kes")
      .eq("order_id", order.id);
    if (itemsError || !items?.length) {
      console.error("Could not load marketplace order items:", itemsError?.message);
      return Response.json({ error: "Could not verify payment order." }, { status: 500 });
    }
    const amountMinor = Math.round(items.reduce(
      (total, item) =>
        total + Number(item.unit_price_kes) * item.quantity + Number(item.transport_price_kes),
      0,
    ) * 100);
    if (
      typeof event.data.amount !== "number"
      || event.data.amount !== amountMinor
      || event.data.currency !== "KES"
    ) {
      console.error("Paystack payment amount or currency did not match the marketplace order.");
      return Response.json({ error: "Payment details do not match the order." }, { status: 400 });
    }
    const { data: updatedOrder, error: updateError } = await admin
      .from("marketplace_orders")
      .update({ status: "paid", paid_at: new Date().toISOString() })
      .eq("id", order.id)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();
    if (updateError) {
      console.error("Could not mark marketplace order paid:", updateError.message);
      return Response.json({ error: "Could not record successful payment." }, { status: 500 });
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
    return Response.json({ received: true });
  }

  if (eventName === "charge.failed") {
    const { error } = await admin
      .from("product_orders")
      .update({ status: "failed" })
      .eq("reference", reference)
      .eq("status", "pending");
    if (error) {
      console.error("Could not record failed Paystack payment:", error.message);
      return Response.json({ error: "Could not record payment status." }, { status: 500 });
    }
    return Response.json({ received: true });
  }

  if (eventName !== "charge.success") {
    return Response.json({ received: true });
  }
  if (event.data.status !== "success") {
    return Response.json({ error: "Payment is not successful." }, { status: 400 });
  }

  const { data: order, error: orderError } = await admin
    .from("product_orders")
    .select("reference,amount_minor,currency,status")
    .eq("reference", reference)
    .maybeSingle();
  if (orderError) {
    console.error("Could not find Paystack order:", orderError.message);
    return Response.json({ error: "Could not verify payment order." }, { status: 500 });
  }
  if (!order) {
    return Response.json({ error: "Payment order was not found." }, { status: 404 });
  }
  if (order.status === "paid") return Response.json({ received: true });
  if (
    typeof event.data.amount !== "number"
    || event.data.amount !== order.amount_minor
    || event.data.currency !== order.currency
  ) {
    console.error("Paystack payment amount or currency did not match the stored order.");
    return Response.json({ error: "Payment details do not match the order." }, { status: 400 });
  }

  const { data: updatedOrder, error: updateError } = await admin
    .from("product_orders")
    .update({ status: "paid", paid_at: new Date().toISOString() })
    .eq("reference", reference)
    .eq("status", "pending")
    .select("reference")
    .maybeSingle();
  if (updateError) {
    console.error("Could not mark Paystack order paid:", updateError.message);
    return Response.json({ error: "Could not record successful payment." }, { status: 500 });
  }
  if (!updatedOrder) {
    const { data: currentOrder, error: reloadError } = await admin
      .from("product_orders")
      .select("status")
      .eq("reference", reference)
      .maybeSingle();
    if (reloadError || currentOrder?.status !== "paid") {
      return Response.json({ error: "Could not confirm payment status." }, { status: 409 });
    }
  }

  return Response.json({ received: true });
}
