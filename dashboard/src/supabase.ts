import { createClient } from "@supabase/supabase-js";

export const supabase = createClient(import.meta.env.VITE_SUPABASE_URL ?? "", import.meta.env.VITE_SUPABASE_ANON_KEY ?? "");
export const TILE_URL: string = import.meta.env.VITE_MAP_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const MAP_CENTER: [number, number] = [
  Number(import.meta.env.VITE_MAP_LAT || 36.19),
  Number(import.meta.env.VITE_MAP_LNG || 44.01),
];

export const staffEmail = (staffId: string) => `${staffId.trim().toLowerCase()}@staff.shuttle.local`;

export type Role = "employee" | "driver" | "dispatcher";
export type Profile = { id: string; full_name: string; staff_id: string; role: Role; phone: string | null; language: string; active: boolean };
export type Bus = { id: string; plate: string; seats: number; status: string };
export type Stop = { id: string; name: string; lat: number; lng: number; radius_m: number; is_plant_gate: boolean };
export type Shift = { id: string; name: string; start_time: string; end_time: string; days_of_week: number[] };
export type Route = {
  id: string; name: string; direction: "to_plant" | "to_home"; shift_id: string;
  default_bus_id: string | null; default_driver_id: string | null; active: boolean;
};
export type RouteStop = { route_id: string; stop_id: string; seq: number; planned_offset_min: number };
export type Assignment = { id: string; employee_id: string; route_id: string; stop_id: string; valid_from: string; valid_to: string | null };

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

export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export const fmtTime = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "";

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
