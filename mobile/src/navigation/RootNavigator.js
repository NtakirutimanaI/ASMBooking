import React, { useEffect, useRef, useState } from "react";
import { NavigationContainer } from "@react-navigation/native";
import { createStackNavigator } from "@react-navigation/stack";
import { AuthProvider, useAuth } from "../context/AuthContext";
import { AuthStack } from "./AuthStack";
import { HeaderLogo } from "../components/BrandLogo";
import { View, Text } from "../ui/native";
import { Colors } from "../theme/colors";
import { ClientTabs } from "./ClientTabs";
import { DriverTabs } from "./DriverTabs";
import { AdminTabs } from "./AdminTabs";
import { SplashScreen } from "../components/SplashScreen";
import { ClientSafetyScreen } from "../screens/client/ClientSafetyScreen";
import { ClientChatScreen } from "../screens/client/ClientChatScreen";
import { ClientRideDetailsScreen } from "../screens/client/ClientRideDetailsScreen";
import { ClientSettingsScreen } from "../screens/client/ClientSettingsScreen";
import { ClientTripHistoryScreen } from "../screens/client/ClientTripHistoryScreen";
import { ClientAirportShuttleScreen } from "../screens/client/ClientAirportShuttleScreen";
import { ClientNotificationsScreen } from "../screens/client/ClientNotificationsScreen";
import { ClientEditProfileScreen } from "../screens/client/ClientEditProfileScreen";
import { DriverChatScreen } from "../screens/driver/DriverChatScreen";
import { DriverRegistrationScreen } from "../screens/driver/DriverRegistrationScreen";
import { DriverTripScreen } from "../screens/driver/DriverTripScreen";
import { DriverApplicationStatusScreen } from "../screens/driver/DriverApplicationStatusScreen";
import { HamburgerButton } from "../components/HamburgerButton";
import { PolicyGate, PoliciesScreen } from "../components/policies/PolicyUI";
import { MyBillsScreen } from "../screens/common/MyBillsScreen";
import { themedNavigator, navigationTheme } from "../ui/navigation";
import { useLanguage } from "../components/LanguageContext";
import { ChatProvider } from "../context/ChatContext";
import { ChatInboxScreen } from "../screens/common/ChatInboxScreen";
import { ChatRoomScreen } from "../screens/common/ChatRoomScreen";
import { navigationRef } from "./navigationRef";
import { NotificationBell } from "../components/NotificationBell";
import { OfflineBanner } from "../components/OfflineBanner";

// Same rule as the server: a driver may work only after an administrator approves the application.
const isApprovedDriver = (u) => u.isVerified === true || u.verificationStatus === "approved";

// Stack page titles carry the logo, like every other top bar.
const LogoTitle = ({ children }) => (
  <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
    <HeaderLogo size={30} />
    <Text style={{ fontSize: 18, fontWeight: "800", color: Colors.textPrimary }} numberOfLines={1}>{children}</Text>
  </View>
);
const Stack = themedNavigator(createStackNavigator());

