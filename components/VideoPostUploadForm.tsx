"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type ProductOption = { id: string; title: string; category: string };

export default function VideoPostUploadForm() {
  const router = useRouter();
  const [userId, setUserId] = useState("");
  const [shopId, setShopId] = useState("");
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [productId, setProductId] = useState("");
  const [hashtags, setHashtags] = useState("");
  const [video, setVideo] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function loadSeller() {
      const { data: authData, error: authError } = await supabase.auth.getSession();
      if (authError) throw authError;
      const user = authData.session?.user;
      if (!user) {
        router.replace("/login");
        return;
      }
      const { data: shop, error: shopError } = await supabase.from("shops")
        .select("id").eq("owner_id", user.id).limit(1).maybeSingle();
      if (shopError) throw shopError;
      if (!shop) {
        router.replace("/onboarding/shop");
        return;
      }
      const { data: rows, error: productError } = await supabase.from("products")
        .select("id,title,category").eq("shop_id", shop.id)
        .eq("verification_status", "approved").order("created_at", { ascending: false });
      if (productError) throw productError;
      if (!active) return;
      setUserId(user.id);
      setShopId(shop.id);
      setProducts((rows ?? []) as ProductOption[]);
      setProductId(rows?.[0]?.id ?? "");
      setLoading(false);
    }
    void loadSeller().catch((loadError: unknown) => {
      if (active) {
        setError(loadError instanceof Error ? loadError.message : "Could not load products for your video post.");
        setLoading(false);
      }
    });
    return () => { active = false; };
  }, [router]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!video || !productId || !userId || !shopId) {
      setError("Choose an approved product and public video before posting.");
      return;
    }
    const tags = [...new Set(hashtags.split(/[,\s]+/)
      .map((tag) => tag.replace(/^#+/, "").trim().toLowerCase())
      .filter(Boolean))].slice(0, 30);
    if (!video.type.startsWith("video/") || video.size > 100 * 1024 * 1024) {
      setError("Choose a video file no larger than 100 MB.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const path = `${userId}/${crypto.randomUUID()}-${video.name.replace(/[^a-zA-Z0-9._-]/g, "-")}`;
      const { error: uploadError } = await supabase.storage.from("fyp-videos")
        .upload(path, video, { contentType: video.type, upsert: false });
      if (uploadError) throw uploadError;
      const videoUrl = supabase.storage.from("fyp-videos").getPublicUrl(path).data.publicUrl;
      const { error: postError } = await supabase.from("video_posts").insert({
        shop_id: shopId,
        product_id: productId,
        video_url: videoUrl,
        hashtags: tags,
      });
      if (postError) throw postError;
      router.push("/dashboard");
      router.refresh();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Could not publish this video.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 px-5 py-10 pb-24">
      <div className="mx-auto max-w-2xl rounded-lg border border-slate-200 bg-white p-6 shadow-sm sm:p-9">
        <Link href="/dashboard" className="text-sm font-bold text-[#0B192C] hover:underline">← Back to dashboard</Link>
        <p className="mt-7 text-xs font-bold uppercase tracking-[0.18em] text-amber-700">Public FYP video</p>
        <h1 className="mt-2 text-3xl font-black text-[#0B192C]">Add a Video Post</h1>
        <p className="mt-2 text-sm text-slate-600">Public videos are stored separately from private product verification footage.</p>
        {loading ? <p className="mt-6 text-sm text-slate-600">Loading your approved products…</p> : (
          <form onSubmit={(event) => void submit(event)} className="mt-7 space-y-5">
            {products.length ? (
              <label className="block text-sm font-semibold text-slate-700">Featured product
                <select required value={productId} onChange={(event) => setProductId(event.target.value)}
                  className="mt-2 w-full border border-slate-300 bg-white px-3 py-3">
                  {products.map((product) => <option key={product.id} value={product.id}>{product.title} · {product.category}</option>)}
                </select>
              </label>
            ) : <p className="rounded bg-amber-50 p-3 text-sm text-amber-900">You need an approved product before publishing a video.</p>}
            <label className="block text-sm font-semibold text-slate-700">Video file
              <input required type="file" accept="video/*" onChange={(event) => setVideo(event.target.files?.[0] ?? null)}
                className="mt-2 block w-full text-sm file:mr-3 file:border-0 file:bg-amber-100 file:px-4 file:py-2 file:font-bold" />
            </label>
            <label className="block text-sm font-semibold text-slate-700">Hashtags
              <input value={hashtags} onChange={(event) => setHashtags(event.target.value)} maxLength={500}
                placeholder="#kitchenware #kamukunji #wholesale"
                className="mt-2 w-full border border-slate-300 px-3 py-3 text-sm" />
              <span className="mt-1 block text-xs font-normal text-slate-500">Separate tags with spaces or commas. Up to 30 are saved and searchable.</span>
            </label>
            {error && <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-800">{error}</p>}
            <button type="submit" disabled={busy || loading || !products.length || !video}
              className="w-full bg-[#F59E0B] px-5 py-3 font-black text-[#0B192C] disabled:opacity-50">
              {busy ? "Uploading public video…" : "Publish Video Post"}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
