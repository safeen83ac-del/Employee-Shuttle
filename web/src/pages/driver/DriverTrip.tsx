import { useEffect, useMemo, useState } from "react";
import { departStop, endTrip, loadTrip, qrBoard, reportIssue, startTrip, tapBoard, useDriverTrip } from "../../lib/driverStore";
import { useT } from "../../lib/i18n";
import { parsePayload } from "../../lib/qr";
import { whatsappLink } from "../../lib/supabase";
import Scanner from "./Scanner";

const tone = (s: string) => (s === "boarded" || s === "dropped_off" ? "good" : s === "missed" ? "bad" : s === "excused" ? "warn" : "");

export default function DriverTrip({ id, back }: { id: string; back: () => void }) {
  const { t } = useT();
  const dt = useDriverTrip(id);
  const [loaded, setLoaded] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanMsg, setScanMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    loadTrip(id).finally(() => setLoaded(true));
  }, [id]);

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

  if (!dt) return loaded ? <p className="muted">{t("common.noTrips")}</p> : null;

  const status = dt.trip.status;
  const canBoard = status === "active" && (toPlant || isFirst);

  const onScan = (data: string) => {
    const parsed = parsePayload(data);
    if (!parsed) return setScanMsg({ ok: false, text: t("driver.invalidQr") });
    const r = qrBoard(id, parsed.employeeId, parsed.code);
    if (r.ok) setScanMsg({ ok: true, text: t("driver.scanned", { name: r.name }) });
    else setScanMsg({ ok: false, text: r.reason === "not_on_trip" ? t("driver.notOnTrip") : t("driver.invalidQr") });
  };

  const onDepart = () => {
    if (!current) return;
    const notIn = here.filter((p) => p.status === "pending").length;
    if ((toPlant || isFirst) && notIn > 0 && !confirm(t("driver.confirmDepart", { n: notIn }))) return;
    setScanning(false);
    setScanMsg(null);
    departStop(id, current.seq);
  };

  const onEnd = () => {
    if (!confirm(t("driver.confirmEnd"))) return;
    endTrip(id);
    back();
  };

  return (
    <div className="stack">
      <button className="link" onClick={back}>‹ {t("common.back")}</button>
      <div className="row spread">
        <h2>{toPlant ? t("common.morning") : t("common.evening")} · {dt.trip.route.name}</h2>
        <span className={`badge ${status === "active" ? "good" : ""}`}>{t(`status.${status}`)}</span>
      </div>

      {status === "planned" && <button className="big" onClick={() => startTrip(id)}>{t("driver.startTrip")}</button>}

      {status === "active" && current && (
        <div className="card stack">
          <span className="muted">{t("driver.currentStop")} · {t("driver.stop", { n: current.seq })}</span>
          <strong className="big">{current.stop.name}</strong>
          {current.stop.description && <span className="muted">{current.stop.description}</span>}

          {canBoard && (
            <>
              <button className="big" onClick={() => { setScanning(!scanning); setScanMsg(null); }}>
                {scanning ? t("driver.stopScan") : t("driver.scanQr")}
              </button>
              {scanning && <Scanner onCode={onScan} />}
              {scanMsg && <div className={`scanmsg ${scanMsg.ok ? "ok" : "bad"}`}>{scanMsg.text}</div>}
              <span className="muted">{t("driver.tapToBoard")}</span>
            </>
          )}

          {here.length === 0 && <span className="muted">{t("driver.noPassengers")}</span>}
          {here.map((p) => (
            <div key={p.employee_id} className="person">
              <button className="plain" disabled={!canBoard} onClick={() => tapBoard(id, p.employee_id)}>
                <span>{p.employee.full_name}</span>
                <span className="muted"> {p.employee.staff_id}</span>
              </button>
              <span className={`badge ${tone(p.status)}`}>{t(`boarding.${p.status}`)}</span>
              {whatsappLink(p.employee.phone) && (
                <a className="wa" href={whatsappLink(p.employee.phone)!} target="_blank" rel="noreferrer" aria-label="WhatsApp">WhatsApp</a>
              )}
            </div>
          ))}
          <button className="secondary big" onClick={onDepart}>{t("driver.departStop")}</button>
        </div>
      )}

      {status === "active" && !current && <p className="muted">{t("driver.allStopsDone")}</p>}

      {status === "active" && (
        <>
          <button className={current ? "secondary" : "big"} onClick={onEnd}>{t("driver.endTrip")}</button>
          <div className="row">
            <button className="secondary grow" onClick={() => { reportIssue(id, "delay", null); alert(t("driver.sent")); }}>
              {t("driver.reportDelay")}
            </button>
            <button className="danger grow" onClick={() => { if (confirm(t("driver.sosConfirm"))) { reportIssue(id, "sos", null); alert(t("driver.sent")); } }}>
              {t("driver.sos")}
            </button>
          </div>
        </>
      )}

      <div className="card">
        {stops.map((rs) => {
          const done = rs.seq <= dt.trip.current_seq;
          const count = dt.passengers.filter((p) => p.stop_id === rs.stop.id).length;
          return (
            <div key={rs.seq} className="row spread" style={{ padding: "4px 0" }}>
              <span style={done ? { color: "var(--muted)", textDecoration: "line-through" } : undefined}>{rs.seq}. {rs.stop.name}</span>
              {count > 0 && <span className="muted">{count}</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
