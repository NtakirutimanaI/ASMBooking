// Driver panel: the sidebar only, like the passenger panel. Each page draws its own header
// (menu, title, notifications bell) with the page kit.
import React from "react";
import { createDrawerNavigator } from "@react-navigation/drawer";
import { DriverHomeScreen } from "../screens/driver/DriverHomeScreen";
import { DriverAvailabilityScreen } from "../screens/driver/DriverAvailabilityScreen";
import { DriverMyRidesScreen } from "../screens/driver/DriverMyRidesScreen";
import { DriverEarningsScreen } from "../screens/driver/DriverEarningsScreen";
import { DriverPerformanceScreen } from "../screens/driver/DriverPerformanceScreen";
import { DriverProfileScreen } from "../screens/driver/DriverProfileScreen";
import { Colors } from "../theme/colors";
import { DriverDrawerContent } from "./DriverDrawerContent";
import { themedNavigator } from "../ui/navigation";
import { startDriverLocationSharing } from "../services/driverLocation";
import { DriverSetup } from "../components/DriverSetup";

const Drawer = themedNavigator(createDrawerNavigator());

// Home also opens the sidebar when the menu button on a page outside the panel
// (Trip, Messages, ...) brings the driver back here.
function DriverHome({ navigation, route }) {
  const openMenu = route?.params?.openMenu;
  React.useEffect(() => {
    if (openMenu) navigation.openDrawer();
  }, [openMenu, navigation]);
  return <DriverHomeScreen navigation={navigation} route={route} />;
}

export function DriverTabs() {
  // The position is shared from every driver page, not only Home.
  React.useEffect(() => startDriverLocationSharing(), []);
  return (
    <>
    {/* "Setup Required": the permissions screen, the first time this driver account opens the app here. */}
    <DriverSetup />
    <Drawer.Navigator
      drawerContent={(props) => <DriverDrawerContent {...props} />}
      screenOptions={{ headerShown: false, drawerStyle: { width: "100%", backgroundColor: Colors.white } }}
    >
      <Drawer.Screen name="DriverHome" component={DriverHome} />
      <Drawer.Screen name="DriverMyRides" component={DriverMyRidesScreen} />
      <Drawer.Screen name="DriverAvailability" component={DriverAvailabilityScreen} />
      <Drawer.Screen name="DriverEarnings" component={DriverEarningsScreen} />
      <Drawer.Screen name="DriverPerformance" component={DriverPerformanceScreen} />
      <Drawer.Screen name="DriverProfile" component={DriverProfileScreen} />
    </Drawer.Navigator>
    </>
  );
}
