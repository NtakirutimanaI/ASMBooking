import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { api, login, clearToken, getToken, setToken } from "./api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = getToken();
    if (!token) { setLoading(false); return; }
    // Validate the stored token and confirm the account is still an admin.
    api("/auth/profile")
      .then((res) => {
        if (res.data?.role !== "admin") throw new Error("not admin");
        setUser({ role: "admin", name: res.data.name || "Admin", email: res.data.email, profileImage: res.data.profileImage || "" });
      })
      .catch(() => clearToken())
      .finally(() => setLoading(false));
  }, []);

  const signIn = useCallback(async (email, password) => {
    const res = await login(email, password);
    const token = res.data?.token;
    if (!token) throw new Error("Login failed");
    // The control centre is for administrators only. Passenger and driver
    // accounts are not signed in here (no token is stored in the admin console);
    // the login page sends them on to their own DIRECT RIDE account instead.
    if (res.data?.role !== "admin") return { appUser: true, role: res.data?.role, token };
    setToken(token);
    setUser({ role: "admin", name: res.data?.name || "Admin", email, profileImage: res.data?.profileImage || "" });
    return res.data;
  }, []);

  const signOut = useCallback(() => {
    clearToken();
    setUser(null);
    window.location.href = "/login";
  }, []);

  // After My account is saved: show the new name in the menu.
  const updateUser = useCallback((patch) => setUser((u) => (u ? { ...u, ...patch } : u)), []);

  return <AuthContext.Provider value={{ user, loading, signIn, signOut, updateUser }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
