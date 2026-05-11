import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  Alert,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Audio } from "expo-av";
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

export default function Record() {
  const router = useRouter();
  const [permission, setPermission] = useState<boolean | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [analyzing, setAnalyzing] = useState(false);
  const recordingRef = useRef<Audio.Recording | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const pulse = useSharedValue(1);

  useEffect(() => {
    (async () => {
      const { granted } = await Audio.requestPermissionsAsync();
      setPermission(granted);
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });
    })();
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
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

  const startRecording = async () => {
    try {
      if (!permission) {
        const { granted } = await Audio.requestPermissionsAsync();
        if (!granted) {
          Alert.alert("Permission refusée", "Active le micro dans les paramètres.");
          return;
        }
        setPermission(true);
      }
      const rec = new Audio.Recording();
      await rec.prepareToRecordAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY);
      await rec.startAsync();
      recordingRef.current = rec;
      setIsRecording(true);
      setElapsed(0);
      timerRef.current = setInterval(() => setElapsed((e) => e + 1), 1000);
    } catch (e: any) {
      Alert.alert("Erreur", String(e?.message || e));
    }
  };

  const stopAndAnalyze = async () => {
    try {
      if (timerRef.current) clearInterval(timerRef.current);
      const rec = recordingRef.current;
      if (!rec) return;
      setIsRecording(false);
      setAnalyzing(true);
      await rec.stopAndUnloadAsync();
      const uri = rec.getURI();
      if (!uri) throw new Error("Pas d'enregistrement");

      // Fetch the file as blob → base64
      const resp = await fetch(uri);
      const blob = await resp.blob();
      const base64 = await blobToBase64(blob);

      const ext = (uri.split(".").pop() || "m4a").toLowerCase();
      const filename = `record-${Date.now()}.${ext}`;

      const r = await fetch(`${BACKEND_URL}/api/analyze/audio`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename, audio_base64: base64 }),
      });
      if (!r.ok) {
        const t = await r.text();
        throw new Error(t);
      }
      const data = await r.json();
      router.replace(`/results/${data.id}`);
    } catch (e: any) {
      setAnalyzing(false);
      Alert.alert("Échec analyse", String(e?.message || e));
    }
  };

  const mm = String(Math.floor(elapsed / 60)).padStart(2, "0");
  const ss = String(elapsed % 60).padStart(2, "0");

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <TouchableOpacity testID="back-btn" onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.title}>LIVE CAPTURE</Text>
        <View style={styles.iconBtn} />
      </View>

      <View style={styles.body}>
        <Text style={styles.subLabel}>{isRecording ? "ENREGISTREMENT…" : "PRÊT À ÉCOUTER"}</Text>

        <View style={styles.waveBox}>
          <Waveform active={isRecording} color={colors.secondary} />
        </View>

        <Text style={styles.timer} testID="record-timer">
          {mm}:{ss}
        </Text>
        <Text style={styles.hint}>
          {isRecording
            ? "Capture la musique pendant 15–30s pour le meilleur résultat."
            : "Place ton téléphone près de la source audio."}
        </Text>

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
              <Text style={styles.analyzeText}>ANALYSE EN COURS…</Text>
              <Text style={styles.analyzeSub}>Détection BPM, tonalité et IA GPT-5.2</Text>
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
      // strip data:...;base64,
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
