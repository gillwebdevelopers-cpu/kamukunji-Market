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
  avatarUrl = null,
}: {
  shopId: string;
  shopSlug: string;
  compact?: boolean;
  iconOnly?: boolean;
  avatarUrl?: string | null;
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
            ? "relative flex h-12 w-12 items-center justify-center rounded-full border-2 border-white bg-[#0B192C] text-white shadow-lg"
            : compact
              ? "rounded-md border-2 border-[#F59E0B] bg-[#F59E0B] px-4 py-2 text-sm font-black text-[#0B192C] shadow hover:bg-amber-300"
              : "border border-[#0B192C] px-3 py-2 text-sm hover:bg-slate-100"
        }`}
      >
        {iconOnly ? (
          <>
            {avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatarUrl} alt="" className="h-full w-full rounded-full object-cover" />
            ) : <span aria-hidden="true" className="font-black">{shopSlug.slice(0, 1).toUpperCase()}</span>}
            <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border border-white bg-[#F59E0B] text-[#0B192C]">
              <UserRoundPlus aria-hidden="true" className="h-3 w-3" />
            </span>
          </>
        ) : busy ? "…" : following ? "Following" : "Follow"}
      </button>
      {error && <span role="alert" className="ml-2 text-xs text-red-700">{error}</span>}
    </span>
  );
}
