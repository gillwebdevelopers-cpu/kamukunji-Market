import { createClient } from "@/lib/supabase-server";
import { createAdminClient } from "@/lib/supabase-admin";
import { errorMessage, paystackRequest } from "@/lib/paystack";

type CheckoutResult = {
  authorization_url?: string;
};

type CheckoutItem = {
  productId: string;
  quantity: number;
  transportPriceKes: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

function parseCheckoutItems(value: unknown): CheckoutItem[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > 100) return null;
  const items: CheckoutItem[] = [];
  const productIds = new Set<string>();
  for (const candidate of value) {
    if (!isRecord(candidate)) return null;
    const { productId, quantity, transportPriceKes } = candidate;
    if (
      typeof productId !== "string"
      || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(productId)
      || !Number.isSafeInteger(quantity)
      || Number(quantity) < 1
      || Number(quantity) > 10000
      || typeof transportPriceKes !== "number"
      || !Number.isFinite(transportPriceKes)
      || transportPriceKes < 0
      || productIds.has(productId)
    ) {
      return null;
    }
    productIds.add(productId);
    items.push({ productId, quantity: Number(quantity), transportPriceKes });
  }
  return items;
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
  if (!isRecord(input)) {
    return Response.json({ error: "Send valid JSON checkout details." }, { status: 400 });
  }
  const items = parseCheckoutItems(input.items);
  const deliveryCounty = typeof input.deliveryCounty === "string" ? input.deliveryCounty.trim() : "";
  const deliveryTown = typeof input.deliveryTown === "string" ? input.deliveryTown.trim() : "";
  const deliverySubCounty =
    typeof input.deliverySubCounty === "string" ? input.deliverySubCounty.trim() : "";
  if (!items) {
    return Response.json({ error: "Choose valid products and quantities for checkout." }, { status: 400 });
  }
  if (!deliveryCounty || !deliveryTown || deliveryCounty.length > 100 || deliveryTown.length > 100) {
    return Response.json({ error: "Enter a valid delivery county and town." }, { status: 400 });
  }

  const admin = createAdminClient();
  const productIds = items.map((item) => item.productId);
  const { data: products, error: productsError } = await admin
    .from("products")
    .select("id,shop_id,retail_price,verification_status,in_stock")
    .in("id", productIds);
  if (productsError) {
    return Response.json({ error: productsError.message }, { status: 500 });
  }
  const productById = new Map((products ?? []).map((product) => [product.id, product]));
  if (productById.size !== items.length) {
    return Response.json({ error: "A product in your cart is no longer available." }, { status: 409 });
  }
  for (const item of items) {
    const product = productById.get(item.productId);
    if (!product || product.verification_status !== "approved") {
      return Response.json({ error: "A product in your cart is not available for purchase." }, { status: 409 });
    }
    if (!product.in_stock) {
      return Response.json({ error: "A product in your cart is out of stock." }, { status: 409 });
    }
  }

  const shopIds = [...new Set((products ?? []).map((product) => product.shop_id))];
  const [{ data: shops, error: shopsError }, { data: settings, error: settingsError }] =
    await Promise.all([
      admin.from("shops").select("id,paystack_subaccount_code").in("id", shopIds),
      admin.from("platform_settings").select("platform_commission_percent").eq("id", 1).maybeSingle(),
    ]);
  if (shopsError) {
    return Response.json({ error: shopsError.message }, { status: 500 });
  }
  if (settingsError) {
    return Response.json({ error: settingsError.message }, { status: 500 });
  }
  const shopById = new Map((shops ?? []).map((shop) => [shop.id, shop]));
  if (
    shopById.size !== shopIds.length
    || shopIds.some((shopId) => !shopById.get(shopId)?.paystack_subaccount_code)
  ) {
    return Response.json(
      { error: "Every stall in this order must have an approved Paystack payout account." },
      { status: 409 },
    );
  }
  const commissionPercent = Number(settings?.platform_commission_percent);
  if (!Number.isFinite(commissionPercent) || commissionPercent < 0 || commissionPercent > 100) {
    return Response.json({ error: "The platform payment commission is not configured correctly." }, { status: 500 });
  }

  const { data: rateRows, error: ratesError } = await admin
    .from("product_transport_rates")
    .select("product_id,county,sub_county,town,price_kes")
    .in("product_id", productIds);
  if (ratesError) {
    return Response.json({ error: ratesError.message }, { status: 500 });
  }
  for (const item of items) {
    const applicableRates = (rateRows ?? []).filter((rate) =>
      rate.product_id === item.productId
      && rate.county.toLocaleLowerCase() === deliveryCounty.toLocaleLowerCase()
      && rate.town.toLocaleLowerCase() === deliveryTown.toLocaleLowerCase()
      && (!deliverySubCounty
        || rate.sub_county.toLocaleLowerCase() === deliverySubCounty.toLocaleLowerCase()),
    );
    const availableFees = [...new Set(applicableRates.map((rate) =>
      Math.round(Number(rate.price_kes) * 100),
    ))];
    const requestedFee = Math.round(item.transportPriceKes * 100);
    if (availableFees.length === 1 && requestedFee === 0) {
      item.transportPriceKes = availableFees[0] / 100;
    } else if (availableFees.length > 0 && !availableFees.includes(requestedFee)) {
      return Response.json(
        { error: "A transport fee no longer matches the selected delivery route. Review your cart." },
        { status: 409 },
      );
    } else if (availableFees.length > 1 && requestedFee === 0) {
      return Response.json(
        { error: "Choose a transport route in your cart before paying." },
        { status: 409 },
      );
    }
  }

  const { data: orderId, error: orderError } = await supabase.rpc("create_marketplace_order", {
    p_items: items.map(({ productId, quantity, transportPriceKes }) => ({
      productId,
      quantity,
      transportPriceKes,
    })),
    p_delivery_county: deliveryCounty,
    p_delivery_town: deliveryTown,
  });
  if (orderError || typeof orderId !== "string") {
    return Response.json({ error: orderError?.message ?? "Could not create your checkout order." }, { status: 500 });
  }

  async function cancelPendingOrder() {
    const { error } = await admin
      .from("marketplace_orders")
      .update({ status: "cancelled" })
      .eq("id", orderId)
      .eq("status", "pending");
    if (error) {
      console.error("Could not cancel incomplete Paystack checkout:", error.message);
    }
  }

  const { data: orderItems, error: orderItemsError } = await admin
    .from("marketplace_order_items")
    .select("shop_id,quantity,unit_price_kes,transport_price_kes")
    .eq("order_id", orderId);
  if (orderItemsError || !orderItems?.length) {
    await cancelPendingOrder();
    return Response.json({ error: orderItemsError?.message ?? "Could not calculate the order total." }, { status: 500 });
  }

  const totalKes = orderItems.reduce(
    (total, item) =>
      total + Number(item.unit_price_kes) * item.quantity + Number(item.transport_price_kes),
    0,
  );
  const amountMinor = Math.round(totalKes * 100);
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    await cancelPendingOrder();
    return Response.json({ error: "The order has an invalid payment total." }, { status: 500 });
  }

  const reference = `KM_${Date.now()}_${orderId.slice(0, 8)}`;
  const { data: savedOrder, error: referenceError } = await admin
    .from("marketplace_orders")
    .update({ paystack_reference: reference })
    .eq("id", orderId)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();
  if (referenceError || !savedOrder) {
    await cancelPendingOrder();
    return Response.json(
      { error: referenceError?.message ?? "The checkout order is no longer pending." },
      { status: 500 },
    );
  }

  const shopTotals = new Map<string, number>();
  for (const item of orderItems) {
    shopTotals.set(
      item.shop_id,
      (shopTotals.get(item.shop_id) ?? 0)
        + Number(item.unit_price_kes) * item.quantity
        + Number(item.transport_price_kes),
    );
  }
  const sellerSharePercent = 100 - commissionPercent;
  let allocatedShare = 0;
  const shopTotalsEntries = [...shopTotals.entries()];
  const subaccounts = shopTotalsEntries.map(([shopId, subtotalKes], index) => {
    const share = index === shopTotalsEntries.length - 1
      ? Number((sellerSharePercent - allocatedShare).toFixed(2))
      : Math.floor((subtotalKes / totalKes) * sellerSharePercent * 100) / 100;
    allocatedShare += share;
    return {
      subaccount: shopById.get(shopId)!.paystack_subaccount_code!,
      share,
    };
  });
  const split = subaccounts.length > 1
    ? {
        type: "percentage",
        currency: "KES",
        subaccounts,
        bearer_type: "account",
      }
    : undefined;
  const singleSellerSubaccount = subaccounts[0]?.subaccount;
  const commissionMinor = Math.round(amountMinor * commissionPercent / 100);
  const callbackUrl = new URL("/payment/callback", request.url).toString();

  try {
    const checkout = await paystackRequest<CheckoutResult>("/transaction/initialize", {
      method: "POST",
      body: {
        email: authData.user.email,
        amount: amountMinor,
        currency: "KES",
        channels: ["mobile_money", "card"],
        reference,
        callback_url: callbackUrl,
        metadata: {
          order_id: orderId,
          buyer_id: authData.user.id,
        },
        ...(split
          ? { split }
          : {
              subaccount: singleSellerSubaccount,
              ...(commissionMinor > 0 ? { transaction_charge: commissionMinor } : {}),
              bearer: "subaccount",
            }),
      },
    });
    if (!checkout.authorization_url) {
      throw new Error("Paystack did not return a checkout link.");
    }
    return Response.json({
      authorization_url: checkout.authorization_url,
      reference,
    });
  } catch (checkoutError) {
    await cancelPendingOrder();
    return Response.json({ error: errorMessage(checkoutError) }, { status: 502 });
  }
}
