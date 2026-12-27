"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Search, Send } from "lucide-react";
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

const activityActions = new Set(["like", "share", "favorite", "comment", "follow"]);

function RoleBadge({ role }: { role: string }) {
  return (
    <span className="inline-flex rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-900">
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
  const [messages, setMessages] = useState<Message[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [suggestedContacts, setSuggestedContacts] = useState<Contact[]>([]);
  const [activity, setActivity] = useState<Activity[]>([]);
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
    const contactIds = [...new Set(rows.map((message) =>
      message.sender_id === currentUserId ? message.recipient_id : message.sender_id,
    ))];
    if (requestedContact && requestedContact !== currentUserId && !contactIds.includes(requestedContact)) {
      contactIds.push(requestedContact);
    }

    const [
      suggestionResult,
      { data: profileData, error: profileError },
    ] = await Promise.all([
      supabase.rpc("get_message_suggestions"),
      contactIds.length
        ? supabase.from("public_profile_directory")
          .select("id,full_name,role,avatar_url,follower_count,following_count")
          .in("id", contactIds)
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
    setContacts(profileRows);
    setMessages(rows);
    setError("");
    setActiveContact((current) =>
      requestedContact && contactIds.includes(requestedContact)
        ? requestedContact
        : contactIds.includes(current) ? current : contactIds[0] ?? "",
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

  const loadActivity = useCallback(async (currentUserId: string) => {
    const { data: ownedShops, error: shopsError } = await supabase.from("shops")
      .select("id").eq("owner_id", currentUserId);
    if (shopsError) throw shopsError;
    const shopIds = (ownedShops ?? []).map((shop) => shop.id);
    if (!shopIds.length) {
      setActivity([]);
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
    setContacts((current) => [
      ...current,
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
      await Promise.all([loadMessages(id), loadActivity(id)]);
      if (!active) return;
      channel = supabase.channel(`direct-messages-${id}-${crypto.randomUUID()}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "direct_messages" }, () => {
          void loadMessages(id).catch((loadError: unknown) =>
            setError(loadError instanceof Error ? loadError.message : "Could not refresh messages."),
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

  const currentContact = contacts.find((contact) => contact.id === activeContact)
    ?? suggestedContacts.find((contact) => contact.id === activeContact);
  const conversation = useMemo(() => messages.filter((message) =>
    (message.sender_id === userId && message.recipient_id === activeContact)
      || (message.sender_id === activeContact && message.recipient_id === userId),
  ), [activeContact, messages, userId]);
  const peopleById = new Map([
    ...contacts.map((contact) => [contact.id, contact] as const),
    ...suggestedContacts.map((contact) => [contact.id, contact] as const),
  ]);
  const visibleAccounts = directorySearch.trim() ? searchResults : suggestedContacts;
  const unreadCountFor = (contactId: string) => messages.filter((message) =>
    message.sender_id === contactId && message.recipient_id === userId && !message.read_at,
  ).length;
  const followers = activity.filter((item) => item.action === "follow");
  const storyContacts = [...suggestedContacts, ...contacts]
    .filter((contact, index, all) => all.findIndex((item) => item.id === contact.id) === index)
    .slice(0, 20);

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
      <main className="min-h-[65vh] px-4 py-12 pb-24">
        <section className="mx-auto max-w-xl border border-slate-200 bg-white p-7 text-center">
          <h1 className="text-2xl font-bold text-[#0B192C]">Sign in to open your inbox</h1>
          <p className="mt-2 text-sm text-slate-600">Message any Kamukunji Market account and keep your conversation history.</p>
          <Link href={`/login?next=${encodeURIComponent(`/chat${requestedContact ? `?to=${requestedContact}` : ""}`)}`} className="mt-5 inline-block bg-[#0B192C] px-5 py-3 font-semibold text-white">Sign in</Link>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-[65vh] bg-[#0B192C] px-3 py-6 pb-24 text-white sm:px-6">
      <div className="mx-auto max-w-6xl">
        <h1 className="mb-1 text-2xl font-black text-white">Inbox</h1>
        <p className="mb-4 text-sm text-amber-200">Messages, followers, and the latest stall interactions.</p>
        {error && <p role="alert" className="mb-4 rounded-lg border border-red-300 bg-red-950 px-4 py-2 text-sm text-red-100">{error}</p>}

        <section className="mb-4 rounded-xl border border-white/15 bg-[#142640] p-4">
          <h2 className="text-sm font-bold text-white">What&apos;s good?</h2>
          <div className="mt-3 flex gap-4 overflow-x-auto pb-2">
            {storyContacts.map((contact) => (
              <button key={contact.id} type="button" onClick={() => setActiveContact(contact.id)}
                className="flex w-16 shrink-0 flex-col items-center gap-1 text-center">
                <span className={`rounded-full p-[3px] ${activeContact === contact.id ? "bg-amber-400" : "bg-gradient-to-tr from-pink-500 via-amber-400 to-purple-500"}`}>
                  <span className="block rounded-full bg-[#0B192C] p-[2px]"><ContactAvatar contact={contact} /></span>
                </span>
                <span className="w-full truncate text-[10px] text-white/80">{contact.full_name || "Kamukunji"}</span>
              </button>
            ))}
            {storyContacts.length === 0 && <p className="text-xs text-white/60">Active stalls and contacts will appear here.</p>}
          </div>
        </section>

        <section className="mb-4 grid gap-3 md:grid-cols-2">
          <div className="rounded-xl bg-gradient-to-r from-fuchsia-600 via-pink-500 to-rose-400 p-4 text-white shadow-lg">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-white/80">New Followers</p>
                <h2 className="mt-1 text-lg font-black">{followers.length} recent follow{followers.length === 1 ? "" : "s"}</h2>
              </div>
              <span className="text-3xl" aria-hidden="true">♡</span>
            </div>
            {followers.slice(0, 3).map((item) => (
              <p key={item.id} className="mt-2 truncate text-xs text-white/90">
                <strong>{peopleById.get(item.user_id)?.full_name || "A member"}</strong> followed your stall
              </p>
            ))}
            {!followers.length && <p className="mt-2 text-xs text-white/80">New stall followers will show here.</p>}
          </div>
          <div className="rounded-xl bg-gradient-to-r from-amber-400 via-orange-400 to-rose-400 p-4 text-[#0B192C] shadow-lg">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#0B192C]/70">Activity &amp; Interactions</p>
                <h2 className="mt-1 text-lg font-black">{activity.length} recent actions</h2>
              </div>
              <span className="text-3xl" aria-hidden="true">✦</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10px] font-bold">
              {(["like", "share", "favorite", "comment", "follow"] as const).map((action) => (
                <span key={action}>{action === "like" ? "Likes" : action === "share" ? "Shares" : action === "favorite" ? "Favorites" : action === "comment" ? "Comments" : "Follows"} {activity.filter((item) => item.action === action).length}</span>
              ))}
            </div>
          </div>
        </section>

        <section className="mb-4 rounded-xl border border-white/15 bg-[#142640] p-4">
          <h2 className="text-sm font-bold text-amber-300">Top 20 Accounts</h2>
          <p className="mt-1 text-xs text-white/65">Find buyers and sellers to start a direct conversation.</p>
            <form onSubmit={(event) => void searchAccounts(event)} className="mt-2 flex gap-2">
              <label className="sr-only" htmlFor="account-search">Find an account</label>
              <input id="account-search" value={directorySearch} onChange={(event) => setDirectorySearch(event.target.value)}
                placeholder="Find any account by name" className="min-w-0 flex-1 rounded-lg border border-white/20 bg-[#0B192C] px-3 py-2 text-sm text-white placeholder:text-white/45" />
              <button aria-label="Search accounts" className="rounded-lg bg-[#F59E0B] px-3 text-[#0B192C]"><Search className="h-4 w-4" /></button>
            </form>
            <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
              {visibleAccounts.map((contact) => (
                <button key={contact.id} type="button" onClick={() => setActiveContact(contact.id)}
                  className={`flex min-w-48 shrink-0 items-center gap-2 rounded-lg border p-2 text-left ${activeContact === contact.id ? "border-amber-400 bg-[#0B192C]" : "border-white/15 bg-[#0B192C]"}`}>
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

        <section className="grid min-h-[58vh] overflow-hidden rounded-xl border border-white/15 bg-white md:grid-cols-[19rem_1fr]">
          <aside className="border-b border-slate-200 bg-[#f4f6fa] p-4 md:border-b-0 md:border-r">
            <h2 className="font-bold text-[#0B192C]">Direct Messages</h2>
            <div className="mt-3 max-h-[55vh] space-y-1 overflow-y-auto">
              {contacts.map((contact) => (
                <button key={contact.id} type="button" onClick={() => setActiveContact(contact.id)}
                  className={`flex w-full items-center gap-3 border px-3 py-3 text-left ${contact.id === activeContact ? "border-[#0B192C] bg-white" : "border-transparent hover:bg-white"}`}>
                  <ContactAvatar contact={contact} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-[#0B192C]">{contact.full_name || "Kamukunji member"}</span>
                    <RoleBadge role={contact.role} />
                    <span className="mt-1 block text-[10px] text-slate-500">{contact.follower_count} followers · {contact.following_count} following</span>
                  </span>
                  {unreadCountFor(contact.id) > 0 && <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-[#F59E0B] px-1.5 text-xs font-black text-[#0B192C]">{unreadCountFor(contact.id)}</span>}
                </button>
              ))}
              {contacts.length === 0 && <p className="mt-4 text-sm text-slate-500">Choose any suggested account to start a conversation.</p>}
            </div>
          </aside>
          <div className="flex min-h-[55vh] flex-col">
            <header className="flex items-center gap-3 border-b border-slate-200 px-4 py-3">
              {currentContact && <ContactAvatar contact={currentContact} />}
              <div>
                <p className="font-semibold text-[#0B192C]">{currentContact?.full_name || requestedName || "Select an account"}</p>
                {currentContact && <RoleBadge role={currentContact.role} />}
              </div>
            </header>
            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {loading ? <p className="text-sm text-slate-500">Loading messages…</p> : conversation.map((message) => (
                <div key={message.id} className={`max-w-[85%] ${message.sender_id === userId ? "ml-auto" : ""}`}>
                  <p className={`whitespace-pre-wrap px-3 py-2 text-sm ${message.sender_id === userId ? "bg-[#0B192C] text-white" : "bg-slate-100 text-slate-800"}`}>{message.body}</p>
                  <time className="mt-1 block text-[10px] text-slate-400">{new Date(message.created_at).toLocaleString()}</time>
                </div>
              ))}
            </div>
            {activeContact && (
              <form onSubmit={(event) => void sendMessage(event)} className="flex gap-2 border-t border-slate-200 p-3">
                <label className="sr-only" htmlFor="chat-message">Message</label>
                <input id="chat-message" value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={4000} placeholder="Write a message…" className="min-w-0 flex-1 border border-slate-300 px-3 py-2 text-sm" />
                <button type="submit" disabled={busy || !draft.trim()} aria-label="Send message" className="bg-[#F59E0B] px-4 text-[#0B192C] disabled:opacity-50"><Send className="h-4 w-4" /></button>
              </form>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