function AppContent() {
  const { user, loading } = useAuth();
  // The opening screen stays up briefly when the app starts, even if sign-in is checked at once.
  const [opening, setOpening] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setOpening(false), 2000);
    return () => clearTimeout(t);
  }, []);

  if (loading || opening) {
    return <SplashScreen />;
  }

  const policies = <Stack.Screen name="Policies" component={PoliciesScreen} options={{ title: "Privacy & terms", headerShown: true }} />;
  // Messages (inbox) and a conversation: the same screens for passengers, drivers and administrators.
  const messaging = (
    <>
      <Stack.Screen name="Messages" component={ChatInboxScreen} options={{ title: "Messages", headerShown: true }} />
      <Stack.Screen name="ChatRoom" component={ChatRoomScreen} options={{ headerShown: false }} />
    </>
  );
  const nav = (
    // Passengers and drivers: the notifications bell on the right of every page with a top bar.
    <Stack.Navigator screenOptions={{ headerShown: false, headerTitle: LogoTitle, ...(user && user.role !== "admin" ? { headerRight: () => <NotificationBell style={{ marginRight: 4 }} /> } : null) }}>
      {!user ? (
        <Stack.Screen name="Auth" component={AuthStack} />
      ) : user.role === "driver" && !isApprovedDriver(user) ? (
        <>
          <Stack.Screen name="DriverApplicationStatus" component={DriverApplicationStatusScreen} />
          <Stack.Screen name="DriverRegistration" component={DriverRegistrationScreen} />
          {policies}
        </>
      ) : user.role === "driver" ? (
        <>
          <Stack.Screen name="DriverMain" component={DriverTabs} />
          <Stack.Screen name="DriverRegistration" component={DriverRegistrationScreen} />
          {/* These pages draw their own header (page kit). */}
          <Stack.Screen name="DriverTrip" component={DriverTripScreen} />
          <Stack.Screen name="DriverChat" component={DriverChatScreen} options={{ headerShown: false }} />
          <Stack.Screen name="ClientNotifications" component={ClientNotificationsScreen} />
          {messaging}
          {policies}
          <Stack.Screen name="MyBills" component={MyBillsScreen} />
          {/* Shared with passengers: one Settings and one Safety & support page for both. */}
          <Stack.Screen name="ClientSettings" component={ClientSettingsScreen} />
          <Stack.Screen name="ClientSafety" component={ClientSafetyScreen} />
        </>
      ) : user.role === "admin" ? (
        <>
          <Stack.Screen name="Admin" component={AdminTabs} />
          <Stack.Screen name="ClientNotifications" component={ClientNotificationsScreen} />
          {messaging}
        </>
      ) : (
        <>
          <Stack.Screen name="ClientMain" component={ClientTabs} />
          <Stack.Screen name="ClientSafety" component={ClientSafetyScreen} options={{ headerShown: false }} />
          <Stack.Screen name="ClientChat" component={ClientChatScreen} options={{ headerShown: false }} />
          {messaging}
          <Stack.Screen name="ClientSettings" component={ClientSettingsScreen} options={{ headerShown: false }} />
          <Stack.Screen name="TripHistory" component={ClientTripHistoryScreen} options={{ headerShown: false }} />
          <Stack.Screen name="AirportShuttle" component={ClientAirportShuttleScreen} options={{ headerShown: false }} />
          <Stack.Screen name="ClientNotifications" component={ClientNotificationsScreen} options={{ headerShown: false }} />
          <Stack.Screen name="ClientEditProfile" component={ClientEditProfileScreen} options={{ headerShown: false }} />
          <Stack.Screen name="ClientRideDetails" component={ClientRideDetailsScreen} options={{ title: "Ride details", headerLeft: () => <HamburgerButton />, headerShown: true }} />
          {policies}
          {/* Passengers: the page has its own header (receipts and bills). */}
          <Stack.Screen name="MyBills" component={MyBillsScreen} options={{ headerShown: false }} />
        </>
      )}
    </Stack.Navigator>
  );
  // Passengers and drivers must accept new or updated policies before using the app.
  const gated = user && user.role !== "admin" ? <PolicyGate>{nav}</PolicyGate> : nav;
  // Real-time messaging for the signed-in account (drivers only once approved).
  const chatUser = user && !(user.role === "driver" && !isApprovedDriver(user)) ? user : null;
  return <ChatProvider user={chatUser}>{gated}</ChatProvider>;
}

// Changing the language or light/dark mode rebuilds the screens (key = version) and
// restores the screen the user was on.
export default function RootNavigator() {
  const { version } = useLanguage();
  const navState = useRef(undefined);
  return (
    <AuthProvider>
      <NavigationContainer
        key={version}
        ref={navigationRef}
        theme={navigationTheme()}
        initialState={navState.current}
        onStateChange={(state) => { navState.current = state; }}
      >
        <AppContent />
      </NavigationContainer>
      <OfflineBanner />
    </AuthProvider>
  );
}
