import React from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing } from "../src/theme";
import { useT } from "../src/i18n";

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
        <Text style={styles.h1}>Privacy Policy</Text>
        <Text style={styles.meta}>Last updated: September 8, 2026</Text>

        <Text style={styles.p}>
          PitchLab respects your privacy. This Privacy Policy explains what information may be
          collected when you use the PitchLab application, how that information is used, how long
          it is retained, and the choices available to you.
        </Text>

        <Section title="1. Information We Process">
          <H3>Audio submitted for analysis</H3>
          <P>
            When you use PitchLab's microphone feature or upload an audio file, the selected audio
            is temporarily transmitted to our backend so the app can analyze musical characteristics
            such as BPM, key, rhythm, energy, genre, mood, instruments, and other relevant
            attributes.
          </P>
          <P>
            Raw audio is processed only for the requested analysis and is not retained after
            processing is complete.
          </P>

          <H3>Analysis results</H3>
          <P>
            PitchLab may store structured analysis results so they can appear in your in-app
            history. These results may include:
          </P>
          <Bullets items={[
            "track title",
            "BPM",
            "musical key",
            "genre",
            "mood",
            "rhythm characteristics",
            "energy",
            "detected instruments",
            "generated pitch suggestions",
            "analysis date and time",
          ]} />

          <H3>Spotify links</H3>
          <P>
            If you submit a Spotify link, PitchLab may use publicly available Spotify information,
            such as the track title and artwork, to identify and display the referenced track.
          </P>
          <P>
            PitchLab does not access your Spotify account, private playlists, listening history,
            password, or other private Spotify account information.
          </P>

          <H3>Subscription information</H3>
          <P>
            If you purchase a Premium subscription through the Apple App Store or Google Play,
  the applicable platform processes the payment transaction. PitchLab may receive limited purchase or subscription information from Apple or Google
  that is necessary to verify whether your subscription or purchase is active and to unlock
  Premium features.
          </P>
          <P>
            PitchLab does not receive or store your full payment card number, banking information,
            or Apple ID password.
          </P>

          <H3>Technical information</H3>
          <P>
            PitchLab may process limited technical information necessary to operate and improve the
            service, such as:
          </P>
          <Bullets items={[
            "request status",
            "processing duration",
            "application errors",
            "crash or performance information",
          ]} />
          <P>We do not use this information for advertising or cross-app tracking.</P>
        </Section>

        <Section title="2. Information We Do Not Intentionally Collect">
          <P>PitchLab does not require you to create a user account.</P>
          <P>We do not intentionally collect:</P>
          <Bullets items={[
            "your name",
            "email address",
            "password",
            "precise GPS location",
            "contacts",
            "SMS messages",
            "calendar information",
            "advertising identifiers for tracking",
            "banking or payment card information",
          ]} />
          <P>PitchLab does not sell personal information to advertisers or data brokers.</P>
        </Section>

        <Section title="3. How Audio Analysis Works">
          <P>When audio is submitted, it may be temporarily processed by our backend infrastructure.</P>
          <P>
            Audio may be decoded and analyzed using audio-processing technologies to determine
            musical characteristics such as BPM, key, rhythm, and energy.
          </P>
          <P>
            Relevant structured information may then be processed by an artificial intelligence
            service to generate additional results such as genre, mood, instrumentation, musical
            descriptions, and pitch suggestions.
          </P>
          <P>
            Raw audio is not sent to OpenAI unless this is specifically required by a future feature
            and this Privacy Policy is updated accordingly.
          </P>
          <P>Raw audio is deleted after the requested analysis has completed.</P>
        </Section>

        <Section title="4. Artificial Intelligence Processing">
          <P>PitchLab may use OpenAI services to help generate certain textual music-analysis results.</P>
          <P>
            OpenAI may receive limited structured information necessary to perform that analysis,
            such as musical characteristics derived from the submitted track.
          </P>
          <P>
            Raw audio is not intentionally provided to OpenAI as part of the current PitchLab
            analysis process.
          </P>
          <P>The information sent is limited to what is necessary to produce the requested result.</P>
        </Section>

        <Section title="5. In-App Purchases">
          <P>Premium subscriptions and one-time purchases are offered through Apple In-App Purchase on iOS and Google Play Billing on Android.</P>
          <P>
            Apple and Google are responsible for processing payments, billing, refunds, and payment credentials for purchases made through their respective platforms.
          </P>
          <P>
            PitchLab may verify subscription or purchase status through Apple or Google in order to determine
    whether Premium features should be available.
          </P>
          <P>We do not independently process credit card payments.</P>
        </Section>

        <Section title="6. Device Permissions">
          <H3>Microphone</H3>
          <P>PitchLab requests microphone access only when you choose to use the microphone analysis feature.</P>
          <P>Recording begins only after you actively start the feature.</P>
          <P>The recording is used solely for music analysis.</P>

          <H3>Files</H3>
          <P>
            When you choose to upload an audio file, the system file picker on your device allows you to select
  only the specific file you want PitchLab to analyze.
          </P>
          <P>PitchLab does not automatically browse or access unrelated files on your device.</P>
        </Section>

        <Section title="7. Data Retention">
          <H3>Raw audio</H3>
          <P>
            Raw audio submitted for analysis is retained only temporarily and is deleted after
            processing is completed.
          </P>

          <H3>Analysis history</H3>
          <P>
            Structured analysis results may remain available in your in-app history until you
            delete them or the applicable storage is otherwise cleared.
          </P>
          <P>
            Where a deletion option is provided inside PitchLab, deleted history is removed from
            the associated application data.
          </P>

          <H3>Technical logs</H3>
          <P>
            Technical logs may be retained for a limited period where necessary for security,
            debugging, performance monitoring, and service reliability.
          </P>
        </Section>

        <Section title="8. How We Use Information">
          <P>Information processed by PitchLab is used only to:</P>
          <Bullets items={[
            "perform music analysis",
            "generate analysis results and pitch suggestions",
            "display your analysis history",
            "verify Premium subscription access",
            "maintain application security and reliability",
            "diagnose bugs and technical problems",
            "improve application performance",
          ]} />
          <P>PitchLab does not use submitted audio or analysis results for targeted advertising.</P>
        </Section>

        <Section title="9. Third-Party Services">
          <P>PitchLab may rely on the following service providers:</P>

          <H3>Apple</H3>
          <P>For App Store distribution, subscription payments, In-App Purchases, and related platform services.</P>

          <H3>Google</H3>
          <P>For Google Play distribution, Google Play Billing, subscription management, purchase verification, and related platform services on Android.</P>

          <H3>OpenAI</H3>
          <P>For certain artificial-intelligence-generated textual analysis features.</P>

          <H3>Spotify oEmbed or public Spotify services</H3>
          <P>To retrieve limited public information about tracks when a Spotify link is submitted.</P>

          <H3>Hosting and backend infrastructure providers</H3>
          <P>To securely process requests and operate PitchLab's analysis services.</P>

          <P>These providers may process limited information only where necessary to provide their respective services.</P>
          <P>PitchLab does not sell your information to third parties.</P>
        </Section>

        <Section title="10. Data Security">
          <P>We use reasonable technical and organizational measures to protect information processed through PitchLab.</P>
          <P>However, no online service or electronic transmission method can guarantee absolute security.</P>
          <P>We therefore limit the information we process and retain wherever reasonably possible.</P>
        </Section>

        <Section title="11. Your Privacy Rights">
          <P>
            Depending on where you live, including within the European Economic Area, you may have
            rights regarding personal information associated with you, including the right to:
          </P>
          <Bullets items={[
            "request access",
            "request correction",
            "request deletion",
            "request restriction of processing",
            "object to certain processing",
            "request data portability",
            "withdraw consent where processing relies on consent",
            "lodge a complaint with a competent data protection authority",
          ]} />
          <P>
            Because PitchLab does not require a user account, some information may not be directly
            identifiable as belonging to you.
          </P>
          <P>To make a privacy request, contact us using the address below.</P>
        </Section>

        <Section title="12. Children">
          <P>PitchLab is intended for users aged 13 and older.</P>
          <P>We do not knowingly collect personal information from children under 13.</P>
          <P>
            If we become aware that information from a child under 13 has been collected in
            violation of applicable law, we will take reasonable steps to delete it.
          </P>
        </Section>

        <Section title="13. International Processing">
          <P>PitchLab's service providers may process information in countries other than the country where you live.</P>
          <P>Where required by applicable law, appropriate safeguards are used for international transfers of personal information.</P>
        </Section>

        <Section title="14. Changes to This Privacy Policy">
          <P>
            We may update this Privacy Policy from time to time to reflect changes to PitchLab,
            legal requirements, or the services we use.
          </P>
          <P>The updated version will display a revised "Last updated" date.</P>
          <P>Where appropriate, significant changes may also be communicated within the application.</P>
        </Section>

        <Section title="15. Contact">
          <P>For privacy questions or requests, contact:</P>
          <Text style={styles.contactEmail} selectable>app.pitchlab@gmail.com</Text>
        </Section>
      </ScrollView>
    </SafeAreaView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.h2}>{title}</Text>
      {children}
    </View>
  );
}

