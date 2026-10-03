import React from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing } from "../src/theme";
import { useT } from "../src/i18n";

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
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <Text style={styles.h1}>Terms of Use</Text>
        <Text style={styles.meta}>Last updated: September 8, 2026</Text>

        <Text style={styles.p}>
          These Terms of Use govern your use of the PitchLab mobile application. By downloading,
          accessing, or using PitchLab, you agree to these Terms. If you do not agree, please do
          not use the app.
        </Text>

        <Section title="1. Service">
          <P>PitchLab provides tools for analyzing music and audio content.</P>
          <P>Depending on the features used, PitchLab may provide information such as:</P>
          <Bullets items={[
            "BPM",
            "musical key",
            "rhythm characteristics",
            "genre",
            "mood",
            "energy",
            "instrumentation",
            "AI-generated descriptions and pitch suggestions",
          ]} />
          <P>PitchLab is intended as an analytical and creative assistance tool.</P>
          <P>
            Analysis results are generated using automated audio-processing and
            artificial-intelligence technologies and may not always be completely accurate.
          </P>
          <P>
            You should independently verify any information that is important to your professional,
            artistic, commercial, or legal decisions.
          </P>
        </Section>

        <Section title="2. User Content">
          <P>You are responsible for any audio file, recording, link, or other content you submit to PitchLab.</P>
          <P>
            By submitting content, you confirm that you have the necessary rights or authorization
            to use that content for analysis.
          </P>
          <P>
            You must not use PitchLab to process content where doing so would violate applicable
            law or the rights of another person.
          </P>
          <P>PitchLab does not claim ownership of audio content submitted by users.</P>
          <P>
            Raw audio submitted for analysis is processed temporarily and is not retained after the
            analysis has been completed, as described in our Privacy Policy.
          </P>
        </Section>

        <Section title="3. Intellectual Property">
          <P>
            PitchLab, including its software, interface, branding, graphics, design, analysis
            systems, and original content, is protected by applicable intellectual-property laws.
          </P>
          <P>Except as expressly permitted by these Terms, you may not:</P>
          <Bullets items={[
            "copy or reproduce PitchLab",
            "reverse engineer the app",
            "extract or reproduce its source code",
            "resell or redistribute the service",
            "circumvent technical restrictions",
            "use automated systems to scrape or excessively access the service",
          ]} />
          <P>Your rights in music or other content you submit remain your own or those of the relevant rights holder.</P>
        </Section>

        <Section title="4. Premium Purchases and Subscriptions">
          <P>PitchLab may offer paid Premium features through Apple In-App Purchase on iOS and Google Play Billing on Android.</P>
          <P>Available products may include:</P>

          <H3>Monthly subscription</H3>
          <P>Automatically renews every month unless cancelled.</P>

          <H3>Annual subscription</H3>
          <P>Automatically renews every year unless cancelled.</P>

          <H3>Lifetime access</H3>
          <P>
            A one-time purchase providing access to the Premium features designated as included
            with the lifetime product for as long as PitchLab continues to provide those features
            and the service remains available.
          </P>

          <P>
            The exact prices displayed in the application are determined by the Apple App Store on iOS
and Google Play on Android, and may vary by country, region, currency, taxes, or future pricing changes.
          </P>
          <P>The price displayed by Apple on iOS or Google Play on Android at the time of purchase is the applicable price.</P>
          <P>Payments are processed by Apple on iOS and by Google through Google Play on Android.</P>
          <P>PitchLab does not directly receive or store your full payment-card information.</P>
        </Section>

        <Section title="5. Automatic Renewal">
          <P>
            Monthly and annual subscriptions automatically renew unless cancelled before the end of
            the current subscription period.
          </P>
          <P>
            Your Apple Account on iOS or Google Account on Android will be charged according to the subscription terms displayed when you confirm the purchase..
          </P>
          <P>You can manage or cancel your subscription through your Apple subscription settings on iOS or through Google Play subscription settings on Android.</P>
          <P>
            Cancellation stops future renewals. Access to Premium features normally continues until
            the end of the already-paid subscription period.
          </P>
          <P>
            Apple and Google Play require subscription apps to clearly disclose the subscription title,
duration, price, and links to the Privacy Policy and Terms of Use.
          </P>
        </Section>

        <Section title="6. Refunds and Billing">
          <P>All purchases and subscriptions are processed by Apple on iOS and by Google through Google Play on Android.</P>
          <P>
            Requests relating to charges, billing, cancellations, or refunds are handled according to the policies and procedures of the platform where the purchase was made: Apple on iOS or Google Play on Android.
          </P>
          <P>PitchLab does not independently process refunds for purchases made through Apple or Google Play.</P>
        </Section>

        <Section title="7. Restore Purchases">
          <P>
            Where applicable, PitchLab may provide a Restore Purchases function allowing users to
