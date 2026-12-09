import { createClient } from "@supabase/supabase-js";

export const supabase = createClient(import.meta.env.VITE_SUPABASE_URL ?? "", import.meta.env.VITE_SUPABASE_ANON_KEY ?? "");

// Staff sign in with their staff ID; the backend stores it as a synthetic email.
export const staffEmail = (staffId: string) => `${staffId.trim().toLowerCase()}@staff.shuttle.local`;

export type Role = "employee" | "driver" | "dispatcher";
export type Profile = { id: string; full_name: string; staff_id: string; role: Role; phone: string | null; language: "ar" | "en"; active: boolean };
export type Bus = { id: string; plate: string; seats: number; status: string };
export type Stop = { id: string; name: string; description: string | null; is_plant_gate: boolean };
export type Shift = { id: string; name: string; start_time: string; end_time: string; days_of_week: number[] };
export type Route = {
  id: string; name: string; direction: "to_plant" | "to_home"; shift_id: string;
  default_bus_id: string | null; default_driver_id: string | null; active: boolean;
};
export type RouteStop = { route_id: string; stop_id: string; seq: number; planned_offset_min: number };
export type Assignment = { id: string; employee_id: string; route_id: string; stop_id: string; valid_from: string; valid_to: string | null };
export type BoardingStatus = "pending" | "boarded" | "missed" | "excused" | "dropped_off";

// A trip as the driver and employee pages read it.
export type Trip = {
  id: string;
  service_date: string;
  planned_start: string;
  status: "planned" | "active" | "done" | "cancelled";
  current_seq: number;
  route: { id: string; name: string; direction: "to_plant" | "to_home"; route_stops: { seq: number; planned_offset_min: number; stop: Stop }[] };
  bus: { plate: string } | null;
  driver: { full_name: string; phone: string | null } | null;
};
export type Passenger = {
  employee_id: string;
  stop_id: string;
  status: BoardingStatus;
  method: "qr" | "tap" | null;
  employee: { full_name: string; staff_id: string; phone: string | null };
};

export const TRIP_SELECT =
  "id, service_date, planned_start, status, current_seq, bus:buses(plate), driver:profiles!trips_driver_id_fkey(full_name, phone), " +
  "route:routes(id, name, direction, route_stops(seq, planned_offset_min, stop:stops(id, name, description, is_plant_gate)))";

export function sortStops<T extends Trip>(trip: T): T {
  trip.route.route_stops.sort((a, b) => a.seq - b.seq);
  return trip;
}

export async function adminUsers(body: Record<string, unknown>): Promise<{ error?: string; id?: string }> {
  const { data, error } = await supabase.functions.invoke("admin-users", { body });
  if (error) {
    try {
      return await (error as { context: Response }).context.json();
    } catch {
      return { error: error.message };
    }
  }
  return data;
}

// Today's date on this device's clock (the plant's time zone), as YYYY-MM-DD.
export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export const fmtTime = (iso: string | null, lang = "en") =>
  iso ? new Date(iso).toLocaleTimeString(lang === "ar" ? "ar-IQ" : "en-GB", { hour: "2-digit", minute: "2-digit" }) : "";

// WhatsApp chat link for a phone number (digits only, with country code; a leading 0 becomes Iraq's 964).
export function whatsappLink(phone: string | null, text = ""): string | null {
  if (!phone) return null;
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  else if (digits.startsWith("0")) digits = (import.meta.env.VITE_COUNTRY_CODE || "964") + digits.slice(1);
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

export function downloadCsv(name: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]);
  const esc = (v: unknown) => `"${String(v ?? "").replaceAll('"', '""')}"`;
  const csv = "﻿" + [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = name;
  a.click();
}
