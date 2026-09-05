import React from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing } from "../src/theme";
import { useT } from "../src/i18n";

const LAST_UPDATED = "September 5, 2026";

export default function Terms() {
  const router = useRouter();
  const { t } = useT();
  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <TouchableOpacity testID="back-btn" onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.title}>{t("terms.title")}</Text>
        <View style={styles.iconBtn} />
      </View>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.h1}>{t("terms.h1")}</Text>
        <Text style={styles.meta}>{t("terms.updated", { date: LAST_UPDATED })}</Text>
        <Text style={styles.p}>{t("terms.intro")}</Text>

        {[
          ["terms.s1.title", "terms.s1.body"],
          ["terms.s2.title", "terms.s2.body"],
          ["terms.s3.title", "terms.s3.body"],
          ["terms.s4.title", "terms.s4.body"],
          ["terms.s5.title", "terms.s5.body"],
          ["terms.s6.title", "terms.s6.body"],
          ["terms.s7.title", "terms.s7.body"],
        ].map(([tk, bk]) => (
          <View key={tk}>
            <Text style={styles.h2}>{t(tk)}</Text>
            <Text style={styles.p}>{t(bk)}</Text>
          </View>
        ))}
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
  h1: { color: colors.text, fontSize: 24, fontWeight: "900" },
  meta: { color: colors.textMuted, fontSize: 11, marginTop: 4, marginBottom: spacing.md },
  h2: { color: colors.text, fontSize: 14, fontWeight: "700", marginTop: spacing.lg, letterSpacing: 0.5 },
  p: { color: colors.textDim, fontSize: 13, lineHeight: 20, marginTop: 6 },
});
