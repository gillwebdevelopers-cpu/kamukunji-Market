import Link from "next/link";
import ShopDashboard from "@/components/ShopDashboard";

export default function DashboardPage() {
  return (
    <div className="w-full min-w-0 max-w-full overflow-x-hidden">
      <div className="bg-[#0B192C] px-5 py-4">
        <div className="mx-auto w-full min-w-0 max-w-5xl">
          <Link
            href="/dashboard/products/new"
            className="inline-flex min-h-12 items-center justify-center rounded-lg bg-[#F59E0B] px-6 py-3 text-base font-black text-[#0B192C] shadow-lg transition hover:bg-amber-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            + Add New Product
          </Link>
        </div>
      </div>
      <ShopDashboard />
    </div>
  );
}
