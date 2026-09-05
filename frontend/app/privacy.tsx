import React from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing } from "../src/theme";
import { useT } from "../src/i18n";

const LAST_UPDATED = "September 5, 2026";

export default function Privacy() {
  const router = useRouter();
  const { t } = useT();
  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <TouchableOpacity testID="back-btn" onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.title}>{t("privacy.title")}</Text>
        <View style={styles.iconBtn} />
      </View>

      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <Text style={styles.h1}>{t("privacy.h1")}</Text>
        <Text style={styles.meta}>{t("privacy.updated", { date: LAST_UPDATED })}</Text>

        <Text style={styles.p}>{t("privacy.intro")}</Text>

        <Section title={t("privacy.s1.title")} icon="folder-outline">
          <Bullet md={t("privacy.s1.b1")} />
          <Bullet md={t("privacy.s1.b2")} />
          <Bullet md={t("privacy.s1.b3")} />
          <Bullet md={t("privacy.s1.b4")} />
        </Section>

        <Section title={t("privacy.s2.title")} icon="close-circle-outline">
          <Bullet md={t("privacy.s2.b1")} />
          <Bullet md={t("privacy.s2.b2")} />
          <Bullet md={t("privacy.s2.b3")} />
          <Bullet md={t("privacy.s2.b4")} />
          <Bullet md={t("privacy.s2.b5")} />
        </Section>

        <Section title={t("privacy.s3.title")} icon="analytics-outline">
          <Bullet md={t("privacy.s3.b1")} />
          <Bullet md={t("privacy.s3.b2")} />
          <Bullet md={t("privacy.s3.b3")} />
        </Section>

        <Section title={t("privacy.s4.title")} icon="git-network-outline">
          <Bullet md={t("privacy.s4.b1")} />
          <Bullet md={t("privacy.s4.b2")} />
          <Bullet md={t("privacy.s4.b3")} />
          <Bullet md={t("privacy.s4.b4")} />
        </Section>

        <Section title={t("privacy.s5.title")} icon="lock-closed-outline">
          <Bullet md={t("privacy.s5.b1")} />
          <Bullet md={t("privacy.s5.b2")} />
        </Section>

        <Section title={t("privacy.s6.title")} icon="trash-outline">
          <Bullet md={t("privacy.s6.b1")} />
          <Bullet md={t("privacy.s6.b2")} />
        </Section>

        <Section title={t("privacy.s7.title")} icon="shield-checkmark-outline">
          <Bullet md={t("privacy.s7.b1")} />
          <Bullet md={t("privacy.s7.b2")} />
          <Bullet md={t("privacy.s7.b3")} />
          <Bullet md={t("privacy.s7.b4")} />
        </Section>

        <Section title={t("privacy.s8.title")} icon="body-outline">
          <Bullet md={t("privacy.s8.b1")} />
        </Section>

        <Section title={t("privacy.s9.title")} icon="mail-outline">
          <Bullet md={t("privacy.s9.b1")} />
        </Section>

        <View style={styles.footer}>
          <Text style={styles.footerText}>{t("privacy.footer")}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Section({ title, icon, children }: any) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Ionicons name={icon} size={16} color={colors.secondary} />
        <Text style={styles.h2}>{title}</Text>
      </View>
      <View style={{ gap: 8 }}>{children}</View>
    </View>
  );
}

// Simple markdown bold parser: "**word**" → bold. Renders inline mixed text.
function Bullet({ md }: { md: string }) {
  const parts = md.split(/(\*\*[^*]+\*\*)/g);
  return (
    <View style={styles.bullet}>
      <View style={styles.dot} />
      <Text style={styles.p}>
        {parts.map((seg, i) => {
          if (seg.startsWith("**") && seg.endsWith("**")) {
            return (
              <Text key={i} style={{ color: colors.text, fontWeight: "700" }}>
                {seg.slice(2, -2)}
              </Text>
            );
          }
          return <Text key={i}>{seg}</Text>;
        })}
      </Text>
    </View>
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
  h1: { color: colors.text, fontSize: 26, fontWeight: "900", letterSpacing: -0.5 },
  meta: { color: colors.textMuted, fontSize: 11, letterSpacing: 1, marginTop: 4, marginBottom: spacing.lg },
  h2: { color: colors.text, fontSize: 15, fontWeight: "700", letterSpacing: 0.5 },
  p: { color: colors.textDim, fontSize: 13, lineHeight: 20, flex: 1 },
  section: {
    marginTop: spacing.lg, backgroundColor: colors.card, borderRadius: radius.md,
    borderWidth: 1, borderColor: colors.border, padding: spacing.md,
  },
  sectionHeader: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: spacing.sm },
  bullet: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.primary, marginTop: 8 },
  footer: { marginTop: spacing.xl, padding: spacing.md },
  footerText: { color: colors.textMuted, fontSize: 11, textAlign: "center", lineHeight: 16 },
});
