const API = import.meta.env.VITE_API_URL || "/api";

const getToken = () => localStorage.getItem("asm_admin_token");
const setToken = (t) => localStorage.setItem("asm_admin_token", t);
const clearToken = () => localStorage.removeItem("asm_admin_token");

export const api = async (endpoint, options = {}) => {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API}${endpoint}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) { clearToken(); window.location.href = "/login"; }
    throw Object.assign(new Error(data.error || data.message || `Request failed: ${res.status}`), { status: res.status, code: data.code, data: data.data });
  }
  return data;
};

export const login = (email, password) => api("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
export const getStats = () => api("/admin/stats");
// The signed-in admin's own account and inbox (same endpoints as the mobile app).
export const getProfile = () => api("/auth/profile");
export const updateProfile = (body) => api("/auth/profile", { method: "PUT", body: JSON.stringify(body) });
// The signed-in admin's profile photo (JPG, PNG or WebP). Shown in chats as DIRECT RIDE Support.
export const uploadProfilePhoto = async (file) => {
  const form = new FormData();
  form.append("profileImage", file);
  const token = getToken();
  const res = await fetch(`${API}/auth/profile`, { method: "PUT", headers: token ? { Authorization: `Bearer ${token}` } : {}, body: form });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || data.message || "The photo could not be saved.");
  if (!data.data?.profileImage) throw new Error("The photo was not saved. Please try again.");
  return data;
};
export const getMyNotifications = () => api("/rides/notifications");
export const markMyNotificationsRead = () => api("/rides/notifications/read", { method: "PUT" });
export const getUsers = () => api("/admin/users");
export const getRides = () => api("/admin/rides");
export const getDrivers = () => api("/admin/drivers");
export const getLiveDrivers = () => api("/admin/live-drivers");
export const getWithdrawals = () => api("/admin/withdrawals");
export const approveWithdrawal = (id, status) => api(`/admin/withdrawals/${id}`, { method: "PUT", body: JSON.stringify({ status }) });
export const getSettings = () => api("/admin/settings");
export const updateSettings = (value) => api("/admin/settings", { method: "PUT", body: JSON.stringify(value) });
// Passenger sign-up steps (email -> code -> password always; name, phone, terms optional)
export const getSignupSettings = () => api("/admin/signup-settings");
export const saveSignupSettings = (value) => api("/admin/signup-settings", { method: "PUT", body: JSON.stringify(value) });
export const getAssignmentSettings = () => api("/admin/assignment-settings");
export const getSoundSettings = () => api("/admin/sound-settings");
export const getPaymentConfig = () => api("/payments/config");
export const saveSoundSettings = (value) => api("/admin/sound-settings", { method: "PUT", body: JSON.stringify(value) });
export const saveAssignmentSettings = (value) => api("/admin/assignment-settings", { method: "PUT", body: JSON.stringify(value) });
// "Reach us" in the passenger app: website, contact email and phone.
export const getContactSettings = () => api("/admin/contact-settings");
// Fare split (driver / system owner / payment provider fee), driver wallets and debt.
export const getPaymentSplit = () => api("/admin/payment-split");
export const savePaymentSplit = (value) => api("/admin/payment-split", { method: "PUT", body: JSON.stringify(value) });
export const getDriverBalances = () => api("/admin/driver-balances");
export const confirmDebtPayment = (driverId, amount, reference) => api(`/admin/drivers/${driverId}/debt-payment`, { method: "POST", body: JSON.stringify({ amount, reference }) });
export const saveContactSettings = (value) => api("/admin/contact-settings", { method: "PUT", body: JSON.stringify(value) });
export const getPromotions = () => api("/admin/promotions");
export const createPromotion = (p) => api("/admin/promotions", { method: "POST", body: JSON.stringify(p) });
export const getComplaints = () => api("/admin/complaints");
export const updateComplaint = (id, data) => api(`/admin/complaints/${id}`, { method: "PUT", body: JSON.stringify(data) });
export const sendNotification = (payload) => api("/admin/notifications", { method: "POST", body: JSON.stringify(payload) });
export const getAuditLogs = () => api("/admin/audit-logs");
export const assignRide = (rideId, driverId, scheduledTime, plateNumber) => api(`/admin/rides/${rideId}/assign`, { method: "PUT", body: JSON.stringify({ driverId, scheduledTime, plateNumber }) });
export const cancelRideAdmin = (rideId, body) => api(`/admin/rides/${rideId}/cancel`, { method: "PUT", body: JSON.stringify(body || {}) });
export const updateUserRole = (id, role) => api(`/admin/users/${id}/role`, { method: "PUT", body: JSON.stringify({ role }) });
export const updateUser = (id, payload) => api(`/admin/users/${id}`, { method: "PUT", body: JSON.stringify(payload) });
export const deleteUser = (id) => api(`/admin/users/${id}`, { method: "DELETE" });
export const approveDriver = (id) => api(`/admin/drivers/${id}/approve`, { method: "PUT" });
export const rejectDriver = (id, reason) => api(`/admin/drivers/${id}/reject`, { method: "PUT", body: JSON.stringify({ reason }) });

