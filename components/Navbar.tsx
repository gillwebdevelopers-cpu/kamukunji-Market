"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  Suspense,
  useContext,
  useRef,
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import type { User } from "@supabase/supabase-js";
import {
  Film,
  Home,
  LogIn,
  MapPin,
  MessageCircle,
  Search,
  SlidersHorizontal,
  ShoppingCart,
  Store,
  PackageCheck,
  UserRound,
  X,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useMarketplaceUI } from "@/components/MarketplaceUIProvider";
import { recordMarketInterest } from "@/lib/interest";

type AccountState = {
  email: string;
  role: string;
  shopSlug: string | null;
};

type NavigationDrawerState = {
  stallDrawerOpen: boolean;
  setStallDrawerOpen: (open: boolean) => void;
};

const NavigationDrawerContext = createContext<NavigationDrawerState | null>(null);

function useNavigationDrawer() {
  const context = useContext(NavigationDrawerContext);
  if (!context) {
    throw new Error("Navigation components must be rendered inside NavigationProvider.");
  }
  return context;
}

export function NavigationProvider({ children }: { children: ReactNode }) {
  const [stallDrawerOpen, setStallDrawerOpen] = useState(false);

  return (
    <NavigationDrawerContext.Provider value={{ stallDrawerOpen, setStallDrawerOpen }}>
      {children}
    </NavigationDrawerContext.Provider>
  );
}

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
          href="/cart"
          onClick={onNavigate}
          className="flex items-center gap-2 px-3 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-100"
        >
          <ShoppingCart aria-hidden="true" className="h-4 w-4" />
          My cart
        </Link>
        <Link
          href="/orders"
          onClick={onNavigate}
          className="flex items-center gap-2 px-3 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-100"
        >
          <PackageCheck aria-hidden="true" className="h-4 w-4" />
          Orders &amp; tracking
        </Link>
        <Link
          href="/login"
          onClick={onNavigate}
          className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-100"
        >
          <LogIn aria-hidden="true" className="h-4 w-4" />
          Sign in
        </Link>
        <Link
          href="/signup"
          onClick={onNavigate}
          className="block rounded-lg px-3 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-100"
        >
          Create account
        </Link>
        {error && <p role="status" className="px-3 py-2 text-xs text-red-700">{error}</p>}
      </>
    );
  }

  const isSeller = account.role === "buyer_seller" || account.role === "super_admin";
  if (isSeller) {
    return (
      <>
        <section className="rounded-lg px-3 py-2">
          <p className="text-sm font-semibold text-slate-900">Public Storefront</p>
          {account.shopSlug ? (
            <Link
              href={`/shop/${account.shopSlug}`}
              onClick={onNavigate}
              className="mt-1 block text-xs text-slate-600 hover:text-emerald-800"
            >
              View how buyers see your store
            </Link>
          ) : (
            <p className="mt-1 text-xs text-slate-600">Create your storefront to share it with buyers.</p>
          )}
        </section>
        <section className="rounded-lg px-3 py-2">
          <p className="text-sm font-semibold text-slate-900">Seller Admin</p>
          <Link
            href="/dashboard"
            onClick={onNavigate}
            className="mt-1 block text-xs text-slate-600 hover:text-emerald-800"
          >
            Edit storefront, products &amp; ads
          </Link>
        </section>
        <Link
          href="/account"
          onClick={onNavigate}
          className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-100"
        >
          <UserRound aria-hidden="true" className="h-4 w-4" />
          My account
        </Link>
        {error && <p role="status" className="px-3 py-2 text-xs text-red-700">{error}</p>}
      </>
    );
  }

  return (
    <>
      <Link
        href="/cart"
        onClick={onNavigate}
        className="flex items-center gap-2 px-3 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-100"
      >
        <ShoppingCart aria-hidden="true" className="h-4 w-4" />
        My cart
      </Link>
      <Link
        href="/orders"
        onClick={onNavigate}
        className="flex items-center gap-2 px-3 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-100"
      >
        <PackageCheck aria-hidden="true" className="h-4 w-4" />
        Orders &amp; tracking
      </Link>
      <p className="truncate px-3 py-2 text-xs text-slate-500">{account.email}</p>
      <Link
        href="/account"
        onClick={onNavigate}
        className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-100"
      >
        <UserRound aria-hidden="true" className="h-4 w-4" />
        My account
      </Link>
      {error && <p role="status" className="px-3 py-2 text-xs text-red-700">{error}</p>}
    </>
  );
}

