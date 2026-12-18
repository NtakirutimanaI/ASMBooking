import React from "react";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createDrawerNavigator } from "@react-navigation/drawer";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { DriverHomeScreen } from "../screens/driver/DriverHomeScreen";
import { DriverAvailabilityScreen } from "../screens/driver/DriverAvailabilityScreen";
import { DriverMyRidesScreen } from "../screens/driver/DriverMyRidesScreen";
import { DriverEarningsScreen } from "../screens/driver/DriverEarningsScreen";
import { DriverPerformanceScreen } from "../screens/driver/DriverPerformanceScreen";
import { DriverProfileScreen } from "../screens/driver/DriverProfileScreen";
import { Colors } from "../theme/colors";
import { radius } from "../theme/colors";
import { TabIcon } from "../components/TabIcon";
import { DriverDrawerContent } from "./DriverDrawerContent";

const Tab = createBottomTabNavigator();
const Drawer = createDrawerNavigator();

function DriverBottomTabs() {
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: Colors.accent,
        tabBarInactiveTintColor: Colors.textLight,
        tabBarStyle: { backgroundColor: "#fff", borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: 4, height: 60 },
        tabBarLabelStyle: { fontSize: 10, fontWeight: "600", marginBottom: 3 },
      }}
    >
      <Tab.Screen
        name="DriverHome"
        component={DriverHomeScreen}
        options={{ tabBarLabel: "Home", tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? "home" : "home-outline"} color={color} size={24} /> }}
      />
      <Tab.Screen
        name="DriverMyRides"
        component={DriverMyRidesScreen}
        options={{ tabBarLabel: "Trips", tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? "map-marker-path" : "map-marker-path-outline"} color={color} size={24} /> }}
      />
      <Tab.Screen
        name="DriverEarnings"
        component={DriverEarningsScreen}
        options={{ tabBarLabel: "Earnings", tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? "cash-multiple" : "cash-multiple-outline"} color={color} size={24} /> }}
      />
      <Tab.Screen
        name="DriverPerformance"
        component={DriverPerformanceScreen}
        options={{ tabBarLabel: "Performance", tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? "chart-bar" : "chart-bar-outline"} color={color} size={24} /> }}
      />
      <Tab.Screen
        name="DriverProfile"
        component={DriverProfileScreen}
        options={{ tabBarLabel: "Profile", tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? "account-tie" : "account-tie-outline"} color={color} size={24} /> }}
      />
      <Tab.Screen
        name="DriverAvailability"
        component={DriverAvailabilityScreen}
        options={{
          tabBarItemStyle: { display: "none" },
          tabBarLabel: "",
          tabBarIcon: () => null,
        }}
      />
    </Tab.Navigator>
  );
}

export function DriverTabs() {
  return (
    <Drawer.Navigator
      drawerContent={(props) => <DriverDrawerContent {...props} />}
      screenOptions={{
        headerShown: false,
        drawerStyle: { width: 210, backgroundColor: Colors.white },
        drawerActiveBackgroundColor: Colors.lightGrey,
        drawerActiveTintColor: Colors.primary,
        drawerItemStyle: { borderRadius: radius.md, marginVertical: 2 },
        labelStyle: { fontSize: 14, fontWeight: "600", color: Colors.textSecondary },
      }}
    >
      <Drawer.Screen name="DriverHome" component={DriverBottomTabs} />
    </Drawer.Navigator>
  );
}
