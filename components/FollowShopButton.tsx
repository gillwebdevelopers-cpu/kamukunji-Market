"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { UserRoundPlus } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { recordMarketInterest } from "@/lib/interest";

export default function FollowShopButton({
  shopId,
  shopSlug,
  compact = false,
  iconOnly = false,
}: {
  shopId: string;
  shopSlug: string;
  compact?: boolean;
  iconOnly?: boolean;
}) {
  const router = useRouter();
  const [following, setFollowing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function loadFollowState() {
      const { data: authData, error: authError } = await supabase.auth.getSession();
      if (authError) throw authError;
      const user = authData.session?.user;
      if (!user) return;
      const { data, error: followError } = await supabase.from("shop_follows")
        .select("shop_id").eq("user_id", user.id).eq("shop_id", shopId).maybeSingle();
      if (followError) throw followError;
      if (active) setFollowing(Boolean(data));
    }
    void loadFollowState().catch((loadError: unknown) => {
      if (active) setError(loadError instanceof Error ? loadError.message : "Could not load follow status.");
    });
    return () => { active = false; };
  }, [shopId]);

  async function toggleFollow() {
    setBusy(true);
    setError("");
    try {
      const { data: authData, error: authError } = await supabase.auth.getSession();
      if (authError) throw authError;
      const user = authData.session?.user;
      if (!user) {
        router.push(`/login?next=${encodeURIComponent(window.location.pathname)}`);
        return;
      }
      if (following) {
        const { error: deleteError } = await supabase.from("shop_follows")
          .delete().eq("user_id", user.id).eq("shop_id", shopId);
        if (deleteError) throw deleteError;
        setFollowing(false);
      } else {
        const { error: insertError } = await supabase.from("shop_follows")
          .insert({ user_id: user.id, shop_id: shopId });
        if (insertError) throw insertError;
        setFollowing(true);
        recordMarketInterest("followedShops", shopSlug);
      }
    } catch (followError) {
      setError(followError instanceof Error ? followError.message : "Could not update your follow.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span>
      <button
        type="button"
        disabled={busy}
        onClick={() => void toggleFollow()}
        aria-label={iconOnly ? (following ? "Unfollow shop" : "Follow shop") : undefined}
        title={iconOnly ? (following ? "Following" : "Follow") : undefined}
        className={`font-semibold text-[#0B192C] disabled:opacity-50 ${
          iconOnly
            ? "flex h-10 w-10 items-center justify-center rounded-full bg-black/50 text-white shadow backdrop-blur hover:bg-black/70"
            : `border border-[#0B192C] hover:bg-slate-100 ${compact ? "px-2.5 py-1 text-xs" : "px-3 py-2 text-sm"}`
        }`}
      >
        {iconOnly ? (
          <UserRoundPlus aria-hidden="true" className={`h-5 w-5 ${following ? "text-amber-300" : ""}`} />
        ) : busy ? "…" : following ? "Following" : "Follow"}
      </button>
      {error && <span role="alert" className="ml-2 text-xs text-red-700">{error}</span>}
    </span>
  );
}
