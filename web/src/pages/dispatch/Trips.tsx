import { Fragment, useEffect, useState } from "react";
import { fmtTime, supabase, today, whatsappLink } from "../../lib/supabase";

type Row = {
  id: string; status: string; method: string | null; at: string | null;
  employee: { full_name: string; staff_id: string; phone: string | null }; stop: { name: string };
};
type TripRow = {
  id: string; status: string; planned_start: string; actual_start: string | null; actual_end: string | null;
  route: { name: string; direction: string }; bus: { plate: string } | null; driver: { full_name: string } | null;
};

const tone = (s: string) => (s === "boarded" || s === "dropped_off" ? "good" : s === "missed" ? "bad" : s === "excused" ? "warn" : "");
const LABEL: Record<string, string> = { pending: "Waiting", boarded: "On board", missed: "Missed", excused: "Not riding", dropped_off: "Dropped off" };

export default function Trips() {
  const [date, setDate] = useState(today());
  const [trips, setTrips] = useState<TripRow[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [msg, setMsg] = useState("");

  const load = async () => {
    const { data } = await supabase
      .from("trips")
      .select("id, status, planned_start, actual_start, actual_end, route:routes(name, direction), bus:buses(plate), driver:profiles!trips_driver_id_fkey(full_name)")
      .eq("service_date", date).order("planned_start");
    setTrips((data ?? []) as unknown as TripRow[]);
  };
  useEffect(() => { load(); }, [date]);

  useEffect(() => {
    if (!open) return setRows([]);
    supabase
      .from("boardings")
      .select("id, status, method, at, employee:profiles(full_name, staff_id, phone), stop:stops(name)")
      .eq("trip_id", open)
      .then(({ data }) => setRows(((data ?? []) as unknown as Row[]).sort((a, b) => a.stop.name.localeCompare(b.stop.name))));
  }, [open, trips]);

  const generate = async () => {
    const { data, error } = await supabase.rpc("generate_trips", { p_date: date });
    setMsg(error ? error.message : `${data} new trip(s) created; passenger lists updated.`);
    load();
  };

  const cancel = async (id: string) => {
    if (!confirm("Cancel this trip? Passengers will no longer see it as planned.")) return;
    await supabase.from("trips").update({ status: "cancelled" }).eq("id", id);
    load();
  };

  return (
    <div className="card">
      <div className="row" style={{ marginBottom: 12 }}>
        <h2 style={{ margin: 0 }}>Trips on</h2>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <button onClick={generate}>Create trips from plan</button>
        <span className="muted">{msg}</span>
      </div>
      <p className="muted">Trips are created automatically every evening for the next day. Use the button after changing routes or assignments.</p>
      <table>
        <thead><tr><th>Route</th><th>Bus</th><th>Driver</th><th>Planned</th><th>Started</th><th>Ended</th><th>Status</th><th /></tr></thead>
        <tbody>
          {trips.map((t) => (
            <Fragment key={t.id}>
              <tr>
                <td><button className="link" onClick={() => setOpen(open === t.id ? null : t.id)}>{open === t.id ? "▾" : "▸"} {t.route.name}</button></td>
                <td>{t.bus?.plate}</td>
                <td>{t.driver?.full_name}</td>
                <td>{fmtTime(t.planned_start)}</td>
                <td>{fmtTime(t.actual_start)}</td>
                <td>{fmtTime(t.actual_end)}</td>
                <td><span className={`badge ${t.status === "active" ? "good" : t.status === "cancelled" ? "bad" : ""}`}>{t.status}</span></td>
                <td>{t.status === "planned" && <button className="link" onClick={() => cancel(t.id)}>Cancel</button>}</td>
              </tr>
              {open === t.id && (
                <tr>
                  <td colSpan={8}>
                    <table>
                      <thead><tr><th>Employee</th><th>Staff ID</th><th>Phone</th><th>Stop</th><th>Status</th><th>How</th><th>Time</th><th /></tr></thead>
                      <tbody>
                        {rows.map((r) => (
                          <tr key={r.id}>
                            <td>{r.employee.full_name}</td>
                            <td>{r.employee.staff_id}</td>
                            <td>{r.employee.phone}</td>
                            <td>{r.stop.name}</td>
                            <td><span className={`badge ${tone(r.status)}`}>{LABEL[r.status]}</span></td>
                            <td>{r.method === "qr" ? "QR scan" : r.method === "tap" ? "Driver tap" : ""}</td>
                            <td>{fmtTime(r.at)}</td>
                            <td>{whatsappLink(r.employee.phone) && <a href={whatsappLink(r.employee.phone)!} target="_blank" rel="noreferrer">WhatsApp</a>}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}
