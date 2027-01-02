import "server-only";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function getSecretKey() {
  const secretKey = process.env.PAYSTACK_SECRET_KEY;
  if (!secretKey) throw new Error("Paystack is not configured on the server.");
  return secretKey;
}

export class PaystackRequestError extends Error {
  constructor(
    message: string,
    readonly httpStatus: number,
    readonly paystackStatus: boolean | null,
  ) {
    super(message);
    this.name = "PaystackRequestError";
  }
}

export async function paystackRequest<T>(
  path: string,
  options: { method?: "GET" | "POST"; body?: Record<string, unknown> } = {},
): Promise<T> {
  const response = await fetch(`https://api.paystack.co${path}`, {
    method: options.method ?? "GET",
    headers: {
      Authorization: `Bearer ${getSecretKey()}`,
      "Content-Type": "application/json",
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
    cache: "no-store",
  });
  let result: unknown;
  try {
    result = await response.json();
  } catch {
    throw new Error("Paystack returned an unreadable response.");
  }
  if (!isRecord(result)) {
    throw new Error("Paystack returned an invalid response.");
  }
  if (
    !response.ok
    || result.status !== true
    || (!isRecord(result.data) && !Array.isArray(result.data))
  ) {
    throw new PaystackRequestError(
      typeof result.message === "string"
        ? result.message
        : "Paystack could not complete the request.",
      response.status,
      typeof result.status === "boolean" ? result.status : null,
    );
  }
  return result.data as T;
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "The payment request could not be completed.";
}