function KamukunjiLogo() {
  return (
    <Link href="/" aria-label="Kamukunji Market home" className="flex shrink-0 items-center gap-2.5">
      <svg
        aria-hidden="true"
        viewBox="0 0 56 56"
        className="h-12 w-12"
        fill="none"
      >
        <path
          d="M28 3.5c-12.1 0-21.8 9.6-21.8 21.5 0 13.4 21.8 28.1 21.8 28.1S49.8 38.4 49.8 25C49.8 13.1 40.1 3.5 28 3.5Z"
          fill="#0B192C"
          stroke="#F59E0B"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <path d="M14 20h28v4H14z" fill="#F59E0B" />
        <path d="M16 24h24v2H16z" fill="#fff" />
        <path d="M18 27h20v14H18z" fill="#fff" />
        <path d="M18 30h20m-20 3h20m-20 3h20m-20 3h20" stroke="#94A3B8" strokeWidth="1.2" />
        <path d="M13 18h30M21 15v3m14-3v3" stroke="#F59E0B" strokeWidth="2" strokeLinecap="square" />
        <path d="M22 29v11m0-5.5 10-10m-10 10 10 5.5" stroke="#0B192C" strokeWidth="3.4" strokeLinecap="square" strokeLinejoin="miter" />
      </svg>
      <span className="leading-none">
        <span
          className="block text-base font-black tracking-wider text-white sm:text-xl"
          style={{
            color: "#FFFFFF",
            WebkitTextStroke: "0.7px #F59E0B",
            textShadow: "2px 2px 0 #1D4ED8, -1px -1px 0 #F59E0B",
          }}
        >
          KAMUKUNJI
        </span>
      </span>
    </Link>
  );
}

