import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";

export const colors = {
  brand: "#0B6E4F",
  brandLight: "#E3F2EC",
  danger: "#B42318",
  dangerLight: "#FDECEA",
  warn: "#B54708",
  ink: "#101828",
  muted: "#667085",
  line: "#EAECF0",
  bg: "#F7F8FA",
  white: "#FFFFFF",
};

export function Screen({ children }: { children: ReactNode }) {
  return <View style={s.screen}>{children}</View>;
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function Title({ children }: { children: ReactNode }) {
  return <Text style={s.title}>{children}</Text>;
}

export function Muted({ children }: { children: ReactNode }) {
  return <Text style={s.muted}>{children}</Text>;
}

type ButtonProps = {
  label: string;
  onPress: () => void;
  kind?: "primary" | "secondary" | "danger";
  disabled?: boolean;
  busy?: boolean;
  big?: boolean;
};

export function Button({ label, onPress, kind = "primary", disabled, busy, big }: ButtonProps) {
  const bg = kind === "primary" ? colors.brand : kind === "danger" ? colors.danger : colors.white;
  const fg = kind === "secondary" ? colors.ink : colors.white;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [
        s.button,
        big && s.buttonBig,
        { backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.8 : 1 },
        kind === "secondary" && s.buttonOutline,
      ]}
    >
      {busy ? <ActivityIndicator color={fg} /> : <Text style={[s.buttonText, big && s.buttonTextBig, { color: fg }]}>{label}</Text>}
    </Pressable>
  );
}

export function Badge({ label, tone }: { label: string; tone: "good" | "bad" | "neutral" | "warn" }) {
  const map = {
    good: [colors.brandLight, colors.brand],
    bad: [colors.dangerLight, colors.danger],
    warn: ["#FEF0C7", colors.warn],
    neutral: [colors.line, colors.muted],
  } as const;
  const [bg, fg] = map[tone];
  return (
    <View style={[s.badge, { backgroundColor: bg }]}>
      <Text style={[s.badgeText, { color: fg }]}>{label}</Text>
    </View>
  );
}

export function Loading() {
  return (
    <View style={s.center}>
      <ActivityIndicator size="large" color={colors.brand} />
    </View>
  );
}

export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, padding: 16, gap: 12 },
  card: { backgroundColor: colors.white, borderRadius: 12, padding: 16, gap: 8, borderWidth: 1, borderColor: colors.line },
  title: { fontSize: 20, fontWeight: "700", color: colors.ink, textAlign: "left" },
  muted: { fontSize: 14, color: colors.muted, textAlign: "left" },
  body: { fontSize: 16, color: colors.ink, textAlign: "left" },
  button: { borderRadius: 10, paddingVertical: 12, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", minHeight: 48 },
  buttonBig: { minHeight: 64 },
  buttonOutline: { borderWidth: 1, borderColor: colors.line },
  buttonText: { fontSize: 16, fontWeight: "600" },
  buttonTextBig: { fontSize: 20 },
  badge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, alignSelf: "flex-start" },
  badgeText: { fontSize: 13, fontWeight: "600" },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  input: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, borderRadius: 10, padding: 14, fontSize: 18 },
});

export const boardingTone = (st: string) =>
  st === "boarded" || st === "dropped_off" ? "good" : st === "missed" ? "bad" : st === "excused" ? "warn" : "neutral";

export const fmtTime = (iso: string, lang: string) =>
  new Date(iso).toLocaleTimeString(lang === "ar" ? "ar-IQ" : "en-GB", { hour: "2-digit", minute: "2-digit" });

// Today's date on the phone's own clock (the plant's time zone), as YYYY-MM-DD.
export const todayLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
