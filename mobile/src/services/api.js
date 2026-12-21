/* global __DEV__ */
import Constants from "expo-constants";
import { Platform, setUploadOrigin } from "../ui/native";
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

const PRIVATE_LAN = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;

// Accept EXPO_PUBLIC_API_URL with or without the trailing "/api".
const normalizeBase = (value) => {
  const base = trimSlash(String(value || "").trim());
  if (!base) return "";
  return /\/api$/i.test(base) ? base : `${base}/api`;
};

// During development the PC's Wi-Fi address changes whenever the network
// reconnects. If the configured URL points at an old private LAN address but
// Expo is serving from a different one, follow Expo's current address.
const resolveBase = () => {
  const configured = normalizeBase(typeof process !== "undefined" && process.env && process.env.EXPO_PUBLIC_API_URL);
  if (!configured) return getDefaultBase();
  const devHost = typeof __DEV__ !== "undefined" && __DEV__ && Platform.OS !== "web" ? getDevHost() : null;
  const configuredHost = (configured.match(/^https?:\/\/([^/:]+)/i) || [])[1];
  if (devHost && configuredHost && configuredHost !== devHost && PRIVATE_LAN.test(configuredHost) && PRIVATE_LAN.test(devHost)) {
    return configured.replace(configuredHost, devHost);
  }
  return configured;
};

export const API_BASE = resolveBase();
setUploadOrigin(API_BASE.replace(/\/api$/, ""));