// Driver management. Fields and document files go as one multipart form; the browser sets the boundary.
const sendForm = async (method, endpoint, fields = {}, files = {}) => {
  const form = new FormData();
  Object.entries(fields).forEach(([k, v]) => { if (v !== undefined && v !== null) form.append(k, String(v)); });
  Object.entries(files).forEach(([k, file]) => { if (file) form.append(k, file); });
  const res = await fetch(`${API}${endpoint}`, { method, headers: { Authorization: `Bearer ${getToken()}` }, body: form });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) { clearToken(); window.location.href = "/login"; }
    throw Object.assign(new Error(data.error || `Request failed: ${res.status}`), { status: res.status, code: data.code, data: data.data });
  }
  return data;
};
export const getDriverOptions = () => api("/admin/drivers/options");
export const getDriver = (id) => api(`/admin/drivers/${id}`);
export const createDriver = (fields, files) => sendForm("POST", "/admin/drivers", fields, files);
export const updateDriver = (id, fields, files) => sendForm("PUT", `/admin/drivers/${id}`, fields, files);
export const uploadDriverDocument = (id, key, file) => sendForm("POST", `/admin/drivers/${id}/documents/${key}`, {}, { file });
export const submitDriver = (id) => api(`/admin/drivers/${id}/submit`, { method: "POST" });
// One document approved or rejected on its own: status "approved" | "rejected", note required to reject.
export const reviewDriverDocument = (id, key, status, note) => api(`/admin/drivers/${id}/documents/${key}/review`, { method: "PUT", body: JSON.stringify({ status, note }) });
export const reviewDriver = (id, body) => api(`/admin/drivers/${id}/review`, { method: "POST", body: JSON.stringify(body) });
export const setDriverStatus = (id, status, reason) => api(`/admin/drivers/${id}/status`, { method: "PUT", body: JSON.stringify({ status, reason }) });

export { getToken, setToken, clearToken };

// Policies (privacy, terms, rules) and the admin action log
export const getPolicies = () => api("/admin/policies");
export const createPolicy = (p) => api("/admin/policies", { method: "POST", body: JSON.stringify(p) });
export const updatePolicy = (id, p) => api(`/admin/policies/${id}`, { method: "PUT", body: JSON.stringify(p) });
export const publishPolicy = (id) => api(`/admin/policies/${id}/publish`, { method: "POST" });
export const duplicatePolicy = (id) => api(`/admin/policies/${id}/duplicate`, { method: "POST" });
export const deletePolicy = (id) => api(`/admin/policies/${id}`, { method: "DELETE" });
export const getPolicyAcceptances = (id) => api(`/admin/policies/${id}/acceptances`);
export const getActionLog = (params = {}) => api(`/admin/audit?${new URLSearchParams(params).toString()}`);

