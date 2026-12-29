// Driver location for the whole driver app (any page, not only Home): every 10 s while online,
// every minute while offline, so the admin live map shows every car wherever it is.
// This runs while the app is open. When the driver allowed location "all the time" (installed app,
// not Expo Go), services/backgroundLocation.js also shares it in the background while the driver
// is online or on a trip, and stops when both are over.
import * as Location from "expo-location";
import { updateLocation, getDriverAvailability } from "./api";
import { syncBackgroundLocation } from "./backgroundLocation";

let lastSent = 0;
let online = null;
let onTrip = false;
const syncBackground = () => syncBackgroundLocation(!!online || onTrip).catch(() => {});

// Home tells this module when the driver goes online or offline, and when a trip is active.
export const setDriverOnline = (value) => { online = !!value; syncBackground(); };
export const setDriverOnTrip = (value) => { onTrip = !!value; syncBackground(); };
// After "Allow all the time" was given (Background Location notice): start if needed.
export const refreshBackgroundLocation = () => syncBackground();

export async function sendDriverLocation(body) {
  await updateLocation(body);
  lastSent = Date.now();
}

export function startDriverLocationSharing() {
  getDriverAvailability().then((r) => { if (online === null) online = !!r?.data?.isOnline; }).catch(() => {});
  const tick = async () => {
    const every = online ? 10000 : 60000;
    if (Date.now() - lastSent < every - 1000) return; // Home sent recently
    try {
      const permission = await Location.getForegroundPermissionsAsync();
      if (!permission.granted) return;
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const h = Number(pos.coords.heading);
      await sendDriverLocation({ latitude: pos.coords.latitude, longitude: pos.coords.longitude, ...(Number.isFinite(h) && h >= 0 && h <= 360 ? { heading: h } : {}) });
    } catch { /* offline, no permission or not approved yet: try again on the next tick */ }
  };
  tick();
  const timer = setInterval(tick, 10000);
  return () => clearInterval(timer);
}
