import React, { createContext, useContext, useEffect, useState } from "react";
import { getProfile, login as apiLogin, register as apiRegister } from "../services/api";
import { clearToken, getToken, setToken } from "../services/storage";

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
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

  const login = async (email, password) => {
    const res = await apiLogin(email, password);
    await setToken(res.data.token);
    setUser(res.data);
    return res.data;
  };

  const register = async (payload) => {
    const res = await apiRegister(payload);
    await setToken(res.data.token);
    setUser(res.data);
    return res.data;
  };

  const logout = async () => {
    await clearToken();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, setUser, loading, login, register, logout }}>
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
