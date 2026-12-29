import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Platform } from "../ui/native";
import { getProfile, login as apiLogin, register as apiRegister } from "../services/api";
import { clearToken, getToken, setToken } from "../services/storage";
import { accountOf, forgetReads } from "../services/offline";

const AuthContext = createContext(null);

// When a passenger or driver signs in on the DIRECT RIDE web page, the web
// sends them here with "#auth=<token>". Take the token once and remove it
// from the address bar straight away. It is still checked with the server below.
function takeWebSignInToken() {
  if (Platform.OS !== "web" || typeof window === "undefined") return null;
  const match = /[#&]auth=([^&]+)/.exec(window.location.hash || "");
  if (!match) return null;
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
  return decodeURIComponent(match[1]);
}

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const handedOver = takeWebSignInToken();
        if (handedOver) await setToken(handedOver);
        const token = await getToken();
        if (token) {
          const res = await getProfile();
          setUser(res.data);
        }
      } catch {
        await clearToken();
        setUser(null);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  // identifier: email address or phone number.
  // remember: false keeps the session for this app run only.
  // reactivate: true signs in to a deactivated account and turns it back on.
  const login = async (identifier, password, { remember = true, reactivate = false } = {}) => {
    const res = await apiLogin(identifier, password, reactivate);
    await setToken(res.data.token, { persist: remember });
    setUser(res.data);
    return res.data;
  };

  // deferUser: keep the new account signed in on the server side but stay on the
  // current screen (used by the driver sign-up, which continues with the application).
  const register = async (payload, { deferUser = false } = {}) => {
    const res = await apiRegister(payload);
    await setToken(res.data.token);
    if (!deferUser) setUser(res.data);
    return res.data;
  };

  // Reloads the signed-in account from the server (role, verification status, ...).
  const refreshUser = useCallback(async () => {
    const res = await getProfile();
    setUser(res.data);
    return res.data;
  }, []);

  const logout = async () => {
    // A signed-out phone never keeps sharing its location in the background.
    await require("../services/backgroundLocation").stopBackgroundLocation().catch(() => {});
    const account = accountOf(await getToken());
    await clearToken();
    if (account) forgetReads(account);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, setUser, loading, login, register, refreshUser, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
};

export default AuthContext;