// Bills, reports and the document archive
const post = (u, body) => api(u, { method: "POST", body: JSON.stringify(body || {}) });
export const getDocumentOptions = () => api("/documents/options");
export const getDocuments = (params = {}) => api(`/documents?${new URLSearchParams(Object.entries(params).filter(([, v]) => v !== "" && v != null)).toString()}`);
export const getDocument = (id) => api(`/documents/${id}`);
export const previewReport = (category, filters) => post("/documents/reports/preview", { category, filters });
export const generateReport = (category, filters, format) => post("/documents/reports", { category, filters, format });
export const createInvoice = (body) => post("/documents/invoices", body);
export const voidDocument = (id, reason) => post(`/documents/${id}/void`, { reason });
export const shareDocument = (id, hours, note) => post(`/documents/${id}/share`, { hours, note });
export const revokeShare = (shareId) => api(`/documents/shares/${shareId}`, { method: "DELETE" });
// The stored file, fetched with the admin's sign-in (never through a public URL).
export const fetchDocumentFile = async (id, download = false) => {
  const res = await fetch(`${API}/documents/${id}/file${download ? "?download=1" : ""}`, { headers: { Authorization: `Bearer ${getToken()}` } });
  if (!res.ok) {
    if (res.status === 401) { clearToken(); window.location.href = "/login"; }
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `Could not open the document (${res.status})`);
  }
  return res.blob();
};

// Vehicle categories and registered vehicles
const qs = (params = {}) => new URLSearchParams(Object.entries(params).filter(([, v]) => v !== "" && v != null)).toString();
export const getVehicleCategoryOptions = () => api("/vehicle-categories/admin/options");
export const getVehicleCategories = (params = {}) => api(`/vehicle-categories/admin?${qs(params)}`);
export const getVehicleCategory = (id) => api(`/vehicle-categories/admin/${id}`);
export const createVehicleCategory = (body) => api("/vehicle-categories/admin", { method: "POST", body: JSON.stringify(body) });
export const updateVehicleCategory = (id, body) => api(`/vehicle-categories/admin/${id}`, { method: "PUT", body: JSON.stringify(body) });
export const setVehicleCategoryStatus = (id, status) => api(`/vehicle-categories/admin/${id}/status`, { method: "POST", body: JSON.stringify({ status }) });
export const deleteVehicleCategory = (id) => api(`/vehicle-categories/admin/${id}`, { method: "DELETE" });
export const removeVehicleCategoryImage = (id) => api(`/vehicle-categories/admin/${id}/image`, { method: "DELETE" });
// Multipart upload: the browser sets the Content-Type boundary itself.
export const uploadVehicleCategoryImage = async (id, file) => {
  const form = new FormData();
  form.append("image", file);
  const res = await fetch(`${API}/vehicle-categories/admin/${id}/image`, { method: "POST", headers: { Authorization: `Bearer ${getToken()}` }, body: form });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) { clearToken(); window.location.href = "/login"; }
    throw Object.assign(new Error(data.error || `Upload failed: ${res.status}`), { status: res.status, code: data.code });
  }
  return data;
};
export const getFleetVehicles = (params = {}) => api(`/vehicle-categories/admin/vehicles?${qs(params)}`);
export const createFleetVehicle = (body) => api("/vehicle-categories/admin/vehicles", { method: "POST", body: JSON.stringify(body) });
export const updateFleetVehicle = (id, body) => api(`/vehicle-categories/admin/vehicles/${id}`, { method: "PUT", body: JSON.stringify(body) });
export const removeFleetVehicle = (id) => api(`/vehicle-categories/admin/vehicles/${id}`, { method: "DELETE" });
export const getPublishedVehicleCategories = () => api("/vehicle-categories");

