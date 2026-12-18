import React, { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, TouchableOpacity, Alert, ScrollView, TextInput, ActivityIndicator } from "react-native";
import { StatusBar } from "expo-status-bar";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import * as Location from "expo-location";
import { Colors, spacing, radius } from "../../theme/colors";
import { sendSos, shareTripSafety, getTrustedContacts, addTrustedContact, deleteTrustedContact } from "../../services/api";

export function ClientSafetyScreen({ navigation }) {
  const [loading, setLoading] = useState(false);
  const [contacts, setContacts] = useState([]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [relation, setRelation] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await getTrustedContacts();
      setContacts(res.data || []);
    } catch (e) {
      // ignore
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const getCoords = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") return { latitude: null, longitude: null };
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      return { latitude: loc.coords.latitude, longitude: loc.coords.longitude };
    } catch {
      return { latitude: null, longitude: null };
    }
  };

  const onSos = async () => {
    Alert.alert("SOS", "Send an SOS alert to admins (and notify ride participants if a ride is selected)?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Send SOS",
        style: "destructive",
        onPress: async () => {
          setLoading(true);
          try {
            const c = await getCoords();
            await sendSos({ message: "Emergency SOS from DIRECT RIDE app", latitude: c.latitude, longitude: c.longitude });
            Alert.alert("SOS sent", "Your SOS was recorded and admins were notified.");
          } catch (e) {
            Alert.alert("Failed", e.message || "Could not send SOS");
          } finally {
            setLoading(false);
          }
        },
      },
    ]);
  };

  const onShare = async () => {
    setLoading(true);
    try {
      const c = await getCoords();
      await shareTripSafety({ message: "Sharing my live context via DIRECT RIDE (manual share).", latitude: c.latitude, longitude: c.longitude });
      Alert.alert("Trip share recorded", "Trip share event recorded. In production, share via SMS/WhatsApp using your trusted contacts.");
    } catch (e) {
      Alert.alert("Failed", e.message || "Could not record share");
    } finally {
      setLoading(false);
    }
  };

  const addContact = async () => {
    if (!name.trim() || !phone.trim()) { Alert.alert("Missing", "Name and phone are required."); return; }
    try {
      await addTrustedContact({ name: name.trim(), phone: phone.trim(), relation: relation.trim() });
      setName(""); setPhone(""); setRelation("");
      load();
    } catch (e) {
      Alert.alert("Failed", e.message || "Could not add contact");
    }
  };

  const removeContact = async (id) => {
    try { await deleteTrustedContact(id); load(); } catch (e) { Alert.alert("Failed", e.message || "Could not remove"); }
  };

  return (
    <View style={styles.container}>
      <StatusBar style="auto" />
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()}><Text style={styles.back}>Back</Text></TouchableOpacity>
        <Text style={styles.title}>Safety</Text>
        <View style={{ width: 40 }} />
      </View>
      <ScrollView contentContainerStyle={{ padding: spacing.lg }}>
        {loading ? <ActivityIndicator color={Colors.primary} style={{ marginBottom: 12 }} /> : null}
        <TouchableOpacity style={styles.sosBtn} onPress={onSos}>
          <MaterialCommunityIcons name="alert-circle-outline" size={22} color="#fff" style={styles.btnIcon} />
          <Text style={styles.sosText}>SOS (Emergency)</Text>
        </TouchableOpacity>
        <Text style={styles.hint}>Sends an alert to admins with your current location (if permitted).</Text>
        <TouchableOpacity style={styles.shareBtn} onPress={onShare}>
          <MaterialCommunityIcons name="share-variant-outline" size={22} color="#fff" style={styles.btnIcon} />
          <Text style={styles.shareText}>Share trip (record event)</Text>
        </TouchableOpacity>
        <Text style={styles.hint}>Records a share event. Share details with trusted contacts via your phone.</Text>

        <Text style={styles.section}>Trusted contacts</Text>
        {contacts.map((c) => (
          <View key={c._id || c.id} style={styles.contactRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.contactName}>{c.name}</Text>
              <Text style={styles.contactMeta}>{c.phone}{c.relation ? ` • ${c.relation}` : ""}</Text>
            </View>
            <TouchableOpacity onPress={() => removeContact(c._id || c.id)}><Text style={styles.remove}>Remove</Text></TouchableOpacity>
          </View>
        ))}
        <TextInput style={styles.input} placeholder="Contact name" value={name} onChangeText={setName} />
        <TextInput style={styles.input} placeholder="Phone number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
        <TextInput style={styles.input} placeholder="Relation (optional)" value={relation} onChangeText={setRelation} />
        <TouchableOpacity style={styles.addBtn} onPress={addContact}>
          <MaterialCommunityIcons name="account-plus-outline" size={20} color="#fff" style={styles.btnIcon} />
          <Text style={styles.addText}>Add trusted contact</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: spacing.lg, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border },
  back: { color: Colors.primary, fontWeight: "700" },
  title: { fontSize: 18, fontWeight: "800", color: Colors.textPrimary },
  sosBtn: { backgroundColor: "#dc2626", padding: 14, borderRadius: radius.md, alignItems: "center" },
  sosText: { color: "#fff", fontWeight: "800", fontSize: 16 },
  hint: { fontSize: 12, color: Colors.textSecondary, marginTop: 6, marginBottom: 16 },
  shareBtn: { backgroundColor: Colors.primary, padding: 14, borderRadius: radius.md, alignItems: "center" },
  shareText: { color: "#fff", fontWeight: "700" },
  section: { marginTop: 20, fontSize: 16, fontWeight: "800", color: Colors.textPrimary },
  contactRow: { flexDirection: "row", alignItems: "center", paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.border },
  contactName: { fontWeight: "700", color: Colors.textPrimary },
  contactMeta: { fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
  remove: { color: Colors.danger, fontWeight: "700" },
  input: { borderWidth: 1, borderColor: Colors.border, borderRadius: radius.md, padding: 12, marginTop: 10, backgroundColor: "#fff" },
  addBtn: { backgroundColor: "#111827", padding: 12, borderRadius: radius.md, alignItems: "center", marginTop: 12, flexDirection: "row", justifyContent: "center" },
  btnIcon: { marginRight: 8 },
  addText: { color: "#fff", fontWeight: "700" },
});
