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

type PackageOffer = {
  identifier: string;
  title: string;
  price: string;
  period: string;
  perks: string[];
  badge?: string;
  highlight?: boolean;
};

// Fallback offers displayed when RevenueCat isn't configured yet (preview / Expo Go / web)
const FALLBACK_OFFERS: PackageOffer[] = [
  {
    identifier: "premium_monthly",
    title: "MENSUEL",
    price: "$4.95",
    period: "/ mois",
    perks: [
      "Analyses illimitées",
      "BPM & tonalité réels",
      "Pitch IA complet",
      "Historique illimité",
    ],
  },
  {
    identifier: "premium_lifetime",
    title: "LIFETIME",
    price: "$49.95",
    period: "à vie",
    badge: "MEILLEURE OFFRE",
    highlight: true,
    perks: [
      "Tout du mensuel",
      "Paiement unique",
      "Toutes les futures features",
      "Support prioritaire",
    ],
  },
];

export default function Paywall() {
  const router = useRouter();
  const [offers, setOffers] = useState<PackageOffer[]>(FALLBACK_OFFERS);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [pkgMap, setPkgMap] = useState<Record<string, any>>({});

  const rcAvailable = isRevenueCatAvailable();

  useEffect(() => {
    (async () => {
      if (!rcAvailable) return;
      try {
        const Purchases = (await import("react-native-purchases")).default;
        const { current } = await Purchases.getOfferings();
        const pkgs = current?.availablePackages || [];
        const mapped: PackageOffer[] = pkgs.map((p: any) => {
          const isLife = /lifetime|life/i.test(p.identifier);
          return {
            identifier: p.identifier,
            title: isLife ? "LIFETIME" : "MENSUEL",
            price: p.product.priceString,
            period: isLife ? "à vie" : "/ mois",
            badge: isLife ? "MEILLEURE OFFRE" : undefined,
            highlight: isLife,
            perks: isLife
              ? ["Tout du mensuel", "Paiement unique", "Toutes les futures features", "Support prioritaire"]
              : ["Analyses illimitées", "BPM & tonalité réels", "Pitch IA complet", "Historique illimité"],
          };
        });
        if (mapped.length > 0) {
          setOffers(mapped);
          setPkgMap(Object.fromEntries(pkgs.map((p: any) => [p.identifier, p])));
        }
      } catch (e) {
        console.warn("Offerings load failed", e);
      }
    })();
  }, [rcAvailable]);

  const purchase = async (offer: PackageOffer) => {
    setMsg(null);
    if (!rcAvailable) {
      setMsg(
        "L'achat in-app fonctionne seulement dans le build EAS installé sur ton iPhone/Android. Configure d'abord tes clés RevenueCat puis génère un build via Publish."
      );
      return;
    }
    const pkg = pkgMap[offer.identifier];
    if (!pkg) {
      setMsg("Cette offre n'est pas disponible sur le store actuellement.");
      return;
    }
    try {
      setBusy(offer.identifier);
      const Purchases = (await import("react-native-purchases")).default;
      const result = await Purchases.purchasePackage(pkg);
      const active = result?.customerInfo?.entitlements?.active?.[ENTITLEMENT];
      if (active) {
        setMsg("🎉 Merci ! Premium est activé.");
        setTimeout(() => router.back(), 1500);
      } else {
        setMsg("Achat terminé, activation en cours…");
      }
    } catch (e: any) {
      if (e?.userCancelled) {
        setMsg("Achat annulé.");
      } else {
        setMsg(String(e?.message || "Achat impossible."));
      }
    } finally {
      setBusy(null);
    }
  };

  const restore = async () => {
    setMsg(null);
    if (!rcAvailable) {
      setMsg("Restauration disponible uniquement dans le build EAS.");
      return;
    }
    try {
      setBusy("restore");
      const Purchases = (await import("react-native-purchases")).default;
      const info = await Purchases.restorePurchases();
      const active = info?.entitlements?.active?.[ENTITLEMENT];
      setMsg(active ? "Premium restauré ✅" : "Aucun achat à restaurer.");
    } catch (e: any) {
      setMsg(String(e?.message || "Restauration impossible."));
    } finally {
      setBusy(null);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <TouchableOpacity testID="back-btn" onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="close" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.title}>PITCHLAB PRO</Text>
        <View style={styles.iconBtn} />
      </View>

      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <View style={styles.crown}>
            <Ionicons name="sparkles" size={32} color={colors.primary} />
          </View>
          <Text style={styles.heroTitle}>Débloque{"\n"}tout PitchLab</Text>
          <Text style={styles.heroSub}>
            Analyses illimitées, pitch IA complet, historique sans limite, toutes les futures fonctionnalités.
          </Text>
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
              <View style={styles.badge}>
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
                <Text style={styles.ctaText}>CHOISIR CETTE OFFRE</Text>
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
            <Text style={styles.infoText}>
              L&apos;achat in-app nécessite un build EAS installé sur un vrai device (iPhone/Android). En preview navigateur/Expo Go, les boutons sont en démo.
            </Text>
          </View>
        )}

        <TouchableOpacity onPress={restore} style={styles.restoreBtn} testID="restore-btn">
          <Ionicons name="refresh" size={14} color={colors.textDim} />
          <Text style={styles.restoreText}>Restaurer mes achats</Text>
        </TouchableOpacity>

        <View style={styles.legal}>
          <Text style={styles.legalText}>
            L&apos;abonnement mensuel se renouvelle automatiquement chaque mois jusqu&apos;à annulation. L&apos;achat lifetime est un paiement unique définitif.
            Les paiements sont facturés par {Platform.OS === "ios" ? "Apple" : Platform.OS === "android" ? "Google Play" : "Apple/Google"} après confirmation.
            Tu peux gérer ou annuler ton abonnement à tout moment dans les réglages de l&apos;App Store / Play Store.
          </Text>
          <View style={styles.legalLinks}>
            <TouchableOpacity onPress={() => router.push("/privacy")} testID="privacy-link">
              <Text style={styles.link}>Politique de confidentialité</Text>
            </TouchableOpacity>
            <Text style={styles.legalDot}>·</Text>
            <TouchableOpacity onPress={() => router.push("/terms")} testID="terms-link">
              <Text style={styles.link}>Conditions d&apos;utilisation</Text>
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
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  iconBtn: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  title: { color: colors.text, fontSize: 13, letterSpacing: 3, fontWeight: "700" },
  container: { padding: spacing.lg, paddingBottom: 60 },
  hero: { alignItems: "center", marginBottom: spacing.xl },
  crown: {
    width: 72,
    height: 72,
    borderRadius: 999,
    backgroundColor: "rgba(168,85,247,0.15)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.md,
  },
  heroTitle: {
    color: colors.text,
    fontSize: 32,
    fontWeight: "900",
    textAlign: "center",
    lineHeight: 36,
    letterSpacing: -1,
  },
  heroSub: {
    color: colors.textDim,
    fontSize: 14,
    textAlign: "center",
    marginTop: spacing.md,
    maxWidth: 340,
    lineHeight: 20,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    marginBottom: spacing.md,
  },
  cardHighlight: { borderColor: "rgba(168,85,247,0.5)" },
  badge: {
    position: "absolute",
    top: -10,
    right: 20,
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeText: { color: "#0A0A0A", fontSize: 10, fontWeight: "900", letterSpacing: 1.5 },
  cardHead: { marginBottom: spacing.md },
  planName: { color: colors.textDim, fontSize: 11, letterSpacing: 3, fontWeight: "700" },
  priceRow: { flexDirection: "row", alignItems: "flex-end", marginTop: 6, gap: 6 },
  price: { color: colors.text, fontSize: 36, fontWeight: "900", letterSpacing: -1 },
  period: { color: colors.textDim, fontSize: 13, marginBottom: 8 },
  perks: { gap: 8, marginBottom: spacing.md },
  perkRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  perkText: { color: colors.text, fontSize: 13 },
  cta: {
    paddingVertical: 14,
    borderRadius: radius.md,
    alignItems: "center",
  },
  ctaText: { color: "#0A0A0A", fontWeight: "900", letterSpacing: 2, fontSize: 13 },
  msgBox: {
    backgroundColor: "rgba(34,211,238,0.08)",
    borderWidth: 1,
    borderColor: "rgba(34,211,238,0.3)",
    borderRadius: radius.md,
    padding: spacing.md,
    marginTop: spacing.sm,
  },
  msgText: { color: colors.secondary, fontSize: 13, textAlign: "center" },
  infoBox: {
    flexDirection: "row",
    gap: 8,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    padding: spacing.md,
    marginTop: spacing.sm,
  },
  infoText: { color: colors.textDim, fontSize: 11, flex: 1, lineHeight: 16 },
  restoreBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    padding: spacing.md,
    marginTop: spacing.md,
  },
  restoreText: { color: colors.textDim, fontSize: 12, textDecorationLine: "underline" },
  legal: { marginTop: spacing.lg, paddingHorizontal: spacing.sm },
  legalText: {
    color: colors.textMuted,
    fontSize: 10,
    lineHeight: 15,
    textAlign: "center",
  },
  legalLinks: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
    marginTop: spacing.md,
  },
  legalDot: { color: colors.textMuted, fontSize: 12 },
  link: { color: colors.secondary, fontSize: 11, textDecorationLine: "underline" },
});
