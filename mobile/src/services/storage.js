import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "asmbooking_token";
const memory = { value: null };

const canUseWebStorage = () => {
  try {
    return typeof globalThis !== "undefined" && !!globalThis.localStorage;
  } catch {
    return false;
  }
};

export const getToken = async () => {
  try {
    if (Platform.OS === "web") {
      return canUseWebStorage() ? globalThis.localStorage.getItem(KEY) : memory.value;
    }
    return await AsyncStorage.getItem(KEY);
  } catch {
    return memory.value;
  }
};

export const setToken = async (token) => {
  memory.value = token;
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
