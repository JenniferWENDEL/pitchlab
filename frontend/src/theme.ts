// Shared theme tokens
export const colors = {
  bg: "#050505",
  card: "#0A0A0A",
  cardAlt: "#111111",
  border: "rgba(255,255,255,0.06)",
  borderStrong: "rgba(255,255,255,0.12)",
  primary: "#A855F7", // neon purple
  secondary: "#22D3EE", // electric cyan
  accent: "#F472B6",
  text: "#FFFFFF",
  textDim: "#A1A1AA",
  textMuted: "#6B7280",
  success: "#10B981",
  danger: "#EF4444",
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
};

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  pill: 999,
};

export const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;
