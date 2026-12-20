import React from "react";
import { createDrawerNavigator } from "@react-navigation/drawer";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { AdminDashboardScreen } from "../screens/admin/AdminDashboardScreen";
import { AdminLiveMapScreen } from "../screens/admin/AdminLiveMapScreen";
import { AdminUsersScreen } from "../screens/admin/AdminUsersScreen";
import { AdminDriversScreen } from "../screens/admin/AdminDriversScreen";
import { AdminRidesScreen } from "../screens/admin/AdminRidesScreen";
import {
  AdminFinanceModuleScreen,
  AdminPromotionsModuleScreen,
  AdminSupportModuleScreen,
  AdminNotificationsModuleScreen,
  AdminReportsModuleScreen,
  AdminSecurityModuleScreen,
  AdminSettingsModuleScreen,
} from "../screens/admin/AdminSections";
import { AdminDrawerContent } from "./AdminDrawerContent";
import { HamburgerButton } from "../components/HamburgerButton";
import { Colors } from "../theme/colors";
import { radius } from "../theme/colors";

const Drawer = createDrawerNavigator();

export function AdminTabs() {
  return (
    <Drawer.Navigator
      drawerContent={(props) => <AdminDrawerContent {...props} />}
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
      <Drawer.Screen
        name="AdminDashboard"
        component={AdminDashboardScreen}
        options={{
          drawerLabel: "Dashboard",
          drawerIcon: ({ color, size }) => <MaterialCommunityIcons name="view-dashboard-outline" size={size || 22} color={color} />,
        }}
      />
      <Drawer.Screen
        name="AdminLiveMap"
        component={AdminLiveMapScreen}
        options={{
          drawerLabel: "Live Map & Tracking",
          drawerIcon: ({ color, size }) => <MaterialCommunityIcons name="map-marker-radius-outline" size={size || 22} color={color} />,
        }}
      />
      <Drawer.Screen
        name="AdminUsers"
        component={AdminUsersScreen}
        options={{
          drawerLabel: "Passengers",
          drawerIcon: ({ color, size }) => <MaterialCommunityIcons name="account-group-outline" size={size || 22} color={color} />,
        }}
      />
      <Drawer.Screen
        name="AdminDrivers"
        component={AdminDriversScreen}
        options={{
          drawerLabel: "Drivers & Vehicles",
          drawerIcon: ({ color, size }) => <MaterialCommunityIcons name="truck-outline" size={size || 22} color={color} />,
        }}
      />
      <Drawer.Screen
        name="AdminRides"
        component={AdminRidesScreen}
        options={{
          drawerLabel: "Bookings & Trips",
          drawerIcon: ({ color, size }) => <MaterialCommunityIcons name="calendar-outline" size={size || 22} color={color} />,
        }}
      />
      <Drawer.Screen
        name="AdminPayments"
        component={AdminFinanceModuleScreen}
        options={{
          drawerLabel: "Payments & Finance",
          drawerIcon: ({ color, size }) => <MaterialCommunityIcons name="credit-card-outline" size={size || 22} color={color} />,
        }}
      />
      <Drawer.Screen
        name="AdminPricing"
        component={AdminPromotionsModuleScreen}
        options={{
          drawerLabel: "Pricing & Promotions",
          drawerIcon: ({ color, size }) => <MaterialCommunityIcons name="tag-outline" size={size || 22} color={color} />,
        }}
      />
      <Drawer.Screen
        name="AdminSupport"
        component={AdminSupportModuleScreen}
        options={{
          drawerLabel: "Customer Support",
          drawerIcon: ({ color, size }) => <MaterialCommunityIcons name="headset" size={size || 22} color={color} />,
        }}
      />
      <Drawer.Screen
        name="AdminNotifications"
        component={AdminNotificationsModuleScreen}
        options={{
          drawerLabel: "Notifications",
          drawerIcon: ({ color, size }) => <MaterialCommunityIcons name="bell-outline" size={size || 22} color={color} />,
        }}
      />
      <Drawer.Screen
        name="AdminReports"
        component={AdminReportsModuleScreen}
        options={{
          drawerLabel: "Reports & Analytics",
          drawerIcon: ({ color, size }) => <MaterialCommunityIcons name="chart-line-outline" size={size || 22} color={color} />,
        }}
      />
      <Drawer.Screen
        name="AdminSecurity"
        component={AdminSecurityModuleScreen}
        options={{
          drawerLabel: "Security & Permissions",
          drawerIcon: ({ color, size }) => <MaterialCommunityIcons name="shield-lock-outline" size={size || 22} color={color} />,
        }}
      />
      <Drawer.Screen
        name="AdminSettings"
        component={AdminSettingsModuleScreen}
        options={{
          drawerLabel: "System Settings",
          drawerIcon: ({ color, size }) => <MaterialCommunityIcons name="cog-outline" size={size || 22} color={color} />,
        }}
      />
    </Drawer.Navigator>
  );
}