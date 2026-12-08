import { router, Stack, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { Badge, Card, colors, fmtTime, Muted, Screen, s, Title, todayLocal } from "../../components/ui";
import { useAuth } from "../../lib/auth";
import { pendingCount } from "../../lib/queue";
import { supabase, type Trip } from "../../lib/supabase";

export default function DriverHome() {
  const { t, i18n } = useTranslation();
  const { profile } = useAuth();
  const [trips, setTrips] = useState<Trip[]>([]);
  const [loading, setLoading] = useState(false);
  const [waiting, setWaiting] = useState(0);

  const load = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    const { data } = await supabase
      .from("trips")
      .select("id, service_date, planned_start, status, current_seq, bus:buses(plate), route:routes(id, name, direction, route_stops(seq, planned_offset_min, stop:stops(id, name, lat, lng, radius_m, is_plant_gate)))")
      .eq("driver_id", profile.id)
      .eq("service_date", todayLocal())
      .order("planned_start");
    if (data) setTrips(data as unknown as Trip[]);
    setWaiting(await pendingCount());
    setLoading(false);
  }, [profile?.id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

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
      {waiting > 0 && <Badge tone="warn" label={t("common.offline", { count: waiting })} />}
      <FlatList
        data={trips}
        keyExtractor={(x) => x.id}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
        contentContainerStyle={{ gap: 12 }}
        ListEmptyComponent={!loading ? <Muted>{t("common.noTrips")}</Muted> : undefined}
        renderItem={({ item }) => (
          <Pressable onPress={() => router.push(`/driver/trip/${item.id}`)}>
            <Card>
              <View style={[s.row, { justifyContent: "space-between" }]}>
                <Title>{item.route.direction === "to_plant" ? t("common.morning") : t("common.evening")}</Title>
                <Badge
                  tone={item.status === "active" ? "good" : item.status === "done" ? "neutral" : "warn"}
                  label={t(`common.status.${item.status}`)}
                />
              </View>
              <Text style={s.body}>{item.route.name}</Text>
              <Muted>
                {fmtTime(item.planned_start, i18n.language)}
                {item.bus ? ` · ${t("common.bus", { plate: item.bus.plate })}` : ""}
              </Muted>
            </Card>
          </Pressable>
        )}
      />
    </Screen>
  );
}
