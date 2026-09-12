import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Platform,
  Image,
  Share,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import Animated, { FadeInDown, FadeIn } from "react-native-reanimated";
import { colors, radius, spacing, BACKEND_URL } from "../../src/theme";
import { useT } from "../../src/i18n";
import { getDeviceId } from "../../src/lib/device";
import { apiFetch } from "../../src/lib/api";

// Load expo-clipboard defensively. On older TestFlight builds the native
// module may not be linked yet — a static `import * as Clipboard from
// "expo-clipboard"` would crash the whole screen on mount. This lazy
// wrapper falls back to the native Share sheet when Clipboard is missing.
let _Clipboard: { setStringAsync?: (s: string) => Promise<any> } | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  _Clipboard = require("expo-clipboard");
} catch {
  _Clipboard = null;
}

type Result = {
  id: string;
  title: string;
  source: string;
  bpm: number;
  bpm_source: string;
  key: string;
  energy: number;
  duration_seconds: number;
  genre: string;
  sub_genres: string[];
  mood: string;
  instruments: string[];
  origin_countries?: string[];
  vocal_language?: string;
  vocal_language_country?: string;
  tempo_description: string;
  energy_description: string;
  pitch_concept: string;
  pitch_marketing: string;
  pitch_suno: string;
  summary: string;
  cover_image?: string | null;
};

const monoFont = Platform.select({ ios: "Menlo", android: "monospace", default: "monospace" }) as string;

// Convert an ISO 3166-1 alpha-2 country code (e.g. "US") to its flag emoji ("🇺🇸")
function codeToFlag(code: string): string {
  if (!code || code.length !== 2) return "🏳️";
  const cc = code.toUpperCase();
  return String.fromCodePoint(
    127397 + cc.charCodeAt(0),
    127397 + cc.charCodeAt(1),
  );
}

