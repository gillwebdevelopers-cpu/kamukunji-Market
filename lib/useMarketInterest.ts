"use client";

import { useMemo, useSyncExternalStore } from "react";
import {
  getMarketInterestSnapshot,
  getServerMarketInterestSnapshot,
  subscribeMarketInterest,
  type MarketInterest,
} from "@/lib/interest";

export function useMarketInterest(): MarketInterest {
  const snapshot = useSyncExternalStore(
    subscribeMarketInterest,
    getMarketInterestSnapshot,
    getServerMarketInterestSnapshot,
  );
  return useMemo(() => JSON.parse(snapshot) as MarketInterest, [snapshot]);
}
