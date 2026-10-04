import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Platform,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing } from "../src/theme";
import { useT } from "../src/i18n";
import {
  ALL_PRODUCT_IDS,
  PRODUCT_IDS,
  SUBSCRIPTION_IDS,
  hasFreeTrial,
  getAndroidOfferToken,
  buildPurchaseRequest,
} from "../src/lib/iap";

// Lazy import expo-iap so preview/web/Expo Go don't crash
let iapModule: any = null;
async function loadIap() {
  if (iapModule) return iapModule;
  try {
    iapModule = await import("expo-iap");
    return iapModule;
  } catch {
    return null;
  }
}

type Offer = {
  id: string;
  title: string;
  price: string;
  period: string;
  perks: string[];
  badge?: string;
  trialBadge?: string;   // top-left trial pill (Monthly only)
  highlight?: boolean;   // primary visual accent (Yearly)
  secondary?: boolean;   // dimmed / smaller (Lifetime)
  ctaText: string;
  subline?: string;      // "Only $1.67/month"
  savings?: string;      // "Save 44% vs monthly"
  trialFooter?: string;  // "Then $2.99/month. Cancel anytime."
};

const IS_IOS = Platform.OS === "ios";
const IS_ANDROID = Platform.OS === "android";
const PREMIUM_KEY = "@pitchlab/premium_entitled";

