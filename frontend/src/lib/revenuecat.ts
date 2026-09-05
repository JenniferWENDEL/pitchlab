import { Platform } from "react-native";

const IOS_KEY = process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY;
const ANDROID_KEY = process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY;
export const ENTITLEMENT = process.env.EXPO_PUBLIC_REVENUECAT_ENTITLEMENT || "premium";

let configured = false;

export function isRevenueCatAvailable(): boolean {
  if (Platform.OS === "web") return false;
  const key = Platform.OS === "ios" ? IOS_KEY : ANDROID_KEY;
  return !!key && key.length > 5;
}

export async function configureRevenueCat(appUserID?: string): Promise<void> {
  if (configured || !isRevenueCatAvailable()) return;
  try {
    const Purchases = (await import("react-native-purchases")).default;
    const apiKey = Platform.OS === "ios" ? IOS_KEY! : ANDROID_KEY!;
    Purchases.configure({ apiKey, ...(appUserID ? { appUserID } : {}) });
    configured = true;
  } catch (e) {
    console.warn("RevenueCat configure failed", e);
  }
}

export async function hasPremium(): Promise<boolean> {
  if (!isRevenueCatAvailable()) return false;
  try {
    const Purchases = (await import("react-native-purchases")).default;
    const info = await Purchases.getCustomerInfo();
    return Boolean(info.entitlements.active[ENTITLEMENT]);
  } catch {
    return false;
  }
}
