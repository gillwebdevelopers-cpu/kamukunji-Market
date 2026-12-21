"use client";

import { useSyncExternalStore } from "react";
import { setPersonalizationConsent } from "@/lib/interest";

function subscribeConsent(onChange: () => void) {
  window.addEventListener("kamukunji-consent-updated", onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener("kamukunji-consent-updated", onChange);
    window.removeEventListener("storage", onChange);
  };
}

function getConsentSnapshot() {
  return !window.localStorage.getItem("kamukunji-market-consent");
}

export default function CookieBanner() {
  const visible = useSyncExternalStore(subscribeConsent, getConsentSnapshot, () => false);

  if (!visible) return null;

  function choose(consent: "all" | "essential") {
    setPersonalizationConsent(consent);
  }

  return (
    <aside
      role="dialog"
      aria-modal="false"
      aria-labelledby="cookie-banner-title"
      className="fixed inset-x-3 bottom-[4.75rem] z-[70] mx-auto max-w-3xl border border-slate-200 bg-white p-4 shadow-xl sm:inset-x-6 sm:flex sm:items-center sm:gap-5 sm:p-5"
    >
      <div className="min-w-0 flex-1">
        <h2 id="cookie-banner-title" className="font-bold text-[#0B192C]">
          Your privacy choices
        </h2>
        <p className="mt-1 text-sm leading-5 text-slate-600">
          We use essential storage to run the market. With your permission, we also
          remember product categories, searches, and stalls you view to personalize your feed.
        </p>
      </div>
      <div className="mt-3 flex shrink-0 gap-2 sm:mt-0">
        <button
          type="button"
          onClick={() => choose("essential")}
          className="border border-slate-300 px-3 py-2 text-sm font-semibold text-[#0B192C] hover:bg-slate-50"
        >
          Essential only
        </button>
        <button
          type="button"
          onClick={() => choose("all")}
          className="bg-[#F59E0B] px-3 py-2 text-sm font-bold text-[#0B192C] hover:bg-amber-400"
        >
          Accept and continue
        </button>
      </div>
    </aside>
  );
}
