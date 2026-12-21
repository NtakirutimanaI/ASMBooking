import { Platform } from "../ui/native";
import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "asmbooking_token";
// sessionOnly: the user unticked "Remember me", so the token lives in memory only
// and is gone when the app is closed.
const memory = { value: null, sessionOnly: false };

const canUseWebStorage = () => {
  try {
    return typeof globalThis !== "undefined" && !!globalThis.localStorage;
  } catch {
    return false;
  }
};

export const getToken = async () => {
  if (memory.sessionOnly) return memory.value;
  try {
    if (Platform.OS === "web") {
      return canUseWebStorage() ? globalThis.localStorage.getItem(KEY) : memory.value;
    }
    return await AsyncStorage.getItem(KEY);
  } catch {
    return memory.value;
  }
};

export const setToken = async (token, { persist = true } = {}) => {
  memory.value = token;
  memory.sessionOnly = !persist;
  if (!persist) {
    await removeStored();
    return;
  }
  try {
    if (Platform.OS === "web") {
      if (canUseWebStorage()) globalThis.localStorage.setItem(KEY, token);
      return;
    }
    await AsyncStorage.setItem(KEY, token);
  } catch {
    // keep in-memory fallback
  }
};

export const clearToken = async () => {
  memory.value = null;
  memory.sessionOnly = false;
  await removeStored();
};

const removeStored = async () => {
  try {
    if (Platform.OS === "web") {
      if (canUseWebStorage()) globalThis.localStorage.removeItem(KEY);
      return;
    }
    await AsyncStorage.removeItem(KEY);
  } catch {
    // keep in-memory fallback
  }
};
