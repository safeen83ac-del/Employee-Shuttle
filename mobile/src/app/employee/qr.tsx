import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { Loading, Muted, Screen, Title } from "../../components/ui";
import { useAuth } from "../../lib/auth";
import { makePayload, QR_STEP_SECONDS } from "../../lib/qr";
import { supabase } from "../../lib/supabase";

const SECRET_KEY = "qr.secret";

// Shows a QR code that changes every 30 seconds. Works without signal once the secret is saved.
export default function MyQr() {
  const { t } = useTranslation();
  const { profile } = useAuth();
  const [secret, setSecret] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from("employee_qr_secrets").select("secret").eq("employee_id", profile!.id).single();
      if (data?.secret) {
        await AsyncStorage.setItem(SECRET_KEY, data.secret);
        setSecret(data.secret);
      } else {
        setSecret(await AsyncStorage.getItem(SECRET_KEY));
      }
    })();
  }, [profile?.id]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  if (!profile || !secret) return <Loading />;
  const secondsLeft = QR_STEP_SECONDS - (Math.floor(now / 1000) % QR_STEP_SECONDS);

  return (
    <Screen>
      <View style={{ alignItems: "center", gap: 16, marginTop: 24 }}>
        <Title>{profile.full_name}</Title>
        <View style={{ padding: 16, backgroundColor: "white", borderRadius: 16 }}>
          <QRCode value={makePayload(profile.id, secret, now)} size={260} />
        </View>
        <Muted>{t("employee.qrHelp")}</Muted>
        <Muted>{secondsLeft}s</Muted>
      </View>
    </Screen>
  );
}
