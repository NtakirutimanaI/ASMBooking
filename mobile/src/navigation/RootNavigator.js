import React, { useRef } from "react";
import { NavigationContainer } from "@react-navigation/native";
import { createStackNavigator } from "@react-navigation/stack";
import { AuthProvider, useAuth } from "../context/AuthContext";
import { AuthStack } from "./AuthStack";
import { ClientTabs } from "./ClientTabs";
import { DriverTabs } from "./DriverTabs";
import { AdminTabs } from "./AdminTabs";
import { SplashScreen } from "../components/SplashScreen";
import { ClientSafetyScreen } from "../screens/client/ClientSafetyScreen";
import { ClientChatScreen } from "../screens/client/ClientChatScreen";
import { ClientScheduledRidesScreen } from "../screens/client/ClientScheduledRidesScreen";
import { ClientRideDetailsScreen } from "../screens/client/ClientRideDetailsScreen";
import { DriverEarningsScreen } from "../screens/driver/DriverEarningsScreen";
import { DriverChatScreen } from "../screens/driver/DriverChatScreen";
import { DriverRegistrationScreen } from "../screens/driver/DriverRegistrationScreen";
import { DriverRideRequestsScreen } from "../screens/driver/DriverRideRequestsScreen";
import { DriverTripScreen } from "../screens/driver/DriverTripScreen";
import { DriverApplicationStatusScreen } from "../screens/driver/DriverApplicationStatusScreen";
import { HamburgerButton } from "../components/HamburgerButton";
import { PolicyGate, PoliciesScreen } from "../components/policies/PolicyUI";
import { MyBillsScreen } from "../screens/common/MyBillsScreen";
import { themedNavigator, navigationTheme } from "../ui/navigation";
import { useLanguage } from "../components/LanguageContext";

// Same rule as the server: a driver may work only after an administrator approves the application.
const isApprovedDriver = (u) => u.isVerified === true || u.verificationStatus === "approved";

const Stack = themedNavigator(createStackNavigator());

function AppContent() {
  const { user, loading } = useAuth();

  if (loading) {
    return <SplashScreen loading />;
  }

  const policies = <Stack.Screen name="Policies" component={PoliciesScreen} options={{ title: "Privacy & terms", headerShown: true }} />;
  const bills = <Stack.Screen name="MyBills" component={MyBillsScreen} options={{ title: "Bills & receipts", headerShown: true }} />;
  const nav = (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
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
          <Stack.Screen name="DriverRideRequests" component={DriverRideRequestsScreen} options={{ title: "Ride requests", headerLeft: () => <HamburgerButton />, headerShown: true }} />
          <Stack.Screen name="DriverTrip" component={DriverTripScreen} options={{ title: "Trip", headerLeft: () => <HamburgerButton />, headerShown: true }} />
          <Stack.Screen name="DriverEarnings" component={DriverEarningsScreen} options={{ title: "Earnings", headerLeft: () => <HamburgerButton />, headerShown: true }} />
          <Stack.Screen name="DriverChat" component={DriverChatScreen} options={{ title: "Chat", headerLeft: () => <HamburgerButton />, headerShown: true }} />
          {policies}
          {bills}
        </>
      ) : user.role === "admin" ? (
        <Stack.Screen name="Admin" component={AdminTabs} />
      ) : (
        <>
          <Stack.Screen name="ClientMain" component={ClientTabs} />
          <Stack.Screen name="ClientSafety" component={ClientSafetyScreen} options={{ title: "Safety", headerLeft: () => <HamburgerButton />, headerShown: true }} />
          <Stack.Screen name="ClientChat" component={ClientChatScreen} options={{ title: "Chat", headerLeft: () => <HamburgerButton />, headerShown: true }} />
          <Stack.Screen name="ClientScheduled" component={ClientScheduledRidesScreen} options={{ title: "Scheduled rides", headerLeft: () => <HamburgerButton />, headerShown: true }} />
          <Stack.Screen name="ClientRideDetails" component={ClientRideDetailsScreen} options={{ title: "Ride details", headerLeft: () => <HamburgerButton />, headerShown: true }} />
          <Stack.Screen name="DriverRegistration" component={DriverRegistrationScreen} />
          {policies}
          {bills}
        </>
      )}
    </Stack.Navigator>
  );
  // Passengers and drivers must accept new or updated policies before using the app.
  return user && user.role !== "admin" ? <PolicyGate>{nav}</PolicyGate> : nav;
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
        theme={navigationTheme()}
        initialState={navState.current}
        onStateChange={(state) => { navState.current = state; }}
      >
        <AppContent />
      </NavigationContainer>
    </AuthProvider>
  );
}
