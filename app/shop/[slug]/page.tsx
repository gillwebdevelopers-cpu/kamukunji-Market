import { Suspense } from "react";
import PublicStorefront from "@/components/PublicStorefront";

async function ShopContent({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <PublicStorefront key={slug} slug={slug} />;
}

export default function ShopPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-[#f7f5ef] px-5">
          <p className="text-sm text-[#68716a]">Loading storefront…</p>
        </main>
      }
    >
      <ShopContent params={params} />
    </Suspense>
  );
}
