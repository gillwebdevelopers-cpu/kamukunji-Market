import { Suspense } from "react";
import PaymentReturn from "@/components/PaymentReturn";

async function PaymentCallbackContent({
  searchParams,
}: {
  searchParams: Promise<{ reference?: string }>;
}) {
  const { reference } = await searchParams;
  return <PaymentReturn reference={reference ?? ""} />;
}

export default function PaymentCallbackPage({
  searchParams,
}: {
  searchParams: Promise<{ reference?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-[calc(100dvh-9rem)] items-center justify-center bg-[#f7f5ef] text-sm text-[#68716a]">
          Loading payment details…
        </main>
      }
    >
      <PaymentCallbackContent searchParams={searchParams} />
    </Suspense>
  );
}
