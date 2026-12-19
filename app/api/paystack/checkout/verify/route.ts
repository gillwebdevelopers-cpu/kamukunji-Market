import { createAdminClient } from "@/lib/supabase-admin";
import { createClient } from "@/lib/supabase-server";
import { errorMessage, paystackRequest } from "@/lib/paystack";

type VerifiedTransaction = {
  reference?: string;
  status?: string;
  amount?: number;
  currency?: string;
};

export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    return Response.json({ error: "Sign in to verify your payment." }, { status: 401 });
  }

  const reference = new URL(request.url).searchParams.get("reference");
  if (!reference || !/^KM-[0-9a-f-]{36}$/i.test(reference)) {
    return Response.json({ error: "A valid payment reference is required." }, { status: 400 });
  }

  const admin = createAdminClient();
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
