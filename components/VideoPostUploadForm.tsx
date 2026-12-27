"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { uploadFileWithProgress } from "@/lib/storage-upload";
import { useBackgroundUploads } from "@/components/BackgroundUploadProvider";

type ProductOption = { id: string; title: string; category: string };
type FeaturedType = "product" | "new_arrival" | "other";
const MAX_VIDEO_UPLOAD_BYTES = 50 * 1024 * 1024;

async function captureVideoFrame(file: File) {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.preload = "metadata";
  video.muted = true;
  video.playsInline = true;
  video.src = url;

  try {
    const duration = await new Promise<number>((resolve, reject) => {
      video.onloadedmetadata = () => resolve(video.duration);
      video.onerror = () => reject(new Error("Could not read this video. Try a different video file."));
    });
    await new Promise<void>((resolve, reject) => {
      video.onseeked = () => resolve();
      video.onerror = () => reject(new Error("Could not capture the video cover frame."));
      video.currentTime = Math.min(0.1, Math.max(0, duration / 2));
    });
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    if (!canvas.width || !canvas.height) throw new Error("This video does not contain a readable frame.");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Your browser could not create a video cover.");
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((result) => {
        if (result) resolve(result);
        else reject(new Error("Could not encode the video cover frame."));
      }, "image/jpeg", 0.88);
    });
    return {
      duration,
      thumbnail: new File([blob], `${file.name.replace(/\.[^.]+$/, "")}-cover.jpg`, { type: "image/jpeg" }),
    };
  } finally {
    video.pause();
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

export default function VideoPostUploadForm() {
  const router = useRouter();
  const { startUpload } = useBackgroundUploads();
  const [userId, setUserId] = useState("");
  const [shopId, setShopId] = useState("");
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [productId, setProductId] = useState("");
  const [featuredType, setFeaturedType] = useState<FeaturedType>("product");
  const [featuredText, setFeaturedText] = useState("");
  const [hashtags, setHashtags] = useState("");
  const [video, setVideo] = useState<File | null>(null);
  const [thumbnail, setThumbnail] = useState<File | null>(null);
  const [audio, setAudio] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [capturingThumbnail, setCapturingThumbnail] = useState(false);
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
    return () => {
      active = false;
    };
  }, [router]);

  async function chooseVideo(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("video/") || file.size > MAX_VIDEO_UPLOAD_BYTES) {
      setVideo(null);
      setThumbnail(null);
      setError("Choose a video no larger than 50 MB (up to 3 minutes).");
      return;
    }
    setError("");
    setVideo(file);
    setThumbnail(null);
    setCapturingThumbnail(true);
    try {
      const { duration, thumbnail: capturedThumbnail } = await captureVideoFrame(file);
      if (!Number.isFinite(duration) || duration > 180) {
        setVideo(null);
        setError("Videos must be 3 minutes or shorter.");
        return;
      }
      setThumbnail((current) => current ?? capturedThumbnail);
    } catch (captureError) {
      setError(captureError instanceof Error
        ? `${captureError.message} You can upload a cover picture instead.`
        : "Could not capture a cover frame. Upload a cover picture instead.");
    } finally {
      setCapturingThumbnail(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!video || !productId || !userId || !shopId) {
      setError("Choose an approved product and public video before posting.");
      return;
    }
    if (video.size > MAX_VIDEO_UPLOAD_BYTES || (audio && audio.size > MAX_VIDEO_UPLOAD_BYTES)) {
      setError("Each video or audio upload must be no larger than 50 MB.");
      return;
    }
    const customFeaturedText = featuredText.trim();
    if (featuredType !== "product" && !customFeaturedText) {
      setError("Enter the name for this featured arrival.");
      return;
    }
    const tags = [...new Set(hashtags.split(/[,\s]+/)
      .map((tag) => tag.replace(/^#+/, "").trim().toLowerCase())
      .filter(Boolean))].slice(0, 30);
    const coverFile = thumbnail;
    const totalBytes = [video, coverFile, audio].reduce((total, file) => total + (file?.size ?? 0), 0);
    setBusy(true);
    setError("");
    startUpload("Video post upload", async (reportProgress) => {
      let completedBytes = 0;
      const uploadAsset = async (bucket: string, file: File) => {
        const path = `${userId}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "-")}`;
        const url = await uploadFileWithProgress(bucket, path, file, (loaded) =>
          reportProgress(((completedBytes + loaded) / totalBytes) * 100),
        );
        completedBytes += file.size;
        return url;
      };

      const videoUrl = await uploadAsset("fyp-videos", video);
      const thumbnailUrl = coverFile ? await uploadAsset("product-images", coverFile) : null;
      const audioUrl = audio ? await uploadAsset("fyp-videos", audio) : null;
      const { error: postError } = await supabase.from("video_posts").insert({
        shop_id: shopId,
        product_id: productId,
        video_url: videoUrl,
        hashtags: tags,
        featured_type: featuredType,
        featured_text: featuredType === "product" ? null : customFeaturedText,
        thumbnail_url: thumbnailUrl,
        audio_url: audioUrl,
      });
      if (postError) throw postError;
    });
    router.push("/");
    router.refresh();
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
            <fieldset>
              <legend className="text-sm font-semibold text-slate-700">Featured product</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {([
                  ["product", "My Products"],
                  ["new_arrival", "New Arrival"],
                  ["other", "Others"],
                ] as const).map(([value, label]) => (
                  <label key={value} className={`cursor-pointer rounded-full border px-4 py-2 text-sm font-bold ${featuredType === value ? "border-[#0B192C] bg-[#0B192C] text-white" : "border-slate-300 text-slate-700"}`}>
                    <input type="radio" name="featured_type" value={value} checked={featuredType === value}
                      onChange={() => setFeaturedType(value)} className="sr-only" />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
            {featuredType === "product" ? (
              products.length ? (
                <label className="block text-sm font-semibold text-slate-700">My Products
                  <select required value={productId} onChange={(event) => setProductId(event.target.value)}
                    className="mt-2 w-full border border-slate-300 bg-white px-3 py-3">
                    {products.map((product) => <option key={product.id} value={product.id}>{product.title} · {product.category}</option>)}
                  </select>
                </label>
              ) : <p className="rounded bg-amber-50 p-3 text-sm text-amber-900">You need an approved product to publish a video.</p>
            ) : (
              <>
                {products.length > 0 && (
                  <label className="block text-sm font-semibold text-slate-700">Link this post to an approved product
                    <select required value={productId} onChange={(event) => setProductId(event.target.value)}
                      className="mt-2 w-full border border-slate-300 bg-white px-3 py-3">
                      {products.map((product) => <option key={product.id} value={product.id}>{product.title} · {product.category}</option>)}
                    </select>
                  </label>
                )}
                <label className="block text-sm font-semibold text-slate-700">{featuredType === "new_arrival" ? "New Arrival name" : "Other featured item"}
                  <input required value={featuredText} onChange={(event) => setFeaturedText(event.target.value)}
                    maxLength={120} className="mt-2 w-full border border-slate-300 px-3 py-3" />
                </label>
              </>
            )}
            <div className="space-y-2">
              <label className="block text-sm font-semibold text-slate-700">Select a video (50 MB max, up to 3 minutes)
                <input type="file" accept="video/*" onChange={(event) => void chooseVideo(event.target.files?.[0])}
                  className="mt-2 block w-full text-sm file:mr-3 file:border-0 file:bg-amber-100 file:px-4 file:py-2 file:font-bold" />
              </label>
              <label className="inline-flex cursor-pointer rounded-lg border border-[#0B192C] px-4 py-2 text-sm font-bold text-[#0B192C]">
                Take a Video
                <input type="file" accept="video/*" capture="environment" onChange={(event) => {
                  void chooseVideo(event.target.files?.[0]);
                  event.currentTarget.value = "";
                }} className="sr-only" />
              </label>
              {video && <p className="text-xs text-slate-600">Selected: {video.name} · {(video.size / (1024 * 1024)).toFixed(1)} MB</p>}
            </div>
            <label className="block text-sm font-semibold text-slate-700">Cover thumbnail picture
              <input type="file" accept="image/*" onChange={(event) => {
                const file = event.target.files?.[0] ?? null;
                if (file && !file.type.startsWith("image/")) {
                  setError("Choose an image file for the cover thumbnail.");
                  return;
                }
                setError("");
                setThumbnail(file);
              }}
                className="mt-2 block w-full text-sm file:mr-3 file:border-0 file:bg-amber-100 file:px-4 file:py-2 file:font-bold" />
              <span className="mt-1 block text-xs font-normal text-slate-500">A frame from the video is captured automatically when possible.</span>
            </label>
            {thumbnail && <p className="text-xs text-green-800">Cover ready: {thumbnail.name}</p>}
            <label className="block text-sm font-semibold text-slate-700">Add Sound / Audio from Device (optional)
              <input type="file" accept="audio/*,video/*" onChange={(event) => {
                const file = event.target.files?.[0] ?? null;
                if (file && file.size > MAX_VIDEO_UPLOAD_BYTES) {
                  setAudio(null);
                  setError("Each video or audio upload must be no larger than 50 MB.");
                  return;
                }
                setAudio(file);
                setError("");
              }}
                className="mt-2 block w-full text-sm file:mr-3 file:border-0 file:bg-amber-100 file:px-4 file:py-2 file:font-bold" />
              {audio && <span className="mt-1 block text-xs font-normal text-slate-500">{audio.name}</span>}
            </label>
            <label className="block text-sm font-semibold text-slate-700">Hashtags
              <input value={hashtags} onChange={(event) => setHashtags(event.target.value)} maxLength={500}
                placeholder="#kitchenware #kamukunji #wholesale"
                className="mt-2 w-full border border-slate-300 px-3 py-3 text-sm" />
              <span className="mt-1 block text-xs font-normal text-slate-500">Separate tags with spaces or commas. Up to 30 are saved and searchable.</span>
            </label>
            {error && <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-800">{error}</p>}
            <button type="submit" disabled={busy || loading || capturingThumbnail || !products.length || !video}
              className="w-full bg-[#F59E0B] px-5 py-3 font-black text-[#0B192C] disabled:opacity-50">
              {busy ? "Starting background upload…" : "Publish Video Post"}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
