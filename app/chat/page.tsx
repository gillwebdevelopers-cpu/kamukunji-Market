import { Suspense } from "react";
import DirectChat from "@/components/DirectChat";

export default function ChatRoute() {
  return <Suspense fallback={<main className="min-h-screen bg-white p-8 text-sm">Loading messages…</main>}><DirectChat /></Suspense>;
}
