"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";

const categories = [
  "Utensils & Kitchenware",
  "Household Plastics",
  "Carpets & Beddings",
  "Footwear & Bags",
  "Electronics",
  "Hardware & Jua Kali",
  "Cosmetics & Hair",
  "Baby Items & Toys",
];

type ShopOption = { id: string; name: string };

export default function ProductUploadForm() {
  const router = useRouter();
  const [userId, setUserId] = useState("");
  const [shop, setShop] = useState<ShopOption | null>(null);
  const [photos, setPhotos] = useState<File[]>([]);
  const [photoPreviews, setPhotoPreviews] = useState<string[]>([]);
  const photoPreviewsRef = useRef<string[]>([]);
  const [specifications, setSpecifications] = useState<Array<{ key: string; value: string }>>([]);
  const [transportRates, setTransportRates] = useState<Array<{
    county: string;
    subCounty: string;
    town: string;
    priceKes: string;
  }>>([]);
  const [video, setVideo] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function checkSeller() {
      const { data: authData, error: authError } = await supabase.auth.getSession();
      if (authError) throw authError;
      if (!authData.session?.user) {
        router.replace("/login");
        return;
      }

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", authData.session.user.id)
        .maybeSingle();
      if (profileError) throw profileError;
      if (profile?.role !== "buyer_seller" && profile?.role !== "super_admin") {
        router.replace("/dashboard");
        return;
      }

      const { data: shopData, error: shopError } = await supabase
        .from("shops")
        .select("id,name")
        .eq("owner_id", authData.session.user.id)
        .limit(1)
        .maybeSingle();
      if (shopError) throw shopError;
      if (!active) return;

      if (!shopData) {
        router.replace("/onboarding/shop");
        return;
      }
      setUserId(authData.session.user.id);
      setShop(shopData as ShopOption);
      setLoading(false);
    }

    checkSeller().catch((checkError: unknown) => {
      if (active) {
        setError(
          checkError instanceof Error
            ? checkError.message
            : "Could not verify your seller account.",
        );
        setLoading(false);
      }
    });

    return () => {
      active = false;
    };
  }, [router]);

  useEffect(() => () => {
    photoPreviewsRef.current.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  function choosePhotos(files: FileList | null) {
    const selected = Array.from(files ?? []);
    photoPreviewsRef.current.forEach((url) => URL.revokeObjectURL(url));
    photoPreviewsRef.current = [];
    if (selected.length > 5) {
      setError("Choose between 1 and 5 product photos.");
      setPhotos([]);
      setPhotoPreviews([]);
      return;
    }
    if (selected.some((file) => !file.type.startsWith("image/"))) {
      setError("Only image files can be used as product photos.");
      setPhotos([]);
      setPhotoPreviews([]);
      return;
    }
    setError("");
    const previews = selected.map((photo) => URL.createObjectURL(photo));
    photoPreviewsRef.current = previews;
    setPhotoPreviews(previews);
    setPhotos(selected);
  }

  async function submitProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!shop || !userId) return;
    if (photos.length < 1 || photos.length > 5) {
      setError("Add between 1 and 5 product photos before publishing.");
      return;
    }
    if (!video) {
      setError("Record a live verification video with your phone camera first.");
      return;
    }

    setBusy(true);
    setError("");
    const formData = new FormData(event.currentTarget);
    const title = String(formData.get("title") ?? "").trim();
    const retailPrice = Number(formData.get("retail_price"));
    const wholesalePrice = Number(formData.get("wholesale_price"));
    const minimumOrderQuantity = Number(formData.get("minimum_order_quantity"));
    const description = String(formData.get("description") ?? "").trim();
    const specificationEntries = specifications
      .map(({ key, value }) => [key.trim(), value.trim()] as const)
      .filter(([key, value]) => key && value);
    const specificationKeys = new Set<string>();

    try {
      if (!title || !Number.isFinite(retailPrice) || retailPrice <= 0) {
        throw new Error("Enter a product title and a valid retail price.");
      }
      if (!Number.isFinite(wholesalePrice) || wholesalePrice <= 0) {
        throw new Error("Enter a valid wholesale price.");
      }
      if (!Number.isInteger(minimumOrderQuantity) || minimumOrderQuantity < 1) {
        throw new Error("Minimum order quantity must be at least one.");
      }
      for (const [key] of specificationEntries) {
        const normalizedKey = key.toLocaleLowerCase();
        if (specificationKeys.has(normalizedKey)) {
          throw new Error(`Specification "${key}" is listed more than once.`);
        }
        specificationKeys.add(normalizedKey);
      }
      const specificationValues = Object.fromEntries(specificationEntries);
      if (transportRates.some((rate) =>
        !rate.county.trim() || !rate.subCounty.trim() || !rate.town.trim()
        || !Number.isFinite(Number(rate.priceKes)) || Number(rate.priceKes) < 0,
      )) {
        throw new Error("Complete every transport town and enter a non-negative delivery price.");
      }

      const imageUrls: string[] = [];
      for (const photo of photos) {
        const path = `${userId}/${crypto.randomUUID()}-${photo.name.replace(/[^a-zA-Z0-9._-]/g, "-")}`;
        const { error: uploadError } = await supabase.storage
          .from("product-images")
          .upload(path, photo, { contentType: photo.type, upsert: false });
        if (uploadError) throw uploadError;
        imageUrls.push(
          supabase.storage.from("product-images").getPublicUrl(path).data.publicUrl,
        );
      }

      const videoPath = `${userId}/${crypto.randomUUID()}-${video.name.replace(/[^a-zA-Z0-9._-]/g, "-")}`;
      const { error: videoUploadError } = await supabase.storage
        .from("verification-videos")
        .upload(videoPath, video, { contentType: video.type, upsert: false });
      if (videoUploadError) throw videoUploadError;
      const videoUrl = supabase.storage
        .from("verification-videos")
        .getPublicUrl(videoPath).data.publicUrl;

      const { data: createdProduct, error: insertError } = await supabase.from("products").insert({
        shop_id: shop.id,
        title,
        category: String(formData.get("category") ?? ""),
        retail_price: retailPrice,
        wholesale_price: wholesalePrice,
        minimum_order_quantity: minimumOrderQuantity,
        description,
        specifications: specificationValues,
        in_stock: true,
        images: imageUrls,
        image_urls: imageUrls,
        verification_video_url: videoUrl,
        verification_status: "pending",
        is_fyp_post: false,
      }).select("id").single();
      if (insertError) throw insertError;
      const rates = transportRates.map((rate) => ({
        product_id: createdProduct.id,
        county: rate.county.trim(),
        sub_county: rate.subCounty.trim(),
        town: rate.town.trim(),
        price_kes: Number(rate.priceKes),
      })).filter((rate) => rate.county && rate.sub_county && rate.town);
      if (rates.length) {
        const { error: ratesError } = await supabase.from("product_transport_rates").insert(rates);
        if (ratesError) throw ratesError;
      }

      router.push("/dashboard");
      router.refresh();
    } catch (submitError) {
      const errorMessage = submitError instanceof Error
        ? submitError.message
        : typeof submitError === "object" && submitError !== null
          && "message" in submitError && typeof submitError.message === "string"
          ? submitError.message
          : String(submitError);
      console.error("Product upload failed:", errorMessage);
      setError(errorMessage);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 px-5 py-10">
      <div className="mx-auto max-w-3xl">
        <Link href="/dashboard" className="text-sm font-bold tracking-wide text-[#0B192C]">
          ← Back to dashboard
        </Link>
        <div className="mt-8 rounded-lg border border-[#e9e4d8] bg-white p-7 shadow-sm sm:p-10">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-amber-700">
            {shop?.name ?? "Your shop"}
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#0B192C]">
            Add a new product
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Add clear gallery photos, then record a live camera video for verification.
          </p>

          {loading ? (
            <p className="mt-8 text-sm text-slate-600">Checking your seller account…</p>
          ) : (
            <form onSubmit={submitProduct} className="mt-8 space-y-8">
              <section className="space-y-5">
                <h2 className="text-lg font-semibold text-[#0B192C]">Product details</h2>
                <label className="block text-sm font-medium text-slate-700">
                  Title
                  <input
                    required
                    name="title"
                    maxLength={120}
                    className="mt-2 w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-[#F59E0B]"
                  />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Category
                  <select
                    name="category"
                    required
                    defaultValue=""
                    className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-4 py-3 outline-none focus:border-[#F59E0B]"
                  >
                    <option value="" disabled>Select a category</option>
                    {categories.map((category) => (
                      <option key={category} value={category}>{category}</option>
                    ))}
                  </select>
                </label>
                <div className="grid gap-5 sm:grid-cols-3">
                  {[
                    ["retail_price", "Retail price (KES)", "0.01"],
                    ["wholesale_price", "Wholesale price (KES)", "0.01"],
                    ["minimum_order_quantity", "Minimum order quantity", "1"],
                  ].map(([name, label, min]) => (
                    <label key={name} className="block text-sm font-medium text-slate-700">
                      {label}
                      <input
                        required
                        name={name}
                        type="number"
                        min={min}
                        step={name === "minimum_order_quantity" ? "1" : "0.01"}
                        defaultValue={name === "minimum_order_quantity" ? "1" : undefined}
                        className="mt-2 w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-[#F59E0B]"
                      />
                    </label>
                  ))}
                </div>
                <label className="block text-sm font-medium text-slate-700">
                  Product Description <span className="font-normal text-slate-500">(optional)</span>
                  <textarea
                    name="description"
                    rows={4}
                    maxLength={5000}
                    placeholder="Describe the product, its condition, uses, and other helpful details."
                    className="mt-2 w-full rounded-lg border border-slate-300 px-4 py-3 outline-none focus:border-[#F59E0B]"
                  />
                </label>
                <fieldset className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <legend className="text-sm font-semibold text-slate-700">
                      Product Specifications <span className="font-normal text-slate-500">(optional)</span>
                    </legend>
                    <button
                      type="button"
                      onClick={() => setSpecifications((current) => [...current, { key: "", value: "" }])}
                      className="rounded bg-[#F59E0B] px-3 py-1.5 text-xs font-bold text-[#0B192C] hover:bg-amber-300"
                    >
                      + Add specification
                    </button>
                  </div>
                  {specifications.map((specification, index) => (
                    <div key={index} className="grid gap-2 sm:grid-cols-[1fr_1.4fr_auto]">
                      <label className="sr-only" htmlFor={`specification-key-${index}`}>Specification name</label>
                      <input
                        id={`specification-key-${index}`}
                        value={specification.key}
                        maxLength={80}
                        onChange={(event) => setSpecifications((current) => current.map((item, row) =>
                          row === index ? { ...item, key: event.target.value } : item,
                        ))}
                        placeholder="e.g. Material"
                        className="min-w-0 rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-[#F59E0B]"
                      />
                      <label className="sr-only" htmlFor={`specification-value-${index}`}>Specification value</label>
                      <input
                        id={`specification-value-${index}`}
                        value={specification.value}
                        maxLength={200}
                        onChange={(event) => setSpecifications((current) => current.map((item, row) =>
                          row === index ? { ...item, value: event.target.value } : item,
                        ))}
                        placeholder="e.g. Stainless steel"
                        className="min-w-0 rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-[#F59E0B]"
                      />
                      <button
                        type="button"
                        onClick={() => setSpecifications((current) => current.filter((_, row) => row !== index))}
                        aria-label={`Remove specification ${index + 1}`}
                        className="rounded px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </fieldset>
              </section>

              <section className="space-y-3 rounded-lg border border-[#e9e4d8] p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-semibold text-[#0B192C]">Transport fees by town</h2>
                    <p className="mt-1 text-xs text-slate-600">Add a county, sub-county, town, and delivery price for each route.</p>
                  </div>
                  <button type="button" onClick={() => setTransportRates((current) => [
                    ...current, { county: "", subCounty: "", town: "", priceKes: "0" },
                  ])} className="rounded bg-[#F59E0B] px-3 py-2 text-xs font-bold text-[#0B192C]">
                    + Add town
                  </button>
                </div>
                {transportRates.map((rate, index) => (
                  <div key={index} className="grid gap-2 sm:grid-cols-5">
                    {([
                      ["County", "county"],
                      ["Sub-county", "subCounty"],
                      ["Town", "town"],
                    ] as const).map(([label, key]) => (
                      <label key={key} className="text-xs font-semibold text-slate-600">
                        {label}
                        <input required value={rate[key]} onChange={(event) => setTransportRates((current) =>
                          current.map((item, row) => row === index ? { ...item, [key]: event.target.value } : item),
                        )} className="mt-1 w-full border border-slate-300 px-2 py-2 text-sm" />
                      </label>
                    ))}
                    <label className="text-xs font-semibold text-slate-600">
                      Fee (KES)
                      <input type="number" min="0" step="1" required value={rate.priceKes}
                        onChange={(event) => setTransportRates((current) =>
                          current.map((item, row) => row === index ? { ...item, priceKes: event.target.value } : item),
                        )} className="mt-1 w-full border border-slate-300 px-2 py-2 text-sm" />
                    </label>
                    <button type="button" onClick={() => setTransportRates((current) => current.filter((_, row) => row !== index))}
                      className="self-end px-3 py-2 text-xs font-semibold text-red-700">Remove</button>
                  </div>
                ))}
              </section>

              <section className="rounded-lg border border-[#e9e4d8] p-5 sm:p-6">
                <h2 className="font-semibold text-[#0B192C]">Step A · Product photos</h2>
                <p className="mt-1 text-sm leading-6 text-slate-600">
                  Upload 1–5 high-quality photos from your phone gallery.
                </p>
                <input
                  required
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(event) => choosePhotos(event.target.files)}
                  className="mt-4 block w-full text-sm text-slate-700 file:mr-4 file:rounded-lg file:border-0 file:bg-amber-100 file:px-4 file:py-2 file:font-semibold file:text-[#0B192C]"
                />
                {photoPreviews.length > 0 && (
                  <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
                    {photoPreviews.map((url, index) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        key={url}
                        src={url}
                        alt={`Product photo ${index + 1}`}
                        className="aspect-square w-full rounded-lg object-cover"
                      />
                    ))}
                  </div>
                )}
              </section>

              <section className="rounded-lg border border-[#e9e4d8] p-5 sm:p-6">
                <h2 className="font-semibold text-[#0B192C]">Step B · Live verification video</h2>
                <p className="mt-1 text-sm leading-6 text-slate-600">
                  Use the camera prompt to record this product now. The publish button stays
                  unavailable until a video is recorded.
                </p>
                <input
                  required
                  type="file"
                  accept="video/*"
                  capture="environment"
                  onChange={(event) => {
                    const selected = event.target.files?.[0] ?? null;
                    setVideo(selected?.type.startsWith("video/") ? selected : null);
                  }}
                  className="mt-4 block w-full text-sm text-slate-700 file:mr-4 file:rounded-lg file:border-0 file:bg-amber-100 file:px-4 file:py-2 file:font-semibold file:text-[#0B192C]"
                />
                {video && (
                  <p className="mt-3 text-sm font-medium text-green-800">
                    Camera video ready: {video.name}
                  </p>
                )}
              </section>

              {error && (
                <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
                  {error}
                </p>
              )}
              <button
                type="submit"
                disabled={loading || busy || !video || photos.length < 1 || photos.length > 5}
                className="w-full rounded-lg bg-[#F59E0B] px-5 py-3.5 font-bold text-[#0B192C] hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy ? "Uploading product…" : "Publish Product"}
              </button>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
