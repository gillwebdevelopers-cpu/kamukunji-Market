"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Send } from "lucide-react";
import { supabase } from "@/lib/supabase";

type Message = {
  id: string;
  sender_id: string;
  recipient_id: string;
  body: string;
  created_at: string;
  read_at: string | null;
};

type Contact = { id: string; full_name: string; role: string };

export default function DirectChat() {
  const searchParams = useSearchParams();
  const requestedContact = searchParams.get("to") ?? "";
  const requestedName = searchParams.get("name") ?? "";
  const [userId, setUserId] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [suggestedContacts, setSuggestedContacts] = useState<Contact[]>([]);
  const [activeContact, setActiveContact] = useState("");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [suggestionError, setSuggestionError] = useState("");

  const loadMessages = useCallback(async (currentUserId: string) => {
    const { data: messageData, error: messageError } = await supabase.from("direct_messages")
      .select("id,sender_id,recipient_id,body,created_at,read_at")
      .or(`sender_id.eq.${currentUserId},recipient_id.eq.${currentUserId}`)
      .order("created_at", { ascending: true })
      .limit(500);
    if (messageError) throw messageError;
    const rows = (messageData ?? []) as Message[];
    const contactIds = [...new Set(rows.map((message) =>
      message.sender_id === currentUserId ? message.recipient_id : message.sender_id,
    ))];
    const { data: mutualData, error: mutualError } = await supabase.rpc("get_mutual_shop_follow_contacts");
    const mutualContacts = mutualError ? [] : (mutualData ?? []) as Contact[];
    setSuggestionError(mutualError?.message ?? "");
    setSuggestedContacts(mutualContacts);
    if (requestedContact && requestedContact !== currentUserId && !contactIds.includes(requestedContact)) {
      contactIds.push(requestedContact);
    }
    let profileRows: Contact[] = [];
    if (contactIds.length) {
      const { data: profileData, error: profileError } = await supabase.from("profiles")
        .select("id,full_name,role").in("id", contactIds);
      if (profileError) throw profileError;
      profileRows = (profileData ?? []) as Contact[];
    }
    setContacts([
      ...profileRows,
      ...mutualContacts.filter((contact) => !profileRows.some((profile) => profile.id === contact.id)),
    ]);
    setMessages(rows);
    setError("");
    setActiveContact((current) =>
      (requestedContact && contactIds.includes(requestedContact))
        ? requestedContact
        : contactIds.includes(current) ? current : contactIds[0] ?? "",
    );
    const unread = rows.filter((message) => message.recipient_id === currentUserId && !message.read_at);
    if (unread.length) {
      const { error: readError } = await supabase.from("direct_messages")
        .update({ read_at: new Date().toISOString() })
        .eq("recipient_id", currentUserId)
        .in("id", unread.map((message) => message.id));
      if (readError) setError(`Could not mark messages as read: ${readError.message}`);
    }
  }, [requestedContact]);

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
      await loadMessages(id);
      if (!active) return;
      channel = supabase.channel(`direct-messages-${id}-${crypto.randomUUID()}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "direct_messages" }, () => {
          void loadMessages(id).catch((loadError: unknown) => setError(loadError instanceof Error ? loadError.message : "Could not refresh messages."));
        })
        .subscribe();
    }
    void initialize().catch((loadError: unknown) => {
      if (active) setError(loadError instanceof Error ? loadError.message : "Could not load messages.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [loadMessages]);

  const currentContact = contacts.find((contact) => contact.id === activeContact);
  const conversation = useMemo(() => messages.filter((message) =>
    (message.sender_id === userId && message.recipient_id === activeContact)
      || (message.sender_id === activeContact && message.recipient_id === userId),
  ), [activeContact, messages, userId]);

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
          <h1 className="text-2xl font-bold text-[#0B192C]">Sign in to open messages</h1>
          <p className="mt-2 text-sm text-slate-600">Direct messages are available to Kamukunji Market account holders.</p>
          <Link href={`/login?next=${encodeURIComponent(`/chat${requestedContact ? `?to=${requestedContact}` : ""}`)}`} className="mt-5 inline-block bg-[#0B192C] px-5 py-3 font-semibold text-white">Sign in</Link>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-[65vh] px-3 py-6 pb-24 sm:px-6">
      {suggestedContacts.length > 0 && (
        <section className="mx-auto mb-4 max-w-6xl rounded-lg border border-amber-200 bg-white p-4">
          <h2 className="text-sm font-bold text-[#0B192C]">Suggested to Chat (Mutual Follows)</h2>
          <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
            {suggestedContacts.map((contact) => (
              <button
                key={contact.id}
                type="button"
                onClick={() => setActiveContact(contact.id)}
                className={`min-w-40 shrink-0 border px-3 py-2 text-left ${activeContact === contact.id ? "border-[#0B192C] bg-amber-50" : "border-slate-200 hover:border-amber-400"}`}
              >
                <span className="block truncate text-sm font-semibold text-[#0B192C]">{contact.full_name || "Kamukunji member"}</span>
                <span className={`mt-1 inline-block px-2 py-0.5 text-[10px] font-bold uppercase ${contact.role === "buyer" ? "bg-blue-100 text-blue-800" : "bg-amber-100 text-amber-900"}`}>{contact.role === "buyer" ? "Buyer" : "Seller"}</span>
              </button>
            ))}
          </div>
        </section>
      )}
      {suggestionError && (
        <p role="status" className="mx-auto mb-4 max-w-6xl rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
          Mutual Follow suggestions are unavailable: {suggestionError}
        </p>
      )}
      <section className="mx-auto grid min-h-[65vh] max-w-6xl overflow-hidden border border-slate-200 bg-white md:grid-cols-[17rem_1fr]">
        <aside className="border-b border-slate-200 bg-slate-50 p-4 md:border-b-0 md:border-r">
          <h1 className="text-xl font-bold text-[#0B192C]">Messages</h1>
          <p className="mt-1 text-xs text-slate-500">Buyer and seller direct inbox</p>
          <div className="mt-4 space-y-1">
            {contacts.map((contact) => (
              <button key={contact.id} type="button" onClick={() => setActiveContact(contact.id)} className={`w-full border px-3 py-3 text-left ${contact.id === activeContact ? "border-[#0B192C] bg-white" : "border-transparent hover:bg-white"}`}>
                <span className="block truncate text-sm font-semibold text-[#0B192C]">{contact.full_name || "Kamukunji member"}</span>
                <span className={`mt-1 inline-block px-2 py-0.5 text-[10px] font-bold uppercase ${contact.role === "buyer" ? "bg-blue-100 text-blue-800" : "bg-amber-100 text-amber-900"}`}>{contact.role === "buyer" ? "Buyer" : "Seller"}</span>
              </button>
            ))}
            {contacts.length === 0 && <p className="mt-4 text-sm text-slate-500">Start a conversation from a shop or product page.</p>}
          </div>
        </aside>
        <div className="flex min-h-[60vh] flex-col">
          <header className="border-b border-slate-200 px-4 py-3">
            <p className="font-semibold text-[#0B192C]">{currentContact?.full_name || requestedName || "Select a conversation"}</p>
            {(currentContact || requestedContact) && <span className={`mt-1 inline-block px-2 py-0.5 text-[10px] font-bold uppercase ${currentContact?.role === "buyer" ? "bg-blue-100 text-blue-800" : "bg-amber-100 text-amber-900"}`}>{currentContact?.role === "buyer" ? "Buyer" : "Seller"}</span>}
          </header>
          {error && <p role="alert" className="border-b border-red-200 bg-red-50 px-4 py-2 text-sm text-red-800">{error}</p>}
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
    </main>
  );
}
