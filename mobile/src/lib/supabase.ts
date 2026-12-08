import "react-native-url-polyfill/auto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient } from "@supabase/supabase-js";
import { AppState } from "react-native";
import { config } from "./config";

export const supabase = createClient(config.supabaseUrl, config.supabaseAnonKey, {
  auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
});

// Refresh the session only while the app is in the foreground.
AppState.addEventListener("change", (state) => {
  if (state === "active") supabase.auth.startAutoRefresh();
  else supabase.auth.stopAutoRefresh();
});

export type Role = "employee" | "driver" | "dispatcher";
export type Profile = { id: string; full_name: string; staff_id: string; role: Role; language: "ar" | "en"; phone: string | null };
export type Stop = { id: string; name: string; lat: number; lng: number; radius_m: number; is_plant_gate: boolean };
export type RouteStop = { seq: number; planned_offset_min: number; stop: Stop };
export type BoardingStatus = "pending" | "boarded" | "missed" | "excused" | "dropped_off";
export type Trip = {
  id: string;
  service_date: string;
  planned_start: string;
  status: "planned" | "active" | "done" | "cancelled";
  current_seq: number;
  route: { id: string; name: string; direction: "to_plant" | "to_home"; route_stops: RouteStop[] };
  bus: { plate: string } | null;
  driver?: { full_name: string; phone: string | null } | null;
};
export type Passenger = {
  employee_id: string;
  stop_id: string;
  status: BoardingStatus;
  method: "qr" | "tap" | null;
  employee: { full_name: string; staff_id: string };
};

export const TRIP_SELECT =
  "id, service_date, planned_start, status, current_seq, bus:buses(plate), driver:profiles!trips_driver_id_fkey(full_name, phone), " +
  "route:routes(id, name, direction, route_stops(seq, planned_offset_min, stop:stops(id, name, lat, lng, radius_m, is_plant_gate)))";

export function sortStops<T extends Trip>(trip: T): T {
  trip.route.route_stops.sort((a, b) => a.seq - b.seq);
  return trip;
}
