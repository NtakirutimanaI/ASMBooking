import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { login, clearToken, getToken } from "./api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = getToken();
    if (!token) { setLoading(false); return; }
    // Validate token by hitting a lightweight endpoint; if invalid, api clears it.
    fetch(`/api/admin/stats`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("unauthorized"))))
      .then(() => setUser({ role: "admin" }))
      .catch(() => clearToken())
      .finally(() => setLoading(false));
  }, []);

  const signIn = useCallback(async (email, password) => {
    const res = await login(email, password);
    const token = res.data?.token;
    if (!token) throw new Error("Login failed");
    localStorage.setItem("asm_admin_token", token);
    setUser({ role: res.data?.role || "admin", name: res.data?.name || "Admin", email });
    return res.data;
  }, []);

  const signOut = useCallback(() => {
    clearToken();
    setUser(null);
    window.location.href = "/login";
  }, []);

  return <AuthContext.Provider value={{ user, loading, signIn, signOut }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