const friendlyNetworkError = (err) => {
  const msg = String(err?.message || err || "");
  if (/Network request failed|Failed to fetch|NetworkError|fetch failed|ConnectException|SocketTimeout|UnknownHost|timed out/i.test(msg)) {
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
  if (!res.ok) throw apiError(res, data);
  return data;
};

// Keeps the server's status, error code and retry delay so screens can react to them.
const apiError = (res, data) => {
  const raw = data.error || data.message || `Request failed: ${res.status}`;
  const err = new Error(Array.isArray(raw) ? raw.join(" ") : String(raw));
  err.status = res.status;
  if (data.code) err.code = data.code;
  if (data.data) err.data = data.data;
  if (typeof data.retryAfter === "number") err.retryAfter = data.retryAfter;
  return err;
};

// Adds a picked photo to a multipart form: a Blob on web, a { uri, name, type } file on phones.
const appendImage = async (form, key, image) => {
  const uri = image.uri;
  const name = image.name || uri.split("/").pop()?.split("?")[0] || `${key}.jpg`;
  const ext = (/\.(\w+)$/.exec(name)?.[1] || "jpg").toLowerCase();
  const type = image.type || `image/${ext === "jpg" ? "jpeg" : ext}`;
  if (Platform.OS === "web" || uri.startsWith("blob:") || uri.startsWith("data:")) {
    const blob = await (await fetch(uri)).blob();
    form.append(key, blob, /\.\w+$/.test(name) ? name : `${key}.${ext}`);
  } else {
    form.append(key, { uri, name, type });
  }
};

const sendForm = async (endpoint, method, form) => {
  const token = await getToken();
  let res;
  try {
    res = await fetch(`${API_BASE}${endpoint}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: form });
  } catch (e) {
    throw new Error(friendlyNetworkError(e));
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw apiError(res, json);
  return json;
};

const post = (endpoint, body) => api(endpoint, { method: "POST", body: JSON.stringify(body || {}) });

// ---------- sign-in, sign-up and account recovery ----------
export const getAuthConfig = async () => api("/auth/config");
export const sendPhoneCode = async (phone) => post("/auth/phone/send-code", { phone });
export const verifyPhoneCode = async (phone, code) => post("/auth/phone/verify", { phone, code });
export const login = async (identifier, password, reactivate = false) =>
  post("/auth/login", { identifier, password, ...(reactivate ? { reactivate: true } : {}) });
export const googleSignIn = async (idToken, reactivate = false) => post("/auth/google", { idToken, ...(reactivate ? { reactivate: true } : {}) });
export const forgotPassword = async (identifier) => post("/auth/password/forgot", { identifier });
export const resetPassword = async (identifier, code, newPassword) => post("/auth/password/reset", { identifier, code, newPassword });
export const deactivateAccount = async (payload) => post("/auth/account/deactivate", payload);
export const deleteAccount = async (payload) => api("/auth/account", { method: "DELETE", body: JSON.stringify(payload || {}) });

export const register = async (userData) => api("/auth/register", { method: "POST", body: JSON.stringify(userData) });

export const getProfile = async () => api("/auth/profile");
export const updateProfile = async (data) => {
  const image = data?.profileImage;
  const isLocalImage = image && typeof image === "object" && typeof image.uri === "string" && !/^https?:/i.test(image.uri);
  if (isLocalImage) {
    const form = new FormData();
    ["name", "phone", "phoneToken", "password", "currentPassword", "language"].forEach((k) => {
      if (data[k] !== undefined && data[k] !== null && data[k] !== "") form.append(k, String(data[k]));
    });
    if (data.notificationPrefs) form.append("notificationPrefs", JSON.stringify(data.notificationPrefs));
    await appendImage(form, "profileImage", image);
    return sendForm("/auth/profile", "PUT", form);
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
// paymentMethod: mtn_momo | airtel_money | cash | wallet. Mobile money returns a pending
// transaction: follow it with getTransaction until it is completed or failed.
export const confirmRidePayment = async (rideId, paymentMethod, { voucherCode, phone } = {}) =>
  api(`/rides/${rideId}/pay`, { method: "PUT", body: JSON.stringify({ paymentMethod, ...(voucherCode ? { voucherCode } : {}), ...(phone ? { phone } : {}) }) });

// ---------- payments and wallet ----------
export const getPaymentConfig = async () => api("/payments/config");
export const getWallet = async () => api("/payments/wallet");
export const topUpWallet = async (amount, method, phone) => post("/payments/wallet/topup", { amount, method, ...(phone ? { phone } : {}) });
export const getTransaction = async (id) => api(`/payments/transactions/${encodeURIComponent(id)}`);
export const getVouchers = async () => api("/payments/vouchers");
export const checkVoucher = async (code, fare) => post("/payments/vouchers/check", { code, ...(fare ? { fare } : {}) });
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
export const getAdminWithdrawals = async () => api("/admin/withdrawals");
export const decideWithdrawal = async (id, status) => api(`/admin/withdrawals/${id}`, { method: "PUT", body: JSON.stringify({ status }) });
export const getAdminSettings = async () => api("/admin/settings");
export const updateAdminSettings = async (value) => api("/admin/settings", { method: "PUT", body: JSON.stringify(value) });
export const getAdminPromotions = async () => api("/admin/promotions");
export const createAdminPromotion = async (payload) => api("/admin/promotions", { method: "POST", body: JSON.stringify(payload) });
export const getAdminComplaints = async () => api("/admin/complaints");
export const updateAdminComplaint = async (id, payload) => api(`/admin/complaints/${id}`, { method: "PUT", body: JSON.stringify(payload) });
export const sendAdminNotification = async (payload) => api("/admin/notifications", { method: "POST", body: JSON.stringify(payload) });
export const getAdminAuditLogs = async () => api("/admin/audit-logs");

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
// fields: plain values; documents: { key: { uri, name, type } } for newly picked photos.
export const registerDriver = async (fields, documents = {}) => {
  const form = new FormData();
  Object.entries(fields || {}).forEach(([k, v]) => {
    if (v === undefined || v === null || v === "") return;
    form.append(k, typeof v === "object" ? JSON.stringify(v) : String(v));
  });
  for (const [key, image] of Object.entries(documents)) {
    if (image?.uri) await appendImage(form, key, image);
  }
  return sendForm("/drivers/register", "POST", form);
};
export const getVerificationStatus = async () => api("/drivers/verification-status");
export const rejectRide = async (rideId, reason) => api(`/drivers/rides/${rideId}/reject`, { method: "PUT", body: JSON.stringify({ reason }) });
export const confirmPickup = async (rideId) => api(`/drivers/rides/${rideId}/confirm-pickup`, { method: "PUT" });

// ---------- policies (privacy, terms, rules) ----------
export const getPolicies = async (audience) => api(`/policies${audience ? `?audience=${encodeURIComponent(audience)}` : ""}`);
export const getPendingPolicies = async () => api("/policies/me/pending");
export const acceptPolicies = async (policyIds, channel = "mobile") => post("/policies/accept", { policyIds, channel });
export const getAdminPolicies = async () => api("/admin/policies");
export const createAdminPolicy = async (data) => post("/admin/policies", data);
export const updateAdminPolicy = async (id, data) => api(`/admin/policies/${id}`, { method: "PUT", body: JSON.stringify(data || {}) });
export const publishAdminPolicy = async (id) => post(`/admin/policies/${id}/publish`);
export const duplicateAdminPolicy = async (id) => post(`/admin/policies/${id}/duplicate`);
export const deleteAdminPolicy = async (id) => api(`/admin/policies/${id}`, { method: "DELETE" });
export const getAdminPolicyAcceptances = async (id) => api(`/admin/policies/${id}/acceptances`);
export const getAdminActionLog = async (params = {}) => api(`/admin/audit?${new URLSearchParams(params).toString()}`);

// ---------- bills, reports and the document archive ----------
export const getDocumentOptions = async () => api("/documents/options");
export const getDocuments = async (params = {}) => api(`/documents?${new URLSearchParams(Object.entries(params).filter(([, v]) => v !== "" && v != null)).toString()}`);
export const previewReport = async (category, filters) => post("/documents/reports/preview", { category, filters });
export const generateReport = async (category, filters, format) => post("/documents/reports", { category, filters, format });
export const createInvoice = async (body) => post("/documents/invoices", body);
export const voidDocument = async (id, reason) => post(`/documents/${id}/void`, { reason });
export const shareDocumentLink = async (id, hours, note) => post(`/documents/${id}/share`, { hours, note });
export const getMyBills = async () => api("/documents/mine");

// ---------- vehicle categories ----------
const query = (params = {}) => Object.entries(params).filter(([, v]) => v !== "" && v != null).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&");
export const getVehicleCategories = async () => api("/vehicle-categories");
// Fares and arrival times for a trip; pickup { latitude, longitude } is optional.
export const estimateVehicleCategories = async ({ pickup, distanceKm, durationMin, passengers } = {}) =>
  post("/vehicle-categories/estimate", { pickup, distanceKm, durationMin, passengers });
export const getMyVehicleCategories = async () => api("/vehicle-categories/mine");
export const getAdminVehicleCategoryOptions = async () => api("/vehicle-categories/admin/options");
export const getAdminVehicleCategories = async (params = {}) => api(`/vehicle-categories/admin?${query(params)}`);
export const getAdminVehicleCategory = async (id) => api(`/vehicle-categories/admin/${id}`);
export const createVehicleCategory = async (body) => post("/vehicle-categories/admin", body);
export const updateVehicleCategory = async (id, body) => api(`/vehicle-categories/admin/${id}`, { method: "PUT", body: JSON.stringify(body || {}) });
export const setVehicleCategoryStatus = async (id, status) => post(`/vehicle-categories/admin/${id}/status`, { status });
export const deleteVehicleCategory = async (id) => api(`/vehicle-categories/admin/${id}`, { method: "DELETE" });
export const uploadVehicleCategoryImage = async (id, image) => {
  const form = new FormData();
  await appendImage(form, "image", image);
  return sendForm(`/vehicle-categories/admin/${id}/image`, "POST", form);
};
export const removeVehicleCategoryImage = async (id) => api(`/vehicle-categories/admin/${id}/image`, { method: "DELETE" });
export const createFleetVehicle = async (body) => post("/vehicle-categories/admin/vehicles", body);
export const updateFleetVehicle = async (id, body) => api(`/vehicle-categories/admin/vehicles/${id}`, { method: "PUT", body: JSON.stringify(body || {}) });
export const removeFleetVehicle = async (id) => api(`/vehicle-categories/admin/vehicles/${id}`, { method: "DELETE" });
