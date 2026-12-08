import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { Alert } from "react-native";
import { Button, Card, Muted, Screen, Title } from "../components/ui";
import { useAuth } from "../lib/auth";
import { setLanguage } from "../lib/i18n";
import { supabase } from "../lib/supabase";
import { stopTracking } from "../lib/tracking";

export default function Settings() {
  const { t } = useTranslation();
  const { profile, signOut } = useAuth();

  const pick = async (lang: "ar" | "en") => {
    const flipped = await setLanguage(lang);
    await supabase.rpc("update_my_settings", { p_language: lang });
    if (flipped) Alert.alert(t("common.restartForLayout"));
  };

  return (
    <Screen>
      <Card>
        <Title>{profile?.full_name}</Title>
        <Muted>{profile?.staff_id}</Muted>
      </Card>
      <Button label="العربية" onPress={() => pick("ar")} kind="secondary" />
      <Button label="English" onPress={() => pick("en")} kind="secondary" />
      <Button
        label={t("common.logout")}
        kind="danger"
        onPress={async () => {
          await stopTracking();
          await signOut();
          router.replace("/login");
        }}
      />
    </Screen>
  );
}
