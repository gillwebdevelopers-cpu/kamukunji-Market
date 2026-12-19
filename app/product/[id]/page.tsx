import { Suspense } from "react";
import ProductDetail from "@/components/ProductDetail";

async function ProductContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProductDetail key={id} productId={id} />;
}

export default function ProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-[60vh] items-center justify-center bg-slate-50 px-5">
          <p className="text-sm text-slate-600">Loading product…</p>
        </main>
      }
    >
      <ProductContent params={params} />
    </Suspense>
  );
}
