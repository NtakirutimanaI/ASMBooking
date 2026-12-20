import React from "react";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createDrawerNavigator } from "@react-navigation/drawer";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { ClientHomeScreen } from "../screens/client/ClientHomeScreen";
import { ClientBookRideScreen } from "../screens/client/ClientBookRideScreen";
import { ClientMyRidesScreen } from "../screens/client/ClientMyRidesScreen";
import { ClientProfileScreen } from "../screens/client/ClientProfileScreen";
import { ClientWalletScreen } from "../screens/client/ClientWalletScreen";
import { ClientNotificationsScreen } from "../screens/client/ClientNotificationsScreen";
import { ClientPromotionsScreen } from "../screens/client/ClientPromotionsScreen";
import { Colors } from "../theme/colors";
import { radius } from "../theme/colors";
import { TabIcon } from "../components/TabIcon";
import { ClientDrawerContent } from "./ClientDrawerContent";
import { HamburgerButton } from "../components/HamburgerButton";

const Tab = createBottomTabNavigator();
const Drawer = createDrawerNavigator();

function ClientBottomTabs() {
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: Colors.primary,
        tabBarInactiveTintColor: Colors.textLight,
        tabBarStyle: { backgroundColor: "#fff", borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: 4, height: 64 },
        tabBarLabelStyle: { fontSize: 9, fontWeight: "600", marginBottom: 2 },
      }}
    >
      <Tab.Screen
        name="ClientHome"
        component={ClientHomeScreen}
        options={{ tabBarLabel: "Home", tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? "home" : "home-outline"} color={color} size={22} /> }}
      />
      <Tab.Screen
        name="MyRides"
        component={ClientMyRidesScreen}
        options={{ tabBarLabel: "Bookings", tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? "calendar" : "calendar-outline"} color={color} size={22} /> }}
      />
      <Tab.Screen
        name="Wallet"
        component={ClientWalletScreen}
        options={{ tabBarLabel: "Wallet", tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? "wallet" : "wallet-outline"} color={color} size={22} /> }}
      />
      <Tab.Screen
        name="Notifications"
        component={ClientNotificationsScreen}
        options={{ tabBarLabel: "Notifications", tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? "bell" : "bell-outline"} color={color} size={22} /> }}
      />
      <Tab.Screen
        name="Promotions"
        component={ClientPromotionsScreen}
        options={{ tabBarLabel: "Promotions", tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? "gift" : "gift-outline"} color={color} size={22} /> }}
      />
      <Tab.Screen
        name="ClientProfile"
        component={ClientProfileScreen}
        options={{ tabBarLabel: "Profile", tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? "account" : "account-outline"} color={color} size={22} /> }}
      />
      <Tab.Screen
        name="BookRide"
        component={ClientBookRideScreen}
        options={{
          tabBarItemStyle: { display: "none" },
          tabBarLabel: "",
          tabBarIcon: () => null,
        }}
      />
    </Tab.Navigator>
  );
}

export function ClientTabs() {
  return (
    <Drawer.Navigator
      drawerContent={(props) => <ClientDrawerContent {...props} />}
      screenOptions={{
        headerShown: true,
        headerLeft: ({ navigation }) => <HamburgerButton navigation={navigation} />,
        headerStyle: { backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border, elevation: 0, shadowOpacity: 0 },
        headerTitleStyle: { fontSize: 18, fontWeight: "800", color: Colors.textPrimary, flex: 1 },
        headerLeftContainerStyle: { paddingLeft: 8 },
        drawerStyle: { width: 210, backgroundColor: Colors.white },
        drawerActiveBackgroundColor: Colors.lightGrey,
        drawerActiveTintColor: Colors.primary,
        drawerItemStyle: { borderRadius: radius.md, marginVertical: 2 },
        labelStyle: { fontSize: 14, fontWeight: "600", color: Colors.textSecondary },
      }}
    >
      <Drawer.Screen name="ClientHome" component={ClientBottomTabs} />
    </Drawer.Navigator>
  );
}
