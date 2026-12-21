import { Suspense } from "react";
import { redirect } from "next/navigation";
import AdminDashboard from "@/components/AdminDashboard";
import { createClient } from "@/lib/supabase-server";

async function ProtectedAdminDashboard() {
  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!authData.user) redirect("/");

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", authData.user.id)
    .maybeSingle();
  if (profileError) throw profileError;
  if (
    authData.user.email?.trim().toLowerCase() !== "gillwebdevelopers@gmail.com" ||
    profile?.role !== "super_admin"
  ) redirect("/");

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
