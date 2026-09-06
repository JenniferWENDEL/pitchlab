import React, { useEffect, useState } from "react";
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
import { isRevenueCatAvailable, ENTITLEMENT } from "../src/lib/revenuecat";
import { useT } from "../src/i18n";

type PackageOffer = {
  identifier: string;
  title: string;
  price: string;
  period: string;
  perks: string[];
  badge?: string;
  highlight?: boolean;
};

export default function Paywall() {
  const router = useRouter();
  const { t } = useT();

  // Fallback offers with the new pricing structure
  const [rcOffers, setRcOffers] = useState<PackageOffer[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [pkgMap, setPkgMap] = useState<Record<string, any>>({});

  const FALLBACK_OFFERS: PackageOffer[] = [
    {
      identifier: "premium_monthly",
      title: t("paywall.plan.monthly"),
      price: "$1.95",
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
      identifier: "premium_yearly",
      title: t("paywall.plan.yearly"),
      price: "$19.95",
      period: t("paywall.period.year"),
      perks: [
        t("paywall.perk.everything"),
        t("paywall.perk.saveVs"),
        t("paywall.perk.future"),
        t("paywall.perk.priority"),
      ],
    },
    {
      identifier: "premium_lifetime",
      title: t("paywall.plan.lifetime"),
      price: "$99.95",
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

  const rcAvailable = isRevenueCatAvailable();

  useEffect(() => {
    (async () => {
      if (!rcAvailable) return;
      try {
        const Purchases = (await import("react-native-purchases")).default;
        const { current } = await Purchases.getOfferings();
        const pkgs = current?.availablePackages || [];
        if (pkgs.length > 0) {
          setPkgMap(Object.fromEntries(pkgs.map((p: any) => [p.identifier, p])));
        }
      } catch (e) {
        console.warn("Offerings load failed", e);
      }
    })();
  }, [rcAvailable]);

  // Recompute RC-driven offers whenever language OR pkgMap changes so labels stay localized
  useEffect(() => {
    const pkgs = Object.values(pkgMap);
    if (pkgs.length === 0) {
      setRcOffers(null);
      return;
    }
    const mapped: PackageOffer[] = pkgs.map((p: any) => {
      const id = p.identifier.toLowerCase();
      const isLife = /life/i.test(id);
      const isYear = /year|annual/i.test(id);
      const isMonth = !isLife && !isYear;
      return {
        identifier: p.identifier,
        title: isLife ? t("paywall.plan.lifetime") : isYear ? t("paywall.plan.yearly") : t("paywall.plan.monthly"),
        price: p.product.priceString,
        period: isLife ? t("paywall.period.forever") : isYear ? t("paywall.period.year") : t("paywall.period.month"),
        badge: isLife ? t("paywall.badge.best") : isMonth ? t("paywall.badge.popular") : undefined,
        highlight: isLife,
        perks: isLife || isYear
          ? [t("paywall.perk.everything"), isLife ? t("paywall.perk.oneTime") : t("paywall.perk.saveVs"), t("paywall.perk.future"), t("paywall.perk.priority")]
          : [t("paywall.perk.unlimited"), t("paywall.perk.real"), t("paywall.perk.aiPitch"), t("paywall.perk.history")],
      };
    });
    setRcOffers(mapped);
  }, [pkgMap, t]);

  const offers = rcOffers ?? FALLBACK_OFFERS;

  const purchase = async (offer: PackageOffer) => {
    setMsg(null);
    if (!rcAvailable) {
      setMsg(t("paywall.msg.needBuild"));
      return;
    }
    const pkg = pkgMap[offer.identifier];
    if (!pkg) {
      setMsg(t("paywall.msg.notAvailable"));
      return;
    }
    try {
      setBusy(offer.identifier);
      const Purchases = (await import("react-native-purchases")).default;
      const result = await Purchases.purchasePackage(pkg);
      const active = result?.customerInfo?.entitlements?.active?.[ENTITLEMENT];
      if (active) {
        setMsg(t("paywall.msg.success"));
        setTimeout(() => router.back(), 1500);
      } else {
        setMsg(t("paywall.msg.activating"));
      }
    } catch (e: any) {
      if (e?.userCancelled) {
        setMsg(t("paywall.msg.canceled"));
      } else {
        setMsg(String(e?.message || "Purchase failed."));
      }
    } finally {
      setBusy(null);
    }
  };

  const restore = async () => {
    setMsg(null);
    if (!rcAvailable) {
      setMsg(t("paywall.msg.restoreOnly"));
      return;
    }
    try {
      setBusy("restore");
      const Purchases = (await import("react-native-purchases")).default;
      const info = await Purchases.restorePurchases();
      const active = info?.entitlements?.active?.[ENTITLEMENT];
      setMsg(active ? t("paywall.msg.restored") : t("paywall.msg.noPurchase"));
    } catch (e: any) {
      setMsg(String(e?.message || "Restore failed."));
    } finally {
      setBusy(null);
    }
  };

  const storeName = Platform.OS === "ios" ? "Apple" : Platform.OS === "android" ? "Google Play" : "Apple/Google";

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

        {offers.map((o) => (
          <TouchableOpacity
            key={o.identifier}
            testID={`offer-${o.identifier}`}
            activeOpacity={0.85}
            disabled={busy !== null}
            onPress={() => purchase(o)}
            style={[
              styles.card,
              o.highlight && styles.cardHighlight,
              busy === o.identifier && { opacity: 0.6 },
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
                  <Ionicons
                    name="checkmark-circle"
                    size={16}
                    color={o.highlight ? colors.primary : colors.secondary}
                  />
                  <Text style={styles.perkText}>{p}</Text>
                </View>
              ))}
            </View>

            <View
              style={[
                styles.cta,
                { backgroundColor: o.highlight ? colors.primary : colors.secondary },
              ]}
            >
              {busy === o.identifier ? (
                <ActivityIndicator color="#0A0A0A" />
              ) : (
                <Text style={styles.ctaText}>{t("paywall.cta")}</Text>
              )}
            </View>
          </TouchableOpacity>
        ))}

        {msg && (
          <View style={styles.msgBox} testID="paywall-msg">
            <Text style={styles.msgText}>{msg}</Text>
          </View>
        )}

        {!rcAvailable && (
          <View style={styles.infoBox}>
            <Ionicons name="information-circle-outline" size={16} color={colors.textDim} />
            <Text style={styles.infoText}>{t("paywall.info.previewOnly")}</Text>
          </View>
        )}

        <TouchableOpacity onPress={restore} style={styles.restoreBtn} testID="restore-btn">
          <Ionicons name="refresh" size={14} color={colors.textDim} />
          <Text style={styles.restoreText}>{t("paywall.restore")}</Text>
        </TouchableOpacity>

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
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    paddingHorizontal: spacing.lg, paddingTop: spacing.sm,
  },
  iconBtn: {
    width: 40, height: 40, alignItems: "center", justifyContent: "center",
    borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card,
  },
  title: { color: colors.text, fontSize: 13, letterSpacing: 3, fontWeight: "700" },
  container: { padding: spacing.lg, paddingBottom: 60 },
  hero: { alignItems: "center", marginBottom: spacing.xl },
  crown: {
    width: 72, height: 72, borderRadius: 999,
    backgroundColor: "rgba(168,85,247,0.15)", alignItems: "center", justifyContent: "center",
    marginBottom: spacing.md,
  },
  heroTitle: { color: colors.text, fontSize: 30, fontWeight: "900", textAlign: "center", lineHeight: 34, letterSpacing: -1 },
  heroSub: { color: colors.textDim, fontSize: 14, textAlign: "center", marginTop: spacing.md, maxWidth: 340, lineHeight: 20 },
  card: {
    backgroundColor: colors.card, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.border,
    padding: spacing.lg, marginBottom: spacing.md,
  },
  cardHighlight: { borderColor: "rgba(168,85,247,0.5)" },
  badge: {
    position: "absolute", top: -10, right: 20,
    paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999,
  },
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
  msgBox: {
    backgroundColor: "rgba(34,211,238,0.08)", borderWidth: 1, borderColor: "rgba(34,211,238,0.3)",
    borderRadius: radius.md, padding: spacing.md, marginTop: spacing.sm,
  },
  msgText: { color: colors.secondary, fontSize: 13, textAlign: "center" },
  infoBox: {
    flexDirection: "row", gap: 8, backgroundColor: colors.card, borderRadius: radius.md,
    padding: spacing.md, marginTop: spacing.sm,
  },
  infoText: { color: colors.textDim, fontSize: 11, flex: 1, lineHeight: 16 },
  restoreBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, padding: spacing.md, marginTop: spacing.md },
  restoreText: { color: colors.textDim, fontSize: 12, textDecorationLine: "underline" },
  legal: { marginTop: spacing.lg, paddingHorizontal: spacing.sm },
  legalText: { color: colors.textMuted, fontSize: 10, lineHeight: 15, textAlign: "center" },
  legalLinks: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 8, marginTop: spacing.md },
  legalDot: { color: colors.textMuted, fontSize: 12 },
  link: { color: colors.secondary, fontSize: 11, textDecorationLine: "underline" },
});
