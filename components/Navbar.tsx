"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import type { User } from "@supabase/supabase-js";
import {
  Film,
  Home,
  LayoutDashboard,
  LogIn,
  MapPin,
  Search,
  SlidersHorizontal,
  Shield,
  Store,
  UserRound,
  X,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useMarketplaceUI } from "@/components/MarketplaceUIProvider";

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

function AccountLinks({
  account,
  error,
  onNavigate,
}: {
  account: AccountState | null;
  error: string;
  onNavigate: () => void;
}) {
  if (!account) {
    return (
      <>
        <Link
          href="/login"
          onClick={onNavigate}
          className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-100"
        >
          <LogIn aria-hidden="true" className="h-4 w-4" />
          Sign in
        </Link>
        <Link
          href="/signup"
          onClick={onNavigate}
          className="block rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-100"
        >
          Create account
        </Link>
        {error && <p role="status" className="px-3 py-2 text-xs text-red-700">{error}</p>}
      </>
    );
  }

  const isSeller = account.role === "buyer_seller" || account.role === "super_admin";
  return (
    <>
      <p className="truncate px-3 py-2 text-xs text-slate-500">{account.email}</p>
      {isSeller && account.shopSlug && (
        <Link
          href={`/shop/${account.shopSlug}`}
          onClick={onNavigate}
          className="block rounded-xl px-3 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-100"
        >
          Public storefront
        </Link>
      )}
      <Link
        href="/dashboard"
        onClick={onNavigate}
        className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-100"
      >
        <LayoutDashboard aria-hidden="true" className="h-4 w-4" />
        {isSeller ? "Store dashboard" : "My account"}
      </Link>
      {account.role === "super_admin" && (
        <Link
          href="/admin"
          onClick={onNavigate}
          className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-100"
        >
          <Shield aria-hidden="true" className="h-4 w-4" />
          Admin dashboard
        </Link>
      )}
      {error && <p role="status" className="px-3 py-2 text-xs text-red-700">{error}</p>}
    </>
  );
}

function KamukunjiLogo() {
  return (
    <Link href="/" aria-label="Kamukunji Market home" className="flex shrink-0 items-center gap-2.5">
      <svg
        aria-hidden="true"
        viewBox="0 0 52 52"
        className="h-11 w-11"
        fill="none"
      >
        <path d="M7 25 26 9l19 16" stroke="#F59E0B" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M12 24v19h22V24" stroke="white" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M17 43V31h10v12" stroke="white" strokeWidth="3" strokeLinejoin="round" />
        <path d="M39 10c-5.3 0-9.5 4.2-9.5 9.4 0 6.7 9.5 16.3 9.5 16.3s9.5-9.6 9.5-16.3C48.5 14.2 44.3 10 39 10Z" fill="#F59E0B" stroke="#0B192C" strokeWidth="2" />
        <circle cx="39" cy="19.5" r="3" fill="#0B192C" />
      </svg>
      <span className="leading-none">
        <span className="block text-base font-black tracking-[0.12em] text-white sm:text-lg">
          KAMUKUNJI
        </span>
        <span className="mt-1 block text-[9px] font-bold tracking-[0.24em] text-amber-400">
          MARKET
        </span>
      </span>
    </Link>
  );
}

