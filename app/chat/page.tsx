import { Suspense } from "react";
import ChatInbox from "@/components/ChatInbox";

export default function ChatRoute() {
  return <Suspense fallback={<main className="min-h-screen bg-[#0B192C] p-8 text-sm text-white">Loading messages…</main>}><ChatInbox /></Suspense>;
}
