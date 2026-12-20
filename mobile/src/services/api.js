import Constants from "expo-constants";
import { Platform } from "react-native";
import { getToken } from "./storage";

const trimSlash = (v) => String(v || "").replace(/\/$/, "");

const getDevHost = () => {
  const hostUri =
    Constants.expoConfig?.hostUri ||
    Constants.expoGoConfig?.hostUri ||
    Constants.manifest2?.extra?.expoClient?.hostUri ||
    Constants.manifest?.debuggerHost ||
    Constants.linkingUri ||
    "";
  const match = String(hostUri).match(/(?:https?:\/\/)?([^/:]+)(?::\d+)?/i);
  const host = match?.[1];
  if (!host || host === "localhost" || host === "127.0.0.1") return null;
  return host;
};

const getDefaultBase = () => {
  if (Platform.OS === "web" && typeof window !== "undefined" && window.location?.hostname) {
    return `http://${window.location.hostname}:5000/api`;
  }
  const devHost = getDevHost();
  if (devHost) return `http://${devHost}:5000/api`;
  if (Platform.OS === "android") return "http://10.0.2.2:5000/api";
  return "http://127.0.0.1:5000/api";
};

const envBase = (typeof process !== "undefined" && process.env && process.env.EXPO_PUBLIC_API_URL) || "";
export const API_BASE = trimSlash(envBase || getDefaultBase());

const friendlyNetworkError = (err) => {
  const msg = String(err?.message || err || "");
  if (msg.includes("Network request failed") || msg.includes("Failed to fetch") || msg.includes("NetworkError")) {
    return `Cannot reach API at ${API_BASE}. Make sure backend is running, phone and PC are on same Wi-Fi, and port 5000 is allowed.`;
  }
  return msg || "Request failed";
};

const api = async (endpoint, options = {}) => {
  const token = await getToken();
  const headers = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  let res;
  try {
    res = await fetch(`${API_BASE}${endpoint}`, { ...options, headers });
  } catch (e) {
    throw new Error(friendlyNetworkError(e));
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || data.message || `Request failed: ${res.status}`);
  }
  return data;
};

export const login = async (email, password) => api("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });

export const register = async (userData) => api("/auth/register", { method: "POST", body: JSON.stringify(userData) });

export const getProfile = async () => api("/auth/profile");
export const updateProfile = async (data) => {
  const image = data?.profileImage;
  const isLocalImage = image && typeof image === "object" && typeof image.uri === "string" && !/^https?:/i.test(image.uri);
  if (isLocalImage) {
    const token = await getToken();
    const form = new FormData();
    ["name", "phone", "password"].forEach((k) => {
      if (data[k] !== undefined && data[k] !== null && data[k] !== "") form.append(k, String(data[k]));
    });
    const uri = image.uri;
    const name = image.name || uri.split("/").pop() || "profile.jpg";
    const match = /\.(\w+)$/.exec(name);
    const type = image.type || (match ? `image/${match[1].toLowerCase() === "jpg" ? "jpeg" : match[1].toLowerCase()}` : "image/jpeg");

    if (typeof window !== "undefined" && (uri.startsWith("blob:") || uri.startsWith("data:"))) {
      const resp = await fetch(uri);
      const blob = await resp.blob();
      form.append("profileImage", blob, name);
    } else {
      form.append("profileImage", { uri, name, type });
    }

    let res;
    try {
      res = await fetch(`${API_BASE}/auth/profile`, {
        method: "PUT",
        headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: form,
      });
    } catch (e) {
      throw new Error(friendlyNetworkError(e));
    }
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || json.message || `Request failed: ${res.status}`);
    return json;
  }
  const payload = { ...data };
  if (image && typeof image === "object") delete payload.profileImage;
  return api("/auth/profile", { method: "PUT", body: JSON.stringify(payload) });
};

export const requestRide = async (rideData) => api("/rides", { method: "POST", body: JSON.stringify(rideData) });
export const getMyRides = async () => api("/rides/my");
export const getNearbyDrivers = async (lat, lng, radius = 3) => api(`/rides/nearby-drivers?lat=${lat}&lng=${lng}&radius=${radius}`);
export const cancelRide = async (rideId) => api(`/rides/${rideId}/cancel`, { method: "PUT" });
export const getNotifications = async () => api("/rides/notifications");
export const markNotificationsRead = async () => api("/rides/notifications/read", { method: "PUT" });
export const confirmRidePayment = async (rideId, paymentMethod) => api(`/rides/${rideId}/pay`, { method: "PUT", body: JSON.stringify({ paymentMethod }) });
export const rebookRide = async (rideId) => api(`/rides/${rideId}/rebook`, { method: "POST" });
export const rescheduleRide = async (rideId, requestedTime) => api(`/rides/${rideId}/reschedule`, { method: "PUT", body: JSON.stringify({ requestedTime }) });

