import React from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing } from "../src/theme";

export default function Terms() {
  const router = useRouter();
  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <TouchableOpacity testID="back-btn" onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.title}>CONDITIONS</Text>
        <View style={styles.iconBtn} />
      </View>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.h1}>Conditions d&apos;utilisation</Text>
        <Text style={styles.meta}>Dernière mise à jour : 5 septembre 2026</Text>

        <Text style={styles.p}>
          En utilisant PitchLab, tu acceptes ces conditions. Si tu n&apos;es pas d&apos;accord, n&apos;utilise pas l&apos;app.
        </Text>

        <Text style={styles.h2}>1. Service fourni</Text>
        <Text style={styles.p}>
          PitchLab analyse des pistes audio pour en extraire BPM, tonalité, genre, mood et générer des
          pitchs IA. Les résultats sont fournis « en l&apos;état » sans garantie de précision absolue.
        </Text>

        <Text style={styles.h2}>2. Contenu utilisateur</Text>
        <Text style={styles.p}>
          Tu es responsable des fichiers que tu soumets. Tu certifies avoir les droits nécessaires pour
          analyser ce contenu. Nous ne conservons pas les fichiers audio bruts au-delà de l&apos;analyse.
        </Text>

        <Text style={styles.h2}>3. Abonnement Premium</Text>
        <Text style={styles.p}>
          • Mensuel $4.95 : renouvellement automatique tous les mois. Annule à tout moment dans les
          réglages App Store / Play Store.{"\n"}
          • Lifetime $49.95 : paiement unique, accès permanent à toutes les features actuelles et
          futures.{"\n"}
          • Les paiements sont gérés par Apple / Google. Aucun remboursement direct par PitchLab.
        </Text>

        <Text style={styles.h2}>4. Utilisations interdites</Text>
        <Text style={styles.p}>
          Pas de reverse engineering, pas de scraping automatisé, pas de tentative de contournement des
          limites gratuites, pas de contenu illégal.
        </Text>

        <Text style={styles.h2}>5. Limitation de responsabilité</Text>
        <Text style={styles.p}>
          PitchLab ne peut être tenu responsable de décisions commerciales, artistiques ou musicales
          prises sur la base des analyses. Le service est fourni sans garantie.
        </Text>

        <Text style={styles.h2}>6. Résiliation</Text>
        <Text style={styles.p}>
          Tu peux supprimer l&apos;app à tout moment. Nous nous réservons le droit de suspendre l&apos;accès en
          cas d&apos;abus.
        </Text>

        <Text style={styles.h2}>7. Droit applicable</Text>
        <Text style={styles.p}>Droit français. Litiges compétents devant les tribunaux de Paris.</Text>
      </ScrollView>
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
  container: { padding: spacing.lg, paddingBottom: 60 },
  h1: { color: colors.text, fontSize: 24, fontWeight: "900" },
  meta: { color: colors.textMuted, fontSize: 11, marginTop: 4, marginBottom: spacing.md },
  h2: { color: colors.text, fontSize: 14, fontWeight: "700", marginTop: spacing.lg, letterSpacing: 0.5 },
  p: { color: colors.textDim, fontSize: 13, lineHeight: 20, marginTop: 6 },
});
