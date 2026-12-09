import { useEffect, useMemo, useState } from "react";
import { CircleMarker, MapContainer, TileLayer, Tooltip, useMapEvents } from "react-leaflet";
import { MAP_CENTER, supabase, TILE_URL, today as localToday, type Assignment, type Bus, type Profile, type Route, type RouteStop, type Shift, type Stop } from "../supabase";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function Planning() {
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [buses, setBuses] = useState<Bus[]>([]);
  const [stops, setStops] = useState<Stop[]>([]);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [routeStops, setRouteStops] = useState<RouteStop[]>([]);
  const [people, setPeople] = useState<Profile[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [err, setErr] = useState("");

  const load = async () => {
    const [a, b, c, d, e, f, g] = await Promise.all([
      supabase.from("shifts").select("*").order("start_time"),
      supabase.from("buses").select("*").order("plate"),
      supabase.from("stops").select("*").order("name"),
      supabase.from("routes").select("*").order("name"),
      supabase.from("route_stops").select("*").order("seq"),
      supabase.from("profiles").select("*").eq("active", true).order("full_name"),
      supabase.from("assignments").select("*"),
    ]);
    setShifts((a.data ?? []) as Shift[]);
    setBuses((b.data ?? []) as Bus[]);
    setStops((c.data ?? []) as Stop[]);
    setRoutes((d.data ?? []) as Route[]);
    setRouteStops((e.data ?? []) as RouteStop[]);
    setPeople((f.data ?? []) as Profile[]);
    setAssignments((g.data ?? []) as Assignment[]);
  };
  useEffect(() => { load(); }, []);

  // Runs a write and reloads; shows the database's message if it is refused.
  const run = async (p: PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await p;
    setErr(error ? error.message : "");
    load();
  };

  const props = { shifts, buses, stops, routes, routeStops, people, assignments, run };
  return (
    <>
      {err && <div className="card error">{err}</div>}
      <ShiftsCard {...props} />
      <BusesCard {...props} />
      <StopsCard {...props} />
      <RoutesCard {...props} />
      <AssignmentsCard {...props} />
    </>
  );
}

type P = {
  shifts: Shift[]; buses: Bus[]; stops: Stop[]; routes: Route[]; routeStops: RouteStop[];
  people: Profile[]; assignments: Assignment[];
  run: (p: PromiseLike<{ error: { message: string } | null }>) => Promise<void>;
};

function ShiftsCard({ shifts, run }: P) {
  const [f, setF] = useState({ name: "Day", start_time: "07:30", end_time: "16:00" });
  return (
    <div className="card">
      <h2>Shifts</h2>
      <table>
        <thead><tr><th>Name</th><th>Arrive at plant</th><th>Leave plant</th><th>Days</th><th /></tr></thead>
        <tbody>
          {shifts.map((s) => (
            <tr key={s.id}>
              <td>{s.name}</td>
              <td><input type="time" defaultValue={s.start_time.slice(0, 5)} onBlur={(e) => run(supabase.from("shifts").update({ start_time: e.target.value }).eq("id", s.id))} /></td>
              <td><input type="time" defaultValue={s.end_time.slice(0, 5)} onBlur={(e) => run(supabase.from("shifts").update({ end_time: e.target.value }).eq("id", s.id))} /></td>
              <td className="row">
                {DAYS.map((d, i) => (
                  <label key={d}>
                    <input
                      type="checkbox"
                      checked={s.days_of_week.includes(i)}
                      onChange={(e) =>
                        run(supabase.from("shifts").update({
                          days_of_week: e.target.checked ? [...s.days_of_week, i].sort() : s.days_of_week.filter((x) => x !== i),
                        }).eq("id", s.id))
                      }
                    />
                    {d}
                  </label>
                ))}
              </td>
              <td />
            </tr>
          ))}
        </tbody>
      </table>
      <div className="row" style={{ marginTop: 8 }}>
        <input placeholder="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <input type="time" value={f.start_time} onChange={(e) => setF({ ...f, start_time: e.target.value })} />
        <input type="time" value={f.end_time} onChange={(e) => setF({ ...f, end_time: e.target.value })} />
        <button onClick={() => run(supabase.from("shifts").insert(f))}>Add shift</button>
      </div>
    </div>
  );
}

function BusesCard({ buses, run }: P) {
  const [plate, setPlate] = useState("");
  const [seats, setSeats] = useState(14);
  return (
    <div className="card">
      <h2>Buses ({buses.filter((b) => b.status === "active").length} active)</h2>
      <table>
        <thead><tr><th>Plate</th><th>Seats</th><th>Status</th></tr></thead>
        <tbody>
          {buses.map((b) => (
            <tr key={b.id}>
              <td>{b.plate}</td>
              <td>{b.seats}</td>
              <td>
                <select value={b.status} onChange={(e) => run(supabase.from("buses").update({ status: e.target.value }).eq("id", b.id))}>
                  <option value="active">Active</option>
                  <option value="in_repair">In repair</option>
                  <option value="retired">Retired</option>
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="row" style={{ marginTop: 8 }}>
        <input placeholder="Plate number" value={plate} onChange={(e) => setPlate(e.target.value)} />
        <input type="number" min={1} value={seats} onChange={(e) => setSeats(Number(e.target.value))} style={{ width: 80 }} />
        <button disabled={!plate} onClick={() => { run(supabase.from("buses").insert({ plate, seats })); setPlate(""); }}>Add bus</button>
      </div>
    </div>
  );
}

function ClickToPlace({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onPick(e.latlng.lat, e.latlng.lng) });
  return null;
}

function StopsCard({ stops, run }: P) {
  const [f, setF] = useState<{ name: string; lat: number | null; lng: number | null; is_plant_gate: boolean }>({ name: "", lat: null, lng: null, is_plant_gate: false });
  return (
    <div className="card">
      <h2>Stops</h2>
      <p className="muted">Click the map to place a new stop, name it, then Add. Use pickup points near homes, never exact home addresses.</p>
      <div className="grid2">
        <MapContainer center={MAP_CENTER} zoom={12} className="map" style={{ height: 400 }}>
          <TileLayer url={TILE_URL} attribution="&copy; OpenStreetMap contributors" />
          <ClickToPlace onPick={(lat, lng) => setF((x) => ({ ...x, lat, lng }))} />
          {stops.map((s) => (
            <CircleMarker key={s.id} center={[s.lat, s.lng]} radius={7} pathOptions={{ color: s.is_plant_gate ? "#b42318" : "#0b6e4f" }}>
              <Tooltip>{s.name}</Tooltip>
            </CircleMarker>
          ))}
          {f.lat !== null && f.lng !== null && <CircleMarker center={[f.lat, f.lng]} radius={9} pathOptions={{ color: "#b54708" }} />}
        </MapContainer>
        <div>
          <div className="row">
            <input placeholder="Stop name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            <label><input type="checkbox" checked={f.is_plant_gate} onChange={(e) => setF({ ...f, is_plant_gate: e.target.checked })} /> Plant gate</label>
            <button
              disabled={!f.name || f.lat === null}
              onClick={() => { run(supabase.from("stops").insert(f)); setF({ name: "", lat: null, lng: null, is_plant_gate: false }); }}
            >
              Add stop
            </button>
          </div>
          <table>
            <tbody>
              {stops.map((s) => (
                <tr key={s.id}>
                  <td>{s.name}{s.is_plant_gate && " (gate)"}</td>
                  <td className="muted">{s.lat.toFixed(5)}, {s.lng.toFixed(5)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function RoutesCard({ shifts, buses, stops, routes, routeStops, people, run }: P) {
  const drivers = people.filter((p) => p.role === "driver");
  const [f, setF] = useState({ name: "", direction: "to_plant", shift_id: "", default_bus_id: "", default_driver_id: "" });
  const stopName = (id: string) => stops.find((s) => s.id === id)?.name ?? "?";

  const addStop = async (route: Route, stop_id: string, offset: number) => {
    const list = routeStops.filter((r) => r.route_id === route.id);
    const seq = list.length ? Math.max(...list.map((r) => r.seq)) + 1 : 1;
    await run(supabase.from("route_stops").insert({ route_id: route.id, stop_id, seq, planned_offset_min: offset }));
  };

  const removeStop = (rs: RouteStop) => run(supabase.from("route_stops").delete().eq("route_id", rs.route_id).eq("seq", rs.seq));

  // Builds the evening route from a morning one: same bus and driver, stops reversed, gate first.
  const makeReturn = async (r: Route) => {
    const list = routeStops.filter((x) => x.route_id === r.id).sort((a, b) => b.seq - a.seq);
    const total = Math.max(0, ...list.map((x) => x.planned_offset_min));
    const { data, error } = await supabase.from("routes").insert({
      name: r.name.replace(/morning/i, "evening") + (/morning/i.test(r.name) ? "" : " (return)"),
      direction: "to_home", shift_id: r.shift_id, default_bus_id: r.default_bus_id, default_driver_id: r.default_driver_id,
    }).select().single();
    if (error || !data) return run(Promise.resolve({ error }));
    await run(supabase.from("route_stops").insert(
      list.map((x, i) => ({ route_id: data.id, stop_id: x.stop_id, seq: i + 1, planned_offset_min: total - x.planned_offset_min })),
    ));
  };

  return (
    <div className="card">
      <h2>Routes</h2>
      <p className="muted">Each bus usually has a morning route (homes to plant, gate last) and an evening route (gate first, then homes). Times are minutes after the trip starts.</p>
      {routes.map((r) => {
        const list = routeStops.filter((x) => x.route_id === r.id).sort((a, b) => a.seq - b.seq);
        return (
          <div key={r.id} style={{ borderTop: "1px solid var(--line)", paddingTop: 8, marginTop: 8 }}>
            <div className="row">
              <strong>{r.name}</strong>
              <span className="badge">{r.direction === "to_plant" ? "to plant" : "to home"}</span>
              <select value={r.default_bus_id ?? ""} onChange={(e) => run(supabase.from("routes").update({ default_bus_id: e.target.value || null }).eq("id", r.id))}>
                <option value="">No bus</option>
                {buses.map((b) => <option key={b.id} value={b.id}>{b.plate}</option>)}
              </select>
              <select value={r.default_driver_id ?? ""} onChange={(e) => run(supabase.from("routes").update({ default_driver_id: e.target.value || null }).eq("id", r.id))}>
                <option value="">No driver</option>
                {drivers.map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}
              </select>
              <label>
                <input type="checkbox" checked={r.active} onChange={(e) => run(supabase.from("routes").update({ active: e.target.checked }).eq("id", r.id))} /> Active
              </label>
              {r.direction === "to_plant" && <button className="secondary" onClick={() => makeReturn(r)}>Make evening route</button>}
            </div>
            <ol>
              {list.map((rs) => (
                <li key={rs.seq}>
                  {stopName(rs.stop_id)} <span className="muted">+{rs.planned_offset_min} min</span>{" "}
                  <button className="link" onClick={() => removeStop(rs)}>remove</button>
                </li>
              ))}
            </ol>
            <AddStopRow stops={stops} onAdd={(id, off) => addStop(r, id, off)} />
          </div>
        );
      })}
      <h3>New route</h3>
      <div className="row">
        <input placeholder="Route name, e.g. Bus 1 morning" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <select value={f.direction} onChange={(e) => setF({ ...f, direction: e.target.value })}>
          <option value="to_plant">Morning (to plant)</option>
          <option value="to_home">Evening (to home)</option>
        </select>
        <select value={f.shift_id} onChange={(e) => setF({ ...f, shift_id: e.target.value })}>
          <option value="">Shift…</option>
          {shifts.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <button
          disabled={!f.name || !f.shift_id}
          onClick={() => {
            run(supabase.from("routes").insert({ ...f, default_bus_id: f.default_bus_id || null, default_driver_id: f.default_driver_id || null }));
            setF({ ...f, name: "" });
          }}
        >
          Add route
        </button>
      </div>
    </div>
  );
}

function AddStopRow({ stops, onAdd }: { stops: Stop[]; onAdd: (id: string, offset: number) => void }) {
  const [id, setId] = useState("");
  const [off, setOff] = useState(0);
  return (
    <div className="row">
      <select value={id} onChange={(e) => setId(e.target.value)}>
        <option value="">Add stop…</option>
        {stops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <input type="number" min={0} value={off} onChange={(e) => setOff(Number(e.target.value))} style={{ width: 80 }} /> min
      <button className="secondary" disabled={!id} onClick={() => { onAdd(id, off); setId(""); }}>Add</button>
    </div>
  );
}

function AssignmentsCard({ stops, routes, routeStops, people, assignments, run }: P) {
  const employees = people.filter((p) => p.role === "employee");
  const morning = routes.filter((r) => r.direction === "to_plant" && r.active);
  const evening = routes.filter((r) => r.direction === "to_home" && r.active);
  const stopsOf = (routeId: string) =>
    routeStops.filter((x) => x.route_id === routeId).map((x) => stops.find((s) => s.id === x.stop_id)!).filter((s) => s && !s.is_plant_gate);

  const current = useMemo(() => {
    const m = new Map<string, Assignment>();
    for (const a of assignments) if (!a.valid_to) m.set(`${a.employee_id}:${routes.find((r) => r.id === a.route_id)?.direction}`, a);
    return m;
  }, [assignments, routes]);

  // Changing an assignment ends the old one yesterday and starts the new one today, so history stays correct.
  const assign = async (employee_id: string, direction: string, route_id: string, stop_id: string) => {
    const old = current.get(`${employee_id}:${direction}`);
    const today = localToday();
    if (old) {
      if (old.valid_from >= today) await supabase.from("assignments").delete().eq("id", old.id);
      else {
        const y = new Date(`${today}T12:00:00`);
        y.setDate(y.getDate() - 1);
        await supabase.from("assignments").update({ valid_to: y.toISOString().slice(0, 10) }).eq("id", old.id);
      }
    }
    if (route_id && stop_id) await run(supabase.from("assignments").insert({ employee_id, route_id, stop_id, valid_from: today }));
    else await run(Promise.resolve({ error: null }));
  };

  const cell = (e: Profile, direction: string, list: Route[]) => {
    const a = current.get(`${e.id}:${direction}`);
    return (
      <td className="row">
        <select value={a?.route_id ?? ""} onChange={(ev) => assign(e.id, direction, ev.target.value, stopsOf(ev.target.value)[0]?.id ?? "")}>
          <option value="">Not assigned</option>
          {list.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        {a && (
          <select value={a.stop_id} onChange={(ev) => assign(e.id, direction, a.route_id, ev.target.value)}>
            {stopsOf(a.route_id).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        )}
      </td>
    );
  };

  return (
    <div className="card">
      <h2>Who rides which bus</h2>
      <p className="muted">Changes apply from the next trips created. Use "Create trips from plan" on Today's trips to apply them today.</p>
      <table>
        <thead><tr><th>Employee</th><th>Morning bus and pickup stop</th><th>Evening bus and drop-off stop</th></tr></thead>
        <tbody>
          {employees.map((e) => (
            <tr key={e.id}>
              <td>{e.full_name} <span className="muted">{e.staff_id}</span></td>
              {cell(e, "to_plant", morning)}
              {cell(e, "to_home", evening)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
