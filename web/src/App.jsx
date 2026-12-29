import React from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./AuthContext";
import Layout from "./components/Layout";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import LiveMap from "./pages/LiveMap";
import Bookings from "./pages/Bookings";
import Pricing from "./pages/Pricing";
import Promotions from "./pages/Promotions";
import Notifications from "./pages/Notifications";
import Settings from "./pages/Settings";
import Reports from "./pages/Reports";
import Policies from "./pages/Policies";
import Billing from "./pages/Billing";
import VehicleCategories from "./pages/VehicleCategories";
import Messages from "./pages/Messages";
import Account from "./pages/Account";
import Users from "./pages/Users";
import { ChatProvider } from "./chat/ChatContext";

function RequireAuth({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="p-10 text-center text-sm text-slate-500">Loading…</div>;
  if (!user) return <Navigate to="/login" replace />;
  return <Layout>{children}</Layout>;
}

// Real-time messaging for the signed-in administrator, kept across page changes.
function ChatGate({ children }) {
  const { user } = useAuth();
  return <ChatProvider enabled={!!user}>{children}</ChatProvider>;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <ChatGate>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<RequireAuth><Dashboard /></RequireAuth>} />
          <Route path="/live-map" element={<RequireAuth><LiveMap /></RequireAuth>} />
          <Route path="/users" element={<RequireAuth><Users /></RequireAuth>} />
          {/* Old links open the matching Users tab. */}
          <Route path="/passengers" element={<Navigate to="/users?tab=passenger" replace />} />
          <Route path="/drivers" element={<Navigate to="/users?tab=drivers" replace />} />
          <Route path="/bookings" element={<RequireAuth><Bookings /></RequireAuth>} />
          <Route path="/pricing" element={<RequireAuth><Pricing /></RequireAuth>} />
          {/* Payments now lives in Pricing & commission. */}
          <Route path="/payments" element={<Navigate to="/pricing?tab=payments" replace />} />
          <Route path="/promotions" element={<RequireAuth><Promotions /></RequireAuth>} />
          {/* Complaints are a tab of Messages. */}
          <Route path="/support" element={<Navigate to="/messages?tab=complaints" replace />} />
          <Route path="/messages" element={<RequireAuth><Messages /></RequireAuth>} />
          <Route path="/messages/:id" element={<RequireAuth><Messages /></RequireAuth>} />
          <Route path="/notifications" element={<RequireAuth><Notifications /></RequireAuth>} />
          <Route path="/settings" element={<RequireAuth><Settings /></RequireAuth>} />
          <Route path="/settings/:section" element={<RequireAuth><Settings /></RequireAuth>} />
          <Route path="/reports" element={<RequireAuth><Reports /></RequireAuth>} />
          <Route path="/policies" element={<RequireAuth><Policies /></RequireAuth>} />
          <Route path="/account" element={<RequireAuth><Account /></RequireAuth>} />
          <Route path="/billing" element={<RequireAuth><Billing /></RequireAuth>} />
          <Route path="/vehicle-categories" element={<RequireAuth><VehicleCategories /></RequireAuth>} />
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
        </ChatGate>
      </BrowserRouter>
    </AuthProvider>
  );
}
