import React, { useEffect, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, TextInput, ScrollView, Alert, ActivityIndicator, Image, Platform, Switch } from "react-native";
import { StatusBar } from "expo-status-bar";
import * as ImagePicker from "expo-image-picker";
import { SafeAreaView } from "react-native-safe-area-context";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Colors, spacing, radius } from "../../theme/colors";
import { useAuth } from "../../context/AuthContext";
import { registerDriver, getVerificationStatus, getDriverRides } from "../../services/api";

const STEPS = ["Info", "Documents", "Vehicle", "Review"];

const VEHICLE_CATEGORIES = [
  { key: "car", label: "Car / Sedan", icon: "car" },
  { key: "van", label: "Van / Minibus", icon: "bus" },
  { key: "bike", label: "Bike / Moto", icon: "motorbike" },
  { key: "auto", label: "Auto / Tuk-tuk", icon: "car-hatchback" },
];

export function DriverRegistrationScreen({ navigation }) {
  const { user, setUser } = useAuth();
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState(null);

  const [form, setForm] = useState({
    name: user?.name || "",
    email: user?.email || "",
    phone: user?.phone || "",
    driverCode: "",
    licenseNumber: "",
    nationalId: "",
    vehicleType: "car",
    vehicleModel: "",
    vehicleNumber: "",
    vehicleColor: "",
    serviceCategories: ["car"],
    acceptedTerms: false,
  });

  const [docs, setDocs] = useState({
    profileImage: null,
    licenseImage: null,
    nationalIdImage: null,
    vehicleRegistration: null,
    insurance: null,
    inspectionCertificate: null,
  });

  useEffect(() => {
    (async () => {
      try {
        const res = await getVerificationStatus();
        setStatus(res.data || null);
      } catch {}
      try {
        const rides = await getDriverRides();
        if ((rides.data || []).length > 0) navigation?.navigate("DriverHome");
      } catch {}
    })();
  }, []);

  const update = (k, v) => setForm((p) => ({ ...p, [k]: v }));

  const pickDoc = async (key, opts = {}) => {
    try {
      if (Platform.OS !== "web") {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) { Alert.alert("Permission needed", "Allow photo access to upload documents."); return; }
      }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: false, aspect: [1, 1], quality: 0.8, ...opts });
      if (!result.canceled && result.assets?.[0]) {
        const a = result.assets[0];
        setDocs((p) => ({ ...p, [key]: { uri: a.uri, name: a.fileName || `${key}.jpg`, type: a.mimeType || "image/jpeg" } }));
      }
    } catch (e) { Alert.alert("Upload error", e.message || "Could not open photo library."); }
  };

  const toggleCategory = (key) => {
    setForm((p) => {
      const has = p.serviceCategories.includes(key);
      return { ...p, serviceCategories: has ? p.serviceCategories.filter((c) => c !== key) : [...p.serviceCategories, key] };
    });
  };

  const buildFormData = () => {
    const fd = new FormData();
    const fields = {
      name: form.name, email: form.email, phone: form.phone, driverCode: form.driverCode,
      licenseNumber: form.licenseNumber, nationalId: form.nationalId,
      vehicleType: form.vehicleType, vehicleModel: form.vehicleModel,
      vehicleNumber: form.vehicleNumber, vehicleColor: form.vehicleColor,
      serviceCategories: JSON.stringify(form.serviceCategories),
    };
    Object.entries(fields).forEach(([k, v]) => { if (v !== undefined && v !== "") fd.append(k, v); });
    Object.entries(docs).forEach(([k, v]) => {
      if (v) {
        const name = v.name || `${k}.jpg`;
        const match = /\.(\w+)$/.exec(name);
        const type = v.type || (match ? `image/${match[1].toLowerCase()}` : "image/jpeg");
        fd.append(k, { uri: v.uri, name, type });
      }
    });
    return fd;
  };

  const submit = async () => {
    if (!form.name.trim() || !form.email.trim() || !form.phone.trim()) { Alert.alert("Missing info", "Name, email and phone are required."); return; }
    if (!form.licenseNumber.trim() || !form.vehicleModel.trim() || !form.vehicleNumber.trim()) { Alert.alert("Missing vehicle info", "License number, vehicle model and number are required."); return; }
    if (!form.acceptedTerms) { Alert.alert("Terms", "Please accept the terms to submit."); return; }
    setSubmitting(true);
    try {
      const fd = buildFormData();
      const res = await registerDriver(fd);
      const d = res.data || {};
      setStatus({ verificationStatus: "pending", driverCode: d.driverCode || form.driverCode, rejectionReason: "" });
      Alert.alert("Submitted", "Your application was submitted for verification. Track status in Verification.");
      setStep(3);
    } catch (e) {
      Alert.alert("Submission failed", e.message || "Could not submit application.");
    } finally { setSubmitting(false); }
  };

  const next = () => {
    if (step === 0 && (!form.name.trim() || !form.email.trim() || !form.phone.trim())) { Alert.alert("Missing info", "Name, email and phone are required."); return; }
    if (step === 1 && (!docs.licenseImage || !docs.nationalIdImage)) { Alert.alert("Documents", "Upload your driving licence and national ID."); return; }
    if (step === 2 && (!form.licenseNumber.trim() || !form.vehicleModel.trim() || !form.vehicleNumber.trim())) { Alert.alert("Vehicle", "License, model and number are required."); return; }
    setStep((s) => Math.min(3, s + 1));
  };

  const canBack = step > 0;

  const renderDoc = (key, label, required) => {
    const doc = docs[key];
    return (
      <TouchableOpacity style={[styles.docCard, doc && styles.docCardDone]} onPress={() => pickDoc(key)} activeOpacity={0.85}>
        <View style={styles.docIconWrap}>
          {doc ? <Image source={{ uri: doc.uri }} style={styles.docImg} /> : <MaterialCommunityIcons name="file-document-outline" size={24} color={Colors.primary} />}
        </View>
        <View style={styles.docInfo}>
          <Text style={styles.docLabel}>{label}</Text>
          <Text style={styles.docHint}>{doc ? "Tap to replace" : "Tap to upload"}</Text>
        </View>
        <MaterialCommunityIcons name={doc ? "check-circle" : "cloud-upload-outline"} size={22} color={doc ? Colors.success : Colors.textSecondary} />
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <StatusBar style="auto" />
      <View style={styles.header}>
        <TouchableOpacity onPress={() => (step > 0 ? setStep(step - 1) : navigation?.goBack())}><MaterialCommunityIcons name="chevron-left" size={24} color={Colors.textPrimary} /></TouchableOpacity>
        <Text style={styles.headerTitle}>Driver Registration</Text>
        <View style={{ width: 24 }} />
      </View>
      <View style={styles.stepRow}>
        {STEPS.map((s, i) => (
          <View key={s} style={styles.stepWrap}>
            <View style={[styles.stepDot, i <= step && styles.stepDotActive]}><Text style={[styles.stepNum, i <= step && styles.stepNumActive]}>{i + 1}</Text></View>
            <Text style={[styles.stepLabel, i <= step && styles.stepLabelActive]}>{s}</Text>
          </View>
        ))}
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {status?.verificationStatus === "approved" ? (
          <View style={styles.card}>
            <MaterialCommunityIcons name="check-circle" size={40} color={Colors.success} style={{ alignSelf: "center" }} />
            <Text style={styles.cardTitle}>You are verified!</Text>
            <Text style={styles.cardText}>Your driver account is approved. You can go online and receive bookings.</Text>
            <TouchableOpacity style={styles.primaryBtn} onPress={() => navigation?.navigate("DriverHome")}><Text style={styles.primaryBtnText}>Go to Dashboard</Text></TouchableOpacity>
          </View>
        ) : status?.verificationStatus === "rejected" ? (
          <View style={styles.card}>
            <MaterialCommunityIcons name="alert-circle-outline" size={40} color={Colors.danger} style={{ alignSelf: "center" }} />
            <Text style={styles.cardTitle}>Application rejected</Text>
            <Text style={styles.cardText}>{status.rejectionReason || "Please contact support for more details."}</Text>
            <TouchableOpacity style={styles.primaryBtn} onPress={submit} disabled={submitting}><Text style={styles.primaryBtnText}>{submitting ? <ActivityIndicator color="#fff" /> : "Resubmit Application"}</Text></TouchableOpacity>
          </View>
        ) : (
          <>
            {step === 0 && (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Account information</Text>
                <Text style={styles.label}>Full name</Text>
                <TextInput style={styles.input} value={form.name} onChangeText={(v) => update("name", v)} placeholder="Full name" />
                <Text style={styles.label}>Email</Text>
                <TextInput style={styles.input} value={form.email} onChangeText={(v) => update("email", v)} placeholder="Email" keyboardType="email-address" autoCapitalize="none" />
                <Text style={styles.label}>Phone number</Text>
                <TextInput style={styles.input} value={form.phone} onChangeText={(v) => update("phone", v)} placeholder="Phone" keyboardType="phone-pad" />
                <Text style={styles.label}>Driver code (optional, auto-generated if blank)</Text>
                <TextInput style={styles.input} value={form.driverCode} onChangeText={(v) => update("driverCode", v.toUpperCase())} placeholder="e.g. DRV123" autoCapitalize="characters" />
                <TouchableOpacity style={styles.profilePhoto} onPress={() => pickDoc("profileImage")} activeOpacity={0.85}>
                  {docs.profileImage ? <Image source={{ uri: docs.profileImage.uri }} style={styles.photoImg} /> : (
                    <View style={styles.photoPlaceholder}><MaterialCommunityIcons name="camera-outline" size={28} color={Colors.primary} /><Text style={styles.photoHint}>Upload profile photo</Text></View>
                  )}
                </TouchableOpacity>
              </View>
            )}

            {step === 1 && (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Identity documents</Text>
                <Text style={styles.label}>Driving licence photo</Text>
                {renderDoc("licenseImage", "Driving Licence", true)}
                <Text style={styles.label}>National ID photo</Text>
                {renderDoc("nationalIdImage", "National ID", true)}
                <Text style={styles.note}>Clear, well-lit photos help faster verification.</Text>
              </View>
            )}

            {step === 2 && (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Vehicle documents & details</Text>
                <Text style={styles.label}>Vehicle registration</Text>
                {renderDoc("vehicleRegistration", "Vehicle Registration", true)}
                <Text style={styles.label}>Insurance</Text>
                {renderDoc("insurance", "Insurance Certificate", true)}
                <Text style={styles.label}>Inspection certificate</Text>
                {renderDoc("inspectionCertificate", "Inspection Certificate", true)}
                <Text style={styles.label}>Licence number</Text>
                <TextInput style={styles.input} value={form.licenseNumber} onChangeText={(v) => update("licenseNumber", v)} placeholder="License number" />
                <Text style={styles.label}>National ID number</Text>
                <TextInput style={styles.input} value={form.nationalId} onChangeText={(v) => update("nationalId", v)} placeholder="National ID" />
                <Text style={styles.label}>Vehicle model</Text>
                <TextInput style={styles.input} value={form.vehicleModel} onChangeText={(v) => update("vehicleModel", v)} placeholder="e.g. Toyota Corolla" />
                <Text style={styles.label}>Vehicle number / plate</Text>
                <TextInput style={styles.input} value={form.vehicleNumber} onChangeText={(v) => update("vehicleNumber", v)} placeholder="e.g. RAB 123A" />
                <Text style={styles.label}>Vehicle color</Text>
                <TextInput style={styles.input} value={form.vehicleColor} onChangeText={(v) => update("vehicleColor", v)} placeholder="e.g. White" />
                <Text style={styles.label}>Vehicle category</Text>
                <View style={styles.catGrid}>
                  {VEHICLE_CATEGORIES.map((c) => {
                    const active = form.serviceCategories.includes(c.key);
                    return (
                      <TouchableOpacity key={c.key} style={[styles.catChip, active && styles.catChipActive]} onPress={() => toggleCategory(c.key)}>
                        <MaterialCommunityIcons name={c.icon} size={18} color={active ? "#fff" : Colors.primary} />
                        <Text style={[styles.catText, active && styles.catTextActive]}>{c.label}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <View style={styles.switchRow}>
                  <Text style={styles.switchLabel}>I accept the terms and verification policy</Text>
                  <Switch value={form.acceptedTerms} onValueChange={(v) => update("acceptedTerms", v)} trackColor={{ false: Colors.border, true: Colors.primary }} />
                </View>
              </View>
            )}

            {step === 3 && (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Review & submit</Text>
                <Text style={styles.rowText}><Text style={styles.bold}>Name:</Text> {form.name}</Text>
                <Text style={styles.rowText}><Text style={styles.bold}>Phone:</Text> {form.phone}</Text>
                <Text style={styles.rowText}><Text style={styles.bold}>Email:</Text> {form.email}</Text>
                <Text style={styles.rowText}><Text style={styles.bold}>Vehicle:</Text> {form.vehicleModel} ({form.vehicleNumber})</Text>
                <Text style={styles.rowText}><Text style={styles.bold}>Categories:</Text> {form.serviceCategories.join(", ")}</Text>
                <Text style={styles.rowText}><Text style={styles.bold}>Documents:</Text> {Object.values(docs).filter(Boolean).length} uploaded</Text>
                <TouchableOpacity style={[styles.primaryBtn, submitting && { opacity: 0.7 }]} onPress={submit} disabled={submitting}>
                  {submitting ? <ActivityIndicator color="#fff" /> : <><MaterialCommunityIcons name="send-outline" size={20} color="#fff" style={{ marginRight: 8 }} /><Text style={styles.primaryBtnText}>Submit for Verification</Text></>}
                </TouchableOpacity>
              </View>
            )}
          </>
        )}
      </ScrollView>

      {!(status?.verificationStatus === "approved") && step < 3 && (
        <View style={styles.footer}>
          {canBack && <TouchableOpacity style={styles.secondaryBtn} onPress={() => setStep(step - 1)}><Text style={styles.secondaryText}>Back</Text></TouchableOpacity>}
          <TouchableOpacity style={styles.primaryBtn} onPress={next}><Text style={styles.primaryBtnText}>{step === 2 ? "Review" : "Continue"}</Text></TouchableOpacity>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: spacing.md, backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border },
  headerTitle: { fontSize: 17, fontWeight: "800", color: Colors.textPrimary },
  stepRow: { flexDirection: "row", justifyContent: "space-around", paddingVertical: spacing.md, backgroundColor: Colors.white },
  stepWrap: { alignItems: "center", flex: 1 },
  stepDot: { width: 30, height: 30, borderRadius: 15, backgroundColor: Colors.lightGrey, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: Colors.border },
  stepDotActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  stepNum: { fontSize: 12, fontWeight: "800", color: Colors.textSecondary },
  stepNumActive: { color: "#fff" },
  stepLabel: { fontSize: 10, color: Colors.textSecondary, marginTop: 4 },
  stepLabelActive: { color: Colors.primary, fontWeight: "700" },
  scrollContent: { padding: spacing.md, paddingBottom: 100 },
  card: { backgroundColor: "#fff", borderRadius: radius.lg, padding: spacing.lg, marginBottom: spacing.md },
  cardTitle: { fontSize: 18, fontWeight: "800", color: Colors.textPrimary, marginBottom: 12, textAlign: "center" },
  cardText: { fontSize: 14, color: Colors.textSecondary, marginTop: 8, textAlign: "center", lineHeight: 20 },
  label: { fontSize: 13, color: Colors.textSecondary, marginBottom: 6, fontWeight: "600" },
  input: { borderWidth: 1, borderColor: Colors.border, borderRadius: radius.md, padding: 12, marginBottom: 12, color: Colors.textPrimary, backgroundColor: "#fff" },
  note: { fontSize: 12, color: Colors.textSecondary, marginTop: 8, lineHeight: 18 },
  docCard: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderColor: Colors.border, borderRadius: radius.md, padding: 12, marginBottom: 12, backgroundColor: "#fff" },
  docCardDone: { borderColor: Colors.success, backgroundColor: "#f0fdf4" },
  docIconWrap: { width: 56, height: 56, borderRadius: 12, backgroundColor: Colors.lightGrey, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  docImg: { width: 56, height: 56 },
  docInfo: { flex: 1 },
  docLabel: { fontSize: 14, fontWeight: "700", color: Colors.textPrimary },
  docHint: { fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
  profilePhoto: { alignItems: "center", marginTop: 8, paddingVertical: 12 },
  photoImg: { width: 96, height: 96, borderRadius: 48, backgroundColor: "#e5e7eb" },
  photoPlaceholder: { width: 96, height: 96, borderRadius: 48, backgroundColor: Colors.lightGrey, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: Colors.border, gap: 4 },
  photoHint: { fontSize: 11, color: Colors.primary, fontWeight: "600" },
  catGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  catChip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: Colors.border, backgroundColor: "#fff" },
  catChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  catText: { fontSize: 12, fontWeight: "600", color: Colors.textPrimary },
  catTextActive: { color: "#fff" },
  switchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 12 },
  switchLabel: { fontSize: 13, color: Colors.textPrimary, flex: 1, marginRight: 8 },
  rowText: { fontSize: 14, color: Colors.textPrimary, marginBottom: 6 },
  bold: { fontWeight: "700" },
  footer: { flexDirection: "row", gap: 12, padding: spacing.md, backgroundColor: Colors.white, borderTopWidth: 1, borderTopColor: Colors.border },
  primaryBtn: { backgroundColor: Colors.primary, padding: 14, borderRadius: radius.md, alignItems: "center", justifyContent: "center", flexDirection: "row", flex: 1 },
  primaryBtnText: { color: "#fff", fontWeight: "800", fontSize: 15 },
  secondaryBtn: { padding: 14, borderRadius: radius.md, backgroundColor: Colors.lightGrey, justifyContent: "center", paddingHorizontal: 20 },
  secondaryText: { color: Colors.textPrimary, fontWeight: "700" },
});
