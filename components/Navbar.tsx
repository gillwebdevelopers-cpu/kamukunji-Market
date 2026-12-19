"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import {
  Film,
  Home,
  LayoutDashboard,
  LogIn,
  MapPin,
  Shield,
  Store,
  UserRound,
} from "lucide-react";
import { supabase } from "@/lib/supabase";

type AccountState = {
  email: string;
  role: string;
  shopSlug: string | null;
};

const links = [
  { href: "/", label: "Home", icon: Home },
  { href: "/fyp", label: "FYP", icon: Film },
  { href: "/shops", label: "Shops", icon: Store },
  { href: "/map", label: "Map", icon: MapPin },
];

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

function AccountMenu({
  account,
  mobile = false,
  error,
}: {
  account: AccountState | null;
  mobile?: boolean;
  error: string;
}) {
  const label = account?.role === "buyer_seller" || account?.role === "super_admin"
    ? "My Stall"
    : "Account";

  return (
    <details className={`group relative ${mobile ? "w-full" : ""}`}>
      <summary
        className={`flex cursor-pointer list-none items-center gap-2 rounded-xl font-semibold text-[#343c36] transition hover:bg-[#f1f5f1] ${
          mobile
            ? "flex-col justify-center px-2 py-1 text-[11px]"
            : "px-4 py-2 text-sm"
        }`}
      >
        <UserRound aria-hidden="true" className={mobile ? "h-5 w-5" : "h-4 w-4"} />
        <span>{label}</span>
      </summary>
      <div
        className={`z-50 min-w-56 rounded-2xl border border-[#e9e4d8] bg-white p-2 shadow-xl ${
          mobile ? "fixed bottom-[4.5rem] right-3" : "absolute right-0 top-full mt-2"
        }`}
      >
        {account ? (
          <>
            <p className="truncate px-3 py-2 text-xs text-[#68716a]">{account.email}</p>
            {(account.role === "buyer_seller" || account.role === "super_admin") && (
              <>
                {account.shopSlug && (
                  <Link
                    className="block rounded-xl px-3 py-2 text-sm font-medium hover:bg-[#f7f5ef]"
                    href={`/shop/${account.shopSlug}`}
                  >
                    Public storefront
                  </Link>
                )}
                <Link
                  className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium hover:bg-[#f7f5ef]"
                  href="/dashboard"
                >
                  <LayoutDashboard aria-hidden="true" className="h-4 w-4" />
                  Store dashboard
                </Link>
              </>
            )}
            {account.role === "super_admin" && (
              <Link
                className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium hover:bg-[#f7f5ef]"
                href="/admin"
              >
                <Shield aria-hidden="true" className="h-4 w-4" />
                Admin dashboard
              </Link>
            )}
            {account.role !== "buyer_seller" && account.role !== "super_admin" && (
              <Link
                className="block rounded-xl px-3 py-2 text-sm font-medium hover:bg-[#f7f5ef]"
                href="/dashboard"
              >
                Account settings
              </Link>
            )}
          </>
        ) : (
          <>
            <Link
              className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium hover:bg-[#f7f5ef]"
              href="/login"
            >
              <LogIn aria-hidden="true" className="h-4 w-4" />
              Sign in
            </Link>
            <Link
              className="block rounded-xl px-3 py-2 text-sm font-medium hover:bg-[#f7f5ef]"
              href="/signup"
            >
              Create an account
            </Link>
          </>
        )}
        {error && <p role="status" className="px-3 py-2 text-xs text-red-700">{error}</p>}
      </div>
    </details>
  );
}

function NavbarContent() {
  const pathname = usePathname();
  const [account, setAccount] = useState<AccountState | null>(null);
  const [accountError, setAccountError] = useState("");

  useEffect(() => {
    let active = true;

    function handleAccountError(loadError: unknown) {
      if (active) {
        setAccountError(
          loadError instanceof Error ? loadError.message : "Could not load account details.",
        );
      }
    }

    async function loadAccount(user?: User | null) {
      let currentUser = user;
      if (currentUser === undefined) {
        const { data, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        currentUser = data.user;
      }
      if (!currentUser) {
        if (active) setAccount(null);
        return;
      }

      const [{ data: profile, error: profileError }, { data: shop, error: shopError }] =
        await Promise.all([
          supabase
            .from("profiles")
            .select("role")
            .eq("id", currentUser.id)
            .maybeSingle(),
          supabase
            .from("shops")
            .select("slug")
            .eq("owner_id", currentUser.id)
            .limit(1)
            .maybeSingle(),
        ]);
      if (profileError) throw profileError;
      if (shopError) throw shopError;
      if (active) {
        setAccount({
          email: currentUser.email ?? "Signed in",
          role: profile?.role ?? "buyer",
          shopSlug: shop?.slug ?? null,
        });
        setAccountError("");
      }
    }

    void loadAccount().catch(handleAccountError);

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      queueMicrotask(() => {
        void loadAccount(session?.user ?? null).catch(handleAccountError);
      });
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-[#e9e4d8] bg-[#fffefa]/95 px-4 backdrop-blur sm:px-7">
        <div className="mx-auto flex h-[4.25rem] max-w-7xl items-center justify-between gap-4">
          <Link
            href="/"
            className="shrink-0 text-xs font-black tracking-[0.14em] text-[#176b45] sm:text-sm"
          >
            KAMUKUNJI MARKET
          </Link>
          <nav aria-label="Main navigation" className="hidden items-center gap-1 md:flex">
            {links.map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                aria-current={isActive(pathname, href) ? "page" : undefined}
                className={`rounded-xl px-3 py-2 text-sm font-semibold transition ${
                  isActive(pathname, href)
                    ? "bg-[#eaf3ec] text-[#176b45]"
                    : "text-[#4d5850] hover:bg-[#f1f5f1]"
                }`}
              >
                {label}
              </Link>
            ))}
            <AccountMenu account={account} error={accountError} />
          </nav>
          <span className="hidden text-xs font-medium text-[#68716a] md:inline">
            Nairobi, Kenya
          </span>
        </div>
      </header>

      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-50 grid grid-cols-5 border-t border-[#e9e4d8] bg-white/95 px-1 pb-[env(safe-area-inset-bottom)] pt-1 shadow-[0_-8px_24px_rgba(27,39,30,0.08)] backdrop-blur md:hidden"
      >
        {links.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={isActive(pathname, href) ? "page" : undefined}
            className={`flex flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 text-[11px] font-semibold ${
              isActive(pathname, href) ? "text-[#176b45]" : "text-[#68716a]"
            }`}
          >
            <Icon aria-hidden="true" className="h-5 w-5" />
            {label}
          </Link>
        ))}
        <AccountMenu account={account} mobile error={accountError} />
      </nav>
    </>
  );
}

function NavbarFallback() {
  return (
    <>
      <header className="sticky top-0 z-40 border-b border-[#e9e4d8] bg-[#fffefa]/95 px-4 backdrop-blur sm:px-7">
        <div className="mx-auto flex h-[4.25rem] max-w-7xl items-center justify-between gap-4">
          <Link
            href="/"
            className="shrink-0 text-xs font-black tracking-[0.14em] text-[#176b45] sm:text-sm"
          >
            KAMUKUNJI MARKET
          </Link>
          <nav aria-label="Main navigation" className="hidden items-center gap-1 md:flex">
            {links.map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                className="rounded-xl px-3 py-2 text-sm font-semibold text-[#4d5850]"
              >
                {label}
              </Link>
            ))}
            <Link href="/login" className="rounded-xl px-4 py-2 text-sm font-semibold">
              Account
            </Link>
          </nav>
        </div>
      </header>
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-50 grid grid-cols-5 border-t border-[#e9e4d8] bg-white/95 px-1 pb-[env(safe-area-inset-bottom)] pt-1 md:hidden"
      >
        {links.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className="flex flex-col items-center justify-center gap-1 px-1 py-2 text-[11px] font-semibold text-[#68716a]"
          >
            <Icon aria-hidden="true" className="h-5 w-5" />
            {label}
          </Link>
        ))}
        <Link
          href="/login"
          className="flex flex-col items-center justify-center gap-1 px-1 py-2 text-[11px] font-semibold text-[#68716a]"
        >
          <UserRound aria-hidden="true" className="h-5 w-5" />
          Account
        </Link>
      </nav>
    </>
  );
}

export default function Navbar() {
  return (
    <Suspense fallback={<NavbarFallback />}>
      <NavbarContent />
    </Suspense>
  );
}
