import React from "react";
import { View, Text, Image, TouchableOpacity } from "react-native";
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
import { HamburgerButton } from "../components/HamburgerButton";

const NAVY = "#101C32";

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
        options={{ tabBarLabel: "Trips", tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? "map-marker" : "map-marker-outline"} color={color} size={24} /> }}
      />
      <Tab.Screen
        name="DriverEarnings"
        component={DriverEarningsScreen}
        options={{ tabBarLabel: "Earnings", tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? "cash" : "cash-outline"} color={color} size={24} /> }}
      />
      <Tab.Screen
        name="DriverPerformance"
        component={DriverPerformanceScreen}
        options={{ tabBarLabel: "Performance", tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? "chart-bar" : "chart-bar-outline"} color={color} size={24} /> }}
      />
      <Tab.Screen
        name="DriverProfile"
        component={DriverProfileScreen}
        options={{ tabBarLabel: "Profile", tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? "account" : "account-outline"} color={color} size={24} /> }}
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

const headerOptions = {
  headerShown: true,
  headerTitle: () => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginLeft: 4 }}>
      <Image
        source={require("../../assets/direct_ride.png")}
        style={{ width: 35, height: 40, borderRadius: 8 }}
        resizeMode="contain"
      />
      <View style={{ flexDirection: "column", justifyContent: "center" }}>
        <Text style={{ fontSize: 15, fontWeight: "800", color: Colors.textPrimary, letterSpacing: 0.5 }}>DIRECT RIDE</Text>
        <Text style={{ fontSize: 9, fontWeight: "800", color: Colors.accent, letterSpacing: 1.6, marginTop: 1 }}>DRIVER PARTNER</Text>
      </View>
    </View>
  ),
  headerLeft: ({ navigation }) => <HamburgerButton navigation={navigation} />,
  headerRight: () => (
    <TouchableOpacity
      style={{ paddingHorizontal: 8, paddingVertical: 10 }}
      accessibilityLabel="Notifications"
    >
      <MaterialCommunityIcons name="bell-outline" size={24} color={NAVY} />
    </TouchableOpacity>
  ),
  headerStyle: { backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border, elevation: 0, shadowOpacity: 0 },
  headerTitleStyle: { fontSize: 18, fontWeight: "800", color: Colors.textPrimary, flex: 1 },
  headerLeftContainerStyle: { paddingLeft: 8 },
  drawerStyle: { width: 210, backgroundColor: Colors.white },
  drawerActiveBackgroundColor: Colors.lightGrey,
  drawerActiveTintColor: Colors.primary,
  drawerItemStyle: { borderRadius: radius.md, marginVertical: 2 },
  labelStyle: { fontSize: 14, fontWeight: "600", color: Colors.textSecondary },
};

export function DriverTabs() {
  return (
    <Drawer.Navigator
      drawerContent={(props) => <DriverDrawerContent {...props} />}
      screenOptions={headerOptions}
    >
      <Drawer.Screen
        name="DriverHome"
        component={DriverBottomTabs}
        options={{
          drawerLabel: "Home",
          drawerIcon: ({ color, size }) => <MaterialCommunityIcons name="home-outline" size={size || 22} color={color} />,
        }}
      />
      <Drawer.Screen
        name="DriverMyRides"
        component={DriverMyRidesScreen}
        options={{
          drawerLabel: "My Rides",
          drawerIcon: ({ color, size }) => <MaterialCommunityIcons name="map-marker-outline" size={size || 22} color={color} />,
        }}
      />
      <Drawer.Screen
        name="DriverAvailability"
        component={DriverAvailabilityScreen}
        options={{
          drawerLabel: "Availability",
          drawerIcon: ({ color, size }) => <MaterialCommunityIcons name="calendar-clock-outline" size={size || 22} color={color} />,
        }}
      />
      <Drawer.Screen
        name="DriverEarnings"
        component={DriverEarningsScreen}
        options={{
          drawerLabel: "Earnings",
          drawerIcon: ({ color, size }) => <MaterialCommunityIcons name="cash-outline" size={size || 22} color={color} />,
        }}
      />
      <Drawer.Screen
        name="DriverPerformance"
        component={DriverPerformanceScreen}
        options={{
          drawerLabel: "Performance",
          drawerIcon: ({ color, size }) => <MaterialCommunityIcons name="chart-bar-outline" size={size || 22} color={color} />,
        }}
      />
      <Drawer.Screen
        name="DriverProfile"
        component={DriverProfileScreen}
        options={{
          drawerLabel: "Profile",
          drawerIcon: ({ color, size }) => <MaterialCommunityIcons name="account-outline" size={size || 22} color={color} />,
        }}
      />
    </Drawer.Navigator>
  );
}
