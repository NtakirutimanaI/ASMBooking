/* global __DEV__ */
import Constants from "expo-constants";
import { Platform, setUploadOrigin } from "../ui/native";
import { getToken } from "./storage";
import { accountOf, configureOffline, isNetworkError, markOnline, queueChange, savedRead, saveRead, setOnline, startOfflineWatch } from "./offline";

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
  if (isNetworkError(msg)) {
    if (typeof __DEV__ !== "undefined" && __DEV__) console.log(`No connection to the server (${API_BASE})`);
    return "No internet connection. This needs the internet; try again when you are back online.";
  }
  return msg || "Request failed";
};

// One request to the server, with the signed-in token.
const send = async (endpoint, options = {}) => {
  const token = await getToken();
  const headers = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };
  return fetch(`${API_BASE}${endpoint}`, { ...options, headers });
};
configureOffline({ send, getToken });
// Started once by the offline banner: checks the server while offline and sends queued changes.
export const watchConnection = () => startOfflineWatch(async () => { await send("/health"); markOnline(); });

// Every JSON call goes through here. Without internet, saved reads are shown and changes that
// can wait are queued (see services/offline.js); anything else fails with a clear message.
const api = async (endpoint, options = {}) => {
  const method = String(options.method || "GET").toUpperCase();
  const account = accountOf(await getToken());
  let res;
  try {
    res = await send(endpoint, options);
  } catch (e) {
    if (isNetworkError(e)) {
      setOnline(false);
      if (method === "GET") {
        const saved = await savedRead(account, endpoint);
        if (saved) return Array.isArray(saved) ? saved : { ...saved, offline: true };
      } else {
        const queued = await queueChange(account, endpoint, options);
        if (queued) return queued;
      }
    }
    throw new Error(friendlyNetworkError(e));
  }
  markOnline();
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw apiError(res, data);
  if (method === "GET") saveRead(account, endpoint, data);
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
    // Sent by sendForm through XMLHttpRequest, which reads the file from its uri.
    form.append(key, { uri, name, type });
  }
};

// On a phone, files go through React Native's XMLHttpRequest: Expo replaces fetch with its own,
// which cannot send { uri } file parts ("Unsupported FormDataPart implementation").
const xhrSend = (url, method, headers, form) => new Promise((resolve, reject) => {
  const x = new XMLHttpRequest();
  x.open(method, url);
  Object.entries(headers).forEach(([k, v]) => x.setRequestHeader(k, v));
  x.timeout = 120000;
  x.onload = () => {
    let json = {};
    try { json = JSON.parse(x.responseText || "{}"); } catch (_) { json = {}; }
    resolve({ ok: x.status >= 200 && x.status < 300, status: x.status, json: async () => json });
  };
  x.onerror = () => reject(new TypeError("Network request failed"));
  x.ontimeout = () => reject(new TypeError("Network request timed out"));
  x.send(form);
});

const sendForm = async (endpoint, method, form) => {
  const token = await getToken();
  const headers = { Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  let res;
  try {
    res = Platform.OS === "web"
      ? await fetch(`${API_BASE}${endpoint}`, { method, headers, body: form })
      : await xhrSend(`${API_BASE}${endpoint}`, method, headers, form);
  } catch (e) {
    if (isNetworkError(e)) setOnline(false);
    throw new Error(friendlyNetworkError(e));
  }
  markOnline();
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw apiError(res, json);
  return json;
};

const post = (endpoint, body) => api(endpoint, { method: "POST", body: JSON.stringify(body || {}) });

// ---------- sign-in, sign-up and account recovery ----------
export const getAuthConfig = async () => api("/auth/config");
export const sendPhoneCode = async (phone) => post("/auth/phone/send-code", { phone });
// Sign-up email check: a 6-digit code is sent to the email, then exchanged for a proof token.
export const sendEmailCode = async (email) => post("/auth/email/send-code", { email });
export const verifyEmailCode = async (email, code) => post("/auth/email/verify", { email, code });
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
    const res = await sendForm("/auth/profile", "PUT", form);
    // Never report success for a photo the server did not keep.
    if (!res?.data?.profileImage) throw new Error("The photo was not saved. Please try again.");
    return res;
  }
  const payload = { ...data };
  if (image && typeof image === "object") delete payload.profileImage;
  return api("/auth/profile", { method: "PUT", body: JSON.stringify(payload) });
};

