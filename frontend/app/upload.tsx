import React, { useState } from "react";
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
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing, BACKEND_URL } from "../src/theme";

const AUDIO_EXTS = [
  "mp3", "wav", "m4a", "aac", "ogg", "oga", "flac",
  "wma", "aiff", "aif", "opus", "webm", "mp4",
];

const AUDIO_MIME_HINTS = [
  "audio/",
  "video/mp4", // m4a often shows as video/mp4
];

const MAX_MB = 25;

function extOf(name: string): string {
  const m = name.toLowerCase().match(/\.([a-z0-9]+)(?:\?|$)/);
  return m ? m[1] : "";
}

function looksLikeAudio(asset: DocumentPicker.DocumentPickerAsset): boolean {
  const ext = extOf(asset.name || asset.uri || "");
  if (AUDIO_EXTS.includes(ext)) return true;
  const mime = (asset.mimeType || "").toLowerCase();
  return AUDIO_MIME_HINTS.some((h) => mime.startsWith(h));
}

export default function Upload() {
  const router = useRouter();
  const [file, setFile] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const pickFile = async () => {
    setErrorMsg(null);
    try {
      // iOS: "audio/*" MIME filter hides many downloaded songs (UTI mismatch).
      // Use "*/*" + client-side extension check → user sees all their files, we validate after.
      const res = await DocumentPicker.getDocumentAsync({
        type: Platform.OS === "ios" ? "*/*" : ["audio/*", "video/mp4", "*/*"],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (res.canceled) return;
      const asset = res.assets[0];

      if (!looksLikeAudio(asset)) {
        setErrorMsg(
          `Fichier non reconnu comme audio (${asset.name}). Formats supportés : MP3, WAV, M4A, AAC, OGG, FLAC, AIFF, OPUS.`
        );
        return;
      }

      const sizeMb = (asset.size || 0) / 1024 / 1024;
      if (sizeMb > MAX_MB) {
        setErrorMsg(
          `Fichier trop volumineux (${sizeMb.toFixed(1)} MB). Limite : ${MAX_MB} MB. Découpe la piste ou utilise un extrait.`
        );
        return;
      }

      setFile(asset);
    } catch (e: any) {
      console.error("pickFile error", e);
      setErrorMsg(String(e?.message || e));
    }
  };

  const readUriAsBase64 = async (uri: string): Promise<string> => {
    if (uri.startsWith("data:")) return uri.split(",")[1];
    if (Platform.OS === "web") {
      const resp = await fetch(uri);
      const blob = await resp.blob();
      return await blobToBase64(blob);
    }
    return await FileSystem.readAsStringAsync(uri, { encoding: "base64" });
  };

  const analyze = async () => {
    if (!file) return;
    setErrorMsg(null);
    try {
      setAnalyzing(true);
      const base64 = await readUriAsBase64(file.uri);
      if (!base64 || base64.length < 500) {
        throw new Error("Fichier vide ou illisible");
      }

      const name = file.name || `track.${extOf(file.uri) || "m4a"}`;
      const r = await fetch(`${BACKEND_URL}/api/analyze/audio`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename: name, audio_base64: base64 }),
      });
      if (!r.ok) {
        const t = await r.text();
        throw new Error(`Backend ${r.status}: ${t.slice(0, 200)}`);
      }
      const data = await r.json();
      router.replace(`/results/${data.id}`);
    } catch (e: any) {
      console.error("analyze error", e);
      setAnalyzing(false);
      setErrorMsg(String(e?.message || e));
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
          <Text style={styles.dzTitle} testID="dz-title">
            {file ? file.name : "Sélectionne un fichier audio"}
          </Text>
          <Text style={styles.dzSub}>
            {file
              ? `${((file.size || 0) / 1024 / 1024).toFixed(2)} MB`
              : `MP3 · WAV · M4A · AAC · OGG · FLAC · Max ${MAX_MB} MB`}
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

        {errorMsg && (
          <View style={styles.errorBox} testID="error-box">
            <Ionicons name="alert-circle" size={16} color={colors.danger} />
            <Text style={styles.errorText}>{errorMsg}</Text>
          </View>
        )}

        <TouchableOpacity
          testID="analyze-btn"
          onPress={analyze}
          disabled={!file || analyzing}
          activeOpacity={0.85}
          style={[styles.cta, { opacity: !file || analyzing ? 0.4 : 1 }]}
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
        {Platform.OS === "ios" && (
          <Text style={styles.hint}>
            💡 Sur iPhone : depuis l&apos;app Fichiers, appuie longtemps sur une chanson téléchargée → « Partager » → PitchLab, ou parcours directement iCloud Drive / Téléchargements.
          </Text>
        )}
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
  },
  errorText: { color: colors.danger, fontSize: 12, flex: 1, lineHeight: 17 },
  cta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    backgroundColor: colors.primary,
    paddingVertical: 18,
    borderRadius: radius.lg,
    marginTop: spacing.md,
  },
  ctaText: { color: "#0A0A0A", fontWeight: "900", letterSpacing: 2, fontSize: 14 },
  note: {
    color: colors.textMuted,
    fontSize: 11,
    textAlign: "center",
    marginTop: spacing.lg,
    letterSpacing: 0.5,
  },
  hint: {
    color: colors.textDim,
    fontSize: 11,
    lineHeight: 16,
    textAlign: "center",
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
  },
});
