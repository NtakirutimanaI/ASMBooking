import React from "react";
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
import { DriverEarningsScreen } from "../screens/driver/DriverEarningsScreen";
import { DriverChatScreen } from "../screens/driver/DriverChatScreen";
import { DriverRegistrationScreen } from "../screens/driver/DriverRegistrationScreen";
import { DriverRideRequestsScreen } from "../screens/driver/DriverRideRequestsScreen";
import { DriverTripScreen } from "../screens/driver/DriverTripScreen";

const Stack = createStackNavigator();

function AppContent() {
  const { user, loading } = useAuth();

  if (loading) {
    return <SplashScreen loading />;
  }

  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      {!user ? (
        <Stack.Screen name="Auth" component={AuthStack} />
        ) : user.role === "driver" ? (
        <>
          <Stack.Screen name="DriverMain" component={DriverTabs} />
          <Stack.Screen name="DriverRegistration" component={DriverRegistrationScreen} />
          <Stack.Screen name="DriverRideRequests" component={DriverRideRequestsScreen} />
          <Stack.Screen name="DriverTrip" component={DriverTripScreen} />
          <Stack.Screen name="DriverEarnings" component={DriverEarningsScreen} />
          <Stack.Screen name="DriverChat" component={DriverChatScreen} />
        </>
      ) : user.role === "admin" ? (
        <Stack.Screen name="Admin" component={AdminTabs} />
      ) : (
        <>
          <Stack.Screen name="ClientMain" component={ClientTabs} />
          <Stack.Screen name="ClientSafety" component={ClientSafetyScreen} />
          <Stack.Screen name="ClientChat" component={ClientChatScreen} />
          <Stack.Screen name="ClientScheduled" component={ClientScheduledRidesScreen} />
        </>
      )}
    </Stack.Navigator>
  );
}

export default function RootNavigator() {
  return (
    <AuthProvider>
      <NavigationContainer>
        <AppContent />
      </NavigationContainer>
    </AuthProvider>
  );
}
