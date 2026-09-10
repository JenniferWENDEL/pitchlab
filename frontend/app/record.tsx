import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  useAudioRecorder,
  useAudioRecorderState,
  RecordingPresets,
  AudioModule,
  setAudioModeAsync,
} from "expo-audio";
import * as FileSystem from "expo-file-system/legacy";
import { Ionicons } from "@expo/vector-icons";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  withSequence,
  Easing,
} from "react-native-reanimated";
import { colors, radius, spacing, BACKEND_URL } from "../src/theme";
import Waveform from "../src/components/Waveform";
import { useT } from "../src/i18n";
import { getDeviceId } from "../src/lib/device";
import { apiFetch } from "../src/lib/api";

const AUTO_STOP_SEC = 20;

// PROD ingress caps request body around ~1-2 MB. HIGH_QUALITY (AAC 128 kbps
// stereo 44.1 kHz) yields ~640 KB for 20 s, then base64-encodes to ~850 KB
// which is right at the limit. We use a lightweight custom preset: AAC 64 kbps
// mono 22.05 kHz → ~160 KB raw / ~215 KB base64 for a full 20 s clip.
// Quality is more than enough for BPM, key, and genre analysis.
const RECORDING_OPTS = {
  ...RecordingPresets.HIGH_QUALITY,
  extension: ".m4a" as const,
  sampleRate: 22050,
  numberOfChannels: 1,
  bitRate: 64000,
  android: {
    outputFormat: "mpeg4" as const,
    audioEncoder: "aac" as const,
  },
  ios: {
    outputFormat: "mpeg4aac" as const,
    audioQuality: 32,
    bitRate: 64000,
    linearPCMBitDepth: 16,
    linearPCMIsBigEndian: false,
    linearPCMIsFloat: false,
  },
};

