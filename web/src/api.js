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
export const getUsers = () => api("/admin/users");
export const getRides = () => api("/admin/rides");
export const getDrivers = () => api("/admin/drivers");
export const getLiveDrivers = () => api("/admin/live-drivers");
export const getWithdrawals = () => api("/admin/withdrawals");
export const approveWithdrawal = (id, status) => api(`/admin/withdrawals/${id}`, { method: "PUT", body: JSON.stringify({ status }) });
export const getSettings = () => api("/admin/settings");
export const updateSettings = (value) => api("/admin/settings", { method: "PUT", body: JSON.stringify(value) });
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
