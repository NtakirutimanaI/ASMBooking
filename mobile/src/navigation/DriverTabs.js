import React from "react";
import { Text } from "react-native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { DriverHomeScreen } from "../screens/driver/DriverHomeScreen";
import { DriverAvailabilityScreen } from "../screens/driver/DriverAvailabilityScreen";
import { DriverMyRidesScreen } from "../screens/driver/DriverMyRidesScreen";
import { DriverProfileScreen } from "../screens/driver/DriverProfileScreen";
import { Colors } from "../theme/colors";

const Tab = createBottomTabNavigator();

const TabIcon = ({ focused, name }) => <Text style={{ fontSize: 22, marginBottom: 2 }}>{name}</Text>;

export function DriverTabs() {
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: Colors.accent,
        tabBarInactiveTintColor: Colors.textLight,
        tabBarStyle: { backgroundColor: "#fff", borderTopWidth: 1, borderTopColor: Colors.border },
        tabBarLabelStyle: { fontSize: 11, fontWeight: "600" },
      }}
    >
      <Tab.Screen
        name="DriverHome"
        component={DriverHomeScreen}
        options={{ tabBarLabel: "Home", tabBarIcon: ({ focused }) => <TabIcon focused={focused} name={focused ? "🏠" : "🏡"} /> }}
      />
      <Tab.Screen
        name="DriverAvailability"
        component={DriverAvailabilityScreen}
        options={{ tabBarLabel: "Availability", tabBarIcon: ({ focused }) => <TabIcon focused={focused} name={focused ? "🟢" : "⚪"} /> }}
      />
      <Tab.Screen
        name="DriverMyRides"
        component={DriverMyRidesScreen}
        options={{ tabBarLabel: "Rides", tabBarIcon: ({ focused }) => <TabIcon focused={focused} name={focused ? "📋" : "📑"} /> }}
      />
      <Tab.Screen
        name="DriverProfile"
        component={DriverProfileScreen}
        options={{ tabBarLabel: "Profile", tabBarIcon: ({ focused }) => <TabIcon focused={focused} name={focused ? "👤" : "👥"} /> }}
      />
    </Tab.Navigator>
  );
}
