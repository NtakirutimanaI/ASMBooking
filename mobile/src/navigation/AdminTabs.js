import React from "react";
import { createDrawerNavigator } from "@react-navigation/drawer";
import MaterialCommunityIcons from "../ui/icons";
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
  AdminPoliciesModuleScreen,
  AdminBillingModuleScreen,
  AdminVehicleCategoriesModuleScreen,
} from "../screens/admin/AdminSections";
import { AdminDrawerContent } from "./AdminDrawerContent";
import { HamburgerButton } from "../components/HamburgerButton";
import { Colors } from "../theme/colors";
import { radius } from "../theme/colors";
import { themedNavigator } from "../ui/navigation";
import { HomePreferences } from "../components/HomePreferences";

const Drawer = themedNavigator(createDrawerNavigator());

export function AdminTabs() {
  return (
    <Drawer.Navigator
      drawerContent={(props) => <AdminDrawerContent {...props} />}
      screenOptions={{
        headerShown: true,
        headerLeft: () => <HamburgerButton />,
        headerStyle: { backgroundColor: Colors.white, borderBottomWidth: 1, borderBottomColor: Colors.border, elevation: 0, shadowOpacity: 0 },
        headerTitleAlign: "left",
        headerTitleStyle: { fontSize: 18, fontWeight: "800", color: Colors.textPrimary },
        headerLeftContainerStyle: { paddingLeft: 8 },
        drawerStyle: { width: 270, maxWidth: "82%", backgroundColor: Colors.white },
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
          title: "Dashboard",
          drawerLabel: "Dashboard",
          // Language and light/dark buttons: top-right of the admin home screen only.
          headerRight: () => <HomePreferences style={{ marginRight: 12 }} />,
          drawerIcon: ({ color, size }) => <MaterialCommunityIcons name="view-dashboard-outline" size={size || 22} color={color} />,
        }}
      />
      <Drawer.Screen
        name="AdminLiveMap"
        component={AdminLiveMapScreen}
        options={{
          title: "Live Map & Tracking",
          drawerLabel: "Live Map & Tracking",
          drawerIcon: ({ color, size }) => <MaterialCommunityIcons name="map-marker-radius-outline" size={size || 22} color={color} />,
        }}
      />
      <Drawer.Screen
        name="AdminUsers"
        component={AdminUsersScreen}
        options={{
          title: "Passengers",
          drawerLabel: "Passengers",
          drawerIcon: ({ color, size }) => <MaterialCommunityIcons name="account-group-outline" size={size || 22} color={color} />,
        }}
      />
      <Drawer.Screen
        name="AdminDrivers"
        component={AdminDriversScreen}
        options={{
          title: "Drivers & Vehicles",
          drawerLabel: "Drivers & Vehicles",
          drawerIcon: ({ color, size }) => <MaterialCommunityIcons name="truck-outline" size={size || 22} color={color} />,
        }}
      />
      <Drawer.Screen
        name="AdminRides"
        component={AdminRidesScreen}
        options={{
          title: "Bookings & Trips",
          drawerLabel: "Bookings & Trips",
          drawerIcon: ({ color, size }) => <MaterialCommunityIcons name="calendar-outline" size={size || 22} color={color} />,
        }}
      />
      <Drawer.Screen
        name="AdminPayments"
        component={AdminFinanceModuleScreen}
        options={{
          title: "Payments & Finance",
          drawerLabel: "Payments & Finance",
          drawerIcon: ({ color, size }) => <MaterialCommunityIcons name="credit-card-outline" size={size || 22} color={color} />,
        }}
      />
      <Drawer.Screen
        name="AdminVehicleCategories"
        component={AdminVehicleCategoriesModuleScreen}
        options={{
          title: "Vehicle Categories",
          drawerLabel: "Vehicle Categories",
          drawerIcon: ({ color, size }) => <MaterialCommunityIcons name="car-multiple" size={size || 22} color={color} />,
        }}
      />
      <Drawer.Screen
        name="AdminBilling"
        component={AdminBillingModuleScreen}
        options={{
          title: "Billing & Reports",
          drawerLabel: "Billing & Reports",
          drawerIcon: ({ color, size }) => <MaterialCommunityIcons name="receipt-text-outline" size={size || 22} color={color} />,
        }}
      />
      <Drawer.Screen
        name="AdminPricing"
        component={AdminPromotionsModuleScreen}
        options={{
          title: "Pricing & Promotions",
          drawerLabel: "Pricing & Promotions",
          drawerIcon: ({ color, size }) => <MaterialCommunityIcons name="tag-outline" size={size || 22} color={color} />,
        }}
      />
      <Drawer.Screen
        name="AdminSupport"
        component={AdminSupportModuleScreen}
        options={{
          title: "Customer Support",
          drawerLabel: "Customer Support",
          drawerIcon: ({ color, size }) => <MaterialCommunityIcons name="headset" size={size || 22} color={color} />,
        }}
      />
      <Drawer.Screen
        name="AdminNotifications"
        component={AdminNotificationsModuleScreen}
        options={{
          title: "Notifications",
          drawerLabel: "Notifications",
          drawerIcon: ({ color, size }) => <MaterialCommunityIcons name="bell-outline" size={size || 22} color={color} />,
        }}
      />
      <Drawer.Screen
        name="AdminReports"
        component={AdminReportsModuleScreen}
        options={{
          title: "Reports & Analytics",
          drawerLabel: "Reports & Analytics",
          drawerIcon: ({ color, size }) => <MaterialCommunityIcons name="chart-line" size={size || 22} color={color} />,
        }}
      />
      <Drawer.Screen
        name="AdminSecurity"
        component={AdminSecurityModuleScreen}
        options={{
          title: "Security & Permissions",
          drawerLabel: "Security & Permissions",
          drawerIcon: ({ color, size }) => <MaterialCommunityIcons name="shield-lock-outline" size={size || 22} color={color} />,
        }}
      />
      <Drawer.Screen
        name="AdminPolicies"
        component={AdminPoliciesModuleScreen}
        options={{
          title: "Policies & Rules",
          drawerLabel: "Policies & Rules",
          drawerIcon: ({ color, size }) => <MaterialCommunityIcons name="file-document-edit-outline" size={size || 22} color={color} />,
        }}
      />
      <Drawer.Screen
        name="AdminSettings"
        component={AdminSettingsModuleScreen}
        options={{
          title: "System Settings",
          drawerLabel: "System Settings",
          drawerIcon: ({ color, size }) => <MaterialCommunityIcons name="cog-outline" size={size || 22} color={color} />,
        }}
      />
    </Drawer.Navigator>
  );
}