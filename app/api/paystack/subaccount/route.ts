import { createClient } from "@/lib/supabase-server";
import { createAdminClient } from "@/lib/supabase-admin";
import { errorMessage, PaystackRequestError } from "@/lib/paystack";
import { ensurePaystackSubaccount } from "@/lib/paystack-subaccount";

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
    return Response.json({ error: "Sign in before saving payout details." }, { status: 401 });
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
  const [{ data: shop, error: shopError }, { data: profile, error: profileError }] = await Promise.all([
    admin.from("shops").select("owner_id").eq("id", shopId).maybeSingle(),
    admin.from("profiles").select("role").eq("id", authData.user.id).maybeSingle(),
  ]);
  if (shopError || profileError) {
    return Response.json({ error: shopError?.message ?? profileError?.message }, { status: 500 });
  }
  if (!shop || (shop.owner_id !== authData.user.id && profile?.role !== "super_admin")) {
    return Response.json({ error: "You cannot create a payout account for this shop." }, { status: 403 });
  }

  try {
    const subaccountCode = await ensurePaystackSubaccount(shopId);
    return Response.json({ subaccountCode }, { status: 201 });
  } catch (error) {
    const status = error instanceof PaystackRequestError && error.paystackStatus === false
      ? 400
      : 502;
    return Response.json({ error: errorMessage(error) }, { status });
  }
}