function H3({ children }: { children: React.ReactNode }) {
  return <Text style={styles.h3}>{children}</Text>;
}

function P({ children }: { children: React.ReactNode }) {
  return <Text style={styles.p}>{children}</Text>;
}

function Bullets({ items }: { items: string[] }) {
  return (
    <View style={{ gap: 4, marginTop: 4 }}>
      {items.map((it, i) => (
        <View key={i} style={styles.bullet}>
          <View style={styles.dot} />
          <Text style={styles.bulletText}>{it}</Text>
        </View>
      ))}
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
  section: {
    marginTop: spacing.lg,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
  },
  h2: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: 0.3,
    marginBottom: spacing.sm,
  },
  h3: {
    color: colors.secondary,
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 0.5,
    marginTop: spacing.md,
    marginBottom: 4,
  },
  p: { color: colors.textDim, fontSize: 13, lineHeight: 20, marginBottom: 6 },
  bullet: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  dot: { width: 4, height: 4, borderRadius: 2, backgroundColor: colors.primary, marginTop: 8 },
  bulletText: { color: colors.textDim, fontSize: 13, lineHeight: 20, flex: 1 },
  contactEmail: {
    color: colors.secondary,
    fontSize: 14,
    fontWeight: "700",
    marginTop: 6,
    textDecorationLine: "underline",
  },
});
