// Background GPS for the driver phone. Runs only between Start trip and End trip.
// This module must be imported at app start (see src/app/_layout.tsx) so the task is defined
// before the operating system wakes the app with new locations.
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { enqueue, flush, type GpsPoint } from "./queue";

export const TRACKING_TASK = "shuttle-bus-tracking";
const ACTIVE_TRIP_KEY = "tracking.activeTrip";

TaskManager.defineTask<{ locations: Location.LocationObject[] }>(TRACKING_TASK, async ({ data, error }) => {
  if (error || !data) return;
  const trip = await AsyncStorage.getItem(ACTIVE_TRIP_KEY);
  if (!trip) return;
  const points: GpsPoint[] = data.locations.map((l) => ({
    t: new Date(l.timestamp).toISOString(),
    lat: l.coords.latitude,
    lng: l.coords.longitude,
    speed: l.coords.speed ?? null,
    heading: l.coords.heading ?? null,
  }));
  await enqueue({ kind: "locations", trip, points });
  await flush();
});

export async function requestTrackingPermissions(): Promise<boolean> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== "granted") return false;
  const bg = await Location.requestBackgroundPermissionsAsync();
  return bg.status === "granted";
}

export async function startTracking(tripId: string, notice: { title: string; body: string }) {
  await AsyncStorage.setItem(ACTIVE_TRIP_KEY, tripId);
  if (await Location.hasStartedLocationUpdatesAsync(TRACKING_TASK)) return;
  await Location.startLocationUpdatesAsync(TRACKING_TASK, {
    accuracy: Location.Accuracy.High,
    timeInterval: 5000, // Android: every 5 s
    distanceInterval: 15, // metres
    activityType: Location.ActivityType.AutomotiveNavigation,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true, // iPhone: blue location pill while tracking
    foregroundService: {
      // Android: permanent notification while the trip runs, so the driver always knows
      notificationTitle: notice.title,
      notificationBody: notice.body,
      notificationColor: "#0B6E4F",
      killServiceOnDestroy: false,
    },
  });
}

export async function stopTracking() {
  await AsyncStorage.removeItem(ACTIVE_TRIP_KEY);
  if (await Location.hasStartedLocationUpdatesAsync(TRACKING_TASK)) {
    await Location.stopLocationUpdatesAsync(TRACKING_TASK);
  }
  await flush();
}

export const activeTrackedTrip = () => AsyncStorage.getItem(ACTIVE_TRIP_KEY);
