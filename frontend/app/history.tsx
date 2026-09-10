import React, { useCallback, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  RefreshControl,
  Platform,
} from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { colors, radius, spacing, BACKEND_URL } from "../src/theme";
import { useT } from "../src/i18n";
import { getDeviceId } from "../src/lib/device";
import { apiFetch } from "../src/lib/api";

type Item = {
  id: string;
  title: string;
  source: string;
  bpm: number;
  key: string;
  genre: string;
  mood: string;
  created_at: string;
};

const monoFont = Platform.select({ ios: "Menlo", android: "monospace", default: "monospace" }) as string;

export default function History() {
  const router = useRouter();
  const { t } = useT();
  const [items, setItems] = useState<Item[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setRefreshing(true);
      const device_id = await getDeviceId();
      const r = await apiFetch(`/api/history?device_id=${encodeURIComponent(device_id)}`);
      if (r.ok) setItems(await r.json());
    } catch {}
    setRefreshing(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <TouchableOpacity
          testID="back-btn"
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
          style={styles.iconBtn}
        >
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.title}>{t("history.title")}</Text>
        <View style={styles.iconBtn} />
      </View>

      <FlatList
        data={items}
        keyExtractor={(i) => i.id}
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: 60 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={load} tintColor={colors.secondary} />
        }
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        ListEmptyComponent={
          <View style={styles.empty} testID="empty-state">
            <Ionicons name="albums-outline" size={48} color={colors.textMuted} />
            <Text style={styles.emptyTitle}>{t("history.empty.title")}</Text>
            <Text style={styles.emptySub}>{t("history.empty.sub")}</Text>
          </View>
        }
        renderItem={({ item }) => (
          <TouchableOpacity
            testID={`history-item-${item.id}`}
            style={styles.row}
            onPress={() => router.push(`/results/${item.id}`)}
            activeOpacity={0.85}
          >
            <View style={styles.bpmBadge}>
              <Text style={[styles.bpmNum, { fontFamily: monoFont }]}>{Math.round(item.bpm)}</Text>
              <Text style={styles.bpmUnit}>BPM</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle} numberOfLines={1}>{item.title}</Text>
              <Text style={styles.rowSub} numberOfLines={1}>
                {item.genre} · {item.key} · {item.mood}
              </Text>
              <Text style={styles.rowMeta}>
                {item.source.toUpperCase()} · {new Date(item.created_at).toLocaleDateString()}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textDim} />
          </TouchableOpacity>
        )}
      />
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
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  bpmBadge: {
    width: 64,
    height: 64,
    borderRadius: radius.md,
    backgroundColor: "rgba(34,211,238,0.08)",
    borderWidth: 1,
    borderColor: "rgba(34,211,238,0.2)",
    alignItems: "center",
    justifyContent: "center",
  },
  bpmNum: { color: colors.secondary, fontSize: 22, fontWeight: "800" },
  bpmUnit: { color: colors.secondary, fontSize: 9, letterSpacing: 2 },
  rowTitle: { color: colors.text, fontSize: 15, fontWeight: "700" },
  rowSub: { color: colors.textDim, fontSize: 12, marginTop: 2 },
  rowMeta: { color: colors.textMuted, fontSize: 10, letterSpacing: 1.5, marginTop: 4 },
  empty: { alignItems: "center", padding: spacing.xxl, gap: 8 },
  emptyTitle: { color: colors.text, fontSize: 16, fontWeight: "700", marginTop: spacing.md },
  emptySub: { color: colors.textDim, fontSize: 13 },
});
