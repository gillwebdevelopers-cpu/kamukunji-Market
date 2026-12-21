export type MarketInterest = {
  viewedCategories: string[];
  searches: string[];
  clickedShops: string[];
  followedShops: string[];
  purchasedCategories: string[];
  likedCategories: string[];
  commentedCategories: string[];
};

const interestKey = "kamukunji-market-interest";
const consentKey = "kamukunji-market-consent";
const visitorKey = "kamukunji-market-visitor";
const adVisitorKey = "kamukunji-market-ad-visitor";

function hasPersonalizationConsent() {
  return typeof window !== "undefined" && window.localStorage.getItem(consentKey) === "all";
}

export function getMarketInterest(): MarketInterest {
  if (!hasPersonalizationConsent()) {
    return {
      viewedCategories: [], searches: [], clickedShops: [], followedShops: [],
      purchasedCategories: [], likedCategories: [], commentedCategories: [],
    };
  }
  try {
    const saved = window.localStorage.getItem(interestKey);
    if (!saved) throw new Error("No saved market interests.");
    const parsed: Partial<MarketInterest> = JSON.parse(saved);
    return {
      viewedCategories: Array.isArray(parsed.viewedCategories) ? parsed.viewedCategories : [],
      searches: Array.isArray(parsed.searches) ? parsed.searches : [],
      clickedShops: Array.isArray(parsed.clickedShops) ? parsed.clickedShops : [],
      followedShops: Array.isArray(parsed.followedShops) ? parsed.followedShops : [],
      purchasedCategories: Array.isArray(parsed.purchasedCategories) ? parsed.purchasedCategories : [],
      likedCategories: Array.isArray(parsed.likedCategories) ? parsed.likedCategories : [],
      commentedCategories: Array.isArray(parsed.commentedCategories) ? parsed.commentedCategories : [],
    };
  } catch {
    return {
      viewedCategories: [], searches: [], clickedShops: [], followedShops: [],
      purchasedCategories: [], likedCategories: [], commentedCategories: [],
    };
  }
}

export function recordMarketInterest(
  kind: keyof MarketInterest,
  value: string,
) {
  if (!value.trim() || !hasPersonalizationConsent()) return;
  const interests = getMarketInterest();
  const normalized = value.trim().slice(0, 120);
  interests[kind] = [normalized, ...interests[kind].filter((item) => item !== normalized)].slice(0, 30);
  window.localStorage.setItem(interestKey, JSON.stringify(interests));
  window.dispatchEvent(new Event("kamukunji-interest-updated"));
}

export function getPersonalizationConsent() {
  return typeof window !== "undefined" && window.localStorage.getItem(consentKey) === "all";
}

export function setPersonalizationConsent(consent: "all" | "essential") {
  window.localStorage.setItem(consentKey, consent);
  document.cookie = `km_consent=${consent}; Max-Age=31536000; Path=/; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
  if (consent === "essential") {
    window.localStorage.removeItem(interestKey);
    window.localStorage.removeItem(visitorKey);
  }
  window.dispatchEvent(new Event("kamukunji-consent-updated"));
}

export function getMarketVisitorKey() {
  if (!hasPersonalizationConsent()) return null;
  const saved = window.localStorage.getItem(visitorKey);
  if (saved) return saved;
  const generated = crypto.randomUUID();
  window.localStorage.setItem(visitorKey, generated);
  return generated;
}

export function getAdClickVisitorKey() {
  try {
    const saved = window.sessionStorage.getItem(adVisitorKey);
    if (saved) return saved;
    const generated = crypto.randomUUID();
    window.sessionStorage.setItem(adVisitorKey, generated);
    return generated;
  } catch {
    return crypto.randomUUID();
  }
}

export function subscribeMarketInterest(onChange: () => void) {
  window.addEventListener("kamukunji-interest-updated", onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener("kamukunji-interest-updated", onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function getMarketInterestSnapshot() {
  return JSON.stringify(getMarketInterest());
}

export const getServerMarketInterestSnapshot = () =>
  JSON.stringify({
    viewedCategories: [], searches: [], clickedShops: [], followedShops: [],
    purchasedCategories: [], likedCategories: [], commentedCategories: [],
  });