function NavbarContent() {
  const pathname = usePathname();
  const router = useRouter();
  const { searchQuery, setSearchQuery, filtersOpen, setFiltersOpen } = useMarketplaceUI();
  const [account, setAccount] = useState<AccountState | null>(null);
  const [accountError, setAccountError] = useState("");
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [stallDrawerOpen, setStallDrawerOpen] = useState(false);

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

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = searchQuery.trim();
    setSearchQuery(query);
    setFiltersOpen(false);
    setAccountMenuOpen(false);
    router.push(query ? `/?q=${encodeURIComponent(query)}` : "/");
  }

  function toggleFilters() {
    setFiltersOpen(!filtersOpen);
    setAccountMenuOpen(false);
    if (pathname !== "/" && pathname !== "/shops") router.push("/");
  }

  function showStallDrawer() {
    setStallDrawerOpen(true);
    setAccountMenuOpen(false);
  }

  function closeMenus() {
    setStallDrawerOpen(false);
    setAccountMenuOpen(false);
  }

  const accountLabel = account ? "My Stall" : "Sign In";

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-800 bg-[#0B192C] px-4 text-white shadow-md sm:px-7">
        <div className="mx-auto grid min-h-[5rem] max-w-7xl grid-cols-[1fr_auto] items-center gap-x-4 gap-y-3 py-3 lg:grid-cols-[auto_minmax(18rem,1fr)_auto] lg:gap-8">
          <KamukunjiLogo />

          <form
            onSubmit={submitSearch}
            role="search"
            className="order-3 col-span-2 flex min-w-0 gap-2 lg:order-2 lg:col-span-1"
          >
            <label htmlFor="global-market-search" className="sr-only">
              Search products and shops
            </label>
            <div className="flex min-w-0 flex-1 items-center gap-2 rounded-full bg-white px-4 py-2.5 text-slate-900">
              <Search aria-hidden="true" className="h-5 w-5 shrink-0 text-slate-500" />
              <input
                id="global-market-search"
                type="search"
                value={searchQuery}
                onChange={(event) => {
                  setSearchQuery(event.target.value);
                }}
                placeholder="Search products or stalls"
                className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-slate-500"
              />
            </div>
            <button
              type="button"
              aria-expanded={filtersOpen}
              onClick={toggleFilters}
              className={`inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2.5 text-sm font-bold transition ${
                filtersOpen
                  ? "bg-amber-300 text-[#0B192C]"
                  : "bg-amber-500 text-[#0B192C] hover:bg-amber-400"
              }`}
            >
              <SlidersHorizontal aria-hidden="true" className="h-4 w-4" />
              Filters
            </button>
          </form>

          <div className="relative order-2 justify-self-end lg:order-3">
            <button
              type="button"
              aria-expanded={accountMenuOpen}
              aria-haspopup="menu"
              onClick={() => setAccountMenuOpen((open) => !open)}
              className="rounded-full border border-white/30 px-4 py-2.5 text-sm font-bold text-white transition hover:border-amber-400 hover:text-amber-300"
            >
              {accountLabel}
            </button>
            {accountMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-full z-50 mt-2 w-60 rounded-2xl bg-white p-2 text-slate-900 shadow-xl"
              >
                <AccountLinks
                  account={account}
                  error={accountError}
                  onNavigate={() => setAccountMenuOpen(false)}
                />
              </div>
            )}
          </div>
        </div>
      </header>

      <nav
        aria-label="Main navigation"
        className="fixed inset-x-0 bottom-0 z-50 flex h-16 flex-row items-center justify-around border-t border-slate-800 bg-[#0B192C] text-white md:h-16"
      >
        {links.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={isActive(pathname, href) ? "page" : undefined}
            className={`flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[10px] font-semibold sm:text-xs ${
              isActive(pathname, href) ? "text-amber-400" : "text-slate-300 hover:text-white"
            }`}
          >
            <Icon aria-hidden="true" className="h-5 w-5" />
            <span>{label}</span>
          </Link>
        ))}
        <button
          type="button"
          onClick={showStallDrawer}
          className="flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[10px] font-semibold text-slate-300 hover:text-amber-300 sm:text-xs"
        >
          <UserRound aria-hidden="true" className="h-5 w-5" />
          <span>My Stall</span>
        </button>
      </nav>

      {stallDrawerOpen && (
        <div className="fixed inset-0 z-[60]">
          <button
            type="button"
            aria-label="Close My Stall menu"
            onClick={closeMenus}
            className="absolute inset-0 bg-slate-950/50"
          />
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="stall-drawer-title"
            className="absolute inset-x-0 bottom-16 animate-[drawer-up_180ms_ease-out] rounded-t-3xl bg-white p-5 pb-6 shadow-2xl"
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-slate-300" />
            <div className="mb-3 flex items-center justify-between">
              <h2 id="stall-drawer-title" className="text-lg font-bold text-[#0B192C]">
                My Stall
              </h2>
              <button
                type="button"
                onClick={closeMenus}
                aria-label="Close"
                className="rounded-full p-2 text-slate-500 hover:bg-slate-100"
              >
                <X aria-hidden="true" className="h-5 w-5" />
              </button>
            </div>
            <AccountLinks account={account} error={accountError} onNavigate={closeMenus} />
          </section>
        </div>
      )}
    </>
  );
}

function NavbarFallback() {
  return (
    <div className="sticky top-0 z-40 flex h-16 items-center bg-[#0B192C] px-4 text-white">
      <KamukunjiLogo />
    </div>
  );
}

export default function Navbar() {
  return (
    <Suspense fallback={<NavbarFallback />}>
      <NavbarContent />
    </Suspense>
  );
}
