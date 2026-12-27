"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Activity as ActivityIcon, Eye, MessageCircle, Search, Send, UsersRound } from "lucide-react";
import { supabase } from "@/lib/supabase";

type Message = {
  id: string;
  sender_id: string;
  recipient_id: string;
  body: string;
  created_at: string;
  read_at: string | null;
};

type Contact = {
  id: string;
  full_name: string;
  role: string;
  avatar_url: string | null;
  follower_count: number;
  following_count: number;
  interaction_count?: number;
};

type Activity = {
  id: string;
  user_id: string;
  action: string;
  created_at: string;
  product_title: string;
};

type ProfileView = { id: string; viewer_id: string; viewed_at: string };
type ActivitySection = "followers" | "viewers" | "activity" | null;

const activityActions = new Set(["like", "share", "favorite", "comment", "follow"]);

function RoleBadge({ role }: { role: string }) {
  return (
    <span className="inline-flex rounded-full bg-[#F59E0B] px-2 py-0.5 text-[10px] font-bold text-[#0B192C]">
      {role === "buyer" ? "Buyer" : "Seller"}
    </span>
  );
}

function ContactAvatar({ contact }: { contact: Contact }) {
  return contact.avatar_url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={contact.avatar_url} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />
  ) : (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#0B192C] text-sm font-bold text-white">
      {(contact.full_name || "K").slice(0, 1).toUpperCase()}
    </span>
  );
}

