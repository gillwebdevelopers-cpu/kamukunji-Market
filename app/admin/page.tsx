import { Suspense } from "react";
import { redirect } from "next/navigation";
import AdminDashboard from "@/components/AdminDashboard";
import { createClient } from "@/lib/supabase-server";

async function ProtectedAdminDashboard() {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!authData.user) redirect("/login");

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", authData.user.id)
    .maybeSingle();
  if (profileError) throw profileError;
  if (profile?.role !== "super_admin") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f7f5ef] px-5">
        <section className="max-w-md rounded-lg border border-[#e9e4d8] bg-white p-8 text-center shadow-sm">
          <h1 className="text-xl font-semibold text-[#20251f]">Admin access required</h1>
          <p className="mt-2 text-sm leading-6 text-[#68716a]">
            This account does not have Super Admin permissions.
          </p>
        </section>
      </main>
    );
  }

  return <AdminDashboard />;
}

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-[#f7f5ef]">
          <p className="text-sm text-[#68716a]">Checking admin access…</p>
        </main>
      }
    >
      <ProtectedAdminDashboard />
    </Suspense>
  );
}
