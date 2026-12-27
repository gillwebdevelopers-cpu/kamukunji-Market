"use client";

import { useEffect, useState } from "react";
import { Bookmark, Heart, MessageSquare, Share2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { recordMarketInterest } from "@/lib/interest";
import { recordProductInteraction } from "@/lib/interactions";
import ReviewSection from "@/components/ReviewSection";

type Summary = {
  like_count: number;
  view_count: number;
  comment_count: number;
  follow_count: number;
  share_count: number;
  favorite_count: number;
};

export default function EngagementButtons({
  productId,
  productTitle,
  category,
  compact = false,
  vertical = false,
  commentsInDrawer = false,
}: {
  productId: string;
  productTitle: string;
  category: string;
  compact?: boolean;
  vertical?: boolean;
  commentsInDrawer?: boolean;
}) {
  const router = useRouter();
  const [liked, setLiked] = useState(false);
  const [saved, setSaved] = useState(false);
  const [summary, setSummary] = useState<Summary>({
    like_count: 0, view_count: 0, comment_count: 0, follow_count: 0,
    share_count: 0, favorite_count: 0,
  });
  const [error, setError] = useState("");
  const [commentsOpen, setCommentsOpen] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      const { data: summaryData, error: summaryError } = await supabase.from("product_engagement_summaries")
      .select("like_count,view_count,comment_count,follow_count,share_count,favorite_count").eq("product_id", productId).maybeSingle();
      if (summaryError) throw summaryError;
      const { data: authData, error: authError } = await supabase.auth.getSession();
      if (authError) throw authError;
      const user = authData.session?.user;
      let isLiked = false;
      let isSaved = false;
      if (user) {
        const [{ data: likeRow, error: likeError }, { data: saveRow, error: saveError }] = await Promise.all([
          supabase.from("product_likes").select("product_id").eq("user_id", user.id).eq("product_id", productId).maybeSingle(),
          supabase.from("saved_products").select("product_id").eq("user_id", user.id).eq("product_id", productId).maybeSingle(),
        ]);
        if (likeError) throw likeError;
        if (saveError) throw saveError;
        isLiked = Boolean(likeRow);
        isSaved = Boolean(saveRow);
      }
      if (active) {
        setSummary((summaryData as Summary | null) ?? {
          like_count: 0, view_count: 0, comment_count: 0, follow_count: 0,
          share_count: 0, favorite_count: 0,
        });
        setLiked(isLiked);
        setSaved(isSaved);
      }
    }
    void load().catch((loadError: unknown) => {
      if (active) setError(loadError instanceof Error ? loadError.message : "Could not load product activity.");
    });
    return () => { active = false; };
  }, [productId]);

  async function toggle(kind: "like" | "save") {
    const { data, error: authError } = await supabase.auth.getSession();
    if (authError) {
      setError(authError.message);
      return;
    }
    const user = data.session?.user;
    if (!user) {
      router.push(`/login?next=${encodeURIComponent(window.location.pathname)}`);
      return;
    }
    const active = kind === "like" ? liked : saved;
    const table = kind === "like" ? "product_likes" : "saved_products";
    const result = active
      ? await supabase.from(table).delete().eq("user_id", user.id).eq("product_id", productId)
      : await supabase.from(table).insert({ user_id: user.id, product_id: productId });
    if (result.error) {
      setError(result.error.message);
      return;
    }
    if (kind === "like") {
      setLiked(!active);
      setSummary((current) => ({ ...current, like_count: Math.max(0, current.like_count + (active ? -1 : 1)) }));
      if (!active) {
        recordMarketInterest("likedCategories", category);
        void recordProductInteraction(productId, "like").catch((interactionError: unknown) =>
          setError(interactionError instanceof Error ? interactionError.message : "Could not record this like."),
        );
      }
    } else {
      setSaved(!active);
      setSummary((current) => ({
        ...current,
        favorite_count: Math.max(0, current.favorite_count + (active ? -1 : 1)),
      }));
      if (!active) {
        void recordProductInteraction(productId, "favorite").catch((interactionError: unknown) =>
          setError(interactionError instanceof Error ? interactionError.message : "Could not record this favorite."),
        );
      }
    }
  }

  async function openComments() {
    if (commentsInDrawer) {
      setCommentsOpen(true);
      return;
    }
    const { data, error: authError } = await supabase.auth.getSession();
    if (authError) {
      setError(authError.message);
      return;
    }
    const target = `/product/${productId}#reviews`;
    if (!data.session?.user) router.push(`/login?next=${encodeURIComponent(target)}`);
    else router.push(target);
  }

  async function share() {
    const url = `${window.location.origin}/product/${productId}`;
    try {
      if (navigator.share) await navigator.share({ title: productTitle, url });
      else {
        await navigator.clipboard.writeText(url);
        setError("Product link copied.");
      }
      setSummary((current) => ({ ...current, share_count: current.share_count + 1 }));
      await recordProductInteraction(productId, "share");
    } catch (shareError) {
      if (shareError instanceof Error && shareError.name !== "AbortError") setError(shareError.message);
    }
  }

  const buttonClass = vertical
    ? "flex w-10 flex-col items-center gap-0.5 rounded-full bg-black/50 px-1 py-1.5 text-[9px] font-semibold text-white shadow backdrop-blur"
    : compact
    ? "flex shrink-0 items-center gap-1 border border-white/60 px-2.5 py-2 text-[11px] font-semibold text-white"
    : "inline-flex items-center gap-2 border border-slate-300 px-3 py-2 text-sm font-semibold text-[#0B192C]";

  return (
    <div>
      <div className={vertical ? "flex flex-col items-center gap-3" : "flex items-center gap-2"}>
        <button type="button" onClick={() => void toggle("like")} className={buttonClass} aria-label={liked ? "Unlike product" : "Like product"}>
          <Heart aria-hidden="true" className={`h-5 w-5 ${liked ? "fill-rose-400 text-rose-400" : ""}`} />{vertical ? <span>{summary.like_count}</span> : <>{compact ? "Like" : ""} {summary.like_count}</>}
        </button>
        <button type="button" onClick={() => void openComments()} className={buttonClass} aria-label="View comments">
          <MessageSquare aria-hidden="true" className="h-5 w-5" />{vertical ? <span>{summary.comment_count}</span> : <>{compact ? "Comment" : ""} {summary.comment_count}</>}
        </button>
        <button type="button" onClick={() => void toggle("save")} className={buttonClass} aria-label={saved ? "Unsave product" : "Save product"}>
          <Bookmark aria-hidden="true" className={`h-5 w-5 ${saved ? "fill-amber-300 text-amber-300" : ""}`} />{vertical ? <span>{summary.favorite_count}</span> : compact ? (saved ? "Saved" : "Save") : summary.favorite_count}
        </button>
        <button type="button" onClick={() => void share()} className={buttonClass} aria-label="Share product">
          <Share2 aria-hidden="true" className="h-5 w-5" />{vertical ? <span>{summary.share_count}</span> : `Share ${summary.share_count}`}
        </button>
      </div>
      {error && <p role="status" className={`mt-1 text-xs ${compact ? "text-white/80" : "text-slate-600"}`}>{error}</p>}
      {commentsOpen && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/65" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setCommentsOpen(false);
        }}>
          <section role="dialog" aria-modal="true" aria-label={`Comments for ${productTitle}`} className="max-h-[85dvh] w-full max-w-3xl animate-[drawer-up_180ms_ease-out] overflow-y-auto rounded-t-2xl bg-slate-50 p-4 pb-8 shadow-2xl sm:p-7">
            <div className="mx-auto mb-4 h-1 w-12 rounded-full bg-slate-300" />
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-lg font-black text-[#0B192C]">{productTitle} · Comments</h2>
              <button type="button" onClick={() => setCommentsOpen(false)} className="rounded-full bg-[#0B192C] px-4 py-2 text-sm font-bold text-white">Close</button>
            </div>
            <ReviewSection target="product" targetId={productId} productCategory={category} />
          </section>
        </div>
      )}
    </div>
  );
}
