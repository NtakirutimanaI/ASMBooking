import React from "react";
import { View, Text } from "../ui/native";
import { HeaderLogo } from "../components/BrandLogo";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createDrawerNavigator } from "@react-navigation/drawer";
import { getFocusedRouteNameFromRoute } from "@react-navigation/native";
import { ClientHomeScreen } from "../screens/client/ClientHomeScreen";
import { ClientBookRideScreen } from "../screens/client/ClientBookRideScreen";
import { ClientPlanTripScreen } from "../screens/client/ClientPlanTripScreen";
import { ClientServiceBookingScreen } from "../screens/client/ClientServiceBookingScreen";
import { ClientTripMapScreen } from "../screens/client/ClientTripMapScreen";
import { ClientMyRidesScreen } from "../screens/client/ClientMyRidesScreen";
import { ClientWalletScreen } from "../screens/client/ClientWalletScreen";
import { ClientPromotionsScreen } from "../screens/client/ClientPromotionsScreen";
import { Colors } from "../theme/colors";
import { radius } from "../theme/colors";
import { TabIcon } from "../components/TabIcon";
import { ClientDrawerContent } from "./ClientDrawerContent";
import { HamburgerButton } from "../components/HamburgerButton";
import { NotificationBell } from "../components/NotificationBell";
import { themedNavigator } from "../ui/navigation";
import { PassengerBrandBar } from "../components/PassengerBrandBar";

const Tab = themedNavigator(createBottomTabNavigator());
const Drawer = themedNavigator(createDrawerNavigator());

// Opens the sidebar when the menu button on a screen outside the panel
// (Safety, Chat, Trip, ...) brings the user back here.
function ClientBottomTabs({ navigation, route }) {
  const openMenu = route?.params?.openMenu;
  React.useEffect(() => {
    if (openMenu) navigation.openDrawer();
  }, [openMenu, navigation]);

  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: Colors.primary,
        tabBarInactiveTintColor: Colors.textLight,
        // No bottom bar: every page is opened from the sidebar.
        tabBarStyle: { display: "none" },
        tabBarLabelStyle: { fontSize: 9, fontWeight: "600", marginBottom: 2 },
      }}
    >
      <Tab.Screen
        name="ClientHome"
        component={ClientHomeScreen}
        // Home is only the map; the other pages are in the sidebar.
        options={{ tabBarStyle: { display: "none" }, tabBarLabel: "Home", tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? "home" : "home-outline"} color={color} size={22} /> }}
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
        name="Promotions"
        component={ClientPromotionsScreen}
        options={{ tabBarLabel: "Promotions", tabBarIcon: ({ color, focused }) => <TabIcon name={focused ? "gift" : "gift-outline"} color={color} size={22} /> }}
      />
      <Tab.Screen
        name="PlanTrip"
        component={ClientPlanTripScreen}
        // The From / To page has its own back arrow and fills the screen.
        options={{ tabBarStyle: { display: "none" }, tabBarItemStyle: { display: "none" }, tabBarLabel: "", tabBarIcon: () => null }}
      />
      <Tab.Screen
        name="TripMap"
        component={ClientTripMapScreen}
        options={{ tabBarStyle: { display: "none" }, tabBarItemStyle: { display: "none" }, tabBarLabel: "", tabBarIcon: () => null }}
      />
      <Tab.Screen
        name="ServiceBooking"
        component={ClientServiceBookingScreen}
        options={{ tabBarStyle: { display: "none" }, tabBarItemStyle: { display: "none" }, tabBarLabel: "", tabBarIcon: () => null }}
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
        headerLeft: () => <HamburgerButton />,
        headerRight: () => <NotificationBell style={{ marginRight: 8 }} />,
        headerStyle: { backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border, elevation: 0, shadowOpacity: 0 },
        headerTitleAlign: "left",
        headerTitle: ({ children }) => (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <HeaderLogo size={30} />
            <Text style={{ fontSize: 18, fontWeight: "800", color: Colors.textPrimary }} numberOfLines={1}>{children}</Text>
          </View>
        ),
        headerTitleStyle: { fontSize: 18, fontWeight: "800", color: Colors.textPrimary },
        headerLeftContainerStyle: { paddingLeft: 8 },
        drawerStyle: { width: "78%", maxWidth: 340, backgroundColor: Colors.white },
        drawerActiveBackgroundColor: Colors.lightGrey,
        drawerActiveTintColor: Colors.primary,
        drawerItemStyle: { borderRadius: radius.md, marginVertical: 2 },
        labelStyle: { fontSize: 14, fontWeight: "600", color: Colors.textSecondary },
      }}
    >
      <Drawer.Screen
        name="ClientHome"
        component={ClientBottomTabs}
        options={({ route }) => ({
          title: "DIRECT RIDE",
          // Same band as Home on every page: logo, "Welcome back," and the account owner's name.
          header: () => <PassengerBrandBar />,
          // The Home map has its own top bar (menu, logo, language): don't add a second one.
          headerShown: !["ClientHome", "PlanTrip", "TripMap", "ServiceBooking"].includes(getFocusedRouteNameFromRoute(route) ?? "ClientHome"),
        })}
      />
    </Drawer.Navigator>
  );
}
