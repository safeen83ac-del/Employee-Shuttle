import Constants from "expo-constants";

type Extra = { supabaseUrl: string; supabaseAnonKey: string; mapTileUrl: string };
const extra = (Constants.expoConfig?.extra ?? {}) as Partial<Extra>;

export const config: Extra = {
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? extra.supabaseUrl ?? "",
  supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? extra.supabaseAnonKey ?? "",
  mapTileUrl: process.env.EXPO_PUBLIC_MAP_TILE_URL ?? extra.mapTileUrl ?? "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
};

// Staff sign in with their staff ID; the backend stores it as a synthetic email.
export const staffEmail = (staffId: string) => `${staffId.trim().toLowerCase()}@staff.shuttle.local`;
