import "../lib/tracking"; // defines the background GPS task at startup
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Loading } from "../components/ui";
import { AuthProvider } from "../lib/auth";
import { initI18n } from "../lib/i18n";

export default function RootLayout() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    initI18n().finally(() => setReady(true));
  }, []);
  if (!ready) return <Loading />;
  return (
    <AuthProvider>
      <StatusBar style="dark" />
      <Screens />
    </AuthProvider>
  );
}

function Screens() {
  const { t } = useTranslation();
  return (
    <Stack screenOptions={{ headerTintColor: "#0B6E4F", headerBackTitle: t("common.back") }}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="login" options={{ title: t("login.title") }} />
      <Stack.Screen name="settings" options={{ title: t("common.language") }} />
      <Stack.Screen name="driver/index" options={{ title: t("driver.todaysTrips") }} />
      <Stack.Screen name="driver/trip/[id]" options={{ title: t("appName") }} />
      <Stack.Screen name="driver/scan" options={{ title: t("driver.scanQr"), presentation: "modal" }} />
      <Stack.Screen name="employee/index" options={{ title: t("employee.myTrips") }} />
      <Stack.Screen name="employee/qr" options={{ title: t("employee.showQr"), presentation: "modal" }} />
    </Stack>
  );
}
