import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Platform,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { requestRide } from "../../services/api";
import { Colors, spacing, radius } from "../../theme/colors";

const PAYMENT_METHODS = ["Cash", "Mobile Money", "Card"];

export function ClientBookRideScreen({ navigation }) {
  const [pickup, setPickup] = useState("Kigali Convention Centre");
  const [dropoff, setDropoff] = useState("");
  const [fare, setFare] = useState("2500");
  const [payment, setPayment] = useState("Cash");
  const [loading, setLoading] = useState(false);

  const handleBook = async () => {
    setLoading(true);
    try {
      await requestRide({
        pickup: { address: pickup, coordinates: [0, 0] },
        dropoff: { address: dropoff, coordinates: [0, 0] },
        fare: parseFloat(fare) || 0,
        distance: 0,
        duration: 0,
        paymentMethod: payment.toLowerCase(),
      });
      navigation.navigate("ClientHome");
    } catch (e) {
      alert("Booking failed: " + e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <StatusBar style="auto" backgroundColor={Colors.white} />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        <View style={styles.header}>
          <TouchableOpacity style={styles.back} onPress={() => navigation.goBack()}>
            <Text style={styles.backText}>‹</Text>
          </TouchableOpacity>
          <Text style={styles.title}>Book a Ride</Text>
        </View>
        <View style={styles.card}>
          <Text style={styles.fieldLabel}>Pickup Location</Text>
          <TextInput style={styles.input} value={pickup} onChangeText={setPickup} placeholder="Current location" />
          <Text style={styles.fieldLabel} style={{ marginTop: 16 }}>Dropoff Location</Text>
          <TextInput style={styles.input} value={dropoff} onChangeText={setDropoff} placeholder="Destination" />
          <Text style={styles.fieldLabel} style={{ marginTop: 16 }}>Estimated Fare (RWF)</Text>
          <TextInput style={styles.input} value={fare} onChangeText={setFare} keyboardType="numeric" placeholder="0" />
          <Text style={styles.fieldLabel} style={{ marginTop: 16 }}>Payment Method</Text>
          <View style={styles.paymentRow}>
            {PAYMENT_METHODS.map((method) => (
              <TouchableOpacity
                key={method}
                style={[styles.paymentOption, payment === method && styles.paymentOptionActive]}
                onPress={() => setPayment(method)}
              >
                <Text style={[styles.paymentText, payment === method && styles.paymentTextActive]}>{method}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <View style={styles.divider} />
          <TouchableOpacity style={styles.bookButton} onPress={handleBook} disabled={loading}>
            {loading ? (
              <Text style={styles.buttonText}>Booking...</Text>
            ) : (
              <Text style={styles.buttonText}>Request Ride</Text>
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  scroll: { flex: 1 },
  scrollContent: { padding: spacing.md },
  header: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: spacing.md,
  },
  back: { padding: 8 },
  backText: { fontSize: 24, color: Colors.textPrimary },
  title: { fontSize: 20, fontWeight: "700", color: Colors.textPrimary, flex: 1 },
  card: { backgroundColor: Colors.white, borderRadius: radius.lg, padding: spacing.lg },
  fieldLabel: { fontSize: 13, fontWeight: "600", color: Colors.textSecondary, marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: radius.md,
    padding: 12,
    fontSize: 16,
    color: Colors.textPrimary,
    marginBottom: 12,
  },
  paymentRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  paymentOption: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  paymentOptionActive: { borderColor: Colors.primary, backgroundColor: "#f0f7ff" },
  paymentText: { fontSize: 13, color: Colors.textSecondary },
  paymentTextActive: { color: Colors.primary, fontWeight: "700" },
  divider: { height: 1, backgroundColor: Colors.divider, marginVertical: spacing.md },
  bookButton: {
    backgroundColor: Colors.primary,
    borderRadius: radius.md,
    padding: 14,
    alignItems: "center",
  },
  buttonText: { color: Colors.white, fontSize: 16, fontWeight: "600" },
});
