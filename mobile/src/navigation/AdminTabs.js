// Admin panel: a sidebar (AdminDrawerContent) and one page per section, each with the app's
// page header (menu, title, messages and notifications). Titles match the web console.
import React from "react";
import { View, TouchableOpacity } from "../ui/native";
import { createDrawerNavigator } from "@react-navigation/drawer";
import { useNavigation } from "@react-navigation/native";
import MaterialCommunityIcons from "../ui/icons";
import { AdminDashboardScreen } from "../screens/admin/AdminDashboardScreen";
import { AdminLiveMapScreen } from "../screens/admin/AdminLiveMapScreen";
import { AdminUsersScreen } from "../screens/admin/AdminUsersScreen";
import { AdminRidesScreen } from "../screens/admin/AdminRidesScreen";
import { AdminProfileScreen } from "../screens/admin/AdminProfileScreen";
import {
  AdminPromotionsModuleScreen,
  AdminPricingModuleScreen,
  AdminSettingsSecurityModuleScreen,
  AdminNotificationsModuleScreen,
  AdminReportsModuleScreen,
  AdminPoliciesModuleScreen,
  AdminBillingModuleScreen,
  AdminVehicleCategoriesModuleScreen,
} from "../screens/admin/AdminSections";
import { AdminDrawerContent } from "./AdminDrawerContent";
import { PageHeader } from "../components/ui/Kit";
import { NotificationBell } from "../components/NotificationBell";
import { UnreadBadge } from "../components/chat/UnreadBadge";
import { useChat } from "../context/ChatContext";
import { useLanguage } from "../components/LanguageContext";
import { Colors } from "../theme/colors";
import { themedNavigator } from "../ui/navigation";

const Drawer = themedNavigator(createDrawerNavigator());

const PAGES = [
  ["AdminDashboard", AdminDashboardScreen, "Home"],
  ["AdminLiveMap", AdminLiveMapScreen, "Live map"],
  ["AdminRides", AdminRidesScreen, "Trips"],
  ["AdminUsers", AdminUsersScreen, "Users"], // Passengers, Drivers and Admins tabs
  ["AdminVehicleCategories", AdminVehicleCategoriesModuleScreen, "Vehicle categories"],
  ["AdminPricing", AdminPricingModuleScreen, "Pricing & commission"],
  ["AdminPromotions", AdminPromotionsModuleScreen, "Promotions"],
  ["AdminBilling", AdminBillingModuleScreen, "Bills & statements"],
  ["AdminNotifications", AdminNotificationsModuleScreen, "Send notification"], // opened from the bell's Notifications page
  ["AdminReports", AdminReportsModuleScreen, "Reports"],
  ["AdminPolicies", AdminPoliciesModuleScreen, "Policies & rules"],
  ["AdminSettings", AdminSettingsSecurityModuleScreen, "Settings"],
  ["AdminProfile", AdminProfileScreen, "My account"],
];

// Right side of every admin header: messages and notifications, each with its unread count.
// Language and light / dark mode are in Settings.
// light: white icons, for the blue band at the top of the page.
function HeaderActions({ light = false }) {
  const navigation = useNavigation();
  const { unread } = useChat();
  const { t } = useLanguage();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
      <TouchableOpacity onPress={() => navigation.navigate("Messages")} style={{ padding: 8 }} accessibilityRole="button" accessibilityLabel={t("Messages")} testID="admin-header-messages">
        <MaterialCommunityIcons name="message-text-outline" size={light ? 26 : 24} color={light ? Colors.white : Colors.primary} keepColor={light} />
        <UnreadBadge count={unread} style={{ position: "absolute", top: 2, right: 0 }} />
      </TouchableOpacity>
      <NotificationBell color={light ? Colors.white : Colors.primary} size={light ? 27 : undefined} />
    </View>
  );
}

export function AdminTabs() {
  const { t } = useLanguage();
  return (
    <Drawer.Navigator
      drawerContent={(props) => <AdminDrawerContent {...props} />}
      screenOptions={{
        header: ({ options }) => <PageHeader title={options.title} menu bell={false} right={<HeaderActions />} bandActions={<HeaderActions light />} />,
        drawerStyle: { width: 290, maxWidth: "85%", backgroundColor: Colors.white },
      }}
    >
      {PAGES.map(([name, component, title]) => (
        <Drawer.Screen key={name} name={name} component={component} options={{ title: t(title) }} />
      ))}
    </Drawer.Navigator>
  );
}
