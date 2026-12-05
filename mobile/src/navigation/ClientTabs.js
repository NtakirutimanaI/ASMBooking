import React from "react";
import { Text } from "react-native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { ClientHomeScreen } from "../screens/client/ClientHomeScreen";
import { ClientBookRideScreen } from "../screens/client/ClientBookRideScreen";
import { ClientMyRidesScreen } from "../screens/client/ClientMyRidesScreen";
import { ClientProfileScreen } from "../screens/client/ClientProfileScreen";
import { Colors } from "../theme/colors";

const Tab = createBottomTabNavigator();

const TabIcon = ({ focused, name }) => <Text style={{ fontSize: 22, marginBottom: 2 }}>{name}</Text>;

export function ClientTabs() {
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: Colors.primary,
        tabBarInactiveTintColor: Colors.textLight,
        tabBarStyle: { backgroundColor: "#fff", borderTopWidth: 1, borderTopColor: Colors.border },
        tabBarLabelStyle: { fontSize: 11, fontWeight: "600" },
      }}
    >
      <Tab.Screen
        name="ClientHome"
        component={ClientHomeScreen}
        options={{ tabBarLabel: "Home", tabBarIcon: ({ focused }) => <TabIcon focused={focused} name={focused ? "🏠" : "🏡"} /> }}
      />
      <Tab.Screen
        name="BookRide"
        component={ClientBookRideScreen}
        options={{ tabBarLabel: "Book", tabBarIcon: ({ focused }) => <TabIcon focused={focused} name={focused ? "🚗" : "🚕"} /> }}
      />
      <Tab.Screen
        name="MyRides"
        component={ClientMyRidesScreen}
        options={{ tabBarLabel: "Rides", tabBarIcon: ({ focused }) => <TabIcon focused={focused} name={focused ? "📋" : "📑"} /> }}
      />
      <Tab.Screen
        name="ClientProfile"
        component={ClientProfileScreen}
        options={{ tabBarLabel: "Profile", tabBarIcon: ({ focused }) => <TabIcon focused={focused} name={focused ? "👤" : "👥"} /> }}
      />
    </Tab.Navigator>
  );
}
