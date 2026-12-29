// Waiting time and parking fees on one trip. The driver (canEdit) times stops and adds parking
// fees with a receipt photo; the passenger sees the same clocks and charges. Amounts come from
// the server (ride.liveCharges while the trip runs, ride.extraCharges once it is finished).
import React, { useEffect, useState } from "react";
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert, ActivityIndicator, Image, Linking, Platform } from "../ui/native";
import * as ImagePicker from "expo-image-picker";
import MaterialCommunityIcons from "../ui/icons";
import { waitStop, addParkingFee, removeParkingFee, getRideCharges, getParkingPlaces } from "../services/api";

const GREEN = "#16A34A";
const NAVY = "#101C32";
const MUTED = "#64748B";
const BORDER = "#E2E8F0";
const AMBER = "#D97706";
const RED = "#DC2626";
const ACTIVE = ["accepted", "arrived", "picked_up", "in_progress"];

const rwf = (n) => `${Math.round(Number(n) || 0).toLocaleString()} RWF`;
const clock = (since, now) => {
  const s = Math.max(0, Math.floor((now - new Date(since).getTime()) / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
};
const ask = (title, message, label, onYes) => {
  if (Platform.OS === "web") { if (window.confirm(`${title}\n\n${message}`)) onYes(); return; }
  Alert.alert(title, message, [{ text: "Cancel", style: "cancel" }, { text: label, onPress: onYes }]);
};

const pickReceipt = async (camera) => {
  const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) { Alert.alert("Permission needed", camera ? "Allow the camera to photograph the receipt." : "Allow access to photos to add the receipt."); return null; }
  const r = camera
    ? await ImagePicker.launchCameraAsync({ quality: 0.6 })
    : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.6 });
  if (r.canceled || !r.assets?.[0]) return null;
  const a = r.assets[0];
  return { uri: a.uri, name: a.fileName || undefined, type: a.mimeType || undefined };
};

