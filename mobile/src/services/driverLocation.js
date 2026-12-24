// Driver location for the whole driver app (any page, not only Home): every 10 s while online,
// every minute while offline, so the admin live map shows every car wherever it is.
// Works while the app is open; it does not ask for background location.
import * as Location from "expo-location";
import { updateLocation, getDriverAvailability } from "./api";

let lastSent = 0;
let online = null;

// Home tells this module when the driver goes online or offline.
export const setDriverOnline = (value) => { online = !!value; };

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
