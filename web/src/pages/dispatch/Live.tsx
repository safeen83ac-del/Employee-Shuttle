import { useEffect, useState } from "react";
import { fmtTime, supabase, today, whatsappLink } from "../../lib/supabase";

type LiveTrip = {
  id: string; status: string; planned_start: string; current_seq: number;
  route: { name: string; direction: string; route_stops: { seq: number }[] };
  bus: { plate: string } | null; driver: { full_name: string; phone: string | null } | null;
  boardings: { status: string }[];
};
type Alert = { id: number; kind: string; title_en: string; body_en: string | null; created_at: string };
type Missed = { trip_id: string; employee: { full_name: string; staff_id: string; phone: string | null }; stop: { name: string } };

export default function Live() {
  const [trips, setTrips] = useState<LiveTrip[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [missed, setMissed] = useState<Missed[]>([]);

  const load = async () => {
    const { data: u } = await supabase.auth.getUser();
    const [tr, al, mi] = await Promise.all([
      supabase
        .from("trips")
        .select("id, status, planned_start, current_seq, route:routes(name, direction, route_stops(seq)), bus:buses(plate), driver:profiles!trips_driver_id_fkey(full_name, phone), boardings(status)")
        .eq("service_date", today())
        .order("planned_start"),
      supabase
        .from("notifications").select("id, kind, title_en, body_en, created_at")
        .eq("user_id", u.user!.id).gte("created_at", today()).order("created_at", { ascending: false }).limit(100),
      supabase
        .from("boardings").select("trip_id, employee:profiles(full_name, staff_id, phone), stop:stops(name), trip:trips!inner(service_date)")
        .eq("status", "missed").eq("trip.service_date", today()),
    ]);
    setTrips((tr.data ?? []) as unknown as LiveTrip[]);
    setAlerts((al.data ?? []) as Alert[]);
    setMissed((mi.data ?? []) as unknown as Missed[]);
  };

  useEffect(() => {
    load();
    const ch = supabase
      .channel("dispatch-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "trips" }, load)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "boardings" }, load)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications" }, load)
      .subscribe();
    const poll = setInterval(load, 30000);
    return () => {
      supabase.removeChannel(ch);
      clearInterval(poll);
    };
  }, []);

  const count = (t: LiveTrip, s: string) => t.boardings.filter((b) => b.status === s).length;
  const tripName = (id: string) => trips.find((t) => t.id === id)?.route.name ?? "";

  return (
    <div className="grid2">
      <div className="card">
        <h2>Today's trips</h2>
        <table>
          <thead>
            <tr><th>Route</th><th>Bus</th><th>Driver</th><th>Planned</th><th>Status</th><th>Stop</th><th>On board</th><th>Missed</th><th>Not riding</th><th>Waiting</th></tr>
          </thead>
          <tbody>
            {trips.map((t) => {
              const wa = whatsappLink(t.driver?.phone ?? null);
              return (
                <tr key={t.id}>
                  <td>{t.route.name}</td>
                  <td>{t.bus?.plate}</td>
                  <td>
                    {t.driver?.full_name}{" "}
                    {wa && <a href={wa} target="_blank" rel="noreferrer">WhatsApp</a>}
                  </td>
                  <td>{fmtTime(t.planned_start)}</td>
                  <td><span className={`badge ${t.status === "active" ? "good" : t.status === "cancelled" ? "bad" : ""}`}>{t.status}</span></td>
                  <td className="muted">{t.status === "active" ? `${t.current_seq} / ${t.route.route_stops.length}` : ""}</td>
                  <td>{count(t, "boarded") + count(t, "dropped_off")}</td>
                  <td>{count(t, "missed") > 0 ? <span className="badge bad">{count(t, "missed")}</span> : 0}</td>
                  <td>{count(t, "excused")}</td>
                  <td>{count(t, "pending")}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <h3>Missed the bus today</h3>
        {missed.length === 0 && <span className="muted">Nobody.</span>}
        <table>
          <tbody>
            {missed.map((m, i) => {
              const wa = whatsappLink(m.employee.phone, "You missed the shuttle today. Do you need a pickup?");
              return (
                <tr key={i}>
                  <td>{m.employee.full_name} <span className="muted">{m.employee.staff_id}</span></td>
                  <td>{m.stop.name}</td>
                  <td className="muted">{tripName(m.trip_id)}</td>
                  <td>{wa && <a href={wa} target="_blank" rel="noreferrer">WhatsApp</a>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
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
    </div>
  );
}
