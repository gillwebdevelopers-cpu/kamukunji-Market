import Link from "next/link";
import ShopDashboard from "@/components/ShopDashboard";

export default function DashboardPage() {
  return (
    <div className="w-full min-w-0 max-w-full overflow-x-hidden">
      <div className="bg-[#0B192C] px-5 py-4">
        <div className="mx-auto w-full min-w-0 max-w-5xl">
          <div className="flex flex-wrap gap-3">
            <Link
              href="/dashboard/products/new"
              className="inline-flex min-h-12 items-center justify-center rounded-lg bg-[#F59E0B] px-6 py-3 text-base font-black text-[#0B192C] shadow-lg transition hover:bg-amber-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              + Add Product
            </Link>
            <Link
              href="/dashboard#billing"
              className="inline-flex min-h-12 items-center justify-center rounded-lg border border-white px-5 py-3 text-sm font-black text-white shadow-lg transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              Pay subscription / fund ads
            </Link>
            <Link
              href="/dashboard/videos/new"
              className="inline-flex min-h-12 items-center justify-center rounded-lg border border-white px-6 py-3 text-base font-black text-white shadow-lg transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              + Add Video Post
            </Link>
            <Link
              href="/dashboard#advertise"
              className="fixed right-4 top-1/2 z-30 inline-flex -translate-y-1/2 items-center justify-center rounded-full bg-white px-4 py-3 text-sm font-black text-[#0B192C] shadow-lg ring-1 ring-amber-400 transition hover:bg-amber-100 sm:right-6"
            >
              Advertise
            </Link>
          </div>
        </div>
      </div>
      <ShopDashboard />
    </div>
  );
}
