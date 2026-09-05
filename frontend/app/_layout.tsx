import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { configureRevenueCat } from "../src/lib/revenuecat";

export default function RootLayout() {
  useEffect(() => {
    // Silently no-op on web or if RC keys aren't provided (preview build).
    configureRevenueCat().catch(() => {});
  }, []);

  return (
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
  );
}
