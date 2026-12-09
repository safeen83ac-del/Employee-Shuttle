import { useState } from "react";
import { downloadCsv, supabase, today } from "../supabase";

type Row = {
  status: string; method: string | null; at: string | null; flagged: boolean;
  employee: { full_name: string; staff_id: string }; stop: { name: string };
  trip: { service_date: string; route: { name: string; direction: string }; bus: { plate: string } | null };
};

export default function Reports() {
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const [rows, setRows] = useState<Row[]>([]);
  const [loaded, setLoaded] = useState(false);

  const load = async () => {
    const all: Row[] = [];
    for (let page = 0; ; page++) {
      const { data } = await supabase
        .from("boardings")
        .select("status, method, at, flagged, employee:profiles(full_name, staff_id), stop:stops(name), trip:trips!inner(service_date, route:routes(name, direction), bus:buses(plate))")
        .gte("trip.service_date", from)
        .lte("trip.service_date", to)
        .range(page * 1000, page * 1000 + 999);
      all.push(...((data ?? []) as unknown as Row[]));
      if (!data || data.length < 1000) break;
    }
    all.sort((a, b) => a.trip.service_date.localeCompare(b.trip.service_date) || a.employee.full_name.localeCompare(b.employee.full_name));
    setRows(all);
    setLoaded(true);
  };

  // Per employee: how often they rode and how often they missed.
  const perEmployee = new Map<string, { name: string; staff: string; rode: number; missed: number; excused: number }>();
  for (const r of rows) {
    const k = r.employee.staff_id;
    const e = perEmployee.get(k) ?? { name: r.employee.full_name, staff: k, rode: 0, missed: 0, excused: 0 };
    if (r.status === "boarded" || r.status === "dropped_off") e.rode++;
    if (r.status === "missed") e.missed++;
    if (r.status === "excused") e.excused++;
    perEmployee.set(k, e);
  }
  const summary = [...perEmployee.values()].sort((a, b) => b.missed - a.missed);

  const exportDetail = () =>
    downloadCsv(`shuttle-attendance-${from}-to-${to}.csv`, rows.map((r) => ({
      date: r.trip.service_date,
      direction: r.trip.route.direction === "to_plant" ? "morning" : "evening",
      route: r.trip.route.name,
      bus: r.trip.bus?.plate ?? "",
      staff_id: r.employee.staff_id,
      name: r.employee.full_name,
      stop: r.stop.name,
      status: r.status,
      method: r.method ?? "",
      time: r.at ? new Date(r.at).toLocaleString("en-GB") : "",
      far_from_stop: r.flagged ? "yes" : "",
    })));

  const exportSummary = () =>
    downloadCsv(`shuttle-summary-${from}-to-${to}.csv`, summary.map((s) => ({
      staff_id: s.staff, name: s.name, rides: s.rode, missed: s.missed, not_riding: s.excused,
    })));

  return (
    <div className="card">
      <div className="row">
        <h2 style={{ margin: 0 }}>Attendance</h2>
        From <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        to <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        <button onClick={load}>Show</button>
        <button className="secondary" disabled={!rows.length} onClick={exportDetail}>Export detail (Excel CSV)</button>
        <button className="secondary" disabled={!rows.length} onClick={exportSummary}>Export summary (Excel CSV)</button>
      </div>
      {loaded && (
        <>
          <p className="muted">{rows.length} passenger-trips.</p>
          <table>
            <thead><tr><th>Staff ID</th><th>Name</th><th>Rides</th><th>Missed</th><th>Not riding</th></tr></thead>
            <tbody>
              {summary.map((s) => (
                <tr key={s.staff}>
                  <td>{s.staff}</td><td>{s.name}</td><td>{s.rode}</td>
                  <td>{s.missed > 0 ? <span className="badge bad">{s.missed}</span> : 0}</td>
                  <td>{s.excused}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
