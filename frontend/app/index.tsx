import React, { useState, useCallback } from "react";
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
import { checkActiveEntitlement } from "../src/lib/iap";
import LanguageModal from "../src/components/LanguageModal";

const monoFont = Platform.select({ ios: "Menlo", android: "monospace", default: "monospace" }) as string;

export default function Home() {
  const router = useRouter();
  const { t } = useT();
  const [langOpen, setLangOpen] = useState(false);
  const [checking, setChecking] = useState<string | null>(null);

  // Subscription gate: verify an active entitlement (StoreKit 2 on iOS /
  // Google Play Billing on Android) before opening any Scan mode. Without an
  // active subscription the user is sent to the PITCHLAB PRO paywall.
  const goScan = useCallback(
    async (route: string, key: string) => {
      if (checking) return;
      setChecking(key);
      try {
        const entitled = await checkActiveEntitlement();
        router.push(entitled ? (route as any) : "/paywall");
      } finally {
        setChecking(null);
      }
    },
    [checking, router]
  );

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={styles.brand} testID="brand-title">PITCHLAB</Text>
            <Text style={styles.brandSub}>{t("brand.tagline")}</Text>
          </View>
          <View style={styles.headerBtns}>
            <TouchableOpacity
              testID="open-lang-btn"
              style={styles.iconBtn}
              onPress={() => setLangOpen(true)}
            >
              <Ionicons name="globe-outline" size={20} color={colors.text} />
            </TouchableOpacity>
            <TouchableOpacity
              testID="open-history-btn"
              style={styles.iconBtn}
              onPress={() => router.push("/history")}
            >
              <Ionicons name="time-outline" size={20} color={colors.text} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Hero */}
        <View style={styles.hero}>
          <Text style={styles.heroTag}>{t("brand.hero.tag")}</Text>
          <Text style={styles.heroTitle}>
            {t("brand.hero.title1")}
            {"\n"}
            <Text style={{ color: colors.secondary }}>{t("brand.hero.title2")}</Text>
          </Text>
          <Text style={styles.heroSub}>{t("brand.hero.sub")}</Text>
        </View>

        {/* Capture modes */}
        <Text style={styles.sectionLabel}>{t("home.section.capture")}</Text>

        <TouchableOpacity
          testID="mode-mic"
          activeOpacity={0.85}
          disabled={!!checking}
          style={[styles.modeCard, { borderColor: "rgba(168,85,247,0.35)" }]}
          onPress={() => goScan("/record", "mic")}
        >
          <View style={[styles.iconCircle, { backgroundColor: "rgba(168,85,247,0.18)" }]}>
            <Ionicons name="mic" size={26} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.modeTitle}>{t("home.mode.mic.title")}</Text>
            <Text style={styles.modeDesc}>{t("home.mode.mic.desc")}</Text>
          </View>
          {checking === "mic" ? (
            <ActivityIndicator size="small" color={colors.textDim} />
          ) : (
            <Ionicons name="chevron-forward" size={20} color={colors.textDim} />
          )}
        </TouchableOpacity>

        <TouchableOpacity
          testID="mode-upload"
          activeOpacity={0.85}
          disabled={!!checking}
          style={[styles.modeCard, { borderColor: "rgba(34,211,238,0.35)" }]}
          onPress={() => goScan("/upload", "upload")}
        >
          <View style={[styles.iconCircle, { backgroundColor: "rgba(34,211,238,0.15)" }]}>
            <Ionicons name="cloud-upload-outline" size={26} color={colors.secondary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.modeTitle}>{t("home.mode.upload.title")}</Text>
            <Text style={styles.modeDesc}>{t("home.mode.upload.desc")}</Text>
          </View>
          {checking === "upload" ? (
            <ActivityIndicator size="small" color={colors.textDim} />
          ) : (
            <Ionicons name="chevron-forward" size={20} color={colors.textDim} />
          )}
        </TouchableOpacity>

        <TouchableOpacity
          testID="mode-spotify"
          activeOpacity={0.85}
          disabled={!!checking}
          style={[styles.modeCard, { borderColor: "rgba(244,114,182,0.35)" }]}
          onPress={() => goScan("/spotify", "spotify")}
        >
          <View style={[styles.iconCircle, { backgroundColor: "rgba(244,114,182,0.15)" }]}>
            <Ionicons name="link-outline" size={26} color={colors.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.modeTitle}>{t("home.mode.spotify.title")}</Text>
            <Text style={styles.modeDesc}>{t("home.mode.spotify.desc")}</Text>
          </View>
          {checking === "spotify" ? (
            <ActivityIndicator size="small" color={colors.textDim} />
          ) : (
            <Ionicons name="chevron-forward" size={20} color={colors.textDim} />
          )}
        </TouchableOpacity>

        {/* Stats bento */}
        <Text style={[styles.sectionLabel, { marginTop: spacing.xl }]}>{t("home.section.stats")}</Text>
        <View style={styles.bento}>
          {[
            { label: t("home.stat.bpm"), value: t("home.stat.bpm.value"), icon: "pulse" },
            { label: t("home.stat.key"), value: t("home.stat.key.value"), icon: "musical-notes" },
            { label: t("home.stat.genre"), value: t("home.stat.genre.value"), icon: "color-palette" },
            { label: t("home.stat.pitch"), value: t("home.stat.pitch.value"), icon: "sparkles" },
          ].map((s, i) => (
            <View key={i} style={styles.statCell}>
              <Ionicons name={s.icon as any} size={18} color={colors.secondary} />
              <Text style={[styles.statValue, { fontFamily: monoFont }]}>{s.value}</Text>
              <Text style={styles.statLabel}>{s.label}</Text>
            </View>
          ))}
        </View>

        {/* Premium CTA */}
        <TouchableOpacity
          testID="mode-premium"
          activeOpacity={0.85}
          style={styles.premiumCard}
          onPress={() => router.push("/paywall")}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.premiumTitle}>{t("home.premium.title")}</Text>
            <Text style={styles.premiumDesc}>{t("home.premium.desc")}</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.primary} />
        </TouchableOpacity>

        <Text style={styles.footerNote}>{t("brand.footer")}</Text>

        {/* Legal footer */}
        <View style={styles.legalRow}>
          <TouchableOpacity
            testID="privacy-btn"
            onPress={() => router.push("/privacy")}
            style={styles.legalBtn}
          >
            <Ionicons name="shield-checkmark-outline" size={14} color={colors.textDim} />
            <Text style={styles.legalText}>{t("home.legal.privacy")}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="terms-btn"
            onPress={() => router.push("/terms")}
            style={styles.legalBtn}
          >
            <Ionicons name="document-text-outline" size={14} color={colors.textDim} />
            <Text style={styles.legalText}>{t("home.legal.terms")}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      <LanguageModal visible={langOpen} onClose={() => setLangOpen(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  container: { padding: spacing.lg, paddingBottom: spacing.xxl },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: spacing.xl,
  },
  brand: { color: colors.text, fontSize: 22, fontWeight: "900", letterSpacing: 4 },
  brandSub: { color: colors.textMuted, fontSize: 10, letterSpacing: 2, marginTop: 2 },
  headerBtns: { flexDirection: "row", gap: 8 },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.card,
  },
  hero: { paddingVertical: spacing.lg },
  heroTag: { color: colors.secondary, fontSize: 11, letterSpacing: 3, marginBottom: spacing.sm },
  heroTitle: { color: colors.text, fontSize: 44, lineHeight: 48, fontWeight: "800", letterSpacing: -1.5 },
  heroSub: { color: colors.textDim, fontSize: 14, lineHeight: 20, marginTop: spacing.md, maxWidth: 340 },
  sectionLabel: { color: colors.textMuted, fontSize: 11, letterSpacing: 2, marginTop: spacing.lg, marginBottom: spacing.md },
  modeCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  iconCircle: { width: 52, height: 52, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  modeTitle: { color: colors.text, fontSize: 14, fontWeight: "700", letterSpacing: 1.5 },
  modeDesc: { color: colors.textDim, fontSize: 12, marginTop: 2 },
  bento: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  statCell: {
    width: "48%",
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: 6,
  },
  statValue: { color: colors.text, fontSize: 18, fontWeight: "800", letterSpacing: 1 },
  statLabel: { color: colors.textMuted, fontSize: 10, letterSpacing: 1.5 },
  premiumCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: "rgba(168,85,247,0.06)",
    borderRadius: 0,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: "rgba(168,85,247,0.35)",
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    marginHorizontal: -spacing.lg,
    marginTop: spacing.xl,
  },
  premiumIcon: {
    width: 46, height: 46, borderRadius: radius.md,
    backgroundColor: "rgba(168,85,247,0.18)", alignItems: "center", justifyContent: "center",
  },
  premiumTitle: { color: colors.primary, fontSize: 13, fontWeight: "800", letterSpacing: 2, textAlign: "center" },
  premiumDesc: { color: colors.textDim, fontSize: 12, marginTop: 2, textAlign: "center" },
  footerNote: { color: colors.textMuted, fontSize: 11, textAlign: "center", marginTop: spacing.xl, letterSpacing: 0.5 },
  legalRow: { flexDirection: "row", justifyContent: "center", gap: spacing.md, marginTop: spacing.md, marginBottom: spacing.sm },
  legalBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 10, paddingHorizontal: 12 },
  legalText: { color: colors.textDim, fontSize: 11, textDecorationLine: "underline" },
});
