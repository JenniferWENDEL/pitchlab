import React from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Platform,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing } from "../src/theme";

const monoFont = Platform.select({ ios: "Menlo", android: "monospace", default: "monospace" }) as string;

export default function Home() {
  const router = useRouter();

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={styles.brand} testID="brand-title">PITCHLAB</Text>
            <Text style={styles.brandSub}>AI MUSIC ANALYZER · v1.0</Text>
          </View>
          <TouchableOpacity
            testID="open-history-btn"
            style={styles.historyBtn}
            onPress={() => router.push("/history")}
          >
            <Ionicons name="time-outline" size={20} color={colors.text} />
          </TouchableOpacity>
        </View>

        {/* Hero */}
        <View style={styles.hero}>
          <Text style={styles.heroTag}>· LIVE STUDIO ·</Text>
          <Text style={styles.heroTitle}>
            Décode chaque{"\n"}
            <Text style={{ color: colors.secondary }}>track.</Text>
          </Text>
          <Text style={styles.heroSub}>
            BPM réel, tonalité, genre, mood et pitch IA prêts pour Suno, Udio, labels et playlists.
          </Text>
        </View>

        {/* Capture modes */}
        <Text style={styles.sectionLabel}>MODE DE CAPTURE</Text>

        <TouchableOpacity
          testID="mode-mic"
          activeOpacity={0.85}
          style={[styles.modeCard, { borderColor: "rgba(168,85,247,0.35)" }]}
          onPress={() => router.push("/record")}
        >
          <View style={[styles.iconCircle, { backgroundColor: "rgba(168,85,247,0.18)" }]}>
            <Ionicons name="mic" size={26} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.modeTitle}>MICROPHONE LIVE</Text>
            <Text style={styles.modeDesc}>Capte la musique ambiante en temps réel</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.textDim} />
        </TouchableOpacity>

        <TouchableOpacity
          testID="mode-upload"
          activeOpacity={0.85}
          style={[styles.modeCard, { borderColor: "rgba(34,211,238,0.35)" }]}
          onPress={() => router.push("/upload")}
        >
          <View style={[styles.iconCircle, { backgroundColor: "rgba(34,211,238,0.15)" }]}>
            <Ionicons name="cloud-upload-outline" size={26} color={colors.secondary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.modeTitle}>UPLOAD FICHIER</Text>
            <Text style={styles.modeDesc}>MP3, WAV, M4A, OGG…</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.textDim} />
        </TouchableOpacity>

        <TouchableOpacity
          testID="mode-spotify"
          activeOpacity={0.85}
          style={[styles.modeCard, { borderColor: "rgba(244,114,182,0.35)" }]}
          onPress={() => router.push("/spotify")}
        >
          <View style={[styles.iconCircle, { backgroundColor: "rgba(244,114,182,0.15)" }]}>
            <Ionicons name="link-outline" size={26} color={colors.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.modeTitle}>LIEN SPOTIFY</Text>
            <Text style={styles.modeDesc}>Colle l'URL d'un titre Spotify</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.textDim} />
        </TouchableOpacity>

        {/* Stats bento */}
        <Text style={[styles.sectionLabel, { marginTop: spacing.xl }]}>CE QUE TU OBTIENS</Text>
        <View style={styles.bento}>
          {[
            { label: "BPM", value: "RÉEL", icon: "pulse" },
            { label: "TONALITÉ", value: "12 KEYS", icon: "musical-notes" },
            { label: "GENRE", value: "AI", icon: "color-palette" },
            { label: "PITCH", value: "3 MODES", icon: "sparkles" },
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
          <View style={styles.premiumIcon}>
            <Ionicons name="sparkles" size={22} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.premiumTitle}>PITCHLAB PRO</Text>
            <Text style={styles.premiumDesc}>Analyses illimitées · $4.95/mo ou $49.95 à vie</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.primary} />
        </TouchableOpacity>

        <Text style={styles.footerNote}>
          Powered by librosa + GPT-5.2 · Built for producers, DJs & artists
        </Text>

        {/* Legal footer */}
        <View style={styles.legalRow}>
          <TouchableOpacity
            testID="privacy-btn"
            onPress={() => router.push("/privacy")}
            style={styles.legalBtn}
          >
            <Ionicons name="shield-checkmark-outline" size={14} color={colors.textDim} />
            <Text style={styles.legalText}>Politique de confidentialité</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="terms-btn"
            onPress={() => router.push("/terms")}
            style={styles.legalBtn}
          >
            <Ionicons name="document-text-outline" size={14} color={colors.textDim} />
            <Text style={styles.legalText}>Conditions</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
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
  brand: {
    color: colors.text,
    fontSize: 22,
    fontWeight: "900",
    letterSpacing: 4,
  },
  brandSub: {
    color: colors.textMuted,
    fontSize: 10,
    letterSpacing: 2,
    marginTop: 2,
  },
  historyBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.card,
  },
  hero: {
    paddingVertical: spacing.lg,
  },
  heroTag: {
    color: colors.secondary,
    fontSize: 11,
    letterSpacing: 3,
    marginBottom: spacing.sm,
  },
  heroTitle: {
    color: colors.text,
    fontSize: 44,
    lineHeight: 48,
    fontWeight: "800",
    letterSpacing: -1.5,
  },
  heroSub: {
    color: colors.textDim,
    fontSize: 14,
    lineHeight: 20,
    marginTop: spacing.md,
    maxWidth: 340,
  },
  sectionLabel: {
    color: colors.textMuted,
    fontSize: 11,
    letterSpacing: 2,
    marginTop: spacing.lg,
    marginBottom: spacing.md,
  },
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
  iconCircle: {
    width: 52,
    height: 52,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  modeTitle: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "700",
    letterSpacing: 1.5,
  },
  modeDesc: {
    color: colors.textDim,
    fontSize: 12,
    marginTop: 2,
  },
  bento: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  statCell: {
    width: "48%",
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: 6,
  },
  statValue: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "800",
    letterSpacing: 1,
  },
  statLabel: {
    color: colors.textMuted,
    fontSize: 10,
    letterSpacing: 1.5,
  },
  footerNote: {
    color: colors.textMuted,
    fontSize: 11,
    textAlign: "center",
    marginTop: spacing.xl,
    letterSpacing: 0.5,
  },
  premiumCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: "rgba(168,85,247,0.06)",
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: "rgba(168,85,247,0.35)",
    padding: spacing.md,
    marginTop: spacing.xl,
  },
  premiumIcon: {
    width: 46,
    height: 46,
    borderRadius: radius.md,
    backgroundColor: "rgba(168,85,247,0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  premiumTitle: { color: colors.primary, fontSize: 13, fontWeight: "800", letterSpacing: 2 },
  premiumDesc: { color: colors.textDim, fontSize: 12, marginTop: 2 },
  legalRow: {
    flexDirection: "row",
    justifyContent: "center",
    gap: spacing.md,
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
  legalBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  legalText: {
    color: colors.textDim,
    fontSize: 11,
    textDecorationLine: "underline",
  },
});
