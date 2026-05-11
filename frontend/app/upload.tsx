import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing, BACKEND_URL } from "../src/theme";

export default function Upload() {
  const router = useRouter();
  const [file, setFile] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [analyzing, setAnalyzing] = useState(false);

  const pickFile = async () => {
    const res = await DocumentPicker.getDocumentAsync({
      type: "audio/*",
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (res.canceled) return;
    setFile(res.assets[0]);
  };

  const analyze = async () => {
    if (!file) return;
    try {
      setAnalyzing(true);
      let base64: string;
      if (file.uri.startsWith("data:")) {
        base64 = file.uri.split(",")[1];
      } else {
        // Web: fetch as blob; Native: FileSystem
        try {
          const resp = await fetch(file.uri);
          const blob = await resp.blob();
          base64 = await blobToBase64(blob);
        } catch {
          base64 = await FileSystem.readAsStringAsync(file.uri, {
            encoding: FileSystem.EncodingType.Base64,
          });
        }
      }

      const r = await fetch(`${BACKEND_URL}/api/analyze/audio`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filename: file.name || "track.mp3",
          audio_base64: base64,
        }),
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

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <TouchableOpacity testID="back-btn" onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.title}>UPLOAD AUDIO</Text>
        <View style={styles.iconBtn} />
      </View>

      <View style={styles.body}>
        <View style={styles.dropZone}>
          <View style={styles.bigIcon}>
            <Ionicons name="musical-notes" size={48} color={colors.secondary} />
          </View>
          <Text style={styles.dzTitle}>{file ? file.name : "Sélectionne un fichier audio"}</Text>
          <Text style={styles.dzSub}>
            {file
              ? `${((file.size || 0) / 1024 / 1024).toFixed(2)} MB`
              : "Formats supportés : MP3, WAV, M4A, OGG, FLAC"}
          </Text>

          <TouchableOpacity
            testID="pick-file-btn"
            onPress={pickFile}
            style={styles.pickBtn}
            disabled={analyzing}
          >
            <Ionicons name="folder-open-outline" size={18} color="#0A0A0A" />
            <Text style={styles.pickBtnText}>{file ? "CHANGER" : "PARCOURIR"}</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          testID="analyze-btn"
          onPress={analyze}
          disabled={!file || analyzing}
          activeOpacity={0.85}
          style={[
            styles.cta,
            { opacity: !file || analyzing ? 0.4 : 1 },
          ]}
        >
          {analyzing ? (
            <>
              <ActivityIndicator color="#0A0A0A" />
              <Text style={styles.ctaText}>ANALYSE…</Text>
            </>
          ) : (
            <>
              <Ionicons name="flash" size={18} color="#0A0A0A" />
              <Text style={styles.ctaText}>ANALYSER MAINTENANT</Text>
            </>
          )}
        </TouchableOpacity>

        <Text style={styles.note}>
          BPM réel détecté via librosa · analyse IA via GPT-5.2
        </Text>
      </View>
    </SafeAreaView>
  );
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onloadend = () => {
      const s = r.result as string;
      const idx = s.indexOf(",");
      resolve(idx >= 0 ? s.slice(idx + 1) : s);
    };
    r.onerror = reject;
    r.readAsDataURL(blob);
  });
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
  body: { flex: 1, padding: spacing.lg, justifyContent: "center" },
  dropZone: {
    backgroundColor: colors.card,
    borderRadius: radius.xl,
    borderWidth: 1.5,
    borderColor: "rgba(34,211,238,0.2)",
    borderStyle: "dashed",
    padding: spacing.xl,
    alignItems: "center",
    gap: spacing.md,
  },
  bigIcon: {
    width: 96,
    height: 96,
    borderRadius: 999,
    backgroundColor: "rgba(34,211,238,0.1)",
    alignItems: "center",
    justifyContent: "center",
  },
  dzTitle: { color: colors.text, fontSize: 16, fontWeight: "700", textAlign: "center" },
  dzSub: { color: colors.textDim, fontSize: 12, textAlign: "center" },
  pickBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.secondary,
    paddingHorizontal: spacing.lg,
    paddingVertical: 12,
    borderRadius: radius.md,
    marginTop: spacing.sm,
  },
  pickBtnText: { color: "#0A0A0A", fontWeight: "800", letterSpacing: 1.5, fontSize: 13 },
  cta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    backgroundColor: colors.primary,
    paddingVertical: 18,
    borderRadius: radius.lg,
    marginTop: spacing.xl,
  },
  ctaText: { color: "#0A0A0A", fontWeight: "900", letterSpacing: 2, fontSize: 14 },
  note: {
    color: colors.textMuted,
    fontSize: 11,
    textAlign: "center",
    marginTop: spacing.lg,
    letterSpacing: 0.5,
  },
});
