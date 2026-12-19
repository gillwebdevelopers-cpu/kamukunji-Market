"use client";

import { createContext, useContext, useState } from "react";

type MarketplaceUI = {
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  filtersOpen: boolean;
  setFiltersOpen: (open: boolean) => void;
};

const MarketplaceUIContext = createContext<MarketplaceUI | null>(null);

export function MarketplaceUIProvider({ children }: { children: React.ReactNode }) {
  const [searchQuery, setSearchQuery] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);

  return (
    <MarketplaceUIContext.Provider
      value={{ searchQuery, setSearchQuery, filtersOpen, setFiltersOpen }}
    >
      {children}
    </MarketplaceUIContext.Provider>
  );
}

export function useMarketplaceUI() {
  const context = useContext(MarketplaceUIContext);
  if (!context) {
    throw new Error("useMarketplaceUI must be used within MarketplaceUIProvider.");
  }
  return context;
}
