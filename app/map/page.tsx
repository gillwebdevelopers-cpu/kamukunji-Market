import { Suspense } from "react";
import MarketMap from "@/components/MarketMap";

async function MarketMapContent({
  searchParams,
}: {
  searchParams: Promise<{ shopId?: string; directions?: string }>;
}) {
  const { shopId, directions } = await searchParams;
  return (
    <MarketMap
      key={`${shopId ?? ""}:${directions ?? ""}`}
      initialShopId={shopId}
      initialDirections={directions === "1"}
    />
  );
}

export default function MapPage({
  searchParams,
}: {
  searchParams: Promise<{ shopId?: string; directions?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-[#f7f5ef]">
          <p className="text-sm text-[#68716a]">Loading market map…</p>
        </main>
      }
    >
      <MarketMapContent searchParams={searchParams} />
    </Suspense>
  );
}
