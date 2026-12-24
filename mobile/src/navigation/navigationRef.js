import { createNavigationContainerRef } from "@react-navigation/native";

// Lets code outside the screens (e.g. the new-message banner) open a screen.
export const navigationRef = createNavigationContainerRef();

export function navigateTo(name, params) {
  if (navigationRef.isReady()) navigationRef.navigate(name, params);
}

// Name and params of the screen currently shown.
export function currentRoute() {
  return navigationRef.isReady() ? navigationRef.getCurrentRoute() : null;
}
