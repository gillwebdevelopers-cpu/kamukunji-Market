import Link from "next/link";

export default function Home() {
  return (
    <main className="min-h-screen bg-[#f7f5ef] px-5 py-7 sm:px-10">
      <div className="mx-auto max-w-6xl">
        <header className="flex items-center justify-between">
          <Link href="/" className="text-sm font-bold tracking-wide text-[#176b45]">
            KAMUKUNJI MARKET
          </Link>
          <nav aria-label="Main navigation" className="flex items-center gap-2 sm:gap-4">
            <Link
              href="/login"
              className="rounded-full px-4 py-2 text-sm font-medium text-[#343c36] hover:bg-white/70"
            >
              Log in
            </Link>
            <Link
              href="/signup"
              className="rounded-full bg-[#176b45] px-4 py-2 text-sm font-semibold text-white hover:bg-[#115638]"
            >
              Sign up
            </Link>
            <Link
              href="/dashboard"
              className="hidden rounded-full border border-[#dcded6] px-4 py-2 text-sm font-medium text-[#343c36] hover:bg-white/70 sm:inline-flex"
            >
              Dashboard
            </Link>
          </nav>
        </header>

        <section className="relative mt-8 overflow-hidden rounded-[2rem] bg-[#173b2a] px-7 py-16 text-white sm:px-14 sm:py-24">
          <div
            aria-hidden="true"
            className="absolute -right-20 -top-32 h-96 w-96 rounded-full bg-[#c8733d]/25 blur-3xl"
          />
          <div className="relative max-w-3xl">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-[#f3b487]">
              Your market, one tap away
            </p>
            <h1 className="mt-5 text-4xl font-semibold leading-tight tracking-tight sm:text-6xl">
              Kamukunji stalls,
              <br />
              open to everyone.
            </h1>
            <p className="mt-6 max-w-xl text-base leading-7 text-white/75 sm:text-lg">
              Discover the people and stalls behind Nairobi’s vibrant wholesale market.
              Shop online and find your favorite traders in person.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Link
                href="/signup"
                className="rounded-full bg-[#f1b287] px-6 py-3 font-semibold text-[#253128] transition hover:bg-[#ffc69e]"
              >
                Join the marketplace
              </Link>
              <Link
                href="/dashboard"
                className="rounded-full border border-white/30 px-6 py-3 font-semibold text-white transition hover:bg-white/10"
              >
                Seller dashboard
              </Link>
            </div>
          </div>
          <div className="relative mt-16 grid gap-3 border-t border-white/15 pt-7 sm:grid-cols-3">
            {[
              ["Shop local", "Browse trusted Kamukunji traders."],
              ["Find your stall", "Street, building, floor and stall details."],
              ["Stay connected", "See when a seller is physically open."],
            ].map(([title, detail], index) => (
              <div key={title} className="flex gap-4 py-2">
                <span className="text-sm font-semibold text-[#f3b487]">
                  0{index + 1}
                </span>
                <div>
                  <h2 className="font-semibold">{title}</h2>
                  <p className="mt-1 text-sm text-white/65">{detail}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <footer className="py-7 text-center text-xs text-[#68716a]">
          Built for the traders and shoppers of Kamukunji Market.
        </footer>
      </div>
    </main>
  );
}
