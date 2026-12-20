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
        <main className="flex h-[calc(100dvh-4rem)] items-center justify-center bg-black text-white">
          Loading market videos…
        </main>
      }
    >
      <FypContent searchParams={searchParams} />
    </Suspense>
  );
}
