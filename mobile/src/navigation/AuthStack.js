import React from "react";
import { createStackNavigator } from "@react-navigation/stack";
import { LoginScreen } from "../screens/auth/LoginScreen";
import { RegisterScreen } from "../screens/auth/RegisterScreen";
import { RoleSelectorScreen } from "../screens/auth/RoleSelectorScreen";
import { OnboardingScreen } from "../screens/auth/OnboardingScreen";
import { WelcomeScreen } from "../screens/auth/WelcomeScreen";
import { ForgotPasswordScreen } from "../screens/auth/ForgotPasswordScreen";
import { DriverRegistrationScreen } from "../screens/driver/DriverRegistrationScreen";
import { themedNavigator } from "../ui/navigation";

const Stack = themedNavigator(createStackNavigator());

export function AuthStack() {
  return (
    <Stack.Navigator initialRouteName="Welcome" screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Welcome" component={WelcomeScreen} />
      <Stack.Screen name="Onboarding" component={OnboardingScreen} />
      <Stack.Screen name="Login" component={LoginScreen} />
      <Stack.Screen name="Register" component={RegisterScreen} />
      <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
      <Stack.Screen name="RoleSelector" component={RoleSelectorScreen} />
      <Stack.Screen name="DriverSignup" component={DriverRegistrationScreen} />
    </Stack.Navigator>
  );
}
