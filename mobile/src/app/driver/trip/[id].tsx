import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Pressable, ScrollView, Text, View } from "react-native";
import { Badge, boardingTone, Button, Card, colors, Loading, Muted, Screen, s, Title } from "../../../components/ui";
import { departStop, endTrip, loadTrip, reportIssue, startTrip, tapBoard, useDriverTrip } from "../../../lib/driverStore";
import { requestTrackingPermissions, startTracking, stopTracking } from "../../../lib/tracking";

export default function DriverTrip() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const dt = useDriverTrip(id);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    loadTrip(id).finally(() => setLoaded(true));
  }, [id]);

  // Resume tracking if the app was closed during an active trip.
  useEffect(() => {
    if (dt?.trip.status === "active") {
      startTracking(id, { title: t("driver.trackingTitle"), body: t("driver.trackingBody") }).catch(() => undefined);
    }
  }, [dt?.trip.status]);

  const stops = dt?.trip.route.route_stops ?? [];
  const current = useMemo(() => stops.find((rs) => rs.seq > (dt?.trip.current_seq ?? 0)), [stops, dt?.trip.current_seq]);
  const toPlant = dt?.trip.route.direction === "to_plant";
  const isFirst = current?.seq === stops[0]?.seq;

  // Who the driver deals with at this stop: pickups in the morning; everyone at the gate in the evening.
  const here = useMemo(() => {
    if (!dt || !current) return [];
    if (toPlant) return dt.passengers.filter((p) => p.stop_id === current.stop.id);
    if (isFirst) return dt.passengers;
    return dt.passengers.filter((p) => p.stop_id === current.stop.id && p.status !== "missed");
  }, [dt, current, toPlant, isFirst]);

  if (!loaded && !dt) return <Loading />;
  if (!dt) return <Screen><Muted>{t("common.retry")}</Muted></Screen>;

  const onStart = async () => {
    setBusy(true);
    const ok = await requestTrackingPermissions();
    if (!ok) {
      setBusy(false);
      Alert.alert(t("driver.needLocation"));
      return;
    }
    await startTrip(id);
    await startTracking(id, { title: t("driver.trackingTitle"), body: t("driver.trackingBody") });
    setBusy(false);
  };

  const onDepart = () => {
    if (!current) return;
    const notIn = here.filter((p) => p.status === "pending").length;
    const go = () => departStop(id, current.seq);
    const willMark = toPlant || isFirst;
    if (willMark && notIn > 0) {
      Alert.alert(t("driver.departStop"), t("driver.confirmDepart", { count: notIn }), [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("driver.departStop"), style: "destructive", onPress: go },
      ]);
    } else go();
  };

  const onEnd = () =>
    Alert.alert(t("driver.endTrip"), t("driver.confirmEnd"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("driver.endTrip"),
        style: "destructive",
        onPress: async () => {
          await endTrip(id);
          await stopTracking();
          router.back();
        },
      },
    ]);

  const onSos = () =>
    Alert.alert(t("driver.sos"), t("driver.sosConfirm"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("driver.sos"), style: "destructive", onPress: () => reportIssue(id, "sos", null).then(() => Alert.alert(t("driver.sent"))) },
    ]);

  const status = dt.trip.status;
  const canBoard = status === "active" && (toPlant || isFirst);

  return (
    <Screen>
      <Stack.Screen options={{ title: dt.trip.route.name }} />
      <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 32 }}>
        <View style={[s.row, { justifyContent: "space-between" }]}>
          <Title>{toPlant ? t("common.morning") : t("common.evening")}</Title>
          <Badge tone={status === "active" ? "good" : "neutral"} label={t(`common.status.${status}`)} />
        </View>

        {status === "planned" && <Button label={t("driver.startTrip")} onPress={onStart} busy={busy} big />}

        {status === "active" && current && (
          <Card>
            <Muted>{t("driver.nextStop")} · {t("driver.stop", { n: current.seq })}</Muted>
            <Title>{current.stop.name}</Title>
            {canBoard && <Muted>{t("driver.tapToBoard")}</Muted>}
            {here.length === 0 && <Muted>{t("driver.noPassengers")}</Muted>}
            {here.map((p) => (
              <Pressable
                key={p.employee_id}
                disabled={!canBoard}
                onPress={() => tapBoard(id, p.employee_id)}
                style={({ pressed }) => [
                  s.row,
                  {
                    justifyContent: "space-between",
                    paddingVertical: 14,
                    borderTopWidth: 1,
                    borderColor: colors.line,
                    opacity: pressed ? 0.6 : 1,
                  },
                ]}
              >
                <View>
                  <Text style={s.body}>{p.employee.full_name}</Text>
                  <Muted>{p.employee.staff_id}</Muted>
                </View>
                <Badge tone={boardingTone(p.status)} label={t(`common.boarding.${p.status}`)} />
              </Pressable>
            ))}
            {canBoard && <Button label={t("driver.scanQr")} onPress={() => router.push(`/driver/scan?trip=${id}`)} big />}
            <Button label={t("driver.departStop")} onPress={onDepart} kind="secondary" />
          </Card>
        )}

        {status === "active" && (
          <>
            <Button label={t("driver.endTrip")} onPress={onEnd} kind={current ? "secondary" : "primary"} big={!current} />
            <View style={[s.row]}>
              <View style={{ flex: 1 }}>
                <Button
                  label={t("driver.reportDelay")}
                  kind="secondary"
                  onPress={() => reportIssue(id, "delay", null).then(() => Alert.alert(t("driver.sent")))}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Button label={t("driver.sos")} kind="danger" onPress={onSos} />
              </View>
            </View>
          </>
        )}

        <Card>
          {stops.map((rs) => {
            const done = rs.seq <= dt.trip.current_seq;
            const count = dt.passengers.filter((p) => p.stop_id === rs.stop.id).length;
            return (
              <View key={rs.seq} style={[s.row, { justifyContent: "space-between", paddingVertical: 6 }]}>
                <Text style={[s.body, done && { color: colors.muted, textDecorationLine: "line-through" }]}>
                  {rs.seq}. {rs.stop.name}
                </Text>
                {count > 0 && <Muted>{count}</Muted>}
              </View>
            );
          })}
        </Card>
      </ScrollView>
    </Screen>
  );
}