export default function Paywall() {
  const router = useRouter();
  const { t } = useT();
  const [products, setProducts] = useState<any[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const subsRef = useRef<{ update?: any; err?: any }>({});

  const iapAvailable = IS_IOS || IS_ANDROID;

  // Mark the device as entitled and cache the flag so the rest of the app
  // can gate premium features without hitting StoreKit on every launch.
  const grantEntitlement = useCallback(async (productId?: string) => {
    try { await AsyncStorage.setItem(PREMIUM_KEY, productId || "true"); } catch {}
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      if (!iapAvailable) return;
      const iap = await loadIap();
      if (!iap || !mounted) return;
      try {
        await iap.initConnection();
        setConnected(true);

        // ---- Load all 3 StoreKit 2 products in parallel ----
        const [subs, inApp] = await Promise.all([
          iap.fetchProducts({ skus: SUBSCRIPTION_IDS, type: "subs" }).catch(() => []),
          iap.fetchProducts({ skus: [PRODUCT_IDS.lifetime], type: "in-app" }).catch(() => []),
        ]);
        if (mounted) setProducts([...(subs || []), ...(inApp || [])]);

        // ---- Wire purchase listeners (StoreKit 2 Transaction stream) ----
        subsRef.current.update = iap.purchaseUpdatedListener?.(async (purchase: any) => {
          try {
            const pid = purchase?.productId || purchase?.id;
            if (pid && ALL_PRODUCT_IDS.includes(pid)) {
              await grantEntitlement(pid);
              // Non-consumable (lifetime) => isConsumable false; subs => also false.
              await iap.finishTransaction({ purchase, isConsumable: false });
              if (!mounted) return;
              setMsg("Purchase successful. Welcome to PitchLab Pro.");
              setBusy(null);
              setTimeout(() => router.canGoBack() ? router.back() : router.replace("/"), 900);
            }
          } catch (e) {
            console.warn("finishTransaction failed", e);
          }
        });
        subsRef.current.err = iap.purchaseErrorListener?.((err: any) => {
          if (!mounted) return;
          setBusy(null);
          if (err?.code === "E_USER_CANCELLED" || err?.code === "E_ALREADY_OWNED") {
            setMsg(t("paywall.msg.canceled"));
          } else {
            setMsg(String(err?.message || "Purchase failed."));
          }
        });

        // ---- Check current entitlements at launch (Transaction.currentEntitlements) ----
        try {
          const active = await iap.getAvailablePurchases({ onlyIncludeActiveItemsIOS: true, alsoPublishToEventListenerIOS: false });
          const entitled = (active || []).find((p: any) => ALL_PRODUCT_IDS.includes(p.productId || p.id));
          if (entitled) await grantEntitlement(entitled.productId || entitled.id);
        } catch { /* ignore */ }
      } catch (e: any) {
        console.warn("IAP init failed", e);
      }
    })();
    return () => {
      mounted = false;
      const subsSnapshot = subsRef.current;
      try { subsSnapshot.update?.remove?.(); } catch {}
      try { subsSnapshot.err?.remove?.(); } catch {}
      loadIap().then((iap) => iap?.endConnection?.().catch(() => {}));
    };
  }, [iapAvailable, grantEntitlement, router, t]);

  const priceOf = (id: string) => {
    const p = products.find((x: any) => (x.id || x.productId) === id);
    return p?.displayPrice || p?.localizedPrice || p?.price || "";
  };

  // Dynamic StoreKit prices when available, hardcoded fallbacks otherwise.
  const monthlyProduct = products.find((p: any) => (p.id || p.productId) === PRODUCT_IDS.monthly);
  const monthlyPrice = priceOf(PRODUCT_IDS.monthly) || "$2.99";
  const yearlyPrice = priceOf(PRODUCT_IDS.yearly) || "$19.99";
  const lifetimePrice = priceOf(PRODUCT_IDS.lifetime) || "$59.99";

  // Show the free-trial pill only when the store actually confirms the offer.
  // iOS exposes it via introductoryOffer; Android via a free pricing phase in
  // the subscription offer details. On dev/preview (no product loaded) we
  // optimistically show it so the layout is visible (safe: no purchase happens).
  const monthlyHasTrial = monthlyProduct
    ? IS_ANDROID
      ? !!getAndroidOfferToken(monthlyProduct, true)
      : hasFreeTrial(monthlyProduct)
    : true;

  const OFFERS: Offer[] = [
    // MONTHLY — attractive because of the 3-day free trial pill
    {
      id: PRODUCT_IDS.monthly,
      title: t("paywall.plan.monthly"),
      price: monthlyPrice,
      period: t("paywall.period.month"),
      trialBadge: monthlyHasTrial ? t("paywall.trial.badge") : undefined,
      perks: [
        t("paywall.perk.unlimited"),
        t("paywall.perk.real"),
        t("paywall.perk.aiPitch"),
        t("paywall.perk.history"),
        t("paywall.perk.cancelAnytime"),
      ],
      ctaText: t("paywall.cta.monthly"),
    },
    // YEARLY — MOST PROMINENT (highlight = purple accent + subline + savings)
    {
      id: PRODUCT_IDS.yearly,
      title: t("paywall.plan.yearly"),
      price: yearlyPrice,
      period: t("paywall.period.year"),
      badge: t("paywall.badge.bestValue"),
      highlight: true,
      subline: t("paywall.yearly.subline", { price: "$1.67" }),
      savings: t("paywall.yearly.savings"),
      perks: [
        t("paywall.perk.everything"),
        t("paywall.perk.bestPrice"),
        t("paywall.perk.fullYear"),
      ],
      ctaText: t("paywall.cta.yearly"),
    },
    // LIFETIME — premium but visually secondary to Yearly
    {
      id: PRODUCT_IDS.lifetime,
      title: t("paywall.plan.lifetime"),
      price: lifetimePrice,
      period: t("paywall.period.forever"),
      badge: t("paywall.badge.oneTime"),
      secondary: true,
      perks: [
        t("paywall.perk.everythingYearly"),
        t("paywall.perk.oneTime"),
        t("paywall.perk.lifetime"),
        t("paywall.perk.noRecurring"),
      ],
      ctaText: t("paywall.cta.lifetime"),
    },
  ];

  const purchase = useCallback(async (offer: Offer) => {
    setMsg(null);
    if (!iapAvailable) {
      setMsg(t("paywall.msg.needBuild"));
      return;
    }
    const iap = await loadIap();
    if (!iap) return;
    try {
      setBusy(offer.id);
      // Platform-specific request: StoreKit (apple) on iOS,
      // Google Play Billing (google + offerToken) on Android.
      const product = products.find((x: any) => (x.id || x.productId) === offer.id);
      const { type, request } = buildPurchaseRequest(offer.id, product);
      await iap.requestPurchase({ type, request });
      // Result arrives via listeners; keep UI responsive
    } catch (e: any) {
      if (e?.code !== "E_USER_CANCELLED") {
        setMsg(String(e?.message || "Purchase failed."));
      } else {
        setMsg(t("paywall.msg.canceled"));
      }
    } finally {
      setBusy(null);
    }
  }, [iapAvailable, t, products]);

  const restore = useCallback(async () => {
    setMsg(null);
    if (!iapAvailable) {
      setMsg(t("paywall.msg.restoreOnly"));
      return;
    }
    const iap = await loadIap();
    if (!iap) return;
    try {
      setBusy("restore");
      const purchases = await iap.getAvailablePurchases({
        onlyIncludeActiveItemsIOS: true,
        alsoPublishToEventListenerIOS: false,
      });
      const restored = (purchases || []).filter((p: any) =>
        ALL_PRODUCT_IDS.includes(p.productId || p.id)
      );
      if (restored.length > 0) {
        // Cache the entitlement so gated screens can read it without hitting StoreKit.
        await grantEntitlement((restored[0] as any).productId || (restored[0] as any).id);
        setMsg("Purchases restored successfully");
      } else {
        setMsg("No previous purchases found");
      }
    } catch (e: any) {
      setMsg(`Restore failed: ${e?.message || "unknown error"}`);
    } finally {
      setBusy(null);
    }
  }, [iapAvailable, t, grantEntitlement]);

  const storeName = IS_IOS ? "Apple" : IS_ANDROID ? "Google" : "Apple/Google";

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <TouchableOpacity testID="back-btn" onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="close" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.title}>{t("paywall.title")}</Text>
        <View style={styles.iconBtn} />
      </View>

      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <View style={styles.crown}>
            <Ionicons name="sparkles" size={32} color={colors.primary} />
          </View>
          <Text style={styles.heroTitle}>{t("paywall.hero.title")}</Text>
          <Text style={styles.heroSub}>{t("paywall.hero.sub")}</Text>
        </View>

        {OFFERS.map((o) => {
          const accent = o.highlight ? colors.primary : colors.secondary;
          return (
            <TouchableOpacity
              key={o.id}
              testID={`offer-${o.id.split(".").pop()}`}
              activeOpacity={0.85}
              disabled={busy !== null}
              onPress={() => purchase(o)}
              style={[
                styles.card,
                o.highlight && styles.cardHighlight,
                o.secondary && styles.cardSecondary,
                busy === o.id && { opacity: 0.6 },
              ]}
            >
              {o.trialBadge && (
                <View style={styles.trialPill} testID={`trial-badge-${o.id.split(".").pop()}`}>
                  <Ionicons name="gift-outline" size={11} color="#22D3EE" />
                  <Text style={styles.trialPillText}>{o.trialBadge}</Text>
                </View>
              )}
              {o.badge && (
                <View style={[styles.badge, { backgroundColor: accent }]}>
                  <Text style={styles.badgeText}>{o.badge}</Text>
                </View>
              )}
              <View style={styles.cardHead}>
                <Text style={[styles.planName, o.highlight && { color: colors.primary }]}>{o.title}</Text>
                <View style={styles.priceRow}>
                  <Text style={[styles.price, o.secondary && styles.priceSecondary]}>{o.price}</Text>
                  <Text style={styles.period}>{o.period}</Text>
                </View>
                {o.subline && <Text style={styles.subline}>{o.subline}</Text>}
                {o.savings && (
                  <View style={styles.savingsPill}>
                    <Ionicons name="trending-down" size={11} color="#10B981" />
                    <Text style={styles.savingsText}>{o.savings}</Text>
                  </View>
                )}
              </View>
              <View style={styles.perks}>
                {o.perks.map((p, i) => (
                  <View key={i} style={styles.perkRow}>
                    <Ionicons name="checkmark-circle" size={16} color={accent} />
                    <Text style={styles.perkText}>{p}</Text>
                  </View>
                ))}
              </View>
              <View style={[styles.cta, { backgroundColor: accent }]}>
                {busy === o.id ? (
                  <ActivityIndicator color="#0A0A0A" />
                ) : (
                  <Text style={styles.ctaText}>{o.ctaText}</Text>
                )}
              </View>
              {o.trialFooter && <Text style={styles.trialFooter}>{o.trialFooter}</Text>}
            </TouchableOpacity>
          );
        })}

        {/* Single discreet Restore Purchases button */}
        <TouchableOpacity
          onPress={restore}
          style={styles.restoreBtn}
          testID="restore-btn"
          disabled={busy !== null}
        >
          {busy === "restore" ? (
            <ActivityIndicator size="small" color={colors.textDim} />
          ) : (
            <>
              <Ionicons name="refresh" size={14} color={colors.textDim} />
              <Text style={styles.restoreText}>Restore Purchases</Text>
            </>
          )}
        </TouchableOpacity>

        {msg && (
          <View style={styles.msgBox} testID="paywall-msg">
            <Text style={styles.msgText}>{msg}</Text>
          </View>
        )}

        {!iapAvailable && (
          <View style={styles.infoBox}>
            <Ionicons name="information-circle-outline" size={16} color={colors.textDim} />
            <Text style={styles.infoText}>{t("paywall.info.previewOnly")}</Text>
          </View>
        )}

        <View style={styles.legal}>
          <Text style={styles.legalText}>{t("paywall.legal", { store: storeName })}</Text>
          <View style={styles.legalLinks}>
            <TouchableOpacity onPress={() => router.push("/privacy")} testID="privacy-link">
              <Text style={styles.link}>{t("home.legal.privacy")}</Text>
            </TouchableOpacity>
            <Text style={styles.legalDot}>·</Text>
            <TouchableOpacity onPress={() => router.push("/terms")} testID="terms-link">
              <Text style={styles.link}>{t("home.legal.terms")}</Text>
            </TouchableOpacity>
          </View>
          {connected && (
            <Text style={styles.storeKitTag}>
              {IS_IOS ? "Powered by Apple StoreKit" : "Powered by Google Play Billing"}
            </Text>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  iconBtn: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  title: { color: colors.text, fontSize: 13, letterSpacing: 3, fontWeight: "700" },
  container: { padding: spacing.lg, paddingBottom: 60 },
  hero: { alignItems: "center", marginBottom: spacing.xl },
  crown: { width: 72, height: 72, borderRadius: 999, backgroundColor: "rgba(168,85,247,0.15)", alignItems: "center", justifyContent: "center", marginBottom: spacing.md },
  heroTitle: { color: colors.text, fontSize: 30, fontWeight: "900", textAlign: "center", lineHeight: 34, letterSpacing: -1 },
  heroSub: { color: colors.textDim, fontSize: 14, textAlign: "center", marginTop: spacing.md, maxWidth: 340, lineHeight: 20 },
  card: { backgroundColor: colors.card, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.border, padding: spacing.lg, marginBottom: spacing.md },
  cardHighlight: { borderColor: "rgba(168,85,247,0.55)", borderWidth: 2, backgroundColor: "rgba(168,85,247,0.06)" },
  cardSecondary: { opacity: 0.88 },
  trialPill: {
    position: "absolute",
    top: -12,
    left: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "rgba(34,211,238,0.15)",
    borderWidth: 1,
    borderColor: "rgba(34,211,238,0.5)",
  },
  trialPillText: { color: "#22D3EE", fontSize: 10, fontWeight: "800", letterSpacing: 1.2 },
  badge: { position: "absolute", top: -10, right: 20, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999 },
  badgeText: { color: "#0A0A0A", fontSize: 10, fontWeight: "900", letterSpacing: 1.5 },
  cardHead: { marginBottom: spacing.md },
  planName: { color: colors.textDim, fontSize: 11, letterSpacing: 3, fontWeight: "700" },
  priceRow: { flexDirection: "row", alignItems: "flex-end", marginTop: 6, gap: 6 },
  price: { color: colors.text, fontSize: 36, fontWeight: "900", letterSpacing: -1 },
  priceSecondary: { fontSize: 30 },
  period: { color: colors.textDim, fontSize: 13, marginBottom: 8 },
  subline: { color: colors.textDim, fontSize: 12, marginTop: 4 },
  savingsPill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 4,
    marginTop: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: "rgba(16,185,129,0.12)",
    borderWidth: 1,
    borderColor: "rgba(16,185,129,0.35)",
  },
  savingsText: { color: "#10B981", fontSize: 10, fontWeight: "700", letterSpacing: 1 },
  trialFooter: { color: colors.textMuted, fontSize: 11, textAlign: "center", marginTop: 10 },
  perks: { gap: 8, marginBottom: spacing.md },
  perkRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  perkText: { color: colors.text, fontSize: 13, flex: 1 },
  cta: { paddingVertical: 14, borderRadius: radius.md, alignItems: "center" },
  ctaText: { color: "#0A0A0A", fontWeight: "900", letterSpacing: 2, fontSize: 13 },
  restoreBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: spacing.md, marginTop: spacing.sm },
  restoreText: { color: colors.textDim, fontSize: 12, textDecorationLine: "underline" },
  msgBox: { backgroundColor: "rgba(34,211,238,0.08)", borderWidth: 1, borderColor: "rgba(34,211,238,0.3)", borderRadius: radius.md, padding: spacing.md, marginTop: spacing.sm },
  msgText: { color: colors.secondary, fontSize: 13, textAlign: "center" },
  infoBox: { flexDirection: "row", gap: 8, backgroundColor: colors.card, borderRadius: radius.md, padding: spacing.md, marginTop: spacing.sm },
  infoText: { color: colors.textDim, fontSize: 11, flex: 1, lineHeight: 16 },
  legal: { marginTop: spacing.lg, paddingHorizontal: spacing.sm },
  legalText: { color: colors.textMuted, fontSize: 10, lineHeight: 15, textAlign: "center" },
  legalLinks: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 8, marginTop: spacing.md },
  legalDot: { color: colors.textMuted, fontSize: 12 },
  link: { color: colors.secondary, fontSize: 11, textDecorationLine: "underline" },
  storeKitTag: { color: colors.textMuted, fontSize: 10, textAlign: "center", marginTop: spacing.sm, letterSpacing: 1 },
});
