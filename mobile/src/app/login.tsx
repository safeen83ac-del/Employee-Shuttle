import { router } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Text, TextInput, View } from "react-native";
import { Button, colors, Screen, s, Title } from "../components/ui";
import { useAuth } from "../lib/auth";
import { setLanguage } from "../lib/i18n";

export default function Login() {
  const { t, i18n } = useTranslation();
  const { signIn } = useAuth();
  const [staffId, setStaffId] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const submit = async () => {
    setBusy(true);
    setError(false);
    const ok = await signIn(staffId, password);
    setBusy(false);
    if (ok) router.replace("/");
    else setError(true);
  };

  const toggleLang = async () => {
    const flipped = await setLanguage(i18n.language === "ar" ? "en" : "ar");
    if (flipped) Alert.alert(t("common.restartForLayout"));
  };

  return (
    <Screen>
      <View style={{ gap: 12, marginTop: 24 }}>
        <Title>{t("appName")}</Title>
        <TextInput
          style={s.input}
          placeholder={t("login.staffId")}
          autoCapitalize="none"
          autoCorrect={false}
          value={staffId}
          onChangeText={setStaffId}
        />
        <TextInput
          style={s.input}
          placeholder={t("login.password")}
          secureTextEntry
          value={password}
          onChangeText={setPassword}
          onSubmitEditing={submit}
        />
        {error && <Text style={{ color: colors.danger }}>{t("login.failed")}</Text>}
        <Button label={t("login.submit")} onPress={submit} busy={busy} disabled={!staffId || !password} big />
        <Button label={i18n.language === "ar" ? "English" : "العربية"} onPress={toggleLang} kind="secondary" />
      </View>
    </Screen>
  );
}
