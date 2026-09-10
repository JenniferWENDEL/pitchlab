// Apple StoreKit Product IDs — MUST match App Store Connect exactly
export const PRODUCT_IDS = {
  monthly: "com.jenniferwendel.pitchlab.premium.monthly",
  yearly: "com.jenniferwendel.pitchlab.premium.yearly",
  lifetime: "com.jenniferwendel.pitchlab.premium.lifetime",
} as const;

export const SUBSCRIPTION_IDS: string[] = [PRODUCT_IDS.monthly, PRODUCT_IDS.yearly];
export const LIFETIME_ID: string = PRODUCT_IDS.lifetime;
export const ALL_PRODUCT_IDS: string[] = [
  PRODUCT_IDS.monthly,
  PRODUCT_IDS.yearly,
  PRODUCT_IDS.lifetime,
];
