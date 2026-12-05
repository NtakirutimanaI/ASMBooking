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

---

## Deployment (Free — Accessible by Anyone with a Link)

### 1. Create Free MongoDB Database (MongoDB Atlas)

1. Go to https://www.mongodb.com/cloud/atlas and sign up (free).
2. Create a new project (e.g., "ASMBooking").
3. Click **Build a Database** → choose the **M0 Free Sandbox** cluster.
4. Choose your preferred cloud provider and region (closest to your users).
5. Click **Create**.
6. **Database Access** → Add a new database user:
   - Username: `asmbooking`
   - Password: (generate a strong one, save it)
   - Role: `Read and write to any database`
7. **Network Access** → Add IP Address:
   - Click **Allow Access from Anywhere** (`0.0.0.0/0`) — required so Render can connect.
8. **Connect** → Choose **Drivers** → copy the connection string:
   ```
   mongodb+srv://asmbooking:<password>@cluster0.xxxxx.mongodb.net/asmbooking?retryWrites=true&w=majority
   ```
   Replace `<password>` with the database user password.

### 2. Deploy Backend on Render (Free)

1. Push your code to GitHub (already done at https://github.com/NtakirutimanaI/ASMBooking.git).
2. Go to https://render.com and sign up / log in with your GitHub account.
3. Click **New +** → **Web Service**.
4. Connect your GitHub repo `NtakirutimanaI/ASMBooking`.
5. Configure:
   - **Root Directory:** `backend`
   - **Runtime:** `Node`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** `Free`
6. Add Environment Variables (from your MongoDB Atlas setup):
   - `NODE_ENV` = `production`
   - `PORT` = `10000`
   - `MONGO_URI` = your Atlas connection string (with password filled in)
   - `JWT_SECRET` = any long random string (e.g., `asmbooking_production_secret_2026`)
   - `JWT_EXPIRE` = `7d`
   - `BCRYPT_SALT_ROUNDS` = `12`
   - `RATE_LIMIT_WINDOW_MS` = `900000`
   - `RATE_LIMIT_MAX` = `100`
   - `CLIENT_URL` = `*` (or your mobile app domain later)
7. Click **Create Web Service**.
8. Wait for deployment. Render will give you a public URL like:
   `https://asmbooking-backend.onrender.com`

### 3. Connect Mobile App to Deployed Backend

1. Open `F:\Innocent Programs\ASMBooking\mobile\src\services\api.js` (create it if needed).
2. Change the API base URL from `http://localhost:5000/api` to your Render URL:
   ```js
   const API_BASE = "https://asmbooking-backend.onrender.com/api";
   ```
3. Rebuild / restart the Expo app:
   ```bash
   cd mobile
   npx expo start --tunnel
   ```
4. Share the Expo Go link or build an APK/IPA via EAS (`npx eas build`) to distribute to anyone.

### 4. Verify Deployment

- Visit `https://asmbooking-backend.onrender.com/api/health` — should return `{ "success": true, "message": "ASMBooking API is running" }`.
- Anyone with the link can now register, login, book rides, and use the driver/admin interfaces.

### Notes

- Render free tier spins down after 15 minutes of inactivity — first request may take ~30 seconds to wake up.
- MongoDB Atlas M0 free tier includes 512 MB storage, sufficient for testing.
- For production, upgrade Render and MongoDB Atlas plans, and set `CLIENT_URL` to your exact mobile app domain.

