"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import ShopLocationPicker, { type ShopCoordinate } from "@/components/ShopLocationPicker";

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

export default function ShopOnboardingForm() {
  const router = useRouter();
  const [userId, setUserId] = useState("");
  const [backgroundColor, setBackgroundColor] = useState("#FFFFFF");
  const [textColor, setTextColor] = useState("#0B192C");
  const [location, setLocation] = useState<ShopCoordinate | null>(null);
  const [heroBanner, setHeroBanner] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    async function checkAccount() {
      try {
        const { data, error: authError } = await supabase.auth.getSession();
        if (authError) throw authError;
        if (!data.session?.user) {
          router.replace("/login");
          return;
        }

        const { data: profile, error: profileError } = await supabase
          .from("profiles")
          .select("role")
          .eq("id", data.session.user.id)
          .maybeSingle();
        if (profileError) throw profileError;
        if (!active) return;
        if (profile?.role !== "buyer_seller") {
          router.replace("/dashboard");
          return;
        }
        setUserId(data.session.user.id);
      } catch (checkError) {
        if (active) {
          setError(
            checkError instanceof Error
              ? checkError.message
              : "Could not verify your account.",
          );
        }
      }
    }

    void checkAccount();
    return () => {
      active = false;
    };
  }, [router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);

    const formData = new FormData(event.currentTarget);
    const shopName = String(formData.get("shop_name") ?? "").trim();
    const slugBase =
      shopName
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "kamukunji-shop";

    try {
      if (!userId) throw new Error("Please sign in before creating your shop.");

      let heroBannerUrl: string | null = null;
      if (heroBanner) {
        const path = `${userId}/${crypto.randomUUID()}-${heroBanner.name.replace(/[^a-zA-Z0-9._-]/g, "-")}`;
        const { error: uploadError } = await supabase.storage
          .from("product-images")
          .upload(path, heroBanner, { contentType: heroBanner.type, upsert: false });
        if (uploadError) throw uploadError;
        heroBannerUrl = supabase.storage.from("product-images").getPublicUrl(path).data.publicUrl;
      }

      let createdSlug = "";
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const slug = attempt === 0 ? slugBase : `${slugBase}-${attempt + 1}`;
        const { data: existing, error: lookupError } = await supabase
          .from("shops")
          .select("id")
          .eq("slug", slug)
          .maybeSingle();
        if (lookupError) throw lookupError;
        if (existing) continue;

        const { data: createdShop, error: createError } = await supabase.rpc(
          "create_shop_with_free_trial",
          {
            p_name: shopName,
            p_slug: slug,
            p_street: String(formData.get("street") ?? "").trim(),
            p_building_name: String(formData.get("building_name") ?? "").trim(),
            p_floor_number: String(formData.get("floor_number") ?? "").trim(),
            p_stall_number: String(formData.get("stall_number") ?? "").trim(),
            p_theme_config: { backgroundColor, textColor, accentColor: textColor },
          },
        );
        if (!createError) {
          createdSlug = createdShop[0]?.slug ?? "";
          break;
        }
        if (createError.code !== "23505") throw createError;
      }

      if (!createdSlug) {
        throw new Error("Could not reserve a unique shop URL. Please try again.");
      }

      const { error: detailsError } = await supabase
        .from("shops")
        .update({
          hero_banner_url: heroBannerUrl,
          whatsapp_number: String(formData.get("whatsapp_number") ?? "").trim(),
          map_latitude: location?.latitude ?? null,
          map_longitude: location?.longitude ?? null,
        })
        .eq("slug", createdSlug);
      if (detailsError) {
        throw new Error(`Your shop was created, but its storefront details could not be saved: ${detailsError.message}. You can finish setup from the dashboard.`);
      }
      router.push("/dashboard");
    } catch (submitError) {
      console.error("Shop creation failed:", submitError);
      setError(getErrorMessage(submitError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#f7f5ef] px-5 py-12">
      <div className="mx-auto max-w-3xl">
        <Link href="/" className="text-sm font-bold tracking-wide text-[#176b45]">
          KAMUKUNJI MARKET
        </Link>
        <div className="mt-10 rounded-lg border border-[#e9e4d8] bg-white p-7 shadow-sm sm:p-10">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[#c36c37]">
            Seller onboarding
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#20251f]">
            Set up your storefront
          </h1>
          <p className="mt-2 text-sm leading-6 text-[#68716a]">
            Add the exact location of your stall and give your digital shop its own look.
          </p>

          <form className="mt-8 space-y-8" onSubmit={handleSubmit}>
            <section className="space-y-5">
              <h2 className="text-lg font-semibold text-[#20251f]">Your shop</h2>
              <label className="block text-sm font-medium text-[#343c36]">
                Shop name
                <input
                  required
                  name="shop_name"
                  minLength={2}
                  className="mt-2 w-full rounded-lg border border-[#deded6] px-4 py-3 outline-none focus:border-[#176b45]"
                  placeholder="e.g. Wanjiku Textiles"
                />
              </label>
            </section>

            <section className="space-y-5">
              <div>
                <h2 className="text-lg font-semibold text-[#20251f]">
                  Kamukunji Market location
                </h2>
                <p className="mt-1 text-sm text-[#68716a]">
                  These details help buyers find your physical stall.
                </p>
              </div>
              <div className="grid gap-5 sm:grid-cols-2">
                {[
                  ["street", "Street"],
                  ["building_name", "Building name"],
                  ["floor_number", "Floor number"],
                  ["stall_number", "Stall number"],
                ].map(([name, label]) => (
                  <label key={name} className="block text-sm font-medium text-[#343c36]">
                    {label}
                    <input
                      required
                      name={name}
                      className="mt-2 w-full rounded-lg border border-[#deded6] px-4 py-3 outline-none focus:border-[#176b45]"
                      placeholder={label}
                    />
                  </label>
                ))}
              </div>
              <ShopLocationPicker value={location} onChange={setLocation} />
            </section>

            <section className="space-y-5">
              <div>
                <h2 className="text-lg font-semibold text-[#20251f]">Storefront theme</h2>
                <p className="mt-1 text-sm text-[#68716a]">
                  Choose the background and text color for your shop.
                </p>
              </div>
              <div className="grid gap-5 sm:grid-cols-2">
                {[
                  {
                    label: "Background color",
                    color: backgroundColor,
                    setColor: setBackgroundColor,
                  },
                  {
                    label: "Text color",
                    color: textColor,
                    setColor: setTextColor,
                  },
                ].map(({ label, color, setColor }) => (
                  <label
                    key={label}
                    className="flex items-center justify-between rounded-lg border border-[#deded6] px-4 py-3 text-sm font-medium text-[#343c36]"
                  >
                    {label}
                    <input
                      aria-label={label}
                      type="color"
                      value={color}
                      onChange={(event) => setColor(event.target.value)}
                      className="h-10 w-14 cursor-pointer rounded border-0 bg-transparent"
                    />
                  </label>
                ))}
              </div>
            </section>

            <section className="space-y-5">
              <h2 className="text-lg font-semibold text-[#20251f]">Storefront media &amp; contact</h2>
              <label className="block text-sm font-medium text-[#343c36]">
                Hero banner image
                <input
                  type="file"
                  accept="image/*"
                  onChange={(event) => {
                    const file = event.target.files?.[0] ?? null;
                    if (file && (!file.type.startsWith("image/") || file.size > 10 * 1024 * 1024)) {
                      setError("Choose an image no larger than 10 MB.");
                      setHeroBanner(null);
                      event.target.value = "";
                      return;
                    }
                    setError("");
                    setHeroBanner(file);
                  }}
                  className="mt-2 block w-full rounded-lg border border-[#deded6] px-4 py-3"
                />
              </label>
              <label className="block text-sm font-medium text-[#343c36]">
                WhatsApp number
                <input
                  type="tel"
                  name="whatsapp_number"
                  className="mt-2 w-full rounded-lg border border-[#deded6] px-4 py-3"
                  placeholder="0712 345 678 or +254 712 345 678"
                />
              </label>
            </section>

            {error && (
              <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={busy || !userId}
              className="w-full rounded-lg bg-[#176b45] px-5 py-3.5 font-semibold text-white transition hover:bg-[#115638] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
            >
              {busy ? "Creating storefront…" : "Create my storefront"}
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
