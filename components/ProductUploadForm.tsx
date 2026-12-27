"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { uploadFileWithProgress } from "@/lib/storage-upload";
import { useBackgroundUploads } from "@/components/BackgroundUploadProvider";

const categories = [
  "Utensils & Kitchenware",
  "Household Plastics",
  "Carpets & Beddings",
  "Footwear & Bags",
  "Electronics",
  "Hardware & Jua Kali",
  "Cosmetics & Hair",
  "Baby Items & Toys",
  "Others (Specify)",
];
const counties = [
  "Baringo", "Bomet", "Bungoma", "Busia", "Elgeyo-Marakwet", "Embu", "Garissa", "Homa Bay",
  "Isiolo", "Kajiado", "Kakamega", "Kericho", "Kiambu", "Kilifi", "Kirinyaga", "Kisii",
  "Kisumu", "Kitui", "Kwale", "Laikipia", "Lamu", "Machakos", "Makueni", "Mandera",
  "Marsabit", "Meru", "Migori", "Mombasa", "Murang'a", "Nairobi", "Nakuru", "Nandi",
  "Narok", "Nyamira", "Nyandarua", "Nyeri", "Samburu", "Siaya", "Taita-Taveta", "Tana River",
  "Tharaka-Nithi", "Trans Nzoia", "Turkana", "Uasin Gishu", "Vihiga", "Wajir", "West Pokot",
];
const subCounties = [
  "Dagoretti North", "Dagoretti South", "Embakasi Central", "Embakasi East", "Embakasi North",
  "Embakasi South", "Embakasi West", "Kamukunji", "Kasarani", "Kibra", "Lang'ata", "Mathare",
  "Roysambu", "Starehe", "Westlands",
];
const towns = [
  "Nairobi", "Mombasa", "Kisumu", "Nakuru", "Eldoret", "Thika", "Kitale", "Malindi", "Naivasha",
  "Meru", "Nyeri", "Machakos", "Kakamega", "Kisii", "Garissa", "Kampala", "Dar es Salaam",
];

type ShopOption = { id: string; name: string };

