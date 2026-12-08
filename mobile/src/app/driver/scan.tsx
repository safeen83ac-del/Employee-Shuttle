import { CameraView, useCameraPermissions } from "expo-camera";
import { useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { Button, colors, Loading, Muted, Screen, s } from "../../components/ui";
import { qrBoard } from "../../lib/driverStore";
import { parsePayload } from "../../lib/qr";

export default function Scan() {
  const { trip } = useLocalSearchParams<{ trip: string }>();
  const { t } = useTranslation();
  const [permission, requestPermission] = useCameraPermissions();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const lastData = useRef<{ data: string; at: number } | null>(null);

  if (!permission) return <Loading />;
  if (!permission.granted) {
    return (
      <Screen>
        <Button label={t("driver.scanQr")} onPress={requestPermission} big />
      </Screen>
    );
  }

  const onScan = async ({ data }: { data: string }) => {
    // The camera reports the same code many times a second; handle each code once.
    const now = Date.now();
    if (lastData.current && lastData.current.data === data && now - lastData.current.at < 3000) return;
    lastData.current = { data, at: now };

    const parsed = parsePayload(data);
    if (!parsed) {
      setMessage({ ok: false, text: t("driver.invalidQr") });
      return;
    }
    const r = await qrBoard(trip, parsed.employeeId, parsed.code);
    if (r.ok) setMessage({ ok: true, text: t("driver.scanned", { name: r.name }) });
    else setMessage({ ok: false, text: r.reason === "not_on_trip" ? t("driver.notOnTrip") : t("driver.invalidQr") });
  };

  return (
    <View style={{ flex: 1, backgroundColor: "black" }}>
      <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onBarcodeScanned={onScan} />
      <View style={[s.card, { margin: 16, borderRadius: 12 }]}>
        {message ? (
          <Text style={[s.body, { fontSize: 20, fontWeight: "700", color: message.ok ? colors.brand : colors.danger }]}>
            {message.text}
          </Text>
        ) : (
          <Muted>{t("driver.tapToBoard")}</Muted>
        )}
      </View>
    </View>
  );
}
