// Airport Shuttle (from the side menu): pickup time and date, pickup (the airport by default),
// destination, flight details, then NEXT to the trip map to choose the vehicle model.
// The swap button turns it into a trip to the airport.
import React, { useState } from "react";
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView, Platform, Alert, KeyboardAvoidingView } from "../../ui/native";
import { SafeAreaView } from "../../ui/safeArea";
import MaterialCommunityIcons from "../../ui/icons";
import { NotificationBell } from "../../components/NotificationBell";
import { Colors } from "../../theme/colors";
import { useLanguage } from "../../components/LanguageContext";
import { PlacePicker, hasCoords } from "../../components/PlacePicker";
import { PassengerBrandBar, usePassengerBrand } from "../../components/PassengerBrandBar";

let DateTimePickerAndroid = null;
try { DateTimePickerAndroid = require("@react-native-community/datetimepicker").DateTimePickerAndroid || null; } catch { DateTimePickerAndroid = null; }

const GREY = "#9AA5AB";
const MAX_DAYS_AHEAD = 30;
const FLIGHT_MAX = 250;
export const AIRPORT = { address: "Kigali International Airport", latitude: -1.96863, longitude: 30.13945, province: "Kigali City", district: "Kicukiro", village: "" };

// "THU, DEC 24 12:16"
const whenText = (d) =>
  `${d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }).toUpperCase()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

export function ClientAirportShuttleScreen({ navigation }) {
  const { t } = useLanguage();
  const brand = usePassengerBrand();
  const [when, setWhen] = useState(() => new Date());
  const [toAirport, setToAirport] = useState(false);
  const [other, setOther] = useState(null); // the place that is not the airport
  const [flight, setFlight] = useState("");
  const [picking, setPicking] = useState(false);

  const pickup = toAirport ? other : AIRPORT;
  const destination = toAirport ? AIRPORT : other;

  const pickTime = () => {
    if (Platform.OS !== "android" || !DateTimePickerAndroid) return; // other phones choose the model now and book from there
    const today = new Date();
    const last = new Date(); last.setDate(last.getDate() + MAX_DAYS_AHEAD);
    DateTimePickerAndroid.open({
      value: when, mode: "date", minimumDate: today, maximumDate: last,
      onChange: (e, date) => {
        if (e.type !== "set" || !date) return;
        DateTimePickerAndroid.open({
          value: when, mode: "time", is24Hour: false,
          onChange: (e2, time) => {
            if (e2.type !== "set" || !time) return;
            const d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), time.getHours(), time.getMinutes());
            if (d.getTime() < Date.now() - 60000) { Alert.alert(t("Pickup Time and Date"), t("Choose a time from now on.")); return; }
            setWhen(d);
          },
        });
      },
    });
  };

  const next = () => {
    if (!hasCoords(other)) { Alert.alert(t("Airport Shuttle"), toAirport ? t("Choose your pickup place.") : t("Choose your destination.")); return; }
    if (when.getTime() < Date.now() - 60000) { Alert.alert(t("Pickup Time and Date"), t("Choose a time from now on.")); return; }
    // Root stack > drawer > tabs > TripMap.
    navigation.navigate("ClientMain", {
      screen: "ClientHome",
      params: { screen: "TripMap", params: { from: Date.now(), pickup, destination, when: when.toISOString(), flightDetails: flight.trim() } },
    });
  };

  const placeRow = (label, place, isAirport, testID) => (
    <TouchableOpacity onPress={() => (isAirport ? null : setPicking(true))} disabled={isAirport} style={styles.field} accessibilityRole="button" testID={testID}>
      <Text style={styles.label}>{t(label)}</Text>
      <Text style={[styles.value, !place && styles.placeholder]} numberOfLines={2}>
        {place ? (isAirport ? t(place.address) : place.address) : t("Downtown, Kigali")}
      </Text>
    </TouchableOpacity>
  );

  return (
    <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <PassengerBrandBar />
      <SafeAreaView edges={brand ? [] : ["top"]} style={styles.header}>
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headBtn} accessibilityRole="button" accessibilityLabel={t("Back")} testID="shuttle-back">
            <MaterialCommunityIcons name="arrow-left" size={26} color={Colors.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.title}>{t("Airport Shuttle")}</Text>
          {brand ? null : <NotificationBell />}
          <TouchableOpacity onPress={() => setToAirport((v) => !v)} style={[styles.headBtn, styles.right]} accessibilityRole="button" accessibilityLabel={t("Swap pickup and destination")} testID="shuttle-swap">
            <MaterialCommunityIcons name="swap-vertical" size={26} color={Colors.primary} />
          </TouchableOpacity>
        </View>
      </SafeAreaView>

      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <TouchableOpacity onPress={pickTime} style={styles.timeField} accessibilityRole="button" testID="shuttle-time">
          <Text style={styles.label}>{t("Pickup Time and Date")}</Text>
          <Text style={styles.timeValue}>{whenText(when)}</Text>
        </TouchableOpacity>
        {placeRow("Pickup", pickup, !toAirport, "shuttle-pickup")}
        {placeRow("Destination", destination, toAirport, "shuttle-destination")}
        <View style={styles.field}>
          <Text style={styles.label}>{t("Flight Details")}</Text>
          <TextInput
            value={flight}
            onChangeText={(v) => setFlight(v.slice(0, FLIGHT_MAX))}
            placeholder={t("{0} Characters", { 0: FLIGHT_MAX })}
            placeholderTextColor={GREY}
            maxLength={FLIGHT_MAX}
            multiline
            style={styles.input}
            testID="shuttle-flight"
          />
          {flight ? <Text style={styles.count}>{flight.length}/{FLIGHT_MAX}</Text> : null}
        </View>
      </ScrollView>

      <SafeAreaView edges={["bottom"]} style={styles.footer}>
        <TouchableOpacity onPress={next} style={styles.btn} accessibilityRole="button" testID="shuttle-next">
          <Text style={styles.btnText} keepColor>{t("NEXT")}</Text>
        </TouchableOpacity>
      </SafeAreaView>

      <PlacePicker
        visible={picking}
        title={toAirport ? t("Pickup") : t("Destination")}
        start={other}
        confirmLabel="CONFIRM"
        onClose={() => setPicking(false)}
        onPick={(place) => { setOther(place); setPicking(false); }}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: Colors.white },
  header: { backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: "#E6E8E9" },
  headerRow: { flexDirection: "row", alignItems: "center", height: 50, paddingHorizontal: 14 },
  headBtn: { width: 44, height: 44, justifyContent: "center" },
  right: { alignItems: "flex-end" },
  title: { flex: 1, fontSize: 17, fontWeight: "800", color: Colors.textPrimary, marginLeft: 6 },
  body: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 20 },
  timeField: { paddingBottom: 18 },
  timeValue: { fontSize: 16, color: Colors.textPrimary, marginTop: 12, marginLeft: 10 },
  field: { paddingTop: 14, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: "#E6E8E9" },
  label: { fontSize: 14, fontWeight: "700", color: Colors.textPrimary },
  value: { fontSize: 16, color: Colors.textPrimary, marginTop: 12 },
  placeholder: { color: GREY },
  input: { fontSize: 16, color: Colors.textPrimary, marginTop: 6, paddingVertical: 6, minHeight: 36, ...(Platform.OS === "web" ? { outlineStyle: "none" } : null) },
  count: { fontSize: 12, color: GREY, textAlign: "right" },
  footer: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 16, backgroundColor: Colors.white },
  btn: { height: 46, borderRadius: 4, backgroundColor: Colors.primary, alignItems: "center", justifyContent: "center", marginBottom: 12 },
  btnText: { color: Colors.white, fontSize: 15, fontWeight: "800", letterSpacing: 0.4 },
});
