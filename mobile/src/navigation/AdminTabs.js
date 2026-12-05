import React from "react";
import { Text } from "react-native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { AdminDashboardScreen } from "../screens/admin/AdminDashboardScreen";
import { AdminUsersScreen } from "../screens/admin/AdminUsersScreen";
import { AdminRidesScreen } from "../screens/admin/AdminRidesScreen";
import { AdminProfileScreen } from "../screens/admin/AdminProfileScreen";
import { Colors } from "../theme/colors";

const Tab = createBottomTabNavigator();

const TabIcon = ({ focused, name }) => <Text style={{ fontSize: 22, marginBottom: 2 }}>{name}</Text>;

export function AdminTabs() {
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: Colors.success,
        tabBarInactiveTintColor: Colors.textLight,
        tabBarStyle: { backgroundColor: "#fff", borderTopWidth: 1, borderTopColor: Colors.border },
        tabBarLabelStyle: { fontSize: 11, fontWeight: "600" },
      }}
    >
      <Tab.Screen
        name="AdminDashboard"
        component={AdminDashboardScreen}
        options={{ tabBarLabel: "Dashboard", tabBarIcon: ({ focused }) => <TabIcon focused={focused} name={focused ? "📊" : "📈"} /> }}
      />
      <Tab.Screen
        name="AdminUsers"
        component={AdminUsersScreen}
        options={{ tabBarLabel: "Users", tabBarIcon: ({ focused }) => <TabIcon focused={focused} name={focused ? "👥" : "👤"} /> }}
      />
      <Tab.Screen
        name="AdminRides"
        component={AdminRidesScreen}
        options={{ tabBarLabel: "Rides", tabBarIcon: ({ focused }) => <TabIcon focused={focused} name={focused ? "🚗" : "🚕"} /> }}
      />
      <Tab.Screen
        name="AdminProfile"
        component={AdminProfileScreen}
        options={{ tabBarLabel: "Profile", tabBarIcon: ({ focused }) => <TabIcon focused={focused} name={focused ? "🛠️" : "🔧"} /> }}
      />
    </Tab.Navigator>
  );
}