export default function ChatInbox() {
  const searchParams = useSearchParams();
  const requestedContact = searchParams.get("to") ?? "";
  const requestedName = searchParams.get("name") ?? "";
  const [userId, setUserId] = useState("");
  const [role, setRole] = useState("buyer");
  const [messages, setMessages] = useState<Message[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [relatedContacts, setRelatedContacts] = useState<Contact[]>([]);
  const [suggestedContacts, setSuggestedContacts] = useState<Contact[]>([]);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [profileViews, setProfileViews] = useState<ProfileView[]>([]);
  const [selectedActivitySection, setSelectedActivitySection] = useState<ActivitySection>(null);
  const [activeContact, setActiveContact] = useState("");
  const [directorySearch, setDirectorySearch] = useState("");
  const [searchResults, setSearchResults] = useState<Contact[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadMessages = useCallback(async (currentUserId: string) => {
    const rows: Message[] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data: messageData, error: messageError } = await supabase.from("direct_messages")
        .select("id,sender_id,recipient_id,body,created_at,read_at")
        .or(`sender_id.eq.${currentUserId},recipient_id.eq.${currentUserId}`)
        .order("created_at", { ascending: true })
        .range(offset, offset + 999);
      if (messageError) throw messageError;
      rows.push(...((messageData ?? []) as Message[]));
      if ((messageData ?? []).length < 1000) break;
    }
    const historyContactIds = [...new Set(rows.map((message) =>
      message.sender_id === currentUserId ? message.recipient_id : message.sender_id,
    ))];
    const profileIds = [...historyContactIds];
    if (requestedContact && requestedContact !== currentUserId && !profileIds.includes(requestedContact)) {
      profileIds.push(requestedContact);
    }

    const [
      suggestionResult,
      { data: profileData, error: profileError },
    ] = await Promise.all([
      supabase.rpc("get_message_suggestions"),
      profileIds.length
        ? supabase.from("public_profile_directory")
          .select("id,full_name,role,avatar_url,follower_count,following_count")
          .in("id", profileIds)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (profileError) throw profileError;
    let suggestionData = suggestionResult.data;
    if (suggestionResult.error) {
      const { data: fallbackSuggestions, error: fallbackError } = await supabase
        .from("public_profile_directory")
        .select("id,full_name,role,avatar_url,follower_count,following_count")
        .neq("id", currentUserId).order("follower_count", { ascending: false }).limit(20);
      if (fallbackError) throw fallbackError;
      suggestionData = fallbackSuggestions;
    }
    const suggested = ((suggestionData ?? []) as Contact[]).slice(0, 20);
    const profileRows = (profileData ?? []) as Contact[];
    setSuggestedContacts(suggested);
    setContacts(profileRows.filter((contact) => historyContactIds.includes(contact.id)));
    setRelatedContacts((current) => [
      ...current,
      ...profileRows.filter((contact) => !historyContactIds.includes(contact.id)),
    ].filter((contact, index, list) => list.findIndex((item) => item.id === contact.id) === index));
    setMessages(rows);
    setError("");
    setActiveContact((current) =>
      requestedContact && profileRows.some((contact) => contact.id === requestedContact)
        ? requestedContact
        : historyContactIds.includes(current) ? current : historyContactIds[0] ?? "",
    );

  }, [requestedContact]);

  useEffect(() => {
    if (!activeContact || !userId) return;
    const unread = messages.filter((message) =>
      message.sender_id === activeContact && message.recipient_id === userId && !message.read_at,
    );
    if (!unread.length) return;
    const readAt = new Date().toISOString();
    void supabase.from("direct_messages")
      .update({ read_at: readAt })
      .eq("recipient_id", userId)
      .eq("sender_id", activeContact)
      .in("id", unread.map((message) => message.id))
      .then(({ error: readError }) => {
        if (readError) {
          setError(readError.message);
          return;
        }
        setMessages((current) => current.map((message) =>
          unread.some((item) => item.id === message.id) ? { ...message, read_at: readAt } : message,
        ));
      });
  }, [activeContact, messages, userId]);

  const loadActivity = useCallback(async (currentUserId: string, currentRole: string) => {
    const [
      { data: viewRows, error: viewsError },
      { data: ownedShops, error: shopsError },
    ] = await Promise.all([
      supabase.from("profile_views").select("id,viewer_id,viewed_at")
        .eq("profile_id", currentUserId).order("viewed_at", { ascending: false }).limit(20),
      currentRole === "buyer"
        ? Promise.resolve({ data: [], error: null })
        : supabase.from("shops").select("id").eq("owner_id", currentUserId),
    ]);
    if (viewsError) throw viewsError;
    if (shopsError) throw shopsError;
    const views = (viewRows ?? []) as ProfileView[];
    setProfileViews(views);
    const shopIds = (ownedShops ?? []).map((shop) => shop.id);
    if (!shopIds.length) {
      setActivity([]);
      const { data: viewerProfiles, error: viewerError } = views.length
        ? await supabase.from("public_profile_directory")
          .select("id,full_name,role,avatar_url,follower_count,following_count")
          .in("id", views.map((view) => view.viewer_id))
        : { data: [], error: null };
      if (viewerError) throw viewerError;
      setRelatedContacts([
        ...((viewerProfiles ?? []) as Contact[]),
      ].filter((contact, index, list) => list.findIndex((item) => item.id === contact.id) === index));
      return;
    }

    const [{ data: products, error: productsError }, { data: follows, error: followsError }] =
      await Promise.all([
        supabase.from("products").select("id,title").in("shop_id", shopIds),
        supabase.from("shop_follows").select("user_id,created_at")
          .in("shop_id", shopIds).order("created_at", { ascending: false }).limit(20),
      ]);
    if (productsError) throw productsError;
    if (followsError) throw followsError;
    const productRows = products ?? [];
    const productIds = productRows.map((product) => product.id);
    const { data: interactions, error: interactionsError } = productIds.length
      ? await supabase.from("market_interaction_events")
        .select("id,user_id,product_id,action,created_at")
        .in("product_id", productIds).order("created_at", { ascending: false }).limit(40)
      : { data: [], error: null };
    if (interactionsError) throw interactionsError;
    const peopleIds = [...new Set([
      ...(follows ?? []).map((follow) => follow.user_id),
      ...(interactions ?? []).map((event) => event.user_id),
      ...views.map((view) => view.viewer_id),
    ])];
    const { data: people, error: peopleError } = peopleIds.length
      ? await supabase.from("public_profile_directory")
        .select("id,full_name,role,avatar_url,follower_count,following_count")
        .in("id", peopleIds)
      : { data: [], error: null };
    if (peopleError) throw peopleError;

    const titleById = new Map(productRows.map((product) => [product.id, product.title]));
    const events: Activity[] = [
      ...(follows ?? []).map((follow, index) => ({
        id: `follow-${follow.user_id}-${follow.created_at}-${index}`,
        user_id: follow.user_id,
        action: "follow",
        created_at: follow.created_at,
        product_title: "",
      })),
      ...(interactions ?? []).map((event) => ({
        id: event.id,
        user_id: event.user_id,
        action: event.action,
        created_at: event.created_at,
        product_title: titleById.get(event.product_id) ?? "your video or product",
      })),
    ].filter((event) => activityActions.has(event.action))
      .sort((left, right) => right.created_at.localeCompare(left.created_at)).slice(0, 30);
    const peopleById = new Map((people ?? []).map((person) => [person.id, person]));
    setRelatedContacts([
      ...peopleById.values(),
    ].filter((contact, index, list) => list.findIndex((item) => item.id === contact.id) === index));
    setActivity(events);
  }, []);

  useEffect(() => {
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    async function initialize() {
      const { data, error: authError } = await supabase.auth.getSession();
      if (authError) throw authError;
      if (!active) return;
      if (!data.session?.user) {
        setLoading(false);
        return;
      }
      const id = data.session.user.id;
      setUserId(id);
      const { data: profile, error: profileError } = await supabase.from("profiles")
        .select("role").eq("id", id).maybeSingle();
      if (profileError) throw profileError;
      const currentRole = profile?.role ?? "buyer";
      setRole(currentRole);
      await Promise.all([loadMessages(id), loadActivity(id, currentRole)]);
      const { error: seenError } = await supabase.rpc("mark_inbox_activity_seen");
      if (seenError) throw seenError;
      if (!active) return;
      channel = supabase.channel(`direct-messages-${id}-${crypto.randomUUID()}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "direct_messages" }, () => {
          void loadMessages(id).catch((loadError: unknown) =>
            setError(loadError instanceof Error ? loadError.message : "Could not refresh messages."),
          );
        })
        .on("postgres_changes", { event: "*", schema: "public", table: "shop_follows" }, () => {
          void loadActivity(id, currentRole).catch((loadError: unknown) =>
            setError(loadError instanceof Error ? loadError.message : "Could not refresh inbox activity."),
          );
        })
        .on("postgres_changes", { event: "*", schema: "public", table: "market_interaction_events" }, () => {
          void loadActivity(id, currentRole).catch((loadError: unknown) =>
            setError(loadError instanceof Error ? loadError.message : "Could not refresh inbox activity."),
          );
        })
        .on("postgres_changes", { event: "*", schema: "public", table: "profile_views" }, () => {
          void loadActivity(id, currentRole).catch((loadError: unknown) =>
            setError(loadError instanceof Error ? loadError.message : "Could not refresh profile viewers."),
          );
        })
        .subscribe();
    }
    void initialize().catch((loadError: unknown) => {
      if (active) setError(loadError instanceof Error ? loadError.message : "Could not load your inbox.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [loadActivity, loadMessages]);

  const conversation = useMemo(() => messages.filter((message) =>
    (message.sender_id === userId && message.recipient_id === activeContact)
      || (message.sender_id === activeContact && message.recipient_id === userId),
  ), [activeContact, messages, userId]);
  const peopleById = new Map([
    ...contacts.map((contact) => [contact.id, contact] as const),
    ...relatedContacts.map((contact) => [contact.id, contact] as const),
    ...suggestedContacts.map((contact) => [contact.id, contact] as const),
    ...searchResults.map((contact) => [contact.id, contact] as const),
  ]);
  const currentContact = peopleById.get(activeContact);
  const visibleAccounts = directorySearch.trim() ? searchResults : suggestedContacts;
  const unreadCountFor = (contactId: string) => messages.filter((message) =>
    message.sender_id === contactId && message.recipient_id === userId && !message.read_at,
  ).length;
  const followers = activity.filter((item) => item.action === "follow");
  const productActivity = activity.filter((item) => item.action !== "follow");
  const isSeller = role === "buyer_seller" || role === "super_admin";
  const viewerCount = profileViews.length;
  const inboxRows = isSeller
    ? [
      { key: "followers" as const, title: "New Followers", description: "People following your stall", count: followers.length, icon: UsersRound },
      { key: "viewers" as const, title: "Stall Viewers", description: "People who visited your storefront", count: viewerCount, icon: Eye },
      { key: "activity" as const, title: "Activity", description: "Likes, shares, and comments", count: productActivity.length, icon: ActivityIcon },
    ]
    : [
      { key: "viewers" as const, title: "Profile Viewers", description: "People who visited your profile", count: viewerCount, icon: Eye },
    ];

  async function searchAccounts(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = directorySearch.trim();
    if (!term) {
      setSearchResults([]);
      return;
    }
    const { data, error: searchError } = await supabase.from("public_profile_directory")
      .select("id,full_name,role,avatar_url,follower_count,following_count")
      .neq("id", userId).ilike("full_name", `%${term}%`).limit(20);
    if (searchError) {
      setError(searchError.message);
      return;
    }
    setSearchResults((data ?? []) as Contact[]);
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = draft.trim();
    if (!userId || !activeContact || !body) return;
    setBusy(true);
    setError("");
    const { error: sendError } = await supabase.from("direct_messages").insert({
      sender_id: userId,
      recipient_id: activeContact,
      body,
    });
    if (sendError) {
      setError(sendError.message);
    } else {
      setDraft("");
      await loadMessages(userId);
    }
    setBusy(false);
  }

  if (!userId && !loading) {
    return (
      <main className="min-h-[65vh] bg-[#0B192C] px-4 py-12 pb-24">
        <section className="mx-auto max-w-xl border border-[#F59E0B] bg-white p-7 text-center">
          <h1 className="text-2xl font-bold text-[#0B192C]">Sign in to open your inbox</h1>
          <p className="mt-2 text-sm text-[#0B192C]/70">Message any Kamukunji Market account and keep your conversation history.</p>
          <Link href={`/login?next=${encodeURIComponent(`/chat${requestedContact ? `?to=${requestedContact}` : ""}`)}`} className="mt-5 inline-block bg-[#0B192C] px-5 py-3 font-semibold text-white">Sign in</Link>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-[65vh] bg-[#0B192C] px-3 py-6 pb-24 text-white sm:px-6">
      <div className="mx-auto max-w-6xl">
        <h1 className="mb-1 text-2xl font-black text-white">Inbox</h1>
        <p className="mb-4 text-sm text-white/70">Messages and account activity, all in one place.</p>
        {error && <p role="alert" className="mb-4 rounded-lg border border-[#F59E0B] bg-[#F59E0B] px-4 py-2 text-sm font-medium text-[#0B192C]">{error}</p>}

        <section aria-label="Inbox activity" className="mb-4 overflow-hidden rounded-xl border border-[#F59E0B] bg-[#0B192C]">
          {inboxRows.map(({ key, title, description, count, icon: Icon }) => (
            <button key={key} type="button"
              aria-expanded={selectedActivitySection === key}
              onClick={() => setSelectedActivitySection((current) => current === key ? null : key)}
              className="flex w-full items-center gap-3 border-b border-white/15 px-4 py-3 text-left last:border-b-0 hover:bg-white/10">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#F59E0B] text-[#F59E0B]">
                <Icon aria-hidden="true" className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold text-white">{title}</span>
                <span className="block truncate text-xs text-white/65">{description}</span>
              </span>
              <span className="flex h-7 min-w-7 items-center justify-center rounded-full bg-[#F59E0B] px-2 text-xs font-black text-[#0B192C]">
                {count}
              </span>
            </button>
          ))}
        </section>

        {selectedActivitySection && (
          <section aria-live="polite" className="mb-4 rounded-xl border border-[#F59E0B] bg-white p-4 text-[#0B192C]">
            <h2 className="text-sm font-bold">
              {selectedActivitySection === "followers" ? "New Followers"
                : selectedActivitySection === "viewers" ? (isSeller ? "Stall Viewers" : "Profile Viewers")
                  : "Activity"}
            </h2>
            <div className="mt-3 space-y-2">
              {selectedActivitySection === "followers" && followers.map((item) => {
                const person = peopleById.get(item.user_id);
                return (
                  <button key={item.id} type="button" onClick={() => person && setActiveContact(person.id)}
                    className="flex w-full items-center gap-3 rounded-lg border border-[#0B192C]/15 p-2 text-left hover:border-[#F59E0B]">
                    {person && <ContactAvatar contact={person} />}
                    <span className="min-w-0 flex-1 truncate text-sm">
                      <strong>{person?.full_name || "A member"}</strong> followed your stall
                    </span>
                    <time className="shrink-0 text-xs text-[#0B192C]/60">{new Date(item.created_at).toLocaleDateString()}</time>
                  </button>
                );
              })}
              {selectedActivitySection === "viewers" && profileViews.map((view) => {
                const person = peopleById.get(view.viewer_id);
                return (
                  <button key={view.id} type="button" onClick={() => person && setActiveContact(person.id)}
                    className="flex w-full items-center gap-3 rounded-lg border border-[#0B192C]/15 p-2 text-left hover:border-[#F59E0B]">
                    {person && <ContactAvatar contact={person} />}
                    <span className="min-w-0 flex-1 truncate text-sm">
                      <strong>{person?.full_name || "A member"}</strong> viewed your {isSeller ? "stall" : "profile"}
                    </span>
                    <time className="shrink-0 text-xs text-[#0B192C]/60">{new Date(view.viewed_at).toLocaleDateString()}</time>
                  </button>
                );
              })}
              {selectedActivitySection === "activity" && productActivity.map((item) => {
                const person = peopleById.get(item.user_id);
                const actionLabel = item.action === "like" ? "liked" : item.action === "share" ? "shared" : item.action === "comment" ? "commented on" : "saved";
                return (
                  <button key={item.id} type="button" onClick={() => person && setActiveContact(person.id)}
                    className="flex w-full items-center gap-3 rounded-lg border border-[#0B192C]/15 p-2 text-left hover:border-[#F59E0B]">
                    {person && <ContactAvatar contact={person} />}
                    <span className="min-w-0 flex-1 truncate text-sm">
                      <strong>{person?.full_name || "A member"}</strong> {actionLabel} {item.product_title}
                    </span>
                    <time className="shrink-0 text-xs text-[#0B192C]/60">{new Date(item.created_at).toLocaleDateString()}</time>
                  </button>
                );
              })}
              {((selectedActivitySection === "followers" && !followers.length)
                || (selectedActivitySection === "viewers" && !profileViews.length)
                || (selectedActivitySection === "activity" && !productActivity.length)) && (
                <p className="py-3 text-sm text-[#0B192C]/60">New activity will appear here.</p>
              )}
            </div>
          </section>
        )}

        <section className="mb-4 rounded-xl border border-[#F59E0B] bg-[#0B192C] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#F59E0B]">Suggested to Chat</h2>
              <p className="mt-1 text-xs text-white/65">Start a conversation with suggested accounts or search for anyone.</p>
            </div>
            <form onSubmit={(event) => void searchAccounts(event)} className="flex min-w-[16rem] flex-1 gap-2 sm:max-w-sm">
              <label className="sr-only" htmlFor="account-search">Find an account</label>
              <input id="account-search" value={directorySearch} onChange={(event) => setDirectorySearch(event.target.value)}
                placeholder="Search any account by name" className="min-w-0 flex-1 rounded-lg border border-white/25 bg-[#0B192C] px-3 py-2 text-sm text-white placeholder:text-white/45" />
              <button aria-label="Search accounts" className="rounded-lg bg-[#F59E0B] px-3 text-[#0B192C]"><Search aria-hidden="true" className="h-4 w-4" /></button>
            </form>
          </div>
          <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
            {visibleAccounts.map((contact) => (
              <button key={contact.id} type="button" onClick={() => setActiveContact(contact.id)}
                className={`flex min-w-48 shrink-0 items-center gap-2 rounded-lg border p-2 text-left ${activeContact === contact.id ? "border-[#F59E0B] bg-white/10" : "border-white/15 bg-[#0B192C]"}`}>
                <ContactAvatar contact={contact} />
                <span className="min-w-0">
                  <span className="block truncate text-xs font-semibold text-white">{contact.full_name || "Kamukunji member"}</span>
                  <RoleBadge role={contact.role} />
                </span>
              </button>
            ))}
            {visibleAccounts.length === 0 && directorySearch.trim() && (
              <p className="py-3 text-xs text-white/60">No accounts match that name.</p>
            )}
          </div>
        </section>

        <section className="grid min-h-[58vh] overflow-hidden rounded-xl border border-[#F59E0B] bg-white md:grid-cols-[19rem_1fr]">
          <aside className="border-b border-[#0B192C]/15 bg-white p-4 md:border-b-0 md:border-r">
            <h2 className="flex items-center gap-2 font-bold text-[#0B192C]">
              <MessageCircle aria-hidden="true" className="h-4 w-4 text-[#F59E0B]" />
              Chats
            </h2>
            <div className="mt-3 max-h-[55vh] space-y-1 overflow-y-auto">
              {contacts.map((contact) => (
                <button key={contact.id} type="button" onClick={() => setActiveContact(contact.id)}
                  className={`flex w-full items-center gap-3 rounded-lg border px-3 py-3 text-left ${contact.id === activeContact ? "border-[#F59E0B] bg-[#0B192C]/5" : "border-transparent hover:bg-[#0B192C]/5"}`}>
                  <ContactAvatar contact={contact} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-[#0B192C]">{contact.full_name || "Kamukunji member"}</span>
                    <RoleBadge role={contact.role} />
                    <span className="mt-1 block text-[10px] text-[#0B192C]/60">{contact.follower_count} followers · {contact.following_count} following</span>
                  </span>
                  {unreadCountFor(contact.id) > 0 && <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-[#F59E0B] px-1.5 text-xs font-black text-[#0B192C]">{unreadCountFor(contact.id)}</span>}
                </button>
              ))}
              {contacts.length === 0 && <p className="mt-4 text-sm text-[#0B192C]/60">Your chat history will appear here.</p>}
            </div>
          </aside>
          <div className="flex min-h-[55vh] flex-col">
            <header className="flex items-center gap-3 border-b border-[#0B192C]/15 px-4 py-3">
              {currentContact && <ContactAvatar contact={currentContact} />}
              <div>
                <p className="font-semibold text-[#0B192C]">{currentContact?.full_name || requestedName || "Select an account"}</p>
                {currentContact && <RoleBadge role={currentContact.role} />}
              </div>
            </header>
            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {loading ? <p className="text-sm text-[#0B192C]/60">Loading messages…</p> : conversation.map((message) => (
                <div key={message.id} className={`max-w-[85%] ${message.sender_id === userId ? "ml-auto" : ""}`}>
                  <p className={`whitespace-pre-wrap rounded-lg px-3 py-2 text-sm ${message.sender_id === userId ? "bg-[#0B192C] text-white" : "bg-[#F59E0B] text-[#0B192C]"}`}>{message.body}</p>
                  <time className="mt-1 block text-[10px] text-[#0B192C]/55">{new Date(message.created_at).toLocaleString()}</time>
                </div>
              ))}
            </div>
            {activeContact && (
              <form onSubmit={(event) => void sendMessage(event)} className="flex gap-2 border-t border-[#0B192C]/15 p-3">
                <label className="sr-only" htmlFor="chat-message">Message</label>
                <input id="chat-message" value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={4000} placeholder="Write a message…" className="min-w-0 flex-1 rounded-lg border border-[#0B192C]/20 px-3 py-2 text-sm text-[#0B192C] placeholder:text-[#0B192C]/45" />
                <button type="submit" disabled={busy || !draft.trim()} aria-label="Send message" className="rounded-lg bg-[#F59E0B] px-4 text-[#0B192C] disabled:opacity-50"><Send aria-hidden="true" className="h-4 w-4" /></button>
              </form>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
