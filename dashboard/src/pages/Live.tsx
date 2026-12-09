import { useEffect, useState } from "react";
import { CircleMarker, MapContainer, TileLayer, Tooltip } from "react-leaflet";
import { fmtTime, MAP_CENTER, supabase, TILE_URL, today } from "../supabase";

type LiveTrip = {
  id: string; status: string; planned_start: string;
  route: { name: string; direction: string }; bus: { plate: string } | null; driver: { full_name: string; phone: string | null } | null;
  boardings: { status: string }[];
};
type Pos = { trip_id: string; lat: number; lng: number; recorded_at: string; speed_mps: number | null };
type Alert = { id: number; kind: string; title_en: string; body_en: string | null; created_at: string };

const STALE_MS = 2 * 60 * 1000;

export default function Live() {
  const [trips, setTrips] = useState<LiveTrip[]>([]);
  const [pos, setPos] = useState<Record<string, Pos>>({});
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [, tick] = useState(0);

  const loadTrips = async () => {
    const { data } = await supabase
      .from("trips")
      .select("id, status, planned_start, route:routes(name, direction), bus:buses(plate), driver:profiles!trips_driver_id_fkey(full_name, phone), boardings(status)")
      .eq("service_date", today())
      .order("planned_start");
    const list = (data ?? []) as unknown as LiveTrip[];
    setTrips(list);
    // last known position of each active trip
    const active = list.filter((t) => t.status === "active");
    const latest: Record<string, Pos> = {};
    await Promise.all(
      active.map(async (t) => {
        const { data } = await supabase
          .from("bus_locations").select("trip_id, lat, lng, recorded_at, speed_mps")
          .eq("trip_id", t.id).order("recorded_at", { ascending: false }).limit(1);
        if (data?.[0]) latest[t.id] = data[0] as Pos;
      }),
    );
    setPos(latest);
  };

  const loadAlerts = async () => {
    const { data: u } = await supabase.auth.getUser();
    const { data } = await supabase
      .from("notifications").select("id, kind, title_en, body_en, created_at")
      .eq("user_id", u.user!.id).gte("created_at", today()).order("created_at", { ascending: false }).limit(100);
    setAlerts((data ?? []) as Alert[]);
  };

  useEffect(() => {
    loadTrips();
    loadAlerts();
    const ch = supabase
      .channel("dispatch-live")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "bus_locations" }, (p) => {
        const n = p.new as Pos;
        setPos((prev) => (prev[n.trip_id] && prev[n.trip_id].recorded_at > n.recorded_at ? prev : { ...prev, [n.trip_id]: n }));
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "trips" }, loadTrips)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "boardings" }, loadTrips)
      .subscribe();
    const poll = setInterval(() => {
      loadAlerts();
      tick((x) => x + 1);
    }, 20000);
    return () => {
      supabase.removeChannel(ch);
      clearInterval(poll);
    };
  }, []);

  const count = (t: LiveTrip, s: string) => t.boardings.filter((b) => b.status === s).length;

  return (
    <div className="grid2">
      <div className="card">
        <MapContainer center={MAP_CENTER} zoom={12} className="map">
          <TileLayer url={TILE_URL} attribution="&copy; OpenStreetMap contributors" />
          {trips.filter((t) => pos[t.id]).map((t) => {
            const p = pos[t.id];
            const stale = Date.now() - new Date(p.recorded_at).getTime() > STALE_MS;
            return (
              <CircleMarker key={t.id} center={[p.lat, p.lng]} radius={10}
                pathOptions={{ color: stale ? "#b54708" : "#0b6e4f", fillOpacity: 0.8 }}>
                <Tooltip permanent direction="top">{t.bus?.plate ?? t.route.name}</Tooltip>
              </CircleMarker>
            );
          })}
        </MapContainer>
        <p className="muted">Green = live position. Orange = no update for over 2 minutes (weak signal; the phone uploads the gap later).</p>
      </div>
      <div className="card">
        <h2>Alerts today</h2>
        <div className="alerts">
          {alerts.length === 0 && <span className="muted">No alerts.</span>}
          {alerts.map((a) => (
            <div key={a.id} className={`alert ${a.kind === "sos" ? "sos" : ""}`}>
              <strong>{a.title_en}</strong> <span className="muted">{fmtTime(a.created_at)}</span>
              {a.body_en && <div>{a.body_en}</div>}
            </div>
          ))}
        </div>
      </div>
      <div className="card" style={{ gridColumn: "1 / -1" }}>
        <h2>Today's trips</h2>
        <table>
          <thead>
            <tr><th>Route</th><th>Bus</th><th>Driver</th><th>Planned</th><th>Status</th><th>On board</th><th>Missed</th><th>Not riding</th><th>Waiting</th><th>Last position</th></tr>
          </thead>
          <tbody>
            {trips.map((t) => (
              <tr key={t.id}>
                <td>{t.route.name}</td>
                <td>{t.bus?.plate}</td>
                <td>{t.driver?.full_name} <span className="muted">{t.driver?.phone}</span></td>
                <td>{fmtTime(t.planned_start)}</td>
                <td><span className={`badge ${t.status === "active" ? "good" : ""}`}>{t.status}</span></td>
                <td>{count(t, "boarded") + count(t, "dropped_off")}</td>
                <td>{count(t, "missed") > 0 ? <span className="badge bad">{count(t, "missed")}</span> : 0}</td>
                <td>{count(t, "excused")}</td>
                <td>{count(t, "pending")}</td>
                <td className="muted">{pos[t.id] ? fmtTime(pos[t.id].recorded_at) : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
