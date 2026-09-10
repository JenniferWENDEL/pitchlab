import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing, BACKEND_URL } from "../src/theme";
import { useT } from "../src/i18n";
import { getDeviceId } from "../src/lib/device";
import { apiFetch } from "../src/lib/api";

export default function SpotifyScreen() {
  const router = useRouter();
  const { t, lang } = useT();
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);

  const analyze = async () => {
    if (!url.includes("spotify.com")) {
      Alert.alert(t("spotify.error.invalid"), t("spotify.placeholder"));
      return;
    }
    try {
      setLoading(true);
      const device_id = await getDeviceId();
      const r = await apiFetch(`/api/analyze/spotify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // detect_vocals disabled for Spotify: the /analyze/spotify pipeline
        // already does metadata fetch + preview download + librosa + GPT-5.2,
        // which under production load easily exceeds Cloudflare's 100 s edge
        // timeout when Whisper is added on top. Keep it OFF here; keep it ON
        // for record/upload where the audio is already local (fast).
        body: JSON.stringify({ url, language: lang, device_id, detect_vocals: false }),
      });
      if (!r.ok) {
        const t = await r.text();
        throw new Error(t);
      }
      const data = await r.json();
      router.replace(`/results/${data.id}`);
    } catch (e: any) {
      setLoading(false);
      Alert.alert("Échec", String(e?.message || e));
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={{ flex: 1 }}
      >
        <View style={styles.header}>
          <TouchableOpacity testID="back-btn" onPress={() => router.back()} style={styles.iconBtn}>
            <Ionicons name="chevron-back" size={22} color={colors.text} />
          </TouchableOpacity>
          <Text style={styles.title}>{t("spotify.title")}</Text>
          <View style={styles.iconBtn} />
        </View>

        <View style={styles.body}>
          <View style={styles.bigIcon}>
            <Ionicons name="musical-notes" size={64} color={colors.accent} />
          </View>

          <Text style={styles.heroTitle}>{t("spotify.hero.title")}</Text>
          <Text style={styles.heroSub}>{t("spotify.hero.sub")}</Text>

          <View style={styles.inputBox}>
            <Ionicons name="link" size={18} color={colors.textDim} />
            <TextInput
              testID="spotify-input"
              style={styles.input}
              value={url}
              onChangeText={setUrl}
              placeholder={t("spotify.placeholder")}
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
            />
            {url.length > 0 && (
              <TouchableOpacity onPress={() => setUrl("")} testID="clear-btn">
                <Ionicons name="close-circle" size={18} color={colors.textDim} />
              </TouchableOpacity>
            )}
          </View>

          <TouchableOpacity
            testID="analyze-spotify-btn"
            onPress={analyze}
            disabled={loading}
            activeOpacity={0.85}
            style={[styles.cta, { opacity: loading ? 0.6 : 1 }]}
          >
            {loading ? (
              <>
                <ActivityIndicator color="#0A0A0A" />
                <Text style={styles.ctaText}>{t("spotify.btn.analyzing")}</Text>
              </>
            ) : (
              <>
                <Ionicons name="sparkles" size={18} color="#0A0A0A" />
                <Text style={styles.ctaText}>{t("spotify.btn.analyze")}</Text>
              </>
            )}
          </TouchableOpacity>

          <View style={styles.tipBox}>
            <Ionicons name="information-circle-outline" size={16} color={colors.secondary} />
            <Text style={styles.tipText}>{t("spotify.tip")}</Text>
          </View>
        </View>
      </KeyboardAvoidingView>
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
  body: { flex: 1, padding: spacing.lg, justifyContent: "center", alignItems: "center" },
  bigIcon: {
    width: 110,
    height: 110,
    borderRadius: 999,
    backgroundColor: "rgba(244,114,182,0.10)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.lg,
  },
  heroTitle: { color: colors.text, fontSize: 22, fontWeight: "800", textAlign: "center" },
  heroSub: {
    color: colors.textDim,
    fontSize: 13,
    textAlign: "center",
    marginTop: spacing.sm,
    maxWidth: 320,
  },
  inputBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    width: "100%",
    marginTop: spacing.xl,
  },
  input: {
    flex: 1,
    color: colors.text,
    paddingVertical: 14,
    fontSize: 14,
  },
  cta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    backgroundColor: colors.accent,
    paddingVertical: 18,
    borderRadius: radius.lg,
    marginTop: spacing.md,
    width: "100%",
  },
  ctaText: { color: "#0A0A0A", fontWeight: "900", letterSpacing: 2, fontSize: 14 },
  tipBox: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    marginTop: spacing.xl,
    paddingHorizontal: spacing.md,
  },
  tipText: { color: colors.textDim, fontSize: 12, flex: 1 },
});