export default function ResultsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { t } = useT();
  const [data, setData] = useState<Result | null>(null);
  const [tab, setTab] = useState<"concept" | "marketing" | "suno">("concept");

  useEffect(() => {
    (async () => {
      try {
        const device_id = await getDeviceId();
        const r = await apiFetch(`/api/analysis/${id}?device_id=${encodeURIComponent(device_id)}`);
        if (r.ok) setData(await r.json());
      } catch {}
    })();
  }, [id]);

  if (!data) {
    return (
      <SafeAreaView style={[styles.safe, { justifyContent: "center", alignItems: "center" }]}>
        <ActivityIndicator size="large" color={colors.secondary} />
        <Text style={{ color: colors.textDim, marginTop: 12, letterSpacing: 2, fontSize: 11 }}>
          {t("results.loading")}
        </Text>
      </SafeAreaView>
    );
  }

  const pitchText =
    tab === "concept" ? data.pitch_concept : tab === "marketing" ? data.pitch_marketing : data.pitch_suno;

  const sharePitch = async () => {
    try {
      await Share.share({
        message: `${data.title} — ${data.bpm} BPM · ${data.key} · ${data.genre}\n\n${pitchText}`,
      });
    } catch {}
  };

  const [copied, setCopied] = useState(false);
  const copyPitch = async () => {
    try {
      if (_Clipboard && typeof _Clipboard.setStringAsync === "function") {
        await _Clipboard.setStringAsync(pitchText || "");
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
        return;
      }
      // Fallback: no clipboard module available in this build — share the
      // text so the user can paste it wherever they want.
      await sharePitch();
    } catch {
      try { await sharePitch(); } catch {}
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <TouchableOpacity testID="back-btn" onPress={() => router.replace("/history")} style={styles.iconBtn}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t("results.title")}</Text>
        <TouchableOpacity testID="share-btn" onPress={sharePitch} style={styles.iconBtn}>
          <Ionicons name="share-outline" size={20} color={colors.text} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        {/* Title */}
        <Animated.View entering={FadeIn.duration(400)} style={styles.titleRow}>
          {data.cover_image ? (
            <Image source={{ uri: data.cover_image }} style={styles.cover} />
          ) : (
            <View style={[styles.cover, styles.coverPlaceholder]}>
              <Ionicons name="musical-note" size={26} color={colors.secondary} />
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Text style={styles.titleText} numberOfLines={2} testID="result-title">{data.title}</Text>
            <Text style={styles.sourceTag}>
              {data.source.toUpperCase()} · {data.bpm_source === "librosa" ? t("results.bpm.source.librosa") : t("results.bpm.source.ai")}
            </Text>
          </View>
        </Animated.View>

        {/* BPM Hero */}
        <Animated.View entering={FadeInDown.duration(500)} style={styles.bpmHero}>
          <Text style={styles.bpmLabel}>{t("results.bpm.label")}</Text>
          <Text style={[styles.bpmValue, { fontFamily: monoFont }]} testID="bpm-value">
            {Math.round(data.bpm)}
          </Text>
          <View style={styles.bpmFooter}>
            <View style={styles.dot} />
            <Text style={styles.bpmDesc}>{data.tempo_description.toUpperCase()}</Text>
          </View>
        </Animated.View>

        {/* Stats grid */}
        <Animated.View entering={FadeInDown.delay(100).duration(500)} style={styles.bento}>
          <Stat label={t("results.stat.key")} value={data.key} icon="key-outline" color={colors.primary} />
          <Stat
            label={t("results.stat.energy")}
            value={`${Math.round(data.energy * 100)}%`}
            icon="flash-outline"
            color={colors.accent}
          />
          <Stat label={t("results.stat.genre")} value={data.genre} icon="color-palette-outline" color={colors.secondary} />
          <Stat label={t("results.stat.mood")} value={data.mood} icon="happy-outline" color={colors.primary} />
        </Animated.View>

        {/* Sub-genres */}
        {data.sub_genres?.length > 0 && (
          <Animated.View entering={FadeInDown.delay(150)} style={styles.section}>
            <Text style={styles.sectionLabel}>{t("results.section.subgenres")}</Text>
            <View style={styles.chipRow}>
              {data.sub_genres.map((g, i) => (
                <View key={i} style={styles.chip}>
                  <Text style={styles.chipText}>{g}</Text>
                </View>
              ))}
            </View>
          </Animated.View>
        )}

        {/* Instruments */}
        {data.instruments?.length > 0 && (
          <Animated.View entering={FadeInDown.delay(200)} style={styles.section}>
            <Text style={styles.sectionLabel}>{t("results.section.instruments")}</Text>
            <View style={styles.chipRow}>
              {data.instruments.map((g, i) => (
                <View key={i} style={[styles.chip, { borderColor: "rgba(34,211,238,0.3)" }]}>
                  <Ionicons name="musical-note" size={12} color={colors.secondary} />
                  <Text style={[styles.chipText, { color: colors.secondary }]}>{g}</Text>
                </View>
              ))}
            </View>
          </Animated.View>
        )}

        {/* Style + Vocals flags (max 2, labeled) */}
        {(() => {
          // Style flag = first origin country that isn't the vocal-language country
          const origins = data.origin_countries || [];
          const vocalCC = (data.vocal_language_country || "").toUpperCase();
          const styleCC =
            origins.find((c) => (c || "").toUpperCase() !== vocalCC) ||
            origins[0] ||
            "";
          const flags: { label: string; code: string; icon: "musical-notes" | "mic" }[] = [];
          if (styleCC) flags.push({ label: t("results.flag.style"), code: styleCC.toUpperCase(), icon: "musical-notes" });
          if (vocalCC && vocalCC.length === 2)
            flags.push({ label: t("results.flag.vocals"), code: vocalCC, icon: "mic" });
          if (flags.length === 0) return null;
          return (
            <Animated.View entering={FadeInDown.delay(220)} style={styles.section}>
              <Text style={styles.sectionLabel}>{t("results.section.origin")}</Text>
              <View style={styles.flagRow} testID="origin-flags">
                {flags.map((f) => (
                  <View
                    key={`${f.label}-${f.code}`}
                    style={styles.flagCard}
                    testID={`flag-${f.code}`}
                  >
                    <Text style={styles.flagEmojiLarge}>{codeToFlag(f.code)}</Text>
                    <View style={styles.flagMeta}>
                      <Ionicons name={f.icon} size={10} color={colors.secondary} />
                      <Text style={styles.flagLabel}>{f.label}</Text>
                    </View>
                  </View>
                ))}
              </View>
            </Animated.View>
          );
        })()}

        {/* Summary */}
        {!!data.summary && (
          <Animated.View entering={FadeInDown.delay(250)} style={styles.summaryBox}>
            <Ionicons name="sparkles" size={16} color={colors.secondary} />
            <Text style={styles.summaryText}>{data.summary}</Text>
          </Animated.View>
        )}

        {/* AI Pitch */}
        <Animated.View entering={FadeInDown.delay(300)} style={styles.pitchSection}>
          <Text style={styles.sectionLabel}>{t("results.section.pitch")}</Text>

          <View style={styles.tabs}>
            {([
              { k: "concept" as const, label: t("results.tab.concept") },
              { k: "marketing" as const, label: t("results.tab.marketing") },
              { k: "suno" as const, label: t("results.tab.suno") },
            ]).map((item) => (
              <TouchableOpacity
                key={item.k}
                testID={`tab-${item.k}`}
                onPress={() => setTab(item.k)}
                style={[styles.tab, tab === item.k && styles.tabActive]}
              >
                <Text style={[styles.tabText, tab === item.k && styles.tabTextActive]}>{item.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={styles.pitchCard} testID="pitch-content">
            <Text style={styles.pitchText}>{pitchText}</Text>
            <View style={styles.pitchActionsRow}>
              {tab === "suno" && (
                <TouchableOpacity onPress={copyPitch} style={styles.copyBtn} testID="copy-ai-prompt-btn">
                  <Ionicons
                    name={copied ? "checkmark" : "copy-outline"}
                    size={14}
                    color={copied ? "#10B981" : colors.secondary}
                  />
                  <Text style={[styles.copyText, copied && { color: "#10B981" }]}>
                    {copied ? t("results.copied") : t("results.copy")}
                  </Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity onPress={sharePitch} style={styles.copyBtn} testID="share-pitch-btn">
                <Ionicons name="share-social-outline" size={14} color={colors.secondary} />
                <Text style={styles.copyText}>{t("results.share")}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Animated.View>

        <TouchableOpacity
          testID="new-analysis-btn"
          style={styles.newBtn}
          onPress={() => router.replace("/")}
        >
          <Ionicons name="add-circle-outline" size={18} color={colors.text} />
          <Text style={styles.newBtnText}>{t("results.new")}</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

function Stat({
  label,
  value,
  icon,
  color,
}: {
  label: string;
  value: string;
  icon: any;
  color: string;
}) {
  return (
    <View style={styles.statCell}>
      <Ionicons name={icon} size={16} color={color} />
      <Text style={styles.statValue} numberOfLines={1}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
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
  headerTitle: { color: colors.text, fontSize: 13, letterSpacing: 3, fontWeight: "700" },
  container: { padding: spacing.lg, paddingBottom: 60 },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  cover: { width: 64, height: 64, borderRadius: radius.md, backgroundColor: colors.card },
  coverPlaceholder: { alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border },
  titleText: { color: colors.text, fontSize: 18, fontWeight: "800" },
  sourceTag: { color: colors.textDim, fontSize: 10, letterSpacing: 2, marginTop: 4 },
  bpmHero: {
    backgroundColor: colors.card,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: "rgba(34,211,238,0.15)",
    padding: spacing.lg,
    alignItems: "center",
  },
  bpmLabel: { color: colors.textDim, fontSize: 11, letterSpacing: 4, fontWeight: "700" },
  bpmValue: {
    color: colors.secondary,
    fontSize: 120,
    fontWeight: "900",
    letterSpacing: -4,
    textShadowColor: "rgba(34,211,238,0.5)",
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 24,
    marginVertical: -8,
  },
  bpmFooter: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.secondary },
  bpmDesc: { color: colors.text, fontSize: 11, letterSpacing: 2, fontWeight: "600" },
  bento: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: spacing.md },
  statCell: {
    flexBasis: "48%",
    flexGrow: 1,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: 6,
  },
  statValue: { color: colors.text, fontSize: 16, fontWeight: "800" },
  statLabel: { color: colors.textMuted, fontSize: 10, letterSpacing: 1.5 },
  section: { marginTop: spacing.lg },
  sectionLabel: {
    color: colors.textMuted,
    fontSize: 11,
    letterSpacing: 2,
    marginBottom: spacing.sm,
    fontWeight: "700",
  },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: "rgba(168,85,247,0.3)",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  chipText: { color: colors.primary, fontSize: 12, fontWeight: "600" },
  flagRow: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  flagCell: {
    width: 56,
    height: 56,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: "rgba(244,114,182,0.3)",
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  flagCellVocal: {
    borderColor: colors.primary,
    backgroundColor: "rgba(168,85,247,0.10)",
  },
  flagEmoji: { fontSize: 32, lineHeight: 40 },
  flagCard: {
    minWidth: 96,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: "rgba(244,114,182,0.3)",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  flagEmojiLarge: { fontSize: 40, lineHeight: 48 },
  flagMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  flagLabel: {
    color: colors.secondary,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1.2,
  },
  micDot: {
    position: "absolute",
    bottom: -4,
    right: -4,
    backgroundColor: colors.primary,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: colors.bg,
  },
  summaryBox: {
    flexDirection: "row",
    gap: 10,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderLeftWidth: 3,
    borderLeftColor: colors.secondary,
    padding: spacing.md,
    marginTop: spacing.lg,
  },
  summaryText: { color: colors.text, fontSize: 13, lineHeight: 19, flex: 1 },
  pitchSection: { marginTop: spacing.xl },
  tabs: {
    flexDirection: "row",
    backgroundColor: colors.card,
    borderRadius: radius.md,
    padding: 4,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tab: { flex: 1, paddingVertical: 10, alignItems: "center", borderRadius: radius.sm },
  tabActive: { backgroundColor: colors.bg, borderWidth: 1, borderColor: "rgba(168,85,247,0.4)" },
  tabText: { color: colors.textDim, fontSize: 10, letterSpacing: 1.5, fontWeight: "700" },
  tabTextActive: { color: colors.primary },
  pitchCard: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    marginTop: spacing.sm,
  },
  pitchText: { color: colors.text, fontSize: 14, lineHeight: 22 },
  copyBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(34,211,238,0.1)",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  copyText: { color: colors.secondary, fontSize: 11, letterSpacing: 1.5, fontWeight: "700" },
  pitchActionsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: spacing.md,
  },
  newBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    paddingVertical: 16,
    borderRadius: radius.md,
    marginTop: spacing.xl,
  },
  newBtnText: { color: colors.text, letterSpacing: 2, fontWeight: "700", fontSize: 12 },
});