restore eligible purchases associated with their Apple Account on iOS or Google Play account on Android.
          </P>
        </Section>

        <Section title="8. Prohibited Uses">
          <P>You may not use PitchLab:</P>
          <Bullets items={[
            "for unlawful purposes",
            "to infringe copyright or other intellectual-property rights",
            "to distribute malicious content",
            "to interfere with or disrupt the service",
            "to attempt unauthorized access to PitchLab systems",
            "to bypass usage limits or Premium restrictions",
            "to perform automated scraping or abusive automated requests",
            "to reverse engineer or reproduce the app except where applicable law expressly permits it",
          ]} />
        </Section>

        <Section title="9. AI-Generated Results">
          <P>Some PitchLab results may be generated or assisted by artificial intelligence.</P>
          <P>AI-generated information may contain errors, omissions, or incorrect interpretations.</P>
          <P>PitchLab does not guarantee that:</P>
          <Bullets items={[
            "a detected genre is definitive",
            "BPM or key detection is always exact",
            "generated descriptions will match every artistic interpretation",
            "a generated pitch will result in commercial success",
            "generated information will reproduce another musical work",
          ]} />
          <P>
            PitchLab should be used as an assistance tool rather than as the sole basis for
            important creative, commercial, or legal decisions.
          </P>
        </Section>

        <Section title="10. Availability and Changes">
          <P>We may modify, improve, add, or discontinue features of PitchLab from time to time.</P>
          <P>
            We may also perform maintenance or temporarily restrict access where necessary for
            security, reliability, technical reasons, or compliance with applicable law.
          </P>
          <P>We do not guarantee that PitchLab will always be uninterrupted or error-free.</P>
        </Section>

        <Section title="11. Suspension or Termination">
          <P>
            You may stop using PitchLab at any time by deleting the application and cancelling any
active subscription through the platform where the subscription was purchased: Apple on iOS
or Google Play on Android, where applicable.
          </P>
          <P>
            We may restrict or suspend access where we reasonably believe PitchLab is being used
            fraudulently, unlawfully, abusively, or in violation of these Terms.
          </P>
        </Section>

        <Section title="12. Disclaimer">
          <P>PitchLab is provided on an "as available" basis to the extent permitted by applicable law.</P>
          <P>We do not guarantee the absolute accuracy of music analysis or AI-generated results.</P>
          <P>
            Nothing in these Terms excludes rights or warranties that cannot legally be excluded
            under applicable consumer law.
          </P>
        </Section>

        <Section title="13. Limitation of Liability">
          <P>
            To the maximum extent permitted by applicable law, PitchLab is not responsible for
            indirect losses arising solely from reliance on automated analysis or AI-generated
            recommendations.
          </P>
          <P>This includes, for example, decisions relating to:</P>
          <Bullets items={[
            "music production",
            "songwriting",
            "pitching",
            "marketing",
            "commercial release",
            "artistic direction",
          ]} />
          <P>Nothing in these Terms limits liability where such limitation is prohibited by applicable law.</P>
        </Section>

        <Section title="14. Privacy">
          <P>
            Your use of PitchLab is also subject to the PitchLab Privacy Policy, which explains how
            information is processed and protected.
          </P>
          <P>A link to the Privacy Policy is available within the application.</P>
        </Section>

        <Section title="15. Apple and Google Play">
          <P>PitchLab is distributed through the Apple App Store on iOS and Google Play on Android.</P>
          <P>
            Apple and Google are not responsible for providing or operating PitchLab, except for
    their respective App Store, Google Play, payment, and platform services.
          </P>
          <P>
            Where no custom End User License Agreement is provided in App Store Connect,
    Apple's Standard EULA applies to the iOS version of the application.
          </P>
        </Section>

        <Section title="16. Governing Law">
          <P>
            These Terms are governed by French law, subject to any mandatory consumer-protection
            rights that apply in the country where you reside.
          </P>
          <P>
            Nothing in these Terms prevents a consumer from exercising rights available under
            mandatory local law or bringing a claim before a court that has jurisdiction under
            applicable consumer-protection rules.
          </P>
        </Section>

        <Section title="17. Changes to These Terms">
          <P>We may update these Terms from time to time.</P>
          <P>The revised version will display an updated date.</P>
          <P>Material changes may also be communicated within PitchLab where appropriate.</P>
          <P>
            Continued use of PitchLab after an update constitutes acceptance of the revised Terms
            where permitted by applicable law.
          </P>
        </Section>

        <Section title="18. Contact">
          <P>For questions regarding these Terms:</P>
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
  h2: { color: colors.text, fontSize: 16, fontWeight: "800", letterSpacing: 0.3, marginBottom: spacing.sm },
  h3: {
    color: colors.secondary, fontSize: 13, fontWeight: "700", letterSpacing: 0.5,
    marginTop: spacing.md, marginBottom: 4,
  },
  p: { color: colors.textDim, fontSize: 13, lineHeight: 20, marginBottom: 6 },
  bullet: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  dot: { width: 4, height: 4, borderRadius: 2, backgroundColor: colors.primary, marginTop: 8 },
  bulletText: { color: colors.textDim, fontSize: 13, lineHeight: 20, flex: 1 },
  contactEmail: {
    color: colors.secondary, fontSize: 14, fontWeight: "700",
    marginTop: 6, textDecorationLine: "underline",
  },
});
