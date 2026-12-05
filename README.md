# ASMBooking

A ride-hailing platform inspired by Yego Cabs, built as a mobile app for iOS (App Store) and Android (Play Store) with three interfaces:

- **Passenger (Client)** — book rides, view ride history, manage profile
- **Driver** — go online/offline, accept/complete rides, track earnings
- **Admin** — dashboard stats, manage users, manage rides

**Backend:** Node.js + Express + Socket.io + MongoDB with full input validation, security (helmet, CORS, rate limiting, XSS sanitization, bcrypt, JWT), and real-time ride updates.

Brand colors are taken from the ASM Booking website (www.arrivalstayandmove.com):
- Primary: `#001F4D` (dark navy)
- Accent: `#F5A800` (amber)
- Success: `#22c55e` (green)
- Danger: `#dc2626` (red)

## Project Structure

```
ASMBooking/
├── backend/              # Node.js + Express + Socket.io + MongoDB API
│   ├── src/
│   │   ├── config/        # Database connection
│   │   ├── controllers/   # Auth, Ride, Driver, Admin controllers
│   │   ├── models/        # User, Driver, Ride Mongoose models
│   │   ├── routes/        # API routes with express-validator
│   │   ├── middleware/    # Auth, validation, error handler, security
│   │   ├── sockets/       # Socket.io real-time events
│   │   └── app.js         # Express app entry
│   ├── .env.example
│   ├── package.json
│   └── .gitignore
├── mobile/               # Expo React Native app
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
│   │   ├── data/          # Hardcoded mock data (for testing without backend)
│   │   └── context/       # Auth context
│   └── assets/            # Icons, splash (add your own)
├── .gitignore
└── README.md
```

## Prerequisites

- Node.js (v18+)
- MongoDB (running locally or MongoDB Atlas)
- Expo CLI: `npm install -g expo-cli`
- Expo Go app on your phone (iOS App Store or Android Play Store)
- Your phone and computer on the same Wi-Fi network

---

## Backend Setup

```bash
cd "F:\Innocent Programs\ASMBooking\backend"
npm install
cp .env.example .env
# Edit .env with your MongoDB URI and JWT secret
npm run dev
```

Backend runs on `http://localhost:5000`.

### Environment variables (`.env`)

```
PORT=5000
MONGO_URI=mongodb://localhost:27017/asmbooking
JWT_SECRET=asmbooking_super_secret_jwt_key_change_in_production
JWT_EXPIRE=7d
CLIENT_URL=http://localhost:3000
BCRYPT_SALT_ROUNDS=12
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX=100
```

### Security features

- Helmet for secure HTTP headers
- CORS with credentials
- Express-validator input validation on all endpoints
- bcryptjs password hashing (12 salt rounds)
- JWT authentication with expiration
- Rate limiting (100 requests per 15 min per IP)
- XSS sanitization on request body and query
- Role-based authorization (passenger / driver / admin)

### API Endpoints

**Auth**
- `POST /api/auth/register` — Register (role: passenger/driver/admin)
- `POST /api/auth/login` — Login
- `GET /api/auth/profile` — Get profile (protected)
- `PUT /api/auth/profile` — Update profile (protected)

**Rides (Passenger)**
- `POST /api/rides` — Request a ride (protected)
- `GET /api/rides/my` — My rides (protected)
- `GET /api/rides/:id` — Get ride by ID (protected)
- `PUT /api/rides/:id/cancel` — Cancel ride (protected)

**Drivers**
- `PUT /api/drivers/availability` — Toggle online/offline (protected)
- `PUT /api/drivers/location` — Update location (protected)
- `GET /api/drivers/my-rides` — Driver's rides (protected)
- `PUT /api/drivers/rides/:id/accept` — Accept ride (protected)
- `PUT /api/drivers/rides/:id/complete` — Complete ride (protected)

**Admin**
- `GET /api/admin/stats` — Dashboard stats (admin only)
- `GET /api/admin/users` — All users (admin only)
- `GET /api/admin/drivers` — All drivers (admin only)
- `GET /api/admin/rides` — All rides (admin only)
- `PUT /api/admin/users/:id/role` — Update user role (admin only)

**Real-time (Socket.io)**
- `join-ride-room` / `leave-ride-room`
- `driver-location-update` — broadcast driver location
- `ride-status-update` — broadcast ride status changes

---

## Mobile App Setup (Client Interface)

```bash
cd "F:\Innocent Programs\ASMBooking\mobile"
npm install
npx expo start
```

Then:
1. Scan the QR code that appears in the terminal with your phone's camera (iOS) or Expo Go app (Android).
2. The app loads with **hardcoded/mock data** — no backend required to test the UI.
3. To connect to the backend, update API base URL in `src/services/` to `http://<your-computer-ip>:5000/api`.

### How to Test Each Interface

1. **Launch app** → Login screen (enter any email/password, tap Sign In).
2. **Select role**:
   - **Passenger** → Home (recent rides), Book a ride, My Rides, Profile.
   - **Driver** → Home (online toggle, stats), Availability, My Rides (accept rides), Profile.
   - **Admin** → Dashboard (stats), Manage Users, All Rides, Profile.
3. **Log out** from any profile screen to return to login and pick a different role.

When testing on a physical device, ensure your computer and phone are on the same Wi-Fi network, or use a tunnel: `npx expo start --tunnel`.

---

## Technologies

- **Backend:** Node.js, Express, Socket.io, Mongoose, MongoDB, JWT, bcryptjs, express-validator, helmet, rate-limiter-flexible, xss
- **Mobile:** Expo (React Native), React Navigation, react-native-safe-area-context