export const requestRide = async (rideData) => api("/rides", { method: "POST", body: JSON.stringify(rideData) });
export const getMyRides = async () => api("/rides/my");
export const getNearbyDrivers = async (lat, lng, radius = 3) => api(`/rides/nearby-drivers?lat=${lat}&lng=${lng}&radius=${radius}`);
// One ride of the signed-in account (ride details page).
export const getRideById = async (rideId) => api(`/rides/${encodeURIComponent(String(rideId || ""))}`);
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

// Street rides (Initiate Ride): a passenger met on the street, cash. pickup/dropoff: { address, latitude, longitude }.
export const previewStreetRide = async (body) => post("/drivers/street-rides/preview", body);
export const startStreetRide = async (body) => post("/drivers/street-rides", body);
export const toggleAvailability = async (payload) =>
  api("/drivers/availability", { method: "PUT", body: JSON.stringify(typeof payload === "boolean" ? { isOnline: payload } : payload) });
export const getDriverAvailability = async () => api("/drivers/availability");
export const updateLocation = async (location) => api("/drivers/location", { method: "PUT", body: JSON.stringify(location) });
export const getDriverRides = async () => api("/drivers/my-rides");
export const acceptRide = async (rideId, note) => api(`/drivers/rides/${rideId}/accept`, { method: "PUT", body: JSON.stringify({ note }) });
export const proposeRideTime = async (rideId, proposedTime, note) => api(`/drivers/rides/${rideId}/propose-time`, { method: "PUT", body: JSON.stringify({ proposedTime, note }) });
export const arriveRide = async (rideId) => api(`/drivers/rides/${rideId}/arrive`, { method: "PUT" });
// The passenger's start code (OTP) is required by the server.
export const startTrip = async (rideId, otp) => api(`/drivers/rides/${rideId}/start`, { method: "PUT", body: JSON.stringify({ otp }) });
export const completeRide = async (rideId) => api(`/drivers/rides/${rideId}/complete`, { method: "PUT" });
// End Trip (after the passenger paid): shares the fare; cashReceived confirms a cash payment.
export const endTrip = async (rideId, cashReceived = false) => api(`/drivers/rides/${rideId}/end`, { method: "PUT", body: JSON.stringify({ cashReceived }) });
// Waiting at stops and parking paid during a trip (rules set by admins).
export const waitStop = async (rideId, action) => api(`/drivers/rides/${rideId}/wait`, { method: "PUT", body: JSON.stringify({ action }) });
// Known parking places (fees set by administrators) and whether drivers may type another amount.
export const getParkingPlaces = async () => api("/drivers/parking-places");
export const addParkingFee = async (rideId, { amount, note, receipt, placeId }) => {
  const form = new FormData();
  if (placeId) form.append("placeId", placeId);
  if (amount) form.append("amount", String(amount));
  if (note) form.append("note", note);
  if (receipt?.uri) await appendImage(form, "receipt", receipt);
  return sendForm(`/drivers/rides/${rideId}/parking`, "POST", form);
};
export const removeParkingFee = async (rideId, entryId) => api(`/drivers/rides/${rideId}/parking/${entryId}`, { method: "DELETE" });
export const getRideCharges = async (rideId) => api(`/rides/${rideId}/charges`);
export const getChargePolicy = async (category) => api(`/rides/charge-policy${category ? `?category=${encodeURIComponent(category)}` : ""}`);
export const getTripChargeSettings = async () => api("/admin/trip-charges");
export const saveTripChargeSettings = async (body) => api("/admin/trip-charges", { method: "PUT", body: JSON.stringify(body) });