export function TripChargesCard({ ride, canEdit = false, onRide }) {
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState("");
  const [form, setForm] = useState(null);
  const [receipts, setReceipts] = useState({});
  const [places, setPlaces] = useState(null); // { places, allowOther } for the driver
  const [picking, setPicking] = useState(false);
  const status = ride?.status;
  const policy = ride?.chargePolicy || {};
  const c = ride?.liveCharges || ride?.extraCharges || null;
  const running = c?.pickupWaiting?.running || c?.stopWaiting?.running;
  const rideId = String(ride?._id || ride?.id || "");
  const fees = ride?.parkingFees || [];

  // Clock ticks every second while a wait is running; amounts refresh from the server.
  useEffect(() => {
    if (!running) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [running]);

  // Receipt links (signed, short-lived) for the parking fees.
  useEffect(() => {
    if (!rideId || !fees.some((e) => e.hasReceipt)) return;
    getRideCharges(rideId).then((r) => {
      const map = {};
      (r.data?.parkingFees || []).forEach((e) => { if (e.receiptUrl) map[e._id] = e.receiptUrl; });
      setReceipts(map);
    }).catch(() => {});
  }, [rideId, fees.length, fees.filter((e) => e.status === "removed").length]);

  // Parking is open from arrival at pickup and, after "Arrived at destination", until the passenger pays.
  const parkingOpen = ["arrived", "picked_up", "in_progress"].includes(status)
    || (status === "completed" && !ride?.settledAt && !["paid", "processing"].includes(ride?.paymentStatus));
  useEffect(() => {
    if (!canEdit || !policy.parking?.enabled || !parkingOpen || places) return;
    getParkingPlaces().then((r) => setPlaces(r.data || { places: [], allowOther: false })).catch(() => setPlaces({ places: [], allowOther: true }));
  }, [canEdit, policy.parking?.enabled, parkingOpen, places]);

  const pickupOn = !!(policy.pickupWaiting?.enabled && policy.pickupWaiting?.feePerMinute > 0) || !!c?.pickupWaiting?.fee;
  const stopOn = !!(policy.stopWaiting?.enabled && policy.stopWaiting?.feePerMinute > 0) || !!c?.stopWaiting?.fee;
  const parkingOn = !!policy.parking?.enabled || fees.length > 0;
  const driverWaiting = canEdit && status === "in_progress";
  if (!ride || (!pickupOn && !stopOn && !parkingOn && !driverWaiting)) return null;
  if (!ACTIVE.includes(status) && !(c && c.total > 0) && !fees.length && !(canEdit && parkingOpen && parkingOn)) return null;

  const run = async (key, fn) => {
    setBusy(key);
    try { const r = await fn(); if (r?.data) onRide?.(r.data); return true; }
    catch (e) { Alert.alert("Could not save", e.message || "Please try again."); return false; }
    finally { setBusy(""); }
  };
  const openStop = !!c?.stopWaiting?.running;
  const pw = c?.pickupWaiting;
  const sw = c?.stopWaiting;
  const pk = policy.parking || {};
  const canParking = canEdit && policy.parking?.enabled && parkingOpen;
  const activeFees = fees.filter((e) => e.status !== "removed");

  const saveParking = async () => {
    const amount = Number(String(form.amount).replace(/[^\d]/g, ""));
    if (!amount) { Alert.alert("Parking fee", "Enter the amount you paid (RWF)."); return; }
    if (pk.receiptRequiredAbove > 0 && amount > pk.receiptRequiredAbove && !form.receipt) {
      Alert.alert("Receipt needed", `Add a photo of the receipt for amounts above ${rwf(pk.receiptRequiredAbove)}.`); return;
    }
    const ok = await run("parking", () => addParkingFee(rideId, { amount, note: form.note.trim(), receipt: form.receipt }));
    if (ok) { setForm(null); setPicking(false); }
  };

  return (
    <View style={s.card}>
      <View style={s.head}>
        <MaterialCommunityIcons name="timer-sand" size={20} color={NAVY} />
        <Text style={s.title}>Waiting & parking</Text>
        {c ? <Text style={s.total}>{rwf(c.total)}</Text> : null}
      </View>

      {pickupOn ? (
        <View style={s.row}>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>Waiting at pickup</Text>
            <Text style={s.meta}>
              {policy.pickupWaiting ? `${policy.pickupWaiting.freeMinutes} min free, then ${rwf(policy.pickupWaiting.feePerMinute)}/min` : ""}
              {pw && (pw.minutes || pw.running) ? ` · waited ${pw.minutes} min` : ""}
            </Text>
          </View>
          {pw?.running && pw.since ? <Text style={s.clock}>{clock(pw.since, now)}</Text> : null}
          <Text style={s.amount}>{rwf(pw?.fee)}</Text>
        </View>
      ) : null}

      {stopOn ? (
        <View style={s.row}>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>Waiting at stops</Text>
            <Text style={s.meta}>
              {policy.stopWaiting ? `${policy.stopWaiting.freeMinutes} min free per stop, then ${rwf(policy.stopWaiting.feePerMinute)}/min` : ""}
              {sw?.stops ? ` · ${sw.stops} stop${sw.stops === 1 ? "" : "s"}, ${sw.minutes} min` : ""}
            </Text>
          </View>
          {openStop && sw.since ? <Text style={s.clock}>{clock(sw.since, now)}</Text> : null}
          <Text style={s.amount}>{rwf(sw?.fee)}</Text>
        </View>
      ) : null}
      {driverWaiting && !stopOn ? (
        <View style={[s.btn, { backgroundColor: "#CBD5E1" }]}>
          <MaterialCommunityIcons name="pause-circle-outline" size={18} color="#fff" />
          <Text style={s.btnText}>Waiting fees are off (set by DIRECT RIDE)</Text>
        </View>
      ) : null}
      {driverWaiting && stopOn ? (
        <TouchableOpacity testID="wait-stop" style={[s.btn, { backgroundColor: openStop ? RED : AMBER }]} disabled={!!busy}
          onPress={() => (openStop
            ? run("wait", () => waitStop(rideId, "end"))
            : ask("Start waiting", `Time reserved for the passenger's other activities. ${policy.stopWaiting.freeMinutes} min free, then ${rwf(policy.stopWaiting.feePerMinute)} per minute, added to the fare.`, "Start", () => run("wait", () => waitStop(rideId, "start"))))}>
          {busy === "wait" ? <ActivityIndicator color="#fff" size="small" /> : (
            <>
              <MaterialCommunityIcons name={openStop ? "stop-circle-outline" : "pause-circle-outline"} size={18} color="#fff" />
              <Text style={s.btnText}>{openStop ? "End waiting and continue" : "Start waiting (waiting fees)"}</Text>
            </>
          )}
        </TouchableOpacity>
      ) : null}

      {parkingOn ? (
        <View style={[s.row, { borderBottomWidth: activeFees.length || fees.length ? 0 : 1 }]}>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>Parking</Text>
            <Text style={s.meta}>Paid by the driver, added to the fare at cost{pk.maxPerTrip ? ` (up to ${rwf(pk.maxPerTrip)})` : ""}</Text>
          </View>
          <Text style={s.amount}>{rwf(c?.parking?.fee)}</Text>
        </View>
      ) : null}
      {fees.map((e) => (
        <View key={e._id} style={s.fee}>
          <MaterialCommunityIcons name="parking" size={16} color={e.status === "removed" ? MUTED : NAVY} />
          <Text style={[s.feeText, e.status === "removed" && s.removed]} numberOfLines={2}>
            {rwf(e.amount)}{e.note ? ` · ${e.note}` : ""}{e.status === "removed" ? ` · removed${e.removedReason ? `: ${e.removedReason}` : ""}` : ""}
          </Text>
          {receipts[e._id] ? <TouchableOpacity onPress={() => Linking.openURL(receipts[e._id])}><Text style={s.link}>Receipt</Text></TouchableOpacity> : null}
          {e.airport ? <MaterialCommunityIcons name="airplane" size={16} color={AMBER} /> : null}
          {canEdit && e.status !== "removed" && parkingOpen ? (
            <TouchableOpacity accessibilityLabel="Remove parking fee" disabled={!!busy}
              onPress={() => ask("Remove parking fee", `Remove ${rwf(e.amount)} from this trip?`, "Remove", () => run(`rm-${e._id}`, () => removeParkingFee(rideId, e._id)))}>
              <MaterialCommunityIcons name="trash-can-outline" size={18} color={RED} />
            </TouchableOpacity>
          ) : null}
        </View>
      ))}

      {canParking && !form && !picking && activeFees.length < (pk.maxEntries || 5) ? (
        <TouchableOpacity testID="parking-add" style={[s.btn, s.btnOutline]} onPress={() => setPicking(true)}>
          <MaterialCommunityIcons name="plus" size={18} color={GREEN} />
          <Text style={[s.btnText, { color: GREEN }]}>Add parking fee</Text>
        </TouchableOpacity>
      ) : null}
      {picking && !form ? (
        <View style={s.form}>
          <Text style={s.label}>Where did you park?</Text>
          {!places ? <ActivityIndicator color={GREEN} /> : null}
          {(places?.places || []).map((p) => (
            <TouchableOpacity key={p.id} style={s.place} disabled={!!busy} testID={`parking-place-${p.id}`}
              onPress={() => ask("Add parking", `${p.name}: ${rwf(p.fee)} will be added to the fare.`, "Add", async () => { if (await run("parking", () => addParkingFee(rideId, { placeId: p.id }))) setPicking(false); })}>
              <MaterialCommunityIcons name={p.airport ? "airplane" : "parking"} size={20} color={p.airport ? AMBER : NAVY} />
              <Text style={s.placeName} numberOfLines={2}>{p.name}</Text>
              <Text style={s.amount}>{rwf(p.fee)}</Text>
            </TouchableOpacity>
          ))}
          {places && !places.places?.length && !places.allowOther ? <Text style={s.meta}>No parking places are priced yet. Ask DIRECT RIDE to set them.</Text> : null}
          {places?.allowOther ? (
            <TouchableOpacity style={[s.btn, s.btnOutline, { marginTop: 0 }]} onPress={() => setForm({ amount: "", note: "", receipt: null })} testID="parking-other">
              <Text style={[s.btnText, { color: NAVY }]}>Another place (enter the amount)</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity onPress={() => setPicking(false)}><Text style={[s.meta, { textAlign: "center", fontWeight: "700" }]}>Cancel</Text></TouchableOpacity>
        </View>
      ) : null}
      {form ? (
        <View style={s.form}>
          <TextInput style={s.input} value={form.amount} onChangeText={(v) => setForm({ ...form, amount: v })} placeholder="Amount paid (RWF), e.g. 500" keyboardType="number-pad" testID="parking-amount" />
          <TextInput style={s.input} value={form.note} onChangeText={(v) => setForm({ ...form, note: v })} placeholder="Where (optional), e.g. Kigali Heights parking" maxLength={120} />
          <View style={s.photoRow}>
            {form.receipt ? <Image source={{ uri: form.receipt.uri }} style={s.thumb} /> : null}
            <TouchableOpacity style={s.photoBtn} onPress={async () => { const r = await pickReceipt(Platform.OS !== "web"); if (r) setForm((f) => ({ ...f, receipt: r })); }}>
              <MaterialCommunityIcons name="camera-outline" size={18} color={NAVY} />
              <Text style={s.photoText}>{form.receipt ? "Retake" : "Receipt photo"}</Text>
            </TouchableOpacity>
            {Platform.OS !== "web" ? (
              <TouchableOpacity style={s.photoBtn} onPress={async () => { const r = await pickReceipt(false); if (r) setForm((f) => ({ ...f, receipt: r })); }}>
                <MaterialCommunityIcons name="image-outline" size={18} color={NAVY} />
                <Text style={s.photoText}>Gallery</Text>
              </TouchableOpacity>
            ) : null}
          </View>
          {pk.receiptRequiredAbove > 0 ? <Text style={s.meta}>A receipt photo is needed above {rwf(pk.receiptRequiredAbove)}.</Text> : null}
          <View style={s.formActions}>
            <TouchableOpacity style={[s.btn, { flex: 1, marginTop: 0 }]} disabled={busy === "parking"} onPress={saveParking} testID="parking-save">
              {busy === "parking" ? <ActivityIndicator color="#fff" size="small" /> : <Text style={s.btnText}>Add to fare</Text>}
            </TouchableOpacity>
            <TouchableOpacity style={[s.btn, s.btnOutline, { flex: 1, marginTop: 0 }]} onPress={() => setForm(null)}>
              <Text style={[s.btnText, { color: MUTED }]}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      {ride.prepaid && ride.paymentStatus !== "paid" ? (
        <Text style={s.note}>{rwf(ride.prepaid.amount)} was paid before these charges. Balance due: {rwf(Math.max(0, Number(ride.fare || 0) - Number(ride.prepaid.amount || 0) - Number(ride.prepaid.discount || 0)))}.</Text>
      ) : ACTIVE.includes(status) ? (
        <Text style={s.note}>Waiting and parking fees are added to the trip fare (charged per kilometre) when the trip ends.</Text>
      ) : canEdit && parkingOpen ? (
        <Text style={s.note}>Add any parking now: the passenger pays it with the fare.</Text>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: "#FFFFFF", borderRadius: 14, borderWidth: 1, borderColor: BORDER, padding: 14, marginBottom: 12 },
  head: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 },
  title: { flex: 1, fontSize: 15, fontWeight: "800", color: NAVY },
  total: { fontSize: 15, fontWeight: "800", color: GREEN },
  row: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#F1F5F9" },
  label: { fontSize: 13, fontWeight: "700", color: NAVY },
  meta: { fontSize: 11, color: MUTED, marginTop: 2 },
  clock: { fontSize: 14, fontWeight: "800", color: AMBER, fontVariant: ["tabular-nums"] },
  amount: { fontSize: 13, fontWeight: "800", color: NAVY, minWidth: 70, textAlign: "right" },
  fee: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6, paddingLeft: 6 },
  feeText: { flex: 1, fontSize: 12, color: NAVY },
  removed: { color: MUTED, textDecorationLine: "line-through" },
  link: { fontSize: 12, fontWeight: "700", color: "#1D4ED8" },
  btn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: GREEN, borderRadius: 10, paddingVertical: 11, marginTop: 8 },
  btnOutline: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: BORDER },
  btnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 13 },
  form: { marginTop: 8, gap: 8 },
  input: { borderWidth: 1, borderColor: BORDER, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: NAVY, backgroundColor: "#FFFFFF" },
  photoRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  thumb: { width: 44, height: 44, borderRadius: 8, backgroundColor: "#F1F5F9" },
  photoBtn: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderColor: BORDER, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8 },
  photoText: { fontSize: 12, fontWeight: "700", color: NAVY },
  formActions: { flexDirection: "row", gap: 8 },
  place: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderColor: BORDER, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 11 },
  placeName: { flex: 1, fontSize: 14, fontWeight: "700", color: NAVY },
  note: { fontSize: 11, color: MUTED, marginTop: 8 },
});
