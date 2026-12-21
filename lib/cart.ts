export type CartLine = { productId: string; quantity: number; transportPriceKes: number };

const cartKey = "kamukunji-market-cart";

export function readCart(): CartLine[] {
  try {
    const stored = window.localStorage.getItem(cartKey);
    if (!stored) return [];
    const value: unknown = JSON.parse(stored);
    if (!Array.isArray(value)) return [];
    return value.filter((line): line is CartLine =>
      typeof line?.productId === "string"
      && Number.isInteger(line.quantity)
      && line.quantity > 0
      && Number.isFinite(line.transportPriceKes)
      && line.transportPriceKes >= 0,
    );
  } catch {
    return [];
  }
}

export function writeCart(lines: CartLine[]) {
  window.localStorage.setItem(cartKey, JSON.stringify(lines));
  window.dispatchEvent(new Event("kamukunji-cart-updated"));
}

export function addCartLine(productId: string) {
  const cart = readCart();
  const existing = cart.find((line) => line.productId === productId);
  if (existing) existing.quantity += 1;
  else cart.push({ productId, quantity: 1, transportPriceKes: 0 });
  writeCart(cart);
}
