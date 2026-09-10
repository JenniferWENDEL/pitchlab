import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Platform,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing } from "../src/theme";
import { useT } from "../src/i18n";
import {
  ALL_PRODUCT_IDS,
  PRODUCT_IDS,
  SUBSCRIPTION_IDS,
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
  highlight?: boolean;
};

const IS_IOS = Platform.OS === "ios";

export default function Paywall() {
  const router = useRouter();
  const { t } = useT();
  const [products, setProducts] = useState<any[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);

  const iapAvailable = IS_IOS;

  useEffect(() => {
    let mounted = true;
    (async () => {
      if (!iapAvailable) return;
      const iap = await loadIap();
      if (!iap || !mounted) return;
      try {
        await iap.initConnection();
        setConnected(true);
        const subs = await iap.fetchProducts({ skus: SUBSCRIPTION_IDS, type: "subs" }).catch(() => []);
        const inApp = await iap.fetchProducts({ skus: [PRODUCT_IDS.lifetime], type: "in-app" }).catch(() => []);
        if (mounted) setProducts([...(subs || []), ...(inApp || [])]);
      } catch (e: any) {
        console.warn("IAP init failed", e);
      }
    })();
    return () => {
      mounted = false;
      loadIap().then((iap) => iap?.endConnection?.().catch(() => {}));
    };
  }, [iapAvailable]);

  const priceOf = (id: string) => {
    const p = products.find((x: any) => (x.id || x.productId) === id);
    return p?.displayPrice || p?.localizedPrice || p?.price || "";
  };

  const OFFERS: Offer[] = [
    {
      id: PRODUCT_IDS.monthly,
      title: t("paywall.plan.monthly"),
      price: priceOf(PRODUCT_IDS.monthly) || "$1.95",
      period: t("paywall.period.month"),
      badge: t("paywall.badge.popular"),
      perks: [
        t("paywall.perk.unlimited"),
        t("paywall.perk.real"),
        t("paywall.perk.aiPitch"),
        t("paywall.perk.history"),
      ],
    },
    {
      id: PRODUCT_IDS.yearly,
      title: t("paywall.plan.yearly"),
      price: priceOf(PRODUCT_IDS.yearly) || "$19.95",
      period: t("paywall.period.year"),
      perks: [
        t("paywall.perk.everything"),
        t("paywall.perk.saveVs"),
        t("paywall.perk.future"),
        t("paywall.perk.priority"),
      ],
    },
    {
      id: PRODUCT_IDS.lifetime,
      title: t("paywall.plan.lifetime"),
      price: priceOf(PRODUCT_IDS.lifetime) || "$99.95",
      period: t("paywall.period.forever"),
      badge: t("paywall.badge.best"),
      highlight: true,
      perks: [
        t("paywall.perk.everything"),
        t("paywall.perk.oneTime"),
        t("paywall.perk.future"),
        t("paywall.perk.priority"),
      ],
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
      const isSub = SUBSCRIPTION_IDS.includes(offer.id);
      await iap.requestPurchase({
        type: isSub ? "subs" : "in-app",
        request: { apple: { sku: offer.id } },
      });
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
  }, [iapAvailable, t]);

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
        setMsg("Purchases restored successfully");
      } else {
        setMsg("No previous purchases found");
      }
    } catch (e: any) {
      setMsg(`Restore failed: ${e?.message || "unknown error"}`);
    } finally {
      setBusy(null);
    }
  }, [iapAvailable, t]);

  const storeName = IS_IOS ? "Apple" : "Apple/Google";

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

        {OFFERS.map((o) => (
          <TouchableOpacity
            key={o.id}
            testID={`offer-${o.id.split(".").pop()}`}
            activeOpacity={0.85}
            disabled={busy !== null}
            onPress={() => purchase(o)}
            style={[
              styles.card,
              o.highlight && styles.cardHighlight,
              busy === o.id && { opacity: 0.6 },
            ]}
          >
            {o.badge && (
              <View style={[styles.badge, { backgroundColor: o.highlight ? colors.primary : colors.secondary }]}>
                <Text style={styles.badgeText}>{o.badge}</Text>
              </View>
            )}
            <View style={styles.cardHead}>
              <Text style={styles.planName}>{o.title}</Text>
              <View style={styles.priceRow}>
                <Text style={styles.price}>{o.price}</Text>
                <Text style={styles.period}>{o.period}</Text>
              </View>
            </View>
            <View style={styles.perks}>
              {o.perks.map((p, i) => (
                <View key={i} style={styles.perkRow}>
                  <Ionicons name="checkmark-circle" size={16} color={o.highlight ? colors.primary : colors.secondary} />
                  <Text style={styles.perkText}>{p}</Text>
                </View>
              ))}
            </View>
            <View style={[styles.cta, { backgroundColor: o.highlight ? colors.primary : colors.secondary }]}>
              {busy === o.id ? (
                <ActivityIndicator color="#0A0A0A" />
              ) : (
                <Text style={styles.ctaText}>{t("paywall.cta")}</Text>
              )}
            </View>
          </TouchableOpacity>
        ))}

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
            <Text style={styles.storeKitTag}>Powered by Apple StoreKit</Text>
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
  cardHighlight: { borderColor: "rgba(168,85,247,0.5)" },
  badge: { position: "absolute", top: -10, right: 20, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999 },
  badgeText: { color: "#0A0A0A", fontSize: 10, fontWeight: "900", letterSpacing: 1.5 },
  cardHead: { marginBottom: spacing.md },
  planName: { color: colors.textDim, fontSize: 11, letterSpacing: 3, fontWeight: "700" },
  priceRow: { flexDirection: "row", alignItems: "flex-end", marginTop: 6, gap: 6 },
  price: { color: colors.text, fontSize: 36, fontWeight: "900", letterSpacing: -1 },
  period: { color: colors.textDim, fontSize: 13, marginBottom: 8 },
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
