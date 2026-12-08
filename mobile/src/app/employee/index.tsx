import { router, Stack, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Linking, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import MapView, { Marker, UrlTile } from "react-native-maps";
import { Badge, boardingTone, Button, Card, colors, fmtTime, Muted, Screen, s, Title, todayLocal } from "../../components/ui";
import { config } from "../../lib/config";
import { etaMinutes } from "../../lib/eta";
import { supabase, TRIP_SELECT, sortStops, type BoardingStatus, type Trip } from "../../lib/supabase";

type MyTrip = { status: BoardingStatus; stop_id: string; trip: Trip };
type BusPos = { lat: number; lng: number; speed_mps: number | null; recorded_at: string };

export default function EmployeeHome() {
  const { t } = useTranslation();
  const [items, setItems] = useState<MyTrip[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from("boardings")
      .select(`status, stop_id, trip:trips!inner(${TRIP_SELECT})`)
      .eq("trip.service_date", todayLocal());
    if (data) {
      const list = (data as unknown as MyTrip[]).map((x) => ({ ...x, trip: sortStops(x.trip) }));
      list.sort((a, b) => a.trip.planned_start.localeCompare(b.trip.planned_start));
      setItems(list);
    }
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // Refresh when the trip or my boarding changes on the server (driver started, I was checked in...).
  useEffect(() => {
    const ch = supabase
      .channel("my-trips")
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "boardings" }, load)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "trips" }, load)
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [load]);

  return (
    <Screen>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable onPress={() => router.push("/settings")} hitSlop={12}>
              <Text style={{ color: colors.brand, fontSize: 16 }}>{t("common.language")}</Text>
            </Pressable>
          ),
        }}
      />
      <ScrollView
        contentContainerStyle={{ gap: 12, paddingBottom: 32 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
      >
        <Button label={t("employee.showQr")} onPress={() => router.push("/employee/qr")} big />
        {items.length === 0 && !loading && <Muted>{t("common.noTrips")}</Muted>}
        {items.map((x) => (
          <TripCard key={x.trip.id} item={x} onChange={load} />
        ))}
      </ScrollView>
    </Screen>
  );
}

function TripCard({ item, onChange }: { item: MyTrip; onChange: () => void }) {
  const { t, i18n } = useTranslation();
  const { trip } = item;
  const toPlant = trip.route.direction === "to_plant";
  const stops = trip.route.route_stops;
  const mine = stops.find((rs) => rs.stop.id === item.stop_id);
  const [bus, setBus] = useState<BusPos | null>(null);
  const [busy, setBusy] = useState(false);
  const live = trip.status === "active";

  // Live bus position, only while the trip is active.
  useEffect(() => {
    if (!live) {
      setBus(null);
      return;
    }
    supabase
      .from("bus_locations")
      .select("lat, lng, speed_mps, recorded_at")
      .eq("trip_id", trip.id)
      .order("recorded_at", { ascending: false })
      .limit(1)
      .then(({ data }) => data?.[0] && setBus(data[0] as BusPos));
    const ch = supabase
      .channel(`bus-${trip.id}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "bus_locations", filter: `trip_id=eq.${trip.id}` },
        (p) => setBus((prev) => {
          const next = p.new as BusPos;
          return !prev || next.recorded_at > prev.recorded_at ? next : prev;
        }),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [trip.id, live]);

  const plannedAtMyStop =
    mine && new Date(new Date(trip.planned_start).getTime() + mine.planned_offset_min * 60000).toISOString();

  let eta: number | null = null;
  if (bus && mine && toPlant && item.status === "pending") {
    const via = stops.filter((rs) => rs.seq > trip.current_seq && rs.seq < mine.seq).map((rs) => rs.stop);
    eta = etaMinutes(bus, via, mine.stop, bus.speed_mps);
  }

  const canToggle = item.status === "pending" || item.status === "excused";
  const toggle = async () => {
    setBusy(true);
    await supabase.rpc("set_not_riding", { p_trip: trip.id, p_not_riding: item.status === "pending" });
    setBusy(false);
    onChange();
  };

  return (
    <Card>
      <View style={[s.row, { justifyContent: "space-between" }]}>
        <Title>{toPlant ? t("common.morning") : t("common.evening")}</Title>
        <Badge tone={boardingTone(item.status)} label={t(`common.boarding.${item.status}`)} />
      </View>
      {mine && <Text style={s.body}>{t("employee.yourStop", { name: mine.stop.name })}</Text>}
      <Muted>
        {toPlant && plannedAtMyStop
          ? t("employee.pickup", { time: fmtTime(plannedAtMyStop, i18n.language) })
          : t("employee.departs", { time: fmtTime(trip.planned_start, i18n.language) })}
        {trip.bus ? ` · ${t("common.bus", { plate: trip.bus.plate })}` : ""}
      </Muted>
      {trip.driver && <Muted>{t("common.driver", { name: trip.driver.full_name })}</Muted>}

      {trip.status === "planned" && <Muted>{t("employee.busNotStarted")}</Muted>}
      {eta !== null && (
        <Text style={[s.body, { fontSize: 20, fontWeight: "700", color: colors.brand }]}>
          {eta === 0 ? t("employee.etaArrived") : t("employee.eta", { min: eta })}
        </Text>
      )}

      {live && bus && mine && (
        <MapView
          style={{ height: 240, borderRadius: 12 }}
          mapType={"none" as never}
          initialRegion={{
            latitude: (bus.lat + mine.stop.lat) / 2,
            longitude: (bus.lng + mine.stop.lng) / 2,
            latitudeDelta: Math.max(0.02, Math.abs(bus.lat - mine.stop.lat) * 2.5),
            longitudeDelta: Math.max(0.02, Math.abs(bus.lng - mine.stop.lng) * 2.5),
          }}
        >
          <UrlTile urlTemplate={config.mapTileUrl} maximumZ={19} flipY={false} />
          <Marker coordinate={{ latitude: mine.stop.lat, longitude: mine.stop.lng }} title={mine.stop.name} pinColor="green" />
          <Marker coordinate={{ latitude: bus.lat, longitude: bus.lng }} title={trip.bus?.plate ?? "Bus"} pinColor="orange" />
        </MapView>
      )}

      {canToggle && trip.status !== "done" && (
        <Button
          label={item.status === "pending" ? t("employee.notRiding") : t("employee.riding")}
          kind="secondary"
          onPress={toggle}
          busy={busy}
        />
      )}
      {live && trip.driver?.phone && (
        <Button label={t("employee.callDriver")} kind="secondary" onPress={() => Linking.openURL(`tel:${trip.driver!.phone}`)} />
      )}
    </Card>
  );
}
