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
import { MOCK_ALL_USERS } from "../../data/mockData";

export function AdminUsersScreen({ navigation }) {
  return (
    <View style={styles.container}>
      <StatusBar style="auto" backgroundColor={Colors.white} />
      <View style={styles.header}>
        <TouchableOpacity style={styles.back} onPress={() => navigation.goBack()}>
          <Text style={styles.backText}>‹</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Manage Users</Text>
      </View>
      <FlatList
        contentContainerStyle={{ paddingHorizontal: spacing.md, paddingBottom: 20 }}
        data={MOCK_ALL_USERS}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <TouchableOpacity style={styles.userCard}>
            <View style={styles.userInfo}>
              <Text style={styles.userName}>{item.name}</Text>
              <Text style={styles.userEmail}>{item.email}</Text>
            </View>
            <View style={styles.userRight}>
              <Text style={[styles.roleBadge, { backgroundColor: item.role === "admin" ? Colors.primary : item.role === "driver" ? Colors.success : Colors.accentDark }]}>{item.role}</Text>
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
  userCard: {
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
  userInfo: { flex: 1 },
  userName: { fontSize: 15, fontWeight: "600", color: Colors.textPrimary },
  userEmail: { fontSize: 13, color: Colors.textSecondary },
  userRight: { alignItems: "flex-end" },
  roleBadge: {
    fontSize: 11,
    fontWeight: "700",
    color: Colors.white,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.sm,
    textTransform: "uppercase",
  },
});