export default function ProductUploadForm() {
  const router = useRouter();
  const { startUpload } = useBackgroundUploads();
  const [userId, setUserId] = useState("");
  const [shop, setShop] = useState<ShopOption | null>(null);
  const [photos, setPhotos] = useState<File[]>([]);
  const [photoPreviews, setPhotoPreviews] = useState<string[]>([]);
  const photoPreviewsRef = useRef<string[]>([]);
  const [specifications, setSpecifications] = useState<Array<{ key: string; value: string }>>([]);
  const [transportRates, setTransportRates] = useState<Array<{
    country: string;
    county: string;
    subCounty: string;
    town: string;
    priceKes: string;
  }>>([]);
  const [transportDraft, setTransportDraft] = useState({
    country: "Kenya",
    county: "",
    subCounty: "",
    town: "",
    priceKes: "0",
  });
  const [category, setCategory] = useState("");
  const [customCategory, setCustomCategory] = useState("");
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
    const selected = [...photos, ...Array.from(files ?? [])];
    if (selected.length > 20) {
      setError("Choose no more than 20 product photos.");
      return;
    }
    if (selected.some((file) => !file.type.startsWith("image/"))) {
      setError("Only image files can be used as product photos.");
      return;
    }
    setError("");
    photoPreviewsRef.current.forEach((url) => URL.revokeObjectURL(url));
    const previews = selected.map((photo) => URL.createObjectURL(photo));
    photoPreviewsRef.current = previews;
    setPhotoPreviews(previews);
    setPhotos(selected);
  }

  async function submitProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!shop || !userId) return;
    if (photos.length < 1 || photos.length > 20) {
      setError("Add between 1 and 20 product photos before publishing.");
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
        !rate.country.trim() || !rate.county.trim() || !rate.subCounty.trim() || !rate.town.trim()
        || !Number.isFinite(Number(rate.priceKes)) || Number(rate.priceKes) < 0,
      )) {
        throw new Error("Complete every transport town and enter a non-negative delivery price.");
      }

      const selectedCategory = category === "Others (Specify)"
        ? customCategory.trim()
        : category;
      if (!selectedCategory) throw new Error("Enter a name for the custom product category.");

      const totalBytes = [...photos, video].reduce((total, file) => total + file.size, 0);
      startUpload("Product upload", async (reportProgress) => {
        let completedBytes = 0;
        const imageUrls: string[] = [];
        for (const photo of photos) {
          const path = `${userId}/${crypto.randomUUID()}-${photo.name.replace(/[^a-zA-Z0-9._-]/g, "-")}`;
          imageUrls.push(await uploadFileWithProgress("product-images", path, photo, (loaded) =>
            reportProgress(((completedBytes + loaded) / totalBytes) * 100),
          ));
          completedBytes += photo.size;
        }
        const videoPath = `${userId}/${crypto.randomUUID()}-${video.name.replace(/[^a-zA-Z0-9._-]/g, "-")}`;
        const videoUrl = await uploadFileWithProgress("verification-videos", videoPath, video, (loaded) =>
          reportProgress(((completedBytes + loaded) / totalBytes) * 100),
        );
        const { data: createdProduct, error: insertError } = await supabase.from("products").insert({
          shop_id: shop.id,
          title,
          category: selectedCategory,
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
          country: rate.country.trim(),
          county: rate.county.trim(),
          sub_county: rate.subCounty.trim(),
          town: rate.town.trim(),
          price_kes: Number(rate.priceKes),
        }));
        if (rates.length) {
          const { error: ratesError } = await supabase.from("product_transport_rates").insert(rates);
          if (ratesError) throw ratesError;
        }
      });
      router.push("/");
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
                    value={category}
                    onChange={(event) => setCategory(event.target.value)}
                    className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-4 py-3 outline-none focus:border-[#F59E0B]"
                  >
                    <option value="" disabled>Select a category</option>
                    {categories.map((category) => (
                      <option key={category} value={category}>{category}</option>
                    ))}
                  </select>
                </label>
                {category === "Others (Specify)" && (
                  <label className="block text-sm font-medium text-slate-700">
                    Specify your category
                    <input required value={customCategory} onChange={(event) => setCustomCategory(event.target.value)}
                      maxLength={80} className="mt-2 w-full rounded-lg border border-slate-300 px-4 py-3" />
                  </label>
                )}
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
                    <p className="mt-1 text-xs text-slate-600">Select a country and location, enter the transport fee, then save each town.</p>
                  </div>
                </div>
                <div className="grid gap-2 sm:grid-cols-5">
                  <label className="text-xs font-semibold text-slate-600">Country
                    <select value={transportDraft.country} onChange={(event) => setTransportDraft((current) => ({
                      ...current, country: event.target.value, county: "", subCounty: "", town: "",
                    }))}
                      className="mt-1 w-full border border-slate-300 bg-white px-2 py-2 text-sm">
                      {["Kenya", "Uganda", "Tanzania", "Rwanda", "Ethiopia"].map((countryOption) =>
                        <option key={countryOption}>{countryOption}</option>)}
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-slate-600">County
                    <input list="delivery-counties" value={transportDraft.county} onChange={(event) => setTransportDraft((current) => ({
                      ...current, county: event.target.value, subCounty: "", town: "",
                    }))}
                      className="mt-1 w-full border border-slate-300 px-2 py-2 text-sm" />
                    <datalist id="delivery-counties">{counties.map((countyName) => <option key={countyName} value={countyName} />)}</datalist>
                  </label>
                  <label className="text-xs font-semibold text-slate-600">Sub-County
                    <input list="delivery-sub-counties" value={transportDraft.subCounty} onChange={(event) => setTransportDraft((current) => ({
                      ...current, subCounty: event.target.value, town: "",
                    }))}
                      className="mt-1 w-full border border-slate-300 px-2 py-2 text-sm" />
                    <datalist id="delivery-sub-counties">{subCounties.map((name) => <option key={name} value={name} />)}</datalist>
                  </label>
                  <label className="text-xs font-semibold text-slate-600">Town
                    <input list="delivery-towns" value={transportDraft.town} onChange={(event) => setTransportDraft((current) => ({ ...current, town: event.target.value }))}
                      className="mt-1 w-full border border-slate-300 px-2 py-2 text-sm" />
                    <datalist id="delivery-towns">{towns.map((name) => <option key={name} value={name} />)}</datalist>
                  </label>
                  <label className="text-xs font-semibold text-slate-600">Transport Price (KES)
                    <input type="number" min="0" step="1" value={transportDraft.priceKes}
                      onChange={(event) => setTransportDraft((current) => ({ ...current, priceKes: event.target.value }))}
                      className="mt-1 w-full border border-slate-300 px-2 py-2 text-sm" />
                  </label>
                </div>
                <button type="button" onClick={() => {
                  if (!transportDraft.country.trim() || !transportDraft.county.trim() || !transportDraft.subCounty.trim()
                    || !transportDraft.priceKes.trim()
                    || !transportDraft.town.trim() || !Number.isFinite(Number(transportDraft.priceKes))
                    || Number(transportDraft.priceKes) < 0) {
                    setError("Complete the country, county, sub-county, town, and transport fee before saving.");
                    return;
                  }
                  setError("");
                  setTransportRates((current) => [...current, transportDraft]);
                  setTransportDraft((current) => ({ ...current, county: "", subCounty: "", town: "", priceKes: "0" }));
                }} className="rounded bg-[#F59E0B] px-3 py-2 text-xs font-bold text-[#0B192C]">+ Save Town</button>
                {transportRates.map((rate, index) => (
                  <div key={`${rate.country}-${rate.county}-${rate.subCounty}-${rate.town}-${index}`} className="flex items-center justify-between gap-3 rounded bg-amber-50 px-3 py-2 text-sm">
                    <span>{rate.country} · {rate.county} · {rate.subCounty} · {rate.town} — KES {Number(rate.priceKes).toLocaleString()}</span>
                    <button type="button" onClick={() => setTransportRates((current) => current.filter((_, row) => row !== index))}
                      className="shrink-0 text-xs font-semibold text-red-700">Remove</button>
                  </div>
                ))}
              </section>

              <section className="rounded-lg border border-[#e9e4d8] p-5 sm:p-6">
                <h2 className="font-semibold text-[#0B192C]">Step A · Product photos</h2>
                <p className="mt-1 text-sm leading-6 text-slate-600">
                  Upload up to 20 high-quality photos, or take a picture with your camera.
                </p>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(event) => {
                    choosePhotos(event.target.files);
                    event.currentTarget.value = "";
                  }}
                  className="mt-4 block w-full text-sm text-slate-700 file:mr-4 file:rounded-lg file:border-0 file:bg-amber-100 file:px-4 file:py-2 file:font-semibold file:text-[#0B192C]"
                />
                <label className="mt-3 inline-flex cursor-pointer rounded-lg border border-[#0B192C] px-4 py-2 text-sm font-bold text-[#0B192C]">
                  Take a Picture
                  <input type="file" accept="image/*" capture="environment" onChange={(event) => {
                    choosePhotos(event.target.files);
                    event.currentTarget.value = "";
                  }} className="sr-only" />
                </label>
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
                disabled={loading || busy || !video || photos.length < 1 || photos.length > 20}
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
