import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../AuthContext";

// Where the DIRECT RIDE passenger/driver app runs in the browser.
// Set VITE_APP_URL in production; in development it is the Expo web server on port 8081.
const APP_URL = (import.meta.env.VITE_APP_URL || `${window.location.protocol}//${window.location.hostname}:8081`).replace(/\/$/, "");

export default function Login() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [appUser, setAppUser] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const result = await signIn(email, password);
      if (result?.appUser) {
        // Passenger or driver: open their own DIRECT RIDE account, already signed in.
        setAppUser(result);
        window.location.replace(`${APP_URL}/#auth=${encodeURIComponent(result.token)}`);
        return;
      }
      navigate("/dashboard");
    } catch (err) {
      setError(err.message || "Login failed");
    } finally { setLoading(false); }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-[#001f4d] to-[#00566C] px-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-2xl">
        <div className="mb-6 text-center">
          <img src="/direct_ride.png" alt="DIRECT RIDE" className="mx-auto mb-3 h-20 w-20 object-contain" />
          <h1 className="text-2xl font-extrabold text-[#16a34a]">DIRECT RIDE</h1>
          <p className="text-sm font-semibold text-slate-700">Admin Console</p>
          <p className="text-sm text-slate-500">Sign in to your DIRECT RIDE account</p>
        </div>
        {appUser ? (
          <div className="rounded-lg bg-green-50 px-4 py-3 text-center text-sm font-semibold text-green-800">
            Opening your DIRECT RIDE {appUser.role === "driver" ? "driver" : "passenger"} account…
          </div>
        ) : null}
        {!appUser && error ? <div className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div> : null}
        {!appUser ? (
        <form onSubmit={submit} className="space-y-4">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">Email</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin@example.com" autoComplete="username" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#00566C]" required />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">Password</span>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Enter your password" autoComplete="current-password" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#00566C]" required />
          </label>
          <button disabled={loading} className="w-full rounded-lg bg-[#00566C] py-2.5 text-sm font-bold text-white hover:bg-[#003d50] disabled:opacity-60">
            {loading ? "Signing in…" : "Sign in"}
          </button>
        </form>
        ) : null}
      </div>
    </div>
  );
}