export const getAdminStats = async () => api("/admin/stats");
export const getAdminUsers = async () => api("/admin/users");
export const getAdminRides = async () => api("/admin/rides");
export const getAdminDrivers = async () => api("/admin/drivers");
export const updateUserRole = async (userId, role) => api(`/admin/users/${userId}/role`, { method: "PUT", body: JSON.stringify({ role }) });
export const updateAdminUser = async (userId, payload) => api(`/admin/users/${userId}`, { method: "PUT", body: JSON.stringify(payload) });
export const deleteAdminUser = async (userId) => api(`/admin/users/${userId}`, { method: "DELETE" });
export const assignRideDriver = async (rideId, payload) => api(`/admin/rides/${rideId}/assign`, { method: "PUT", body: JSON.stringify(payload) });
export const cancelRideAdmin = async (rideId, reason) => api(`/admin/rides/${rideId}/cancel`, { method: "PUT", body: JSON.stringify({ reason }) });
// Removes a parking fee from a trip (reason sent to the passenger and driver); the trip's charges come back.
export const removeRideParkingAdmin = async (rideId, entryId, reason) => post(`/admin/rides/${rideId}/parking/${entryId}/remove`, { reason });
export const approveDriver = async (driverId) => api(`/admin/drivers/${driverId}/approve`, { method: "PUT" });
export const rejectDriver = async (driverId, reason) => api(`/admin/drivers/${driverId}/reject`, { method: "PUT", body: JSON.stringify({ reason }) });
// Driver management (same records as the web portal). Photos go as multipart files.
const driverForm = async (fields = {}, documents = {}) => {
  const form = new FormData();
  Object.entries(fields).forEach(([k, v]) => { if (v !== undefined && v !== null) form.append(k, String(v)); });
  for (const [key, image] of Object.entries(documents)) if (image?.uri) await appendImage(form, key, image);
  return form;
};
export const getAdminDriver = async (id) => api(`/admin/drivers/${id}`);
export const getAdminDriverOptions = async () => api("/admin/drivers/options");
export const createAdminDriver = async (fields, documents) => sendForm("/admin/drivers", "POST", await driverForm(fields, documents));
export const updateAdminDriver = async (id, fields, documents) => sendForm(`/admin/drivers/${id}`, "PUT", await driverForm(fields, documents));
// One document approved or rejected on its own (any driver, approved or not).
export const reviewAdminDriverDocument = async (id, key, status, note) => api(`/admin/drivers/${id}/documents/${key}/review`, { method: "PUT", body: JSON.stringify({ status, note }) });
// Documents Center: the driver uploads one missing or rejected document; it waits for review.
export const uploadMyDocument = async (key, image) => {
  const form = new FormData();
  await appendImage(form, "file", image);
  return sendForm(`/drivers/documents/${key}`, "POST", form);
};
export const uploadAdminDriverDocument = async (id, key, image) => {
  const form = new FormData();
  await appendImage(form, "file", image);
  return sendForm(`/admin/drivers/${id}/documents/${key}`, "POST", form);
};
export const submitAdminDriver = async (id) => api(`/admin/drivers/${id}/submit`, { method: "POST" });
export const reviewAdminDriver = async (id, body) => api(`/admin/drivers/${id}/review`, { method: "POST", body: JSON.stringify(body) });
export const setAdminDriverStatus = async (id, status, reason) => api(`/admin/drivers/${id}/status`, { method: "PUT", body: JSON.stringify({ status, reason }) });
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

// ---------- messaging (ride chats and support conversations, all roles) ----------
// The live part (new messages, typing, receipts, online status) goes over the socket: see context/ChatContext.js.
export const chatApi = {
  conversations: () => api("/chat/conversations"),
  unreadCount: () => api("/chat/unread-count"),
  openRide: (rideId) => post(`/chat/conversations/ride/${encodeURIComponent(rideId)}`),
  // Passengers and drivers open their own support chat; administrators open a given user's.
  openSupport: (userId) => post(userId ? `/chat/conversations/support/${encodeURIComponent(userId)}` : "/chat/conversations/support"),
  get: (id) => api(`/chat/conversations/${encodeURIComponent(id)}`),
  messages: (id, before) => api(`/chat/conversations/${encodeURIComponent(id)}/messages?limit=40${before ? `&before=${encodeURIComponent(before)}` : ""}`),
  send: (id, body) => post(`/chat/conversations/${encodeURIComponent(id)}/messages`, body),
  markRead: (id) => post(`/chat/conversations/${encodeURIComponent(id)}/read`),
  markDelivered: (messageIds) => post("/chat/delivered", { messageIds }),
  // An email to DIRECT RIDE support (passengers, drivers) or, for administrators, to userId.
  sendEmail: (subject, message, userId) => post("/chat/email", { subject, message, ...(userId ? { userId } : {}) }),
  uploadPhoto: async (id, image) => {
    const form = new FormData();
    await appendImage(form, "photo", image);
    return sendForm(`/chat/conversations/${encodeURIComponent(id)}/attachments`, "POST", form);
  },
};

