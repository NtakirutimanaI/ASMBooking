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
    throw new Error(data.error || data.message || `Request failed: ${res.status}`);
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
