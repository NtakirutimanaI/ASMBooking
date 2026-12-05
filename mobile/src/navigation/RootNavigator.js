import React, { useEffect, useState } from "react";
import { NavigationContainer } from "@react-navigation/native";
import { createStackNavigator } from "@react-navigation/stack";
import { AuthProvider, useAuth } from "../context/AuthContext";
import { AuthStack } from "./AuthStack";
import { ClientTabs } from "./ClientTabs";
import { DriverTabs } from "./DriverTabs";
import { AdminTabs } from "./AdminTabs";

const Stack = createStackNavigator();

function AppContent() {
  const { user } = useAuth();

  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      {!user ? (
        <Stack.Screen name="Auth" component={AuthStack} />
      ) : user.role === "driver" ? (
        <>
          <Stack.Screen name="Driver" component={DriverTabs} />
        </>
      ) : user.role === "admin" ? (
        <>
          <Stack.Screen name="Admin" component={AdminTabs} />
        </>
      ) : (
        <>
          <Stack.Screen name="Client" component={ClientTabs} />
        </>
      )}
    </Stack.Navigator>
  );
}

export default function RootNavigator() {
  const [initialized, setInitialized] = useState(false);

  useEffect(() => {
    setInitialized(true);
  }, []);

  if (!initialized) return null;

  return (
    <AuthProvider>
      <NavigationContainer>
        <AppContent />
      </NavigationContainer>
    </AuthProvider>
  );
}
