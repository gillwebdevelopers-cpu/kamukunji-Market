"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";
import { recordMarketInterest } from "@/lib/interest";
import { recordProductInteraction } from "@/lib/interactions";

type ReviewTarget = "product" | "shop";

type Review = {
  id: string;
  target_id: string;
  rating: number;
  comment: string;
  created_at: string;
};

type OwnReview = {
  rating: number;
  comment: string;
} | null;

export default function ReviewSection({
  target,
  targetId,
  productCategory = "",
}: {
  target: ReviewTarget;
  targetId: string;
  productCategory?: string;
}) {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [ownReview, setOwnReview] = useState<OwnReview>(null);
  const [userId, setUserId] = useState("");
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [average, setAverage] = useState<number | null>(null);
  const [reviewCount, setReviewCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;

    async function loadReviews() {
      const { data: authData, error: authError } = await supabase.auth.getSession();
      if (authError) throw authError;
      const currentUserId = authData.session?.user?.id ?? "";

      const publicQuery = target === "product"
        ? supabase
            .from("product_review_public")
            .select("id,target_id,rating,comment,created_at")
            .eq("target_id", targetId)
            .order("created_at", { ascending: false })
            .limit(50)
        : supabase
            .from("shop_review_public")
            .select("id,target_id,rating,comment,created_at")
            .eq("target_id", targetId)
            .order("created_at", { ascending: false })
            .limit(50);
      const summaryQuery = target === "product"
        ? supabase
            .from("product_rating_summaries")
            .select("average_rating,review_count")
            .eq("target_id", targetId)
            .maybeSingle()
        : supabase
            .from("shop_rating_summaries")
            .select("average_rating,review_count")
            .eq("target_id", targetId)
            .maybeSingle();

      const [publicResult, summaryResult] = await Promise.all([publicQuery, summaryQuery]);
      if (publicResult.error) throw publicResult.error;
      if (summaryResult.error) throw summaryResult.error;

      let ownReviewResult:
        | { data: OwnReview; error: null }
        | { data: null; error: { message: string } } = { data: null, error: null };
      if (currentUserId) {
        const result = target === "product"
          ? await supabase
              .from("product_reviews")
              .select("rating,comment")
              .eq("product_id", targetId)
              .maybeSingle()
          : await supabase
              .from("shop_reviews")
              .select("rating,comment")
              .eq("shop_id", targetId)
              .maybeSingle();
        ownReviewResult = result;
        if (result.error) throw result.error;
      }

      if (!active) return;
      const own = ownReviewResult.data as OwnReview;
      setUserId(currentUserId);
      setReviews((publicResult.data ?? []) as Review[]);
      setAverage(summaryResult.data ? Number(summaryResult.data.average_rating) : null);
      setReviewCount(Number(summaryResult.data?.review_count ?? 0));
      setOwnReview(own);
      if (own) {
        setRating(own.rating);
        setComment(own.comment);
      } else {
        setRating(5);
        setComment("");
      }
      setError("");
      setLoading(false);
    }

    void loadReviews().catch((loadError: unknown) => {
      if (active) {
        setError(
          loadError instanceof Error ? loadError.message : "Could not load reviews.",
        );
        setLoading(false);
      }
    });

    return () => {
      active = false;
    };
  }, [reload, target, targetId]);

  async function submitReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!userId) return;
    setSubmitting(true);
    setError("");
    try {
      const result = target === "product"
        ? await supabase.from("product_reviews").upsert(
            { product_id: targetId, user_id: userId, rating, comment: comment.trim() },
            { onConflict: "product_id,user_id" },
          )
        : await supabase.from("shop_reviews").upsert(
            { shop_id: targetId, user_id: userId, rating, comment: comment.trim() },
            { onConflict: "shop_id,user_id" },
          );
      if (result.error) throw result.error;
      setOwnReview({ rating, comment: comment.trim() });
      if (target === "product" && productCategory) {
        recordMarketInterest("commentedCategories", productCategory);
      }
      if (target === "product") {
        await recordProductInteraction(targetId, "comment");
      }
      setReload((current) => current + 1);
    } catch (submitError: unknown) {
      setError(
        submitError instanceof Error ? submitError.message : "Could not submit your review.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section id="reviews" className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-600">
            Community feedback
          </p>
          <h2 className="mt-1 text-2xl font-bold text-[#0B192C]">Ratings &amp; Comments</h2>
        </div>
        <p className="text-sm font-semibold text-slate-700" aria-live="polite">
          {average === null ? "No ratings yet" : `★ ${average.toFixed(1)} (${reviewCount})`}
        </p>
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </p>
      )}

      {loading ? (
        <p className="mt-5 text-sm text-slate-500">Loading reviews…</p>
      ) : (
        <>
          {reviews.length ? (
            <div className="mt-5 divide-y divide-slate-100">
              {reviews.map((review) => (
                <article key={review.id} className="py-4 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-3">
                    <p className="font-semibold text-amber-600" aria-label={`${review.rating} out of 5 stars`}>
                      {"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)}
                    </p>
                    <time
                      dateTime={review.created_at}
                      className="text-xs text-slate-500"
                    >
                      {new Date(review.created_at).toLocaleDateString()}
                    </time>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700">
                    {review.comment}
                  </p>
                </article>
              ))}
            </div>
          ) : (
            <p className="mt-5 text-sm text-slate-500">Be the first to share your experience.</p>
          )}

          {userId ? (
            <form onSubmit={submitReview} className="mt-6 border-t border-slate-100 pt-5">
              <h3 className="font-semibold text-[#0B192C]">
                {ownReview ? "Update your review" : "Write a Review"}
              </h3>
              <fieldset className="mt-3">
                <legend className="text-sm font-medium text-slate-700">Your rating</legend>
                <div className="mt-2 flex gap-1">
                  {Array.from({ length: 5 }, (_, index) => {
                    const value = index + 1;
                    return (
                      <label key={value} className="cursor-pointer">
                        <input
                          type="radio"
                          name={`${target}-rating-${targetId}`}
                          value={value}
                          checked={rating === value}
                          onChange={() => setRating(value)}
                          className="sr-only"
                        />
                        <span
                          aria-hidden="true"
                          className={`text-2xl ${value <= rating ? "text-amber-500" : "text-slate-300"}`}
                        >
                          ★
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
              <label className="mt-4 block text-sm font-medium text-slate-700">
                Comment
                <textarea
                  required
                  maxLength={1000}
                  minLength={1}
                  rows={4}
                  value={comment}
                  onChange={(event) => setComment(event.target.value)}
                  className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100"
                  placeholder="Share a helpful, respectful review (up to 1,000 characters)"
                />
              </label>
              <button
                type="submit"
                disabled={submitting || !comment.trim()}
                className="mt-4 rounded-lg bg-[#0B192C] px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? "Saving…" : ownReview ? "Update review" : "Post review"}
              </button>
            </form>
          ) : (
            <Link
              href="/login"
              className="mt-6 inline-flex rounded-lg bg-[#0B192C] px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-800"
            >
              Sign in to write a review
            </Link>
          )}
        </>
      )}
    </section>
  );
}
