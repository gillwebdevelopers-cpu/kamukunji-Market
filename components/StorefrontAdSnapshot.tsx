import Link from "next/link";
import { BadgeCheck, MapPin } from "lucide-react";

type StorefrontAdSnapshotProps = {
  name: string;
  slug: string;
  heroBannerUrl: string | null;
  logoUrl: string | null;
  headline: string;
  categories: string[];
  backgroundColor?: string;
  textColor?: string;
  verified: boolean;
  open: boolean;
  building: string;
  floor: string;
  stall: string;
};

export default function StorefrontAdSnapshot({
  name,
  slug,
  heroBannerUrl,
  logoUrl,
  headline,
  categories,
  backgroundColor = "#0B192C",
  textColor = "#FFFFFF",
  verified,
  open,
  building,
  floor,
  stall,
}: StorefrontAdSnapshotProps) {
  return (
    <div
      className="relative flex min-h-64 w-full min-w-0 max-w-full flex-col justify-end overflow-hidden bg-[#0B192C] bg-cover bg-center p-4 text-left sm:min-h-72"
      style={{
        backgroundColor,
        backgroundImage: heroBannerUrl
          ? `linear-gradient(180deg,rgba(11,25,44,.12),rgba(11,25,44,.86)),url("${heroBannerUrl}")`
          : undefined,
      }}
    >
      <span className="absolute left-3 top-3 bg-[#F59E0B] px-2 py-1 text-[10px] font-black uppercase tracking-wide text-[#0B192C]">
        Sponsored
      </span>
      <div className="relative w-full min-w-0 max-w-full rounded-lg border border-white/25 p-3 shadow-lg backdrop-blur-sm" style={{ backgroundColor: `${backgroundColor}dd`, color: textColor }}>
        <div className="flex items-center gap-3">
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt="" className="h-12 w-12 shrink-0 rounded-full border-2 border-[#F59E0B] object-cover" />
          ) : (
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-[#F59E0B] bg-[#0B192C] text-lg font-black text-[#F59E0B]">
              {name.slice(0, 1).toLocaleUpperCase()}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <Link href={`/shop/${slug}`} className="flex items-center gap-1 truncate text-base font-black hover:underline">
              {name}
              {verified && <BadgeCheck aria-label="Verified shop" className="h-4 w-4 shrink-0 text-[#F59E0B]" />}
            </Link>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
              <span className={`rounded-full px-2 py-0.5 ${open ? "bg-emerald-500 text-white" : "bg-slate-500 text-white"}`}>
                {open ? "Open" : "Closed"}
              </span>
              <span className="flex items-center gap-0.5 opacity-90">
                <MapPin aria-hidden="true" className="h-3 w-3" />
                {building} · Floor {floor} · Stall {stall}
              </span>
            </div>
          </div>
        </div>
        <p className="mt-3 line-clamp-2 text-sm font-bold">{headline || "Discover our Kamukunji storefront"}</p>
        {categories.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {categories.map((category) => (
              <Link
                key={category}
                href={`/?q=${encodeURIComponent(category)}`}
                className="rounded-full border border-[#F59E0B]/70 bg-[#F59E0B] px-2 py-1 text-[10px] font-bold text-[#0B192C] hover:bg-amber-300"
              >
                {category}
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
