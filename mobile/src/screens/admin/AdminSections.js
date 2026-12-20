import React from "react";
import { AdminSectionScreen } from "./AdminSectionScreen";
import { AdminModuleScreen } from "./AdminModuleScreen";

export function AdminPaymentsScreen() {
  return <AdminSectionScreen title="Payments & Finance" icon="credit-card-outline" description="Review payments, refunds, settlements and finance reports for DIRECT RIDE trips." />;
}

export function AdminPricingScreen() {
  return <AdminSectionScreen title="Pricing & Promotions" icon="tag-outline" description="Manage fare rules, discounts, promo codes and partner promotions." />;
}

export function AdminSupportScreen() {
  return <AdminSectionScreen title="Customer Support" icon="headset" description="Handle passenger and driver support requests, disputes and escalation tickets." />;
}

export function AdminNotificationsScreen() {
  return <AdminSectionScreen title="Notifications" icon="bell-outline" description="Send app, SMS and email notifications to passengers, drivers and admins." />;
}

export function AdminReportsScreen() {
  return <AdminSectionScreen title="Reports & Analytics" icon="chart-line-outline" description="View operational reports, revenue analytics and usage trends for DIRECT RIDE." />;
}

export function AdminSecurityScreen() {
  return <AdminSectionScreen title="Security & Permissions" icon="shield-lock-outline" description="Manage admin roles, access permissions, sessions and security policies." />;
}

export function AdminSettingsScreen() {
  return <AdminSectionScreen title="System Settings" icon="cog-outline" description="Configure app settings, API integrations, notifications and platform preferences." />;
}

export function AdminLiveMapModuleScreen({ navigation, route }) {
  return <AdminModuleScreen navigation={navigation} route={route} moduleKey="liveMap" />;
}
export function AdminPassengersModuleScreen({ navigation, route }) {
  return <AdminModuleScreen navigation={navigation} route={route} moduleKey="passengers" />;
}
export function AdminDriversModuleScreen({ navigation, route }) {
  return <AdminModuleScreen navigation={navigation} route={route} moduleKey="drivers" />;
}
export function AdminBookingsModuleScreen({ navigation, route }) {
  return <AdminModuleScreen navigation={navigation} route={route} moduleKey="bookings" />;
}
export function AdminFinanceModuleScreen({ navigation, route }) {
  return <AdminModuleScreen navigation={navigation} route={route} moduleKey="finance" />;
}
export function AdminPromotionsModuleScreen({ navigation, route }) {
  return <AdminModuleScreen navigation={navigation} route={route} moduleKey="promotions" />;
}
export function AdminSupportModuleScreen({ navigation, route }) {
  return <AdminModuleScreen navigation={navigation} route={route} moduleKey="support" />;
}
export function AdminNotificationsModuleScreen({ navigation, route }) {
  return <AdminModuleScreen navigation={navigation} route={route} moduleKey="notifications" />;
}
export function AdminReportsModuleScreen({ navigation, route }) {
  return <AdminModuleScreen navigation={navigation} route={route} moduleKey="reports" />;
}
export function AdminSecurityModuleScreen({ navigation, route }) {
  return <AdminModuleScreen navigation={navigation} route={route} moduleKey="security" />;
}
export function AdminSettingsModuleScreen({ navigation, route }) {
  return <AdminModuleScreen navigation={navigation} route={route} moduleKey="settings" />;
}