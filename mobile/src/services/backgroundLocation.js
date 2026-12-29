// Driver location while the app is in the background (Android foreground service with a
// persistent notification, iOS background updates). Runs only when the driver allowed location
// "all the time" AND is online or on a trip; it stops when both are over, so the GPS is not used
// for nothing. Positions go to the same API as the in-app sharing (PUT /drivers/location).
//
// Needs the installed DIRECT RIDE app (a development or store build): Expo Go cannot run
// background location on Android. There, isBackgroundSupported() is false and the app keeps
// sharing the position while it is open (services/driverLocation.js), as before.
//
// The task must be defined when the JavaScript starts (App.js imports this file), so Android can
// deliver positions even after the screens are gone.
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import Constants from "expo-constants";
import { Platform } from "react-native";
import { updateLocation } from "./api";
import { getToken } from "./storage";

export const BACKGROUND_LOCATION_TASK = "directride-driver-location";
const EXPO_GO = Constants.executionEnvironment === "storeClient";
export const isBackgroundSupported = () => Platform.OS !== "web" && !(EXPO_GO && Platform.OS === "android");

let lastSent = 0;
const MIN_GAP_MS = 9000; // at most one position every ~10 s

if (isBackgroundSupported()) {
  TaskManager.defineTask(BACKGROUND_LOCATION_TASK, async ({ data, error }) => {
    if (error) return;
    const pos = data?.locations?.[data.locations.length - 1];
    if (!pos || Date.now() - lastSent < MIN_GAP_MS) return;
    if (!(await getToken().catch(() => null))) return; // signed out
    const h = Number(pos.coords.heading);
    try {
      await updateLocation({ latitude: pos.coords.latitude, longitude: pos.coords.longitude, ...(Number.isFinite(h) && h >= 0 && h <= 360 ? { heading: h } : {}) });
      lastSent = Date.now();
    } catch { /* no network: the next position is sent */ }
  });
}

// "all the time" (background) and "while using" (foreground) permission, as the phone reports them.
export async function backgroundPermission() {
  try {
    const fg = await Location.getForegroundPermissionsAsync();
    if (!fg.granted) return { granted: false, foreground: fg, background: null };
    if (!isBackgroundSupported()) return { granted: false, foreground: fg, background: null, unsupported: true };
    const bg = await Location.getBackgroundPermissionsAsync();
    return { granted: !!bg.granted, foreground: fg, background: bg };
  } catch {
    return { granted: false, foreground: null, background: null };
  }
}

// AGREE: foreground first, then background. On Android 11+ the phone does not show a question
// for background location: it opens the app's location settings, where the driver picks
// "Allow all the time". The result is read back from the phone (never assumed).
// Returns "granted" | "foreground-denied" | "foreground-blocked" | "background-denied" |
// "background-blocked" | "unsupported".
export async function requestBackgroundLocation() {
  let fg = await Location.getForegroundPermissionsAsync();
  if (!fg.granted) {
    if (fg.canAskAgain === false) return "foreground-blocked";
    fg = await Location.requestForegroundPermissionsAsync();
    if (!fg.granted) return fg.canAskAgain === false ? "foreground-blocked" : "foreground-denied";
  }
  if (!isBackgroundSupported()) return "unsupported";
  let bg = await Location.getBackgroundPermissionsAsync();
  if (bg.granted) return "granted";
  if (bg.canAskAgain === false) return "background-blocked";
  try { bg = await Location.requestBackgroundPermissionsAsync(); } catch { return "unsupported"; }
  if (bg.granted) return "granted";
  return bg.canAskAgain === false ? "background-blocked" : "background-denied";
}

let wanted = false;
let busy = Promise.resolve();
// Called whenever online / trip state changes (services/driverLocation.js). Starts the service
// once (never twice) and stops it when it is not needed.
export function syncBackgroundLocation(shouldRun) {
  wanted = !!shouldRun;
  busy = busy.then(apply, apply);
  return busy;
}
async function apply() {
  if (!isBackgroundSupported()) return;
  let started = false;
  try { started = await Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK); } catch { started = false; }
  if (!wanted) {
    if (started) await Location.stopLocationUpdatesAsync(BACKGROUND_LOCATION_TASK).catch(() => {});
    return;
  }
  if (started) return;
  const perm = await backgroundPermission();
  if (!perm.granted) return; // the in-app sharing still runs while the app is open
  await Location.startLocationUpdatesAsync(BACKGROUND_LOCATION_TASK, {
    accuracy: Location.Accuracy.Balanced, // network + GPS, lighter on the battery than High
    timeInterval: 10000,
    distanceInterval: 25, // metres: a parked car does not send the same point again and again
    deferredUpdatesInterval: 10000,
    pausesUpdatesAutomatically: false,
    activityType: Location.ActivityType.AutomotiveNavigation,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: "DIRECT RIDE",
      notificationBody: "Sharing your location while you are online or on a trip.",
      notificationColor: "#EBBD3D",
      killServiceOnDestroy: false,
    },
  }).catch(() => {});
}

export const stopBackgroundLocation = () => syncBackgroundLocation(false);