export const getMyEarnings = async () => api("/earnings/me");
export const requestWithdrawal = async (amount, method, account) => api("/earnings/withdraw", { method: "POST", body: JSON.stringify({ amount, method, account }) });
export const getWithdrawals = async () => api("/earnings/withdrawals");
// Driver wallet and debt (cash debt).
export const getDriverMoney = async () => api("/earnings/wallet");
export const payDebtFromWallet = async (amount) => api("/earnings/debt/wallet", { method: "POST", body: JSON.stringify({ amount }) });
export const payDebtByPhone = async (method, phone, amount) => api("/earnings/debt/pay", { method: "POST", body: JSON.stringify({ method, phone, amount }) });
export const getDebtPayment = async (id) => api(`/earnings/debt/payments/${id}`);
// Administrators: fare split, driver balances, confirming debt paid outside the app.
export const getPaymentSplit = async () => api("/admin/payment-split");
export const savePaymentSplit = async (data) => api("/admin/payment-split", { method: "PUT", body: JSON.stringify(data) });
export const getDriverBalances = async () => api("/admin/driver-balances");
export const confirmDebtPayment = async (driverId, amount, reference) => api(`/admin/drivers/${driverId}/debt-payment`, { method: "POST", body: JSON.stringify({ amount, reference }) });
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
// With a dropoff, fares come from the server's pricing engine (route, zone, time, road) and
// meta.quoteId keeps that price for booking.
export const estimateVehicleCategories = async ({ pickup, dropoff, distanceKm, durationMin, passengers } = {}) =>
  post("/vehicle-categories/estimate", { pickup, dropoff, distanceKm, durationMin, passengers });
export const getFareQuote = async (body) => post("/pricing/quote", body);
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

// ---------- location-based pricing (administrators) ----------
export const getPricingOverview = async () => api("/pricing/admin/overview");
export const getPricingZones = async () => api("/pricing/admin/zones");
export const getPricingRules = async () => api("/pricing/admin/rules");
export const createPricingRule = async (body) => post("/pricing/admin/rules", body);
export const updatePricingRule = async (id, body) => api(`/pricing/admin/rules/${id}`, { method: "PUT", body: JSON.stringify(body || {}) });
export const editPricingRule = async (id) => post(`/pricing/admin/rules/${id}/edit`);
export const publishPricingRule = async (id) => post(`/pricing/admin/rules/${id}/publish`);
export const deactivatePricingRule = async (id) => post(`/pricing/admin/rules/${id}/deactivate`);
export const deletePricingRule = async (id) => api(`/pricing/admin/rules/${id}`, { method: "DELETE" });
export const simulateFare = async (body) => post("/pricing/admin/simulate", body);
const put = (path, body) => api(path, { method: "PUT", body: JSON.stringify(body || {}) });
export const createPricingZone = async (body) => post("/pricing/admin/zones", body);
export const updatePricingZone = async (id, body) => put(`/pricing/admin/zones/${id}`, body);
export const getRoadSections = async () => api("/pricing/admin/roads");
export const createRoadSection = async (body) => post("/pricing/admin/roads", body);
export const updateRoadSection = async (id, body) => put(`/pricing/admin/roads/${id}`, body);
export const verifyRoadSection = async (id) => post(`/pricing/admin/roads/${id}/verify`);
export const updatePricingSettings = async (body) => put("/pricing/admin/settings", body);
export const getPricingHistory = async () => api("/pricing/admin/history");
// What passengers see and are asked at sign-up (same settings as the web console).
export const getSignupSettings = async () => api("/admin/signup-settings");
export const saveSignupSettings = async (body) => put("/admin/signup-settings", body);
export const getContactSettings = async () => api("/admin/contact-settings");
export const saveContactSettings = async (body) => put("/admin/contact-settings", body);
export const getSoundSettings = async () => api("/admin/sound-settings");
export const saveSoundSettings = async (body) => put("/admin/sound-settings", body);
export const getAssignmentSettings = async () => api("/admin/assignment-settings");
export const saveAssignmentSettings = async (body) => put("/admin/assignment-settings", body);
// Share links of a stored document, and taking one back.
export const getDocumentShares = async (id) => api(`/documents/${id}/shares`);
export const revokeDocumentShare = async (shareId) => api(`/documents/shares/${shareId}`, { method: "DELETE" });