export const toggleAvailability = async (payload) =>
  api("/drivers/availability", { method: "PUT", body: JSON.stringify(typeof payload === "boolean" ? { isOnline: payload } : payload) });
export const getDriverAvailability = async () => api("/drivers/availability");
export const updateLocation = async (location) => api("/drivers/location", { method: "PUT", body: JSON.stringify(location) });
export const getDriverRides = async () => api("/drivers/my-rides");
export const acceptRide = async (rideId, note) => api(`/drivers/rides/${rideId}/accept`, { method: "PUT", body: JSON.stringify({ note }) });
export const proposeRideTime = async (rideId, proposedTime, note) => api(`/drivers/rides/${rideId}/propose-time`, { method: "PUT", body: JSON.stringify({ proposedTime, note }) });
export const arriveRide = async (rideId) => api(`/drivers/rides/${rideId}/arrive`, { method: "PUT" });
export const startTrip = async (rideId) => api(`/drivers/rides/${rideId}/start`, { method: "PUT" });
export const completeRide = async (rideId) => api(`/drivers/rides/${rideId}/complete`, { method: "PUT" });

export const getAdminStats = async () => api("/admin/stats");
export const getAdminUsers = async () => api("/admin/users");
export const getAdminRides = async () => api("/admin/rides");
export const getAdminDrivers = async () => api("/admin/drivers");
export const updateUserRole = async (userId, role) => api(`/admin/users/${userId}/role`, { method: "PUT", body: JSON.stringify({ role }) });
export const updateAdminUser = async (userId, payload) => api(`/admin/users/${userId}`, { method: "PUT", body: JSON.stringify(payload) });
export const deleteAdminUser = async (userId) => api(`/admin/users/${userId}`, { method: "DELETE" });
export const assignRideDriver = async (rideId, payload) => api(`/admin/rides/${rideId}/assign`, { method: "PUT", body: JSON.stringify(payload) });
export const approveDriver = async (driverId) => api(`/admin/drivers/${driverId}/approve`, { method: "PUT" });
export const rejectDriver = async (driverId, reason) => api(`/admin/drivers/${driverId}/reject`, { method: "PUT", body: JSON.stringify({ reason }) });

export const createRating = async (payload) => api("/ratings", { method: "POST", body: JSON.stringify(payload) });
export const getUserRatings = async (userId) => api(`/ratings/user/${userId}`);

export const sendSos = async (payload) => api("/safety/sos", { method: "POST", body: JSON.stringify(payload) });
export const shareTripSafety = async (payload) => api("/safety/share", { method: "POST", body: JSON.stringify(payload) });
export const getTrustedContacts = async () => api("/safety/trusted-contacts");
export const addTrustedContact = async (payload) => api("/safety/trusted-contacts", { method: "POST", body: JSON.stringify(payload) });
export const deleteTrustedContact = async (id) => api(`/safety/trusted-contacts/${id}`, { method: "DELETE" });

export const getRideChatMessages = async (rideId) => api(`/chat/ride/${rideId}`);
export const sendRideChatMessage = async (rideId, text) => api(`/chat/ride/${rideId}`, { method: "POST", body: JSON.stringify({ text }) });

export const getMyEarnings = async () => api("/earnings/me");
export const requestWithdrawal = async (amount, method, account) => api("/earnings/withdraw", { method: "POST", body: JSON.stringify({ amount, method, account }) });
export const getWithdrawals = async () => api("/earnings/withdrawals");
export const registerDriver = async (formData) => {
  const token = await getToken();
  const res = await fetch(`${API_BASE}/drivers/register`, {
    method: "POST",
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: formData,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || json.message || `Request failed: ${res.status}`);
  return json;
};
export const getVerificationStatus = async () => api("/drivers/verification-status");
export const rejectRide = async (rideId, reason) => api(`/drivers/rides/${rideId}/reject`, { method: "PUT", body: JSON.stringify({ reason }) });
export const confirmPickup = async (rideId) => api(`/drivers/rides/${rideId}/confirm-pickup`, { method: "PUT" });
