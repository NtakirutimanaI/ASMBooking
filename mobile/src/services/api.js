// Change this to your deployed backend URL after deploying on Render
export const API_BASE = "https://asmbooking-backend.onrender.com/api";

const api = async (endpoint, options = {}) => {
  const token = localStorage.getItem("token");
  const headers = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  const res = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
  });

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.error || `Request failed: ${res.status}`);
  }

  return res.json();
};

export const login = async (email, password) => {
  return api("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
};

export const register = async (userData) => {
  return api("/auth/register", { method: "POST", body: JSON.stringify(userData) });
};

export const getProfile = async () => {
  return api("/auth/profile");
};

export const updateProfile = async (data) => {
  return api("/auth/profile", { method: "PUT", body: JSON.stringify(data) });
};

export const requestRide = async (rideData) => {
  return api("/rides", { method: "POST", body: JSON.stringify(rideData) });
};

export const getMyRides = async () => {
  return api("/rides/my");
};

export const cancelRide = async (rideId) => {
  return api(`/rides/${rideId}/cancel`, { method: "PUT" });
};

export const toggleAvailability = async (isOnline) => {
  return api("/drivers/availability", {
    method: "PUT",
    body: JSON.stringify({ isOnline }),
  });
};

export const updateLocation = async (location) => {
  return api("/drivers/location", { method: "PUT", body: JSON.stringify(location) });
};

export const getDriverRides = async () => {
  return api("/drivers/my-rides");
};

export const acceptRide = async (rideId) => {
  return api(`/drivers/rides/${rideId}/accept`, { method: "PUT" });
};

export const completeRide = async (rideId) => {
  return api(`/drivers/rides/${rideId}/complete`, { method: "PUT" });
};
