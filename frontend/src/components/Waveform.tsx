import React, { useEffect } from "react";
import { View, StyleSheet } from "react-native";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  withDelay,
  Easing,
} from "react-native-reanimated";
import { colors } from "../theme";

const BARS = 28;

export default function Waveform({ active = true, color = colors.secondary }: { active?: boolean; color?: string }) {
  return (
    <View style={styles.row} testID="waveform">
      {Array.from({ length: BARS }).map((_, i) => (
        <Bar key={i} index={i} active={active} color={color} />
      ))}
    </View>
  );
}

function Bar({ index, active, color }: { index: number; active: boolean; color: string }) {
  const v = useSharedValue(0.2);

  useEffect(() => {
    if (active) {
      v.value = withDelay(
        index * 40,
        withRepeat(
          withTiming(1, { duration: 500 + (index % 7) * 80, easing: Easing.inOut(Easing.ease) }),
          -1,
          true
        )
      );
    } else {
      v.value = withTiming(0.2, { duration: 200 });
    }
  }, [active, index, v]);

  const style = useAnimatedStyle(() => ({
    height: 6 + v.value * 56,
    opacity: 0.4 + v.value * 0.6,
  }));

  return <Animated.View style={[styles.bar, { backgroundColor: color }, style]} />;
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    height: 80,
  },
  bar: {
    width: 3,
    borderRadius: 2,
  },
});
