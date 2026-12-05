# ASMBooking

A ride-hailing mobile app inspired by Yego Cabs, built with **Expo + React Native**. One app for iOS (App Store) and Android (Play Store) with three interfaces:

- **Passenger (Client)** — book rides, view ride history, manage profile
- **Driver** — go online/offline, accept/complete rides, track earnings
- **Admin** — dashboard stats, manage users, manage rides

Brand colors are taken from the ASM Booking website (www.arrivalstayandmove.com):
- Primary: `#001F4D` (dark navy)
- Accent: `#F5A800` (amber)
- Success: `#22c55e` (green)
- Danger: `#dc2626` (red)

## Project Structure

```
ASMBooking/
├── mobile/              # Single Expo React Native app
│   ├── App.js
│   ├── app.json
│   ├── package.json
│   ├── src/
│   │   ├── navigation/    # Root, Auth, Client/Driver/Admin tab navigators
│   │   ├── screens/
│   │   │   ├── auth/      # Login, RoleSelector
│   │   │   ├── client/    # Passenger screens
│   │   │   ├── driver/    # Driver screens
│   │   │   └── admin/     # Admin screens
│   │   ├── theme/         # Colors (from arrivalstayandmove.com)
│   │   ├── data/          # Hardcoded mock data
│   │   └── context/       # Auth context
│   └── assets/            # Icons, splash (add your own)
└── README.md
```

## Prerequisites

- Node.js (v18+)
- Expo CLI: `npm install -g expo-cli`
- Expo Go app on your phone (iOS App Store or Android Play Store)
- Your phone and computer on the same Wi-Fi network

## Install & Run on Your Phone

```bash
cd "F:\Innocent Programs\ASMBooking\mobile"
npm install
npx expo start
```

Then:
1. Scan the QR code that appears in the terminal with your phone's camera (iOS) or Expo Go app (Android).
2. The app will load on your phone with **hardcoded/mock data** — no backend or database required yet.

## How to Test Each Interface

1. **Launch app** → Login screen (enter any email/password, tap Sign In).
2. **Select role**:
   - **Passenger** → Home (recent rides), Book a ride, My Rides, Profile.
   - **Driver** → Home (online toggle, stats), Availability, My Rides (accept rides), Profile.
   - **Admin** → Dashboard (stats), Manage Users, All Rides, Profile.
3. **Log out** from any profile screen to return to login and pick a different role.

## Notes

- All data is currently hardcoded in `src/data/mockData.js`. No backend, database, or API setup is needed to run and test the UI.
- To connect a real backend later, replace the mock data with API calls in `src/services/`.
- When testing on a physical device, ensure your computer and phone are on the same Wi-Fi network, or use a tunnel: `npx expo start --tunnel`.

## Technologies

- Expo (React Native) — cross-platform iOS & Android
- React Navigation — stack + bottom tab navigation
- react-native-safe-area-context — safe area handling
- AsyncStorage-ready auth context (session persisted in memory for demo)
