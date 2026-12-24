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

  const field = "w-full rounded border border-[#ECEEEF] bg-[#F5F6F7] px-3 py-2.5 text-sm outline-none focus:border-[#00566C] focus:bg-white";
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#003D50] px-4">
      <div className="w-full max-w-sm overflow-hidden rounded-[10px] bg-white shadow-2xl">
        <div className="bg-[#00566C] px-6 py-6 text-center text-white">
          <img src="/direct_ride.png" alt="DIRECT RIDE" className="mx-auto mb-2 h-16 w-16 rounded-full bg-white object-contain p-1.5" />
          <h1 className="text-xl font-black tracking-wide">DIRECT RIDE</h1>
          <p className="mt-0.5 text-[10px] font-extrabold tracking-wider text-[#F5A800]">ADMIN CONSOLE</p>
        </div>
        <div className="p-6">
          {appUser ? (
            <div className="rounded bg-[#E0F0F4] px-4 py-3 text-center text-sm font-semibold text-[#00566C]">
              Opening your DIRECT RIDE {appUser.role === "driver" ? "driver" : "passenger"} account…
            </div>
          ) : null}
          {!appUser && error ? <div className="mb-4 rounded bg-[#FEE2E2] px-3 py-2 text-sm font-semibold text-[#B91C1C]">{error}</div> : null}
          {!appUser ? (
          <form onSubmit={submit} className="space-y-3">
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-[#4B575D]">Email</span>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin@example.com" autoComplete="username" className={field} required />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-bold text-[#4B575D]">Password</span>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Enter your password" autoComplete="current-password" className={field} required />
            </label>
            <button disabled={loading} className="h-[46px] w-full rounded bg-[#00566C] text-sm font-extrabold tracking-wide text-white hover:bg-[#003d50] disabled:opacity-60">
              {loading ? "SIGNING IN…" : "SIGN IN"}
            </button>
          </form>
          ) : null}
        </div>
      </div>
    </div>
  );
}
