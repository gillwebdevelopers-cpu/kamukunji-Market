"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { supabase } from "@/lib/supabase";

type AuthFormProps = {
  mode: "login" | "signup";
};

type AccountRole = "buyer" | "buyer_seller";
const EXISTING_ACCOUNT_MESSAGE =
  "An account with this email already exists. Please sign in instead.";

function getSafeReturnPath() {
  const next = new URLSearchParams(window.location.search).get("next");
  return next?.startsWith("/") && !next.startsWith("//") ? next : null;
}

function getErrorMessage(error: unknown): string {
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }

  try {
    return JSON.stringify(error) ?? String(error);
  } catch {
    return String(error);
  }
}

function isExistingAccountError(error: unknown) {
  if (typeof error !== "object" || error === null) return false;
  const details = error as { code?: unknown; status?: unknown; message?: unknown };
  return (
    details.code === "email_exists" ||
    details.code === "user_already_exists" ||
    details.code === "conflict" ||
    details.status === 409 ||
    (typeof details.message === "string" &&
      /user already registered|email already exists|email already registered/i.test(details.message))
  );
}

export default function AuthForm({ mode }: AuthFormProps) {
  const router = useRouter();
  const isSignup = mode === "signup";
  const [role, setRole] = useState<AccountRole>("buyer");
  const [privacyConsent, setPrivacyConsent] = useState(false);
  const [error, setError] = useState("");
  const [emailAlreadyRegistered, setEmailAlreadyRegistered] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setEmailAlreadyRegistered(false);
    setMessage("");
    setBusy(true);

    const formData = new FormData(event.currentTarget);
    const email = String(formData.get("email") ?? "").trim();
    const password = String(formData.get("password") ?? "");

    try {
      if (isSignup) {
        const fullName = String(formData.get("full_name") ?? "").trim();
        const phoneNumber = String(formData.get("phone_number") ?? "").trim();
        const deliveryCounty = String(formData.get("delivery_county") ?? "").trim();
        const deliveryTown = String(formData.get("delivery_town") ?? "").trim();
        if (!privacyConsent) throw new Error("Accept the privacy and data handling notice to create an account.");
        const { data, error: signUpError } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              full_name: fullName,
              phone_number: phoneNumber,
              role,
              delivery_county: deliveryCounty,
              delivery_town: deliveryTown,
              privacy_consent: true,
            },
          },
        });

        if (signUpError) {
          if (isExistingAccountError(signUpError)) {
            setError(EXISTING_ACCOUNT_MESSAGE);
            setEmailAlreadyRegistered(true);
            return;
          }
          throw signUpError;
        }
        if (data.user?.identities?.length === 0) {
          setError(EXISTING_ACCOUNT_MESSAGE);
          setEmailAlreadyRegistered(true);
          return;
        }

        if (data.session && data.user) {
          const { error: profileError } = await supabase.from("profiles").upsert(
            {
              id: data.user.id,
              full_name: fullName,
              phone_number: phoneNumber,
              role,
              delivery_county: deliveryCounty,
              delivery_town: deliveryTown,
              privacy_consent_at: new Date().toISOString(),
            },
            { onConflict: "id" },
          );
          if (profileError) throw profileError;
          router.push(getSafeReturnPath() ?? (role === "buyer_seller" ? "/onboarding/shop" : "/dashboard"));
          return;
        }

        setMessage(
          "Check your email to confirm your account. Your profile details will be saved when you sign in.",
        );
        return;
      }

      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (signInError) throw signInError;

      const metadata = data.user.user_metadata;
      const { data: existingProfile, error: existingProfileError } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", data.user.id)
        .maybeSingle();
      if (existingProfileError) throw existingProfileError;
      const accountRole =
        existingProfile?.role ??
        (metadata.role === "buyer_seller" ? "buyer_seller" : "buyer");
      const { error: profileError } = await supabase.from("profiles").upsert(
        {
          id: data.user.id,
          full_name: String(metadata.full_name ?? ""),
          phone_number: String(metadata.phone_number ?? ""),
          role: accountRole,
          delivery_county: String(metadata.delivery_county ?? ""),
          delivery_town: String(metadata.delivery_town ?? ""),
          privacy_consent_at: metadata.privacy_consent ? new Date().toISOString() : null,
        },
        { onConflict: "id" },
      );
      if (profileError) throw profileError;

      router.push("/");
    } catch (submitError) {
      console.error("Authentication request failed:", submitError);
      if (isSignup && isExistingAccountError(submitError)) {
        setError(EXISTING_ACCOUNT_MESSAGE);
        setEmailAlreadyRegistered(true);
      } else {
        setError(getErrorMessage(submitError));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex flex-1 items-center justify-center bg-[#f7f5ef] px-5 py-12">
      <section className="w-full max-w-lg rounded-lg border border-[#e9e4d8] bg-white p-7 shadow-sm sm:p-10">
        <Link href="/" className="text-sm font-bold tracking-wide text-[#176b45]">
          KAMUKUNJI MARKET
        </Link>
        <p className="mt-8 text-sm font-semibold uppercase tracking-[0.18em] text-[#c36c37]">
          {isSignup ? "Join the marketplace" : "Welcome back"}
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#20251f]">
          {isSignup ? "Create your account" : "Sign in"}
        </h1>
        <p className="mt-2 text-sm leading-6 text-[#68716a]">
          {isSignup
            ? "Shop Kamukunji, or bring your stall online."
            : "Sign in to continue to your Kamukunji Market account."}
        </p>

        <form className="mt-8 space-y-5" onSubmit={handleSubmit}>
          {isSignup && (
            <>
              <label className="block text-sm font-medium text-[#343c36]">
                Full name
                <input
                  required
                  name="full_name"
                  autoComplete="name"
                  className="mt-2 w-full rounded-lg border border-[#deded6] px-4 py-3 outline-none focus:border-[#176b45]"
                  placeholder="Your full name"
                />
              </label>
              <label className="block text-sm font-medium text-[#343c36]">
                Phone number
                <input
                  required
                  name="phone_number"
                  type="tel"
                  autoComplete="tel"
                  className="mt-2 w-full rounded-lg border border-[#deded6] px-4 py-3 outline-none focus:border-[#176b45]"
                  placeholder="+254 7XX XXX XXX"
                />
              </label>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-medium text-[#343c36]">
                  Delivery county
                  <input
                    required
                    name="delivery_county"
                    autoComplete="address-level1"
                    className="mt-2 w-full border border-[#deded6] px-4 py-3 outline-none focus:border-[#F59E0B]"
                    placeholder="e.g. Nakuru"
                  />
                </label>
                <label className="block text-sm font-medium text-[#343c36]">
                  Delivery town
                  <input
                    required
                    name="delivery_town"
                    autoComplete="address-level2"
                    className="mt-2 w-full border border-[#deded6] px-4 py-3 outline-none focus:border-[#F59E0B]"
                    placeholder="e.g. Naivasha"
                  />
                </label>
              </div>
              <fieldset>
                <legend className="mb-2 text-sm font-medium text-[#343c36]">
                  How will you use Kamukunji Market?
                </legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  {([
                    ["buyer", "Buyer", "Browse and buy from local stalls."],
                    [
                      "buyer_seller",
                      "Buyer & Seller",
                      "Shop the market and create your storefront.",
                    ],
                  ] as const).map(([value, title, detail]) => (
                    <label
                      key={value}
                      className={`cursor-pointer rounded-lg border p-4 ${
                        role === value
                          ? "border-[#176b45] bg-[#f1f8f3]"
                          : "border-[#deded6]"
                      }`}
                    >
                      <input
                        className="sr-only"
                        type="radio"
                        name="role"
                        value={value}
                        checked={role === value}
                        onChange={() => setRole(value)}
                      />
                      <span className="block text-sm font-semibold text-[#20251f]">
                        {title}
                      </span>
                      <span className="mt-1 block text-xs leading-5 text-[#68716a]">
                        {detail}
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="flex items-start gap-3 border border-slate-200 bg-slate-50 p-3 text-sm leading-5 text-slate-700">
                <input
                  required
                  type="checkbox"
                  checked={privacyConsent}
                  onChange={(event) => setPrivacyConsent(event.target.checked)}
                  className="mt-1 h-4 w-4 accent-amber-500"
                />
                <span>
                  I consent to the handling of my account and delivery details to operate
                  Kamukunji Market, process orders, and coordinate parcel delivery.
                </span>
              </label>
            </>
          )}

          <label className="block text-sm font-medium text-[#343c36]">
            Email address
            <input
              required
              name="email"
              type="email"
              autoComplete="email"
              className="mt-2 w-full rounded-lg border border-[#deded6] px-4 py-3 outline-none focus:border-[#176b45]"
              placeholder="you@example.com"
            />
          </label>
          <label className="block text-sm font-medium text-[#343c36]">
            Password
            <input
              required
              name="password"
              type="password"
              autoComplete={isSignup ? "new-password" : "current-password"}
              minLength={8}
              className="mt-2 w-full rounded-lg border border-[#deded6] px-4 py-3 outline-none focus:border-[#176b45]"
              placeholder="At least 8 characters"
            />
          </label>

          {error && (
            <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </p>
          )}
          {emailAlreadyRegistered && (
            <Link href="/login" className="block text-sm font-semibold text-[#176b45] hover:underline">
              Sign in instead
            </Link>
          )}
          {message && (
            <p role="status" className="rounded-lg bg-green-50 px-4 py-3 text-sm text-green-800">
              {message}
            </p>
          )}
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-lg bg-[#176b45] px-5 py-3.5 font-semibold text-white transition hover:bg-[#115638] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy ? "Please wait…" : isSignup ? "Create account" : "Sign in"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-[#68716a]">
          {isSignup ? "Already have an account?" : "New to Kamukunji Market?"}{" "}
          <Link
            className="font-semibold text-[#176b45] hover:underline"
            href={isSignup ? "/login" : "/signup"}
          >
            {isSignup ? "Sign in" : "Create an account"}
          </Link>
        </p>
      </section>
    </main>
  );
}
