"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";

type AccountProfile = {
  id: string;
  full_name: string;
  phone_number: string;
  delivery_county: string;
  delivery_sub_county: string;
  delivery_town: string;
  avatar_url: string | null;
  role: string;
  follower_count: number;
  following_count: number;
};

type FollowedShop = {
  shops: { id: string; name: string; slug: string }[] | { id: string; name: string; slug: string } | null;
};

export default function BuyerAccount() {
  const router = useRouter();
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [form, setForm] = useState({
    full_name: "",
    phone_number: "",
    delivery_county: "",
    delivery_sub_county: "",
    delivery_town: "",
  });
  const [avatar, setAvatar] = useState<File | null>(null);
  const [following, setFollowing] = useState<FollowedShop[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    async function loadAccount() {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!authData.user) {
        router.replace(`/login?next=${encodeURIComponent("/account")}`);
        return;
      }

      const [{ data: profileData, error: profileError }, { data: followData, error: followError }] =
        await Promise.all([
          supabase.from("profiles")
            .select("id,full_name,phone_number,delivery_county,delivery_sub_county,delivery_town,avatar_url,role")
            .eq("id", authData.user.id)
            .single(),
          supabase.from("shop_follows")
            .select("shops(id,name,slug)")
            .eq("user_id", authData.user.id)
            .order("created_at", { ascending: false }),
        ]);
      if (profileError) throw profileError;
      if (followError) throw followError;

      const { data: directoryData, error: directoryError } = await supabase
        .from("public_profile_directory")
        .select("follower_count,following_count")
        .eq("id", authData.user.id)
        .maybeSingle();
      if (directoryError) throw directoryError;
      if (!active) return;
      const current = {
        ...(profileData as Omit<AccountProfile, "follower_count" | "following_count">),
        follower_count: Number(directoryData?.follower_count ?? 0),
        following_count: Number(directoryData?.following_count ?? 0),
      };
      setProfile(current);
      setForm({
        full_name: current.full_name,
        phone_number: current.phone_number,
        delivery_county: current.delivery_county,
        delivery_sub_county: current.delivery_sub_county,
        delivery_town: current.delivery_town,
      });
      setFollowing((followData ?? []) as FollowedShop[]);
    }

    void loadAccount().catch((loadError: unknown) => {
      if (active) setError(loadError instanceof Error ? loadError.message : "Could not load your account.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [router]);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      let avatarUrl = profile.avatar_url;
      if (avatar) {
        if (!avatar.type.startsWith("image/") || avatar.size > 10 * 1024 * 1024) {
          throw new Error("Choose an image no larger than 10 MB.");
        }
        const path = `${profile.id}/${crypto.randomUUID()}-${avatar.name.replace(/[^a-zA-Z0-9._-]/g, "-")}`;
        const { error: uploadError } = await supabase.storage
          .from("product-images")
          .upload(path, avatar, { contentType: avatar.type, upsert: false });
        if (uploadError) throw uploadError;
        avatarUrl = supabase.storage.from("product-images").getPublicUrl(path).data.publicUrl;
      }
      const { data, error: saveError } = await supabase.from("profiles")
        .update({
          ...form,
          avatar_url: avatarUrl,
        })
        .eq("id", profile.id)
        .select("id,full_name,phone_number,delivery_county,delivery_sub_county,delivery_town,avatar_url,role")
        .single();
      if (saveError) throw saveError;
      setProfile({ ...profile, ...(data as Omit<AccountProfile, "follower_count" | "following_count">) });
      setAvatar(null);
      setNotice("Your account details are saved.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save your account details.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 pb-24 sm:px-8">
      <div className="mx-auto max-w-3xl">
        <header className="mb-6">
          <p className="text-sm font-bold uppercase tracking-widest text-amber-700">Your account</p>
          <h1 className="mt-1 text-3xl font-black text-[#0B192C]">Personal details</h1>
          <p className="mt-2 text-sm text-slate-600">Manage your profile, delivery location, and followed stalls.</p>
        </header>

        {(error || notice) && (
          <p role={error ? "alert" : "status"} className={`mb-5 rounded-lg p-3 text-sm ${error ? "bg-red-50 text-red-800" : "bg-green-50 text-green-800"}`}>
            {error || notice}
          </p>
        )}
        {loading ? (
          <p className="rounded-xl bg-white p-6 text-sm text-slate-600">Loading your account…</p>
        ) : profile ? (
          <>
            <form onSubmit={(event) => void saveProfile(event)} className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
              <div className="flex items-center gap-4">
                {profile.avatar_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={profile.avatar_url} alt="" className="h-20 w-20 rounded-full object-cover" />
                ) : (
                  <div aria-hidden="true" className="flex h-20 w-20 items-center justify-center rounded-full bg-slate-200 text-2xl font-bold text-slate-600">
                    {profile.full_name.slice(0, 1).toUpperCase() || "?"}
                  </div>
                )}
                <label className="text-sm font-semibold text-slate-800">
                  Profile picture
                  <input type="file" accept="image/*" onChange={(event) => setAvatar(event.target.files?.[0] ?? null)} className="mt-2 block max-w-full text-xs" />
                </label>
              </div>
              <label className="block text-sm font-semibold text-slate-800">
                Name
                <input required value={form.full_name} onChange={(event) => setForm({ ...form, full_name: event.target.value })} className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-3" />
              </label>
              <label className="block text-sm font-semibold text-slate-800">
                Phone
                <input value={form.phone_number} onChange={(event) => setForm({ ...form, phone_number: event.target.value })} inputMode="tel" className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-3" />
              </label>
              <div className="grid gap-4 sm:grid-cols-3">
                {([
                  ["delivery_county", "County"],
                  ["delivery_sub_county", "Sub-County"],
                  ["delivery_town", "Town"],
                ] as const).map(([field, label]) => (
                  <label key={field} className="block text-sm font-semibold text-slate-800">
                    {label}
                    <input value={form[field]} onChange={(event) => setForm({ ...form, [field]: event.target.value })} className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-3" />
                  </label>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-slate-600">
                  <span className="font-bold text-slate-900">{profile.follower_count}</span> followers
                  <span className="mx-2">·</span>
                  <span className="font-bold text-slate-900">{profile.following_count}</span> following
                </p>
                <button type="submit" disabled={busy} className="rounded-lg bg-[#0B192C] px-5 py-3 font-bold text-white disabled:opacity-60">
                  {busy ? "Saving…" : "Save details"}
                </button>
              </div>
            </form>

            <section className="mt-5 grid gap-3 sm:grid-cols-2">
              <Link href="/cart" className="rounded-xl border border-slate-200 bg-white p-5 font-bold text-[#0B192C] shadow-sm hover:border-amber-400">
                Cart
              </Link>
              <Link href="/orders" className="rounded-xl border border-slate-200 bg-white p-5 font-bold text-[#0B192C] shadow-sm hover:border-amber-400">
                Orders
              </Link>
            </section>

            <section className="mt-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
              <h2 className="text-lg font-black text-[#0B192C]">Following</h2>
              {following.length ? (
                <ul className="mt-3 divide-y divide-slate-100">
                  {following.map((follow) => {
                    const followedShop = Array.isArray(follow.shops) ? follow.shops[0] : follow.shops;
                    return followedShop ? (
                      <li key={followedShop.id} className="py-3">
                        <Link href={`/shop/${followedShop.slug}`} className="font-semibold text-slate-800 hover:text-amber-700">
                          {followedShop.name}
                        </Link>
                      </li>
                    ) : null;
                  })}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-slate-600">You are not following any stalls yet.</p>
              )}
            </section>

            {(profile.role === "buyer_seller" || profile.role === "super_admin") && (
              <Link href="/dashboard" className="mt-5 inline-block text-sm font-semibold text-slate-600 underline">
                Seller Admin
              </Link>
            )}
          </>
        ) : null}
      </div>
    </main>
  );
}
