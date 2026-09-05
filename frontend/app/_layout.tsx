import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { configureRevenueCat } from "../src/lib/revenuecat";
import { I18nProvider } from "../src/i18n";

export default function RootLayout() {
  useEffect(() => {
    configureRevenueCat().catch(() => {});
  }, []);

  return (
    <I18nProvider>
      <SafeAreaProvider>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: "#050505" },
            animation: "fade",
          }}
        />
      </SafeAreaProvider>
    </I18nProvider>
  );
}
