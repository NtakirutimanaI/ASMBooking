// Choosing a new pickup time for a booked ride. Android: the phone's calendar, then its clock
// (at least 15 minutes ahead, up to 30 days). iPhone: a text box for HH:MM. Calls onPick with
// "YYYY-MM-DD HH:MM" (Android) or "HH:MM" (iPhone); returns false when neither is available.
import { Alert, Platform } from "../ui/native";

let DateTimePickerAndroid = null;
try { DateTimePickerAndroid = require("@react-native-community/datetimepicker").DateTimePickerAndroid || null; } catch { DateTimePickerAndroid = null; }

export const MIN_MINUTES_AHEAD = 15;
export const MAX_DAYS_AHEAD = 30;
const pad = (n) => String(n).padStart(2, "0");

export function pickRideTime(t, onPick, current = "") {
  if (Platform.OS === "android" && DateTimePickerAndroid) {
    const now = new Date();
    const last = new Date(); last.setDate(last.getDate() + MAX_DAYS_AHEAD);
    DateTimePickerAndroid.open({
      value: now, mode: "date", minimumDate: now, maximumDate: last,
      onChange: (e, date) => {
        if (e.type !== "set" || !date) return;
        DateTimePickerAndroid.open({
          value: new Date(Date.now() + 30 * 60000), mode: "time", is24Hour: false,
          onChange: (e2, time) => {
            if (e2.type !== "set" || !time) return;
            const when = new Date(date.getFullYear(), date.getMonth(), date.getDate(), time.getHours(), time.getMinutes());
            if (when.getTime() < Date.now() + (MIN_MINUTES_AHEAD - 1) * 60000) {
              Alert.alert(t("Change time"), t("Choose a time at least {0} minutes from now.", { 0: MIN_MINUTES_AHEAD }));
              return;
            }
            onPick(`${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())} ${pad(when.getHours())}:${pad(when.getMinutes())}`);
          },
        });
      },
    });
    return true;
  }
  if (typeof Alert.prompt === "function") {
    Alert.prompt(t("Change time"), t("New pickup time (HH:MM, e.g. 09:30)"), [
      { text: t("Cancel"), style: "cancel" },
      { text: t("Save"), onPress: (val) => {
        if (!/^\d{2}:\d{2}$/.test(String(val || ""))) { Alert.alert(t("Invalid time"), t("Please use HH:MM format")); return; }
        onPick(val);
      } },
    ], "plain-text", current);
    return true;
  }
  return false;
}

// A booked pickup time as a Date, when it has a date ("2026-12-24 12:16"); otherwise null.
export const scheduledDate = (ride) => {
  const s = String(ride?.scheduledTime || ride?.requestedTime || "");
  if (!/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(s)) return null;
  const d = new Date(s.replace(" ", "T"));
  return Number.isNaN(d.getTime()) ? null : d;
};

// A date and a time between min and max (Dates), for RENT pickup and return. Android: the
// phone's calendar, then its clock. iPhone: a text box for "YYYY-MM-DD HH:MM". Calls onPick
// with a Date; returns false when neither is available.
export function pickDateTime({ t, title, min, max, start, onPick }) {
  const inRange = (d) => {
    if (d.getTime() < min.getTime() - 60000) { Alert.alert(title, t("Choose a time after {0}.", { 0: fmtWhen(min) })); return false; }
    if (d.getTime() > max.getTime()) { Alert.alert(title, t("Choose a time before {0}.", { 0: fmtWhen(max) })); return false; }
    return true;
  };
  const first = start && start.getTime() >= min.getTime() ? start : min;
  if (Platform.OS === "android" && DateTimePickerAndroid) {
    DateTimePickerAndroid.open({
      value: first, mode: "date", minimumDate: min, maximumDate: max,
      onChange: (e, date) => {
        if (e.type !== "set" || !date) return;
        DateTimePickerAndroid.open({
          value: first, mode: "time", is24Hour: false,
          onChange: (e2, time) => {
            if (e2.type !== "set" || !time) return;
            const when = new Date(date.getFullYear(), date.getMonth(), date.getDate(), time.getHours(), time.getMinutes());
            if (inRange(when)) onPick(when);
          },
        });
      },
    });
    return true;
  }
  if (typeof Alert.prompt === "function") {
    Alert.prompt(title, t("Date and time (YYYY-MM-DD HH:MM)"), [
      { text: t("Cancel"), style: "cancel" },
      { text: t("Save"), onPress: (val) => {
        const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(String(val || "").trim());
        if (!m) { Alert.alert(t("Invalid time"), t("Please use YYYY-MM-DD HH:MM format")); return; }
        const when = new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]);
        if (inRange(when)) onPick(when);
      } },
    ], "plain-text", stamp(first));
    return true;
  }
  return false;
}

// "2026-12-24 09:30" for the server.
export const stamp = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
// "Thu 24 Dec, 9:30 AM" for people.
export const fmtWhen = (d) => d.toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
