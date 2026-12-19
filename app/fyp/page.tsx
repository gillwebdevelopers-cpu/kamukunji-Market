import { Suspense } from "react";
import FypFeed from "@/components/FypFeed";

async function FypContent({
  searchParams,
}: {
  searchParams: Promise<{ videoId?: string }>;
}) {
  const { videoId } = await searchParams;
  return <FypFeed videoId={videoId} />;
}

export default function FypPage({
  searchParams,
}: {
  searchParams: Promise<{ videoId?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-[calc(100dvh-12rem)] items-center justify-center bg-[#0B192C] text-white md:min-h-[calc(100dvh-9rem)]">
          Loading market videos…
        </main>
      }
    >
      <FypContent searchParams={searchParams} />
    </Suspense>
  );
}