// Location-based pricing (zones, versioned price rules, road sections, fare simulator)
const pj = (method, body) => ({ method, body: JSON.stringify(body || {}) });
export const getPricingOverview = () => api("/pricing/admin/overview");
// Waiting time and parking fees (admin rules; removing a parking fee from a ride)
export const getTripCharges = () => api("/admin/trip-charges");
export const saveTripCharges = (body) => api("/admin/trip-charges", pj("PUT", body));
export const getRideCharges = (id) => api(`/rides/${id}/charges`);
export const removeRideParking = (id, entryId, reason) => api(`/admin/rides/${id}/parking/${entryId}/remove`, pj("POST", { reason }));
export const getPricingZones = () => api("/pricing/admin/zones");
export const createPricingZone = (b) => api("/pricing/admin/zones", pj("POST", b));
export const updatePricingZone = (id, b) => api(`/pricing/admin/zones/${id}`, pj("PUT", b));
export const getPricingRules = (params = {}) => api(`/pricing/admin/rules?${qs(params)}`);
export const getPricingRule = (id) => api(`/pricing/admin/rules/${id}`);
export const createPricingRule = (b) => api("/pricing/admin/rules", pj("POST", b));
export const updatePricingRule = (id, b) => api(`/pricing/admin/rules/${id}`, pj("PUT", b));
export const editPricingRule = (id) => api(`/pricing/admin/rules/${id}/edit`, pj("POST"));
export const publishPricingRule = (id) => api(`/pricing/admin/rules/${id}/publish`, pj("POST"));
export const deactivatePricingRule = (id) => api(`/pricing/admin/rules/${id}/deactivate`, pj("POST"));
export const deletePricingRule = (id) => api(`/pricing/admin/rules/${id}`, { method: "DELETE" });
export const getRoadSections = () => api("/pricing/admin/roads");
export const createRoadSection = (b) => api("/pricing/admin/roads", pj("POST", b));
export const updateRoadSection = (id, b) => api(`/pricing/admin/roads/${id}`, pj("PUT", b));
export const verifyRoadSection = (id) => api(`/pricing/admin/roads/${id}/verify`, pj("POST"));
export const updatePricingSettings = (b) => api("/pricing/admin/settings", pj("PUT", b));
export const simulateFare = (b) => api("/pricing/admin/simulate", pj("POST", b));
export const getPricingHistory = () => api("/pricing/admin/history");

// Messaging: ride chats and support conversations (live updates come over the socket, see chat/ChatContext.jsx)
export const chatApi = {
  conversations: () => api("/chat/conversations"),
  unreadCount: () => api("/chat/unread-count"),
  openRide: (rideId) => api(`/chat/conversations/ride/${encodeURIComponent(rideId)}`, { method: "POST", body: "{}" }),
  openSupport: (userId) => api(`/chat/conversations/support/${encodeURIComponent(userId)}`, { method: "POST", body: "{}" }),
  get: (id) => api(`/chat/conversations/${encodeURIComponent(id)}`),
  messages: (id, before) => api(`/chat/conversations/${encodeURIComponent(id)}/messages?limit=40${before ? `&before=${encodeURIComponent(before)}` : ""}`),
  send: (id, body) => api(`/chat/conversations/${encodeURIComponent(id)}/messages`, { method: "POST", body: JSON.stringify(body) }),
  markRead: (id) => api(`/chat/conversations/${encodeURIComponent(id)}/read`, { method: "POST", body: "{}" }),
  // An email from DIRECT RIDE support to one user (sent by the server; the user can reply by email).
  sendEmail: (userId, subject, message) => api("/chat/email", { method: "POST", body: JSON.stringify({ userId, subject, message }) }),
  uploadPhoto: async (id, file) => {
    const form = new FormData();
    form.append("photo", file);
    const res = await fetch(`${API}/chat/conversations/${encodeURIComponent(id)}/attachments`, { method: "POST", headers: { Authorization: `Bearer ${getToken()}` }, body: form });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401) { clearToken(); window.location.href = "/login"; }
      throw Object.assign(new Error(data.error || `Upload failed: ${res.status}`), { status: res.status });
    }
    return data;
  },
};

// Where the real-time server lives: the API's origin (same origin in development, through the Vite proxy).
export const SOCKET_ORIGIN = /^https?:\/\//i.test(API) ? new URL(API).origin : window.location.origin;