function NavbarContent() {
  const pathname = usePathname();
  const router = useRouter();
  const isFyp = pathname === "/fyp";
  const { searchQuery, setSearchQuery, filtersOpen, setFiltersOpen } = useMarketplaceUI();
  const [account, setAccount] = useState<AccountState | null>(null);
  const [accountError, setAccountError] = useState("");
  const [unreadInboxCount, setUnreadInboxCount] = useState(0);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const { stallDrawerOpen, setStallDrawerOpen } = useNavigationDrawer();
  const accountMenuRef = useRef<HTMLDivElement>(null);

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
        const { data, error: authError } = await supabase.auth.getSession();
        if (authError) throw authError;
        currentUser = data.session?.user ?? null;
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

  useEffect(() => {
    let active = true;
    let listeningUserId: string | null | undefined;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    let refreshTimer: number | undefined;

    function stopListening() {
      if (channel) {
        void supabase.removeChannel(channel);
        channel = undefined;
      }
      if (refreshTimer !== undefined) {
        window.clearInterval(refreshTimer);
        refreshTimer = undefined;
      }
    }

    async function listenForInboxUpdates(userId: string | null) {
      if (listeningUserId === userId) return;
      listeningUserId = userId;
      stopListening();
      if (!active) return;
      if (!userId) {
        setUnreadInboxCount(0);
        return;
      }

      const refreshCount = async () => {
        const { data, error } = await supabase.rpc("get_inbox_unread_count");
        if (error) throw error;
        if (active && listeningUserId === userId) setUnreadInboxCount(Number(data ?? 0));
      };
      await refreshCount();
      if (!active || listeningUserId !== userId) return;

      const refreshAfterChange = () => {
        void refreshCount().catch((loadError: unknown) => {
          console.error("Could not refresh the inbox notification count:", loadError);
        });
      };
      channel = supabase.channel(`inbox-notifications-${userId}-${crypto.randomUUID()}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "direct_messages" }, refreshAfterChange)
        .on("postgres_changes", { event: "*", schema: "public", table: "market_interaction_events" }, refreshAfterChange)
        .on("postgres_changes", { event: "*", schema: "public", table: "shop_follows" }, refreshAfterChange)
        .on("postgres_changes", { event: "*", schema: "public", table: "profile_views" }, refreshAfterChange)
        .on("postgres_changes", { event: "*", schema: "public", table: "inbox_notification_state" }, refreshAfterChange)
        .subscribe();
      refreshTimer = window.setInterval(refreshAfterChange, 30_000);
    }

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      queueMicrotask(() => {
        void listenForInboxUpdates(session?.user.id ?? null).catch((loadError: unknown) => {
          if (active) console.error("Could not load inbox notifications:", loadError);
        });
      });
    });
    void supabase.auth.getSession().then(({ data, error }) => {
      if (error) throw error;
      return listenForInboxUpdates(data.session?.user.id ?? null);
    }).catch((loadError: unknown) => {
      if (active) console.error("Could not load inbox notifications:", loadError);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
      stopListening();
    };
  }, []);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const closeOnOutside = (event: MouseEvent | TouchEvent) => {
      if (event.target instanceof Node && !accountMenuRef.current?.contains(event.target)) {
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", closeOnOutside);
    document.addEventListener("touchstart", closeOnOutside);
    return () => {
      document.removeEventListener("mousedown", closeOnOutside);
      document.removeEventListener("touchstart", closeOnOutside);
    };
  }, [accountMenuOpen]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = searchQuery.trim();
    setSearchQuery(query);
    if (query) recordMarketInterest("searches", query);
    setFiltersOpen(false);
    setAccountMenuOpen(false);
    const searchPath = pathname.startsWith("/shops") ? "/shops" : pathname.startsWith("/map") ? "/map" : "/";
    router.push(query ? `${searchPath}?q=${encodeURIComponent(query)}` : searchPath);
  }

  function toggleFilters() {
    setFiltersOpen(!filtersOpen);
    setAccountMenuOpen(false);
    if (pathname !== "/" && pathname !== "/shops") router.push("/");
  }

  function closeMenus() {
    setStallDrawerOpen(false);
    setAccountMenuOpen(false);
  }

  const accountLabel = account?.role === "buyer_seller" || account?.role === "super_admin"
    ? "My Stall"
    : "Account";

  return (
    <>
      <header
        className={`${
          isFyp
            ? "fixed inset-x-0 top-0 z-40 border-b border-white/15 bg-[#0B192C]/80 backdrop-blur"
            : "sticky top-0 z-40 border-b border-slate-800 bg-[#0B192C] shadow-md"
        } px-4 text-white sm:px-7`}
      >
          <div className={`mx-auto max-w-7xl items-center ${
            isFyp
              ? "flex h-16 justify-between"
              : "grid min-h-[5rem] grid-cols-[1fr_auto] gap-x-3 gap-y-3 py-3 lg:grid-cols-[auto_minmax(18rem,1fr)_auto_auto] lg:gap-5"
          }`}>
            <KamukunjiLogo />
            {!isFyp && <form
              onSubmit={submitSearch}
              role="search"
              className="order-3 col-span-2 flex min-w-0 gap-2 lg:order-2 lg:col-span-1"
            >
              <label htmlFor="global-market-search" className="sr-only">
                Search products, stalls, videos, and hashtags
              </label>
              <div className="flex min-w-0 flex-1 items-center gap-2 rounded-md bg-white px-4 py-2.5 text-slate-900">
                <Search aria-hidden="true" className="h-5 w-5 shrink-0 text-slate-500" />
                <input
                  id="global-market-search"
                  type="search"
                  value={searchQuery}
                  onChange={(event) => {
                    setSearchQuery(event.target.value);
                  }}
                  placeholder="Search products, stalls, videos or #hashtags"
                  className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-slate-500"
                />
              </div>
              <button
                type="button"
                aria-expanded={filtersOpen}
                onClick={toggleFilters}
                className={`inline-flex shrink-0 items-center gap-2 rounded-md px-4 py-2.5 text-sm font-bold transition ${
                  filtersOpen
                    ? "bg-amber-300 text-[#0B192C]"
                    : "bg-amber-500 text-[#0B192C] hover:bg-amber-400"
                }`}
              >
                <SlidersHorizontal aria-hidden="true" className="h-4 w-4" />
                Filters
              </button>
            </form>}
            <div className={`${isFyp ? "flex items-center gap-2" : "order-2 flex items-center gap-2 justify-self-end lg:order-3"}`}>
              <Link
                href="/chat"
                aria-label={unreadInboxCount > 0
                  ? `Inbox, ${unreadInboxCount} unread messages and notifications`
                  : "Inbox"}
                className="relative inline-flex h-10 items-center justify-center gap-2 border border-white/30 px-2 text-white transition hover:border-amber-400 hover:text-amber-300 sm:px-3"
              >
                <MessageCircle aria-hidden="true" className="h-5 w-5" />
                <span className="text-sm font-bold">Inbox</span>
                {unreadInboxCount > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute -right-2 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-[#F59E0B] bg-red-600 px-1 text-[10px] font-black leading-none text-white"
                  >
                    {unreadInboxCount > 99 ? "99+" : unreadInboxCount}
                  </span>
                )}
              </Link>
              <div ref={accountMenuRef} className="relative">
              <button
                type="button"
                aria-expanded={accountMenuOpen}
                aria-haspopup="menu"
                onClick={() => setAccountMenuOpen((open) => !open)}
                className="rounded-md border border-white/30 px-3 py-2.5 text-sm font-bold text-white transition hover:border-amber-400 hover:text-amber-300"
              >
                {accountLabel}
              </button>
              {accountMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-full z-50 mt-2 w-60 rounded-lg bg-white p-2 text-slate-900 shadow-xl"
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
          </div>
      </header>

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
            className="absolute inset-x-0 bottom-16 animate-[drawer-up_180ms_ease-out] rounded-t-md bg-white p-5 pb-6 shadow-2xl"
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-md bg-slate-300" />
            <div className="mb-3 flex items-center justify-between">
              <h2 id="stall-drawer-title" className="text-lg font-bold text-[#0B192C]">
                {accountLabel}
              </h2>
              <button
                type="button"
                onClick={closeMenus}
                aria-label="Close"
                className="rounded-md p-2 text-slate-500 hover:bg-slate-100"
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

export function BottomNavigation() {
  return (
    <Suspense
      fallback={
        <nav
          aria-label="Main navigation"
          className="fixed bottom-0 left-0 right-0 z-50 h-16 border-t border-slate-800 bg-[#0B192C] pb-[env(safe-area-inset-bottom)]"
        />
      }
    >
      <BottomNavigationContent />
    </Suspense>
  );
}

function BottomNavigationContent() {
  const pathname = usePathname();
  const { setStallDrawerOpen } = useNavigationDrawer();
  const [accountLabel, setAccountLabel] = useState("Account");

  useEffect(() => {
    let active = true;
    async function loadAccountLabel(userId?: string | null) {
      let currentUserId = userId;
      if (currentUserId === undefined) {
        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;
        currentUserId = data.session?.user?.id ?? null;
      }
      if (!currentUserId) {
        if (active) setAccountLabel("Account");
        return;
      }
      const { data: profile, error } = await supabase.from("profiles")
        .select("role").eq("id", currentUserId).maybeSingle();
      if (error) throw error;
      if (active) setAccountLabel(
        profile?.role === "buyer_seller" || profile?.role === "super_admin" ? "My Stall" : "Account",
      );
    }
    void loadAccountLabel().catch((loadError: unknown) => {
      console.error("Could not load the navigation account label:", loadError);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      queueMicrotask(() => {
        void loadAccountLabel(session?.user?.id ?? null).catch((loadError: unknown) =>
          console.error("Could not update the navigation account label:", loadError),
        );
      });
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  return (
    <nav
      aria-label="Main navigation"
      className="fixed bottom-0 left-0 right-0 z-50 flex h-16 items-center justify-around border-t border-slate-800 bg-[#0B192C] pb-[env(safe-area-inset-bottom)] text-white"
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
        onClick={() => setStallDrawerOpen(true)}
        className="flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[10px] font-semibold text-slate-300 hover:text-amber-300 sm:text-xs"
      >
        <UserRound aria-hidden="true" className="h-5 w-5" />
        <span>{accountLabel}</span>
      </button>
    </nav>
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
