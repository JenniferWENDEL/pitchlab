import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

// Cached entitlement flag shared with the paywall screen.
const PREMIUM_KEY = "@pitchlab/premium_entitled";

// Store product identifiers — must match App Store Connect (iOS) and
// Google Play Console (Android) exactly.
// Bundle ID / Package: com.dadn.pitchlab
export const PRODUCT_IDS = {
  monthly: "com.pitchlab.monthly",   // auto-renewable, 3-day free trial
  yearly: "com.pitchlab.yearly",     // auto-renewable
  lifetime: "com.pitchlab.lifetime", // non-consumable in-app purchase
} as const;

export const SUBSCRIPTION_IDS: string[] = [PRODUCT_IDS.monthly, PRODUCT_IDS.yearly];
export const LIFETIME_ID: string = PRODUCT_IDS.lifetime;
export const ALL_PRODUCT_IDS: string[] = [
  PRODUCT_IDS.monthly,
  PRODUCT_IDS.yearly,
  PRODUCT_IDS.lifetime,
];

/**
 * Detect whether a StoreKit subscription product has a free-trial
 * introductory offer configured in App Store Connect. expo-iap normalises
 * the StoreKit 2 `introductoryOffer` payload under different field names
 * depending on platform + library version — we cover every shape below.
 */
export function hasFreeTrial(product: any): boolean {
  if (!product) return false;
  const intro = product.introductoryOffer ?? product.introductoryPrice ?? product.subscription?.introductoryOffer;
  if (!intro) return false;
  // Payment mode "freeTrial" (StoreKit 2 JS payload) or price of 0.
  const mode = intro.paymentMode || intro.type || intro.offerType;
  if (typeof mode === "string" && mode.toLowerCase().includes("free")) return true;
  if (intro.price === 0 || intro.priceAmount === 0 || intro.numericPrice === 0) return true;
  return false;
}

/**
 * Return the human-readable free-trial duration (e.g. "3 days") from a
 * StoreKit product, if it has a free-trial introductory offer.
 * Falls back to null when the data isn't exposed.
 */
export function freeTrialLabel(product: any): string | null {
  if (!hasFreeTrial(product)) return null;
  const intro = product.introductoryOffer ?? product.introductoryPrice ?? product.subscription?.introductoryOffer;
  if (!intro) return null;
  // Possible shapes: { period: { unit: "day", value: 3 } } or { subscriptionPeriod: "P3D" } or similar
  const period = intro.period ?? intro.subscriptionPeriod ?? intro.periodUnitIOS;
  if (period && typeof period === "object" && period.unit && period.value) {
    return `${period.value} ${period.unit}${period.value > 1 ? "s" : ""}`;
  }
  if (typeof period === "string") {
    // ISO 8601 duration: P3D, P1W, P1M
    const m = period.match(/^P(\d+)([DWMY])$/);
    if (m) {
      const [, num, unit] = m;
      const label = { D: "day", W: "week", M: "month", Y: "year" }[unit] || "day";
      return `${num} ${label}${Number(num) > 1 ? "s" : ""}`;
    }
  }
  return null;
}


/**
 * Extract a Google Play subscription `offerToken` from a fetched product.
 * Google requires a current offer token to launch a subscription purchase.
 * When `preferFreeTrial` is true we pick the offer whose pricing phases
 * start with a free phase (priceAmountMicros === 0), otherwise the first.
 */
export function getAndroidOfferToken(product: any, preferFreeTrial = false): string | undefined {
  if (!product) return undefined;
  const offers: any[] =
    product.subscriptionOfferDetailsAndroid ??
    product.subscriptionOfferDetails ??
    product.subscriptionOffers ??
    [];
  if (!offers.length) return undefined;

  if (preferFreeTrial) {
    const trial = offers.find((o: any) => {
      const phases = o?.pricingPhases?.pricingPhaseList ?? o?.pricingPhases ?? [];
      return (phases as any[]).some(
        (p: any) => Number(p?.priceAmountMicros) === 0
      );
    });
    const tok = trial?.offerToken ?? trial?.offerTokenAndroid;
    if (tok) return tok;
  }
  const first = offers[0];
  return first?.offerToken ?? first?.offerTokenAndroid;
}

/**
 * Build the platform-specific expo-iap requestPurchase() payload.
 * iOS => StoreKit 2 (`apple`), Android => Google Play Billing (`google`).
 * Subscriptions on Android must include the current `offerToken`.
 */
export function buildPurchaseRequest(productId: string, product?: any): { type: "subs" | "in-app"; request: any } {
  const isSub = SUBSCRIPTION_IDS.includes(productId);

  if (Platform.OS === "ios") {
    return {
      type: isSub ? "subs" : "in-app",
      request: { apple: { sku: productId } },
    };
  }

  // Android — Google Play Billing
  if (isSub) {
    const offerToken = getAndroidOfferToken(product, productId === PRODUCT_IDS.monthly);
    return {
      type: "subs",
      request: {
        google: {
          skus: [productId],
          ...(offerToken
            ? { subscriptionOffers: [{ sku: productId, offerToken }] }
            : {}),
        },
      },
    };
  }
  return {
    type: "in-app",
    request: { google: { skus: [productId] } },
  };
}

// Lazy import of expo-iap so web / Expo Go don't crash on the native module.
let _iapModule: any = null;
async function loadIapModule() {
  if (_iapModule) return _iapModule;
  try {
    _iapModule = await import("expo-iap");
    return _iapModule;
  } catch {
    return null;
  }
}

/**
 * Verify the user currently holds an ACTIVE PitchLab Pro entitlement for any
 * of the products (monthly / yearly / lifetime).
 *
 *  • iOS     → StoreKit 2 `Transaction.currentEntitlements`
 *              (expo-iap `getAvailablePurchases` with active-only filtering).
 *  • Android → Google Play Billing active purchases
 *              (expo-iap `getAvailablePurchases`).
 *
 * When the store is unavailable (web preview / Expo Go / transient error) we
 * fall back to the cached flag so paying users aren't wrongly locked out.
 */
export async function checkActiveEntitlement(): Promise<boolean> {
  const isNative = Platform.OS === "ios" || Platform.OS === "android";
  if (!isNative) {
    try { return (await AsyncStorage.getItem(PREMIUM_KEY)) != null; } catch { return false; }
  }

  const iap = await loadIapModule();
  if (!iap) {
    try { return (await AsyncStorage.getItem(PREMIUM_KEY)) != null; } catch { return false; }
  }

  try {
    try { await iap.initConnection(); } catch {}
    const active = await iap.getAvailablePurchases({
      onlyIncludeActiveItemsIOS: true,
      alsoPublishToEventListenerIOS: false,
    });
    const entitled = (active || []).some(
      (p: any) => ALL_PRODUCT_IDS.includes(p?.productId || p?.id)
    );
    if (entitled) {
      try { await AsyncStorage.setItem(PREMIUM_KEY, "true"); } catch {}
      return true;
    }
    // Confirmed NOT entitled by the store → drop any stale cached flag.
    try { await AsyncStorage.removeItem(PREMIUM_KEY); } catch {}
    return false;
  } catch {
    // Store/network error → fall back to cached flag (don't block offline).
    try { return (await AsyncStorage.getItem(PREMIUM_KEY)) != null; } catch { return false; }
  }
}

