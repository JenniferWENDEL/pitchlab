import React from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing } from "../src/theme";

const LAST_UPDATED = "5 septembre 2026";

export default function Privacy() {
  const router = useRouter();
  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <TouchableOpacity testID="back-btn" onPress={() => router.back()} style={styles.iconBtn}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.title}>CONFIDENTIALITÉ</Text>
        <View style={styles.iconBtn} />
      </View>

      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <Text style={styles.h1}>Politique de confidentialité</Text>
        <Text style={styles.meta}>Dernière mise à jour : {LAST_UPDATED}</Text>

        <Text style={styles.p}>
          PitchLab (« nous », « notre application ») respecte ta vie privée. Cette politique décrit précisément
          quelles données sont collectées, à quelles fins, avec qui elles sont partagées, et tes droits.
        </Text>

        <Section title="1. Données que nous collectons" icon="folder-outline">
          <Bullet>
            <B>Audio soumis à l&apos;analyse</B> — les enregistrements micro, fichiers uploadés et
            liens Spotify sont envoyés à notre backend pour extraire BPM, tonalité, énergie et générer des
            pitchs IA.
          </Bullet>
          <Bullet>
            <B>Métadonnées d&apos;analyse</B> — titre du morceau, résultats (BPM, key, genre, mood, pitchs)
            et horodatage. Stockés dans notre base MongoDB pour ton historique.
          </Bullet>
          <Bullet>
            <B>Identifiant d&apos;abonnement</B> — si tu achètes Premium, RevenueCat/Apple/Google gèrent l&apos;identifiant
            de transaction et le statut d&apos;abonnement. Nous ne recevons jamais tes données bancaires.
          </Bullet>
          <Bullet>
            <B>Logs techniques</B> — codes de statut HTTP, durée des requêtes, erreurs anonymisées pour améliorer
            la qualité de service. Aucun identifiant personnel.
          </Bullet>
        </Section>

        <Section title="2. Ce que nous NE collectons PAS" icon="close-circle-outline">
          <Bullet>Pas de compte utilisateur, pas d&apos;email, pas de mot de passe.</Bullet>
          <Bullet>Pas de localisation GPS.</Bullet>
          <Bullet>Pas de contacts, photos, calendrier, SMS.</Bullet>
          <Bullet>Pas de tracking publicitaire, pas d&apos;IDFA, pas de cookies tiers.</Bullet>
          <Bullet>Aucune donnée bancaire ni carte de paiement.</Bullet>
        </Section>

        <Section title="3. Utilisation de tes données" icon="analytics-outline">
          <Bullet>
            <B>Analyse audio</B> : le fichier audio est envoyé à notre serveur, décodé avec ffmpeg, analysé
            avec librosa (BPM, key, énergie), puis les métadonnées sont envoyées à OpenAI GPT-5.2 pour
            générer genre, mood, instruments et pitchs. <B>Le fichier audio brut n&apos;est pas conservé</B> — il
            est supprimé immédiatement après analyse.
          </Bullet>
          <Bullet>
            <B>Historique</B> : seuls les résultats structurés (BPM, key, genre, pitchs textuels) sont
            sauvegardés pour t&apos;offrir un historique consultable.
          </Bullet>
          <Bullet>
            <B>Amélioration produit</B> : logs anonymisés pour détecter les bugs et optimiser les performances.
          </Bullet>
        </Section>

        <Section title="4. Partage avec des tiers" icon="git-network-outline">
          <Bullet>
            <B>OpenAI</B> — recevoir les métadonnées de la piste (titre, BPM, tonalité) pour générer
            l&apos;analyse. Aucun contenu audio brut n&apos;est envoyé.{" "}
            <Link>https://openai.com/policies/privacy-policy</Link>
          </Bullet>
          <Bullet>
            <B>Spotify oEmbed</B> — si tu colles un lien Spotify, la requête publique oEmbed récupère le
            titre et la pochette. Aucune donnée personnelle n&apos;est échangée.
          </Bullet>
          <Bullet>
            <B>Apple / Google / RevenueCat</B> — gestion des achats in-app.{" "}
            <Link>https://www.revenuecat.com/privacy</Link>
          </Bullet>
          <Bullet>
            <B>Aucun revendeur publicitaire, aucun broker de données.</B>
          </Bullet>
        </Section>

        <Section title="5. Permissions du téléphone" icon="lock-closed-outline">
          <Bullet>
            <B>Microphone</B> — uniquement quand tu tapes « Microphone Live ». L&apos;enregistrement s&apos;arrête
            automatiquement après 20 secondes et n&apos;est jamais conservé sur ton téléphone.
          </Bullet>
          <Bullet>
            <B>Fichiers</B> — quand tu tapes « Upload », le sélecteur système ne donne accès qu&apos;au fichier
            que tu choisis explicitement.
          </Bullet>
        </Section>

        <Section title="6. Conservation & suppression" icon="trash-outline">
          <Bullet>
            Les fichiers audio bruts sont supprimés dès la fin de l&apos;analyse (moins d&apos;une minute).
          </Bullet>
          <Bullet>
            Les résultats d&apos;analyse dans ton historique sont conservés tant que tu utilises l&apos;app. Tu
            peux les supprimer à tout moment depuis l&apos;écran Historique.
          </Bullet>
        </Section>

        <Section title="7. Tes droits (RGPD)" icon="shield-checkmark-outline">
          <Bullet>Droit d&apos;accès, de rectification, d&apos;effacement de tes données.</Bullet>
          <Bullet>Droit à la portabilité (export JSON de ton historique sur demande).</Bullet>
          <Bullet>Droit d&apos;opposition et de limitation du traitement.</Bullet>
          <Bullet>
            Pour exercer ces droits, contacte-nous par email (voir section 9).
          </Bullet>
        </Section>

        <Section title="8. Enfants" icon="body-outline">
          <Bullet>
            L&apos;app est destinée aux 13 ans et plus. Nous ne collectons sciemment aucune donnée d&apos;enfants
            de moins de 13 ans.
          </Bullet>
        </Section>

        <Section title="9. Contact" icon="mail-outline">
          <Bullet>
            Questions ou demandes RGPD : <Link>privacy@pitchlab.app</Link>
          </Bullet>
        </Section>

        <View style={styles.footer}>
          <Text style={styles.footerText}>
            Cette politique peut être mise à jour. Les changements majeurs seront notifiés dans l&apos;app.
          </Text>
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

function Bullet({ children }: any) {
  return (
    <View style={styles.bullet}>
      <View style={styles.dot} />
      <Text style={styles.p}>{children}</Text>
    </View>
  );
}
const B = ({ children }: any) => <Text style={{ color: colors.text, fontWeight: "700" }}>{children}</Text>;
const Link = ({ children }: any) => <Text style={{ color: colors.secondary }}>{children}</Text>;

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
  h1: { color: colors.text, fontSize: 26, fontWeight: "900", letterSpacing: -0.5 },
  meta: { color: colors.textMuted, fontSize: 11, letterSpacing: 1, marginTop: 4, marginBottom: spacing.lg },
  h2: { color: colors.text, fontSize: 15, fontWeight: "700", letterSpacing: 0.5 },
  p: { color: colors.textDim, fontSize: 13, lineHeight: 20, flex: 1 },
  section: {
    marginTop: spacing.lg,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: spacing.sm,
  },
  bullet: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.primary,
    marginTop: 8,
  },
  footer: {
    marginTop: spacing.xl,
    padding: spacing.md,
  },
  footerText: { color: colors.textMuted, fontSize: 11, textAlign: "center", lineHeight: 16 },
});
