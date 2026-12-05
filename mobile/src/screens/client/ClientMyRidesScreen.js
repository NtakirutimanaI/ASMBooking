import React from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  Platform,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { Colors, spacing, radius } from "../../theme/colors";
import { MOCK_RIDES } from "../../data/mockData";

export function ClientMyRidesScreen({ navigation }) {
  return (
    <View style={styles.container}>
      <StatusBar style="auto" backgroundColor={Colors.white} />
      <View style={styles.header}>
        <TouchableOpacity style={styles.back} onPress={() => navigation.goBack()}>
          <Text style={styles.backText}>‹</Text>
        </TouchableOpacity>
        <Text style={styles.title}>My Rides</Text>
      </View>
      <FlatList
        contentContainerStyle={{ paddingHorizontal: spacing.md, paddingBottom: 20 }}
        data={MOCK_RIDES}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <TouchableOpacity style={styles.rideCard} onPress={() => navigation.navigate("RideDetail", { ride: item })}>
            <View style={styles.rideLeft}>
              <Text style={styles.rideRoute}>{item.pickup} → {item.dropoff}</Text>
              <Text style={styles.rideMeta}>{item.date} • {item.distance}</Text>
            </View>
            <View style={styles.rideRight}>
              <Text style={[styles.ridePrice, { color: item.status === "completed" ? Colors.success : Colors.primary }]}>{item.fare} RWF</Text>
              <Text style={[styles.rideStatus, { color: item.status === "completed" ? Colors.success : Colors.accentDark }]}>{item.status}</Text>
            </View>
          </TouchableOpacity>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  header: {
    flexDirection: "row",
    alignItems: "center",
    padding: spacing.lg,
    backgroundColor: Colors.white,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  back: { padding: 8 },
  backText: { fontSize: 24, color: Colors.textPrimary },
  title: { fontSize: 20, fontWeight: "700", color: Colors.textPrimary, flex: 1 },
  rideCard: {
    backgroundColor: Colors.white,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    elevation: 1,
    shadowColor: Colors.shadow,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
  },
  rideLeft: { flex: 1 },
  rideRoute: { fontSize: 14, fontWeight: "600", color: Colors.textPrimary },
  rideMeta: { fontSize: 12, color: Colors.textSecondary, marginTop: 2 },
  rideRight: { alignItems: "flex-end" },
  ridePrice: { fontSize: 16, fontWeight: "700" },
  rideStatus: { fontSize: 11, fontWeight: "600", marginTop: 4, textTransform: "uppercase" },
});