export default function Record() {
  const router = useRouter();
  const { t, lang } = useT();
  const audioRecorder = useAudioRecorder(RECORDING_OPTS as any);
  const recorderState = useAudioRecorderState(audioRecorder);

  const [elapsed, setElapsed] = useState(0);
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const autoStopRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stoppingRef = useRef(false);

  const pulse = useSharedValue(1);
  const isRecording = recorderState.isRecording;

  useEffect(() => {
    (async () => {
      try {
        const { granted } = await AudioModule.requestRecordingPermissionsAsync();
        if (!granted) {
          setErrorMsg(t("record.error.permission"));
          return;
        }
        await setAudioModeAsync({
          allowsRecording: true,
          playsInSilentMode: true,
        });
      } catch (e) {
        console.warn("Audio init failed", e);
      }
    })();
    return () => {
      cleanupTimers();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (isRecording) {
      pulse.value = withRepeat(
        withSequence(
          withTiming(1.15, { duration: 700, easing: Easing.inOut(Easing.ease) }),
          withTiming(1, { duration: 700, easing: Easing.inOut(Easing.ease) })
        ),
        -1,
        false
      );
    } else {
      pulse.value = withTiming(1, { duration: 200 });
    }
  }, [isRecording, pulse]);

  const pulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value }],
  }));

  const cleanupTimers = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (autoStopRef.current) {
      clearTimeout(autoStopRef.current);
      autoStopRef.current = null;
    }
  };

  const startRecording = async () => {
    setErrorMsg(null);
    try {
      const { granted } = await AudioModule.requestRecordingPermissionsAsync();
      if (!granted) {
        setErrorMsg(t("record.error.permission"));
        return;
      }
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });

      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();
      stoppingRef.current = false;
      setElapsed(0);

      timerRef.current = setInterval(() => {
        setElapsed((e) => e + 1);
      }, 1000);

      autoStopRef.current = setTimeout(() => {
        stopAndAnalyze();
      }, AUTO_STOP_SEC * 1000);
    } catch (e: any) {
      console.error("startRecording error", e);
      setErrorMsg(String(e?.message || e));
    }
  };

  const readUriAsBase64 = async (uri: string): Promise<string> => {
    if (Platform.OS === "web") {
      const resp = await fetch(uri);
      const blob = await resp.blob();
      return await blobToBase64(blob);
    }
    return await FileSystem.readAsStringAsync(uri, {
      encoding: "base64",
    });
  };

  const stopAndAnalyze = async () => {
    if (stoppingRef.current) return;
    stoppingRef.current = true;
    cleanupTimers();
    try {
      setAnalyzing(true);
      await audioRecorder.stop();
      const uri = audioRecorder.uri;
      if (!uri) throw new Error(t("record.error.noFile"));

      const base64 = await readUriAsBase64(uri);
      if (!base64 || base64.length < 500) {
        throw new Error(t("record.error.empty"));
      }

      const rawExt = uri.split(".").pop()?.split("?")[0] || "m4a";
      const ext = rawExt.length <= 5 ? rawExt.toLowerCase() : "m4a";
      const filename = `record-${Date.now()}.${ext}`;
      const device_id = await getDeviceId();

      const r = await apiFetch(`/api/analyze/audio`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename, audio_base64: base64, language: lang, device_id, detect_vocals: true }),
      });
      if (!r.ok) {
        const txt = await r.text();
        throw new Error(`Backend ${r.status}: ${txt.slice(0, 200)}`);
      }
      const data = await r.json();
      router.replace(`/results/${data.id}`);
    } catch (e: any) {
      console.error("stopAndAnalyze error", e);
      setAnalyzing(false);
      stoppingRef.current = false;
      setErrorMsg(String(e?.message || e));
    }
  };

  const mm = String(Math.floor(elapsed / 60)).padStart(2, "0");
  const ss = String(elapsed % 60).padStart(2, "0");
  const remaining = Math.max(0, AUTO_STOP_SEC - elapsed);

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <TouchableOpacity testID="back-btn" onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.title}>{t("record.title")}</Text>
        <View style={styles.iconBtn} />
      </View>

      <View style={styles.body}>
        <Text style={styles.subLabel} testID="status-label">
          {analyzing ? t("record.status.analyzing") : isRecording ? t("record.status.recording", { s: remaining }) : t("record.status.ready")}
        </Text>

        <View style={styles.waveBox}>
          <Waveform active={isRecording} color={colors.secondary} />
        </View>

        <Text style={styles.timer} testID="record-timer">
          {mm}:{ss}
        </Text>
        <Text style={styles.hint}>
          {isRecording ? t("record.hint.recording") : t("record.hint.ready")}
        </Text>

        {errorMsg && (
          <View style={styles.errorBox} testID="error-box">
            <Ionicons name="alert-circle" size={16} color={colors.danger} />
            <Text style={styles.errorText}>{errorMsg}</Text>
          </View>
        )}

        <View style={styles.controls}>
          {!analyzing ? (
            <Animated.View style={pulseStyle}>
              <TouchableOpacity
                testID="record-btn"
                onPress={isRecording ? stopAndAnalyze : startRecording}
                activeOpacity={0.8}
                style={[
                  styles.recordBtn,
                  {
                    backgroundColor: isRecording ? colors.danger : colors.primary,
                    shadowColor: isRecording ? colors.danger : colors.primary,
                  },
                ]}
              >
                <Ionicons
                  name={isRecording ? "stop" : "mic"}
                  size={42}
                  color="#0A0A0A"
                />
              </TouchableOpacity>
            </Animated.View>
          ) : (
            <View style={styles.analyzeBox} testID="analyzing-state">
              <ActivityIndicator size="large" color={colors.secondary} />
              <Text style={styles.analyzeText}>{t("record.analyze.text")}</Text>
              <Text style={styles.analyzeSub}>{t("record.analyze.sub")}</Text>
            </View>
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result as string;
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

const monoFont = Platform.select({ ios: "Menlo", android: "monospace", default: "monospace" }) as string;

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
  body: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.lg },
  subLabel: {
    color: colors.secondary,
    fontSize: 11,
    letterSpacing: 3,
    marginBottom: spacing.lg,
  },
  waveBox: {
    width: "100%",
    paddingVertical: spacing.lg,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  timer: {
    color: colors.text,
    fontSize: 64,
    fontWeight: "800",
    fontFamily: monoFont,
    letterSpacing: 2,
    marginTop: spacing.xl,
  },
  hint: {
    color: colors.textDim,
    fontSize: 13,
    textAlign: "center",
    marginTop: spacing.sm,
    maxWidth: 280,
  },
  errorBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    backgroundColor: "rgba(239,68,68,0.1)",
    borderWidth: 1,
    borderColor: "rgba(239,68,68,0.3)",
    borderRadius: radius.md,
    padding: spacing.md,
    marginTop: spacing.md,
    maxWidth: 340,
  },
  errorText: { color: colors.danger, fontSize: 12, flex: 1, lineHeight: 17 },
  controls: { marginTop: spacing.xxl },
  recordBtn: {
    width: 110,
    height: 110,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    shadowOpacity: 0.6,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 0 },
    elevation: 12,
  },
  analyzeBox: { alignItems: "center", gap: 10 },
  analyzeText: { color: colors.text, fontSize: 13, letterSpacing: 2, fontWeight: "700", marginTop: spacing.sm },
  analyzeSub: { color: colors.textDim, fontSize: 12 },
});
