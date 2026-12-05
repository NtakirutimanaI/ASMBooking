export const MOCK_USER = {
  id: "1",
  name: "Jean Umunyana",
  email: "jean@example.com",
  phone: "+250 788 123 456",
  role: "passenger",
  profileImage: null,
  rating: 4.9,
  totalRides: 24,
};

export const MOCK_DRIVER = {
  id: "d1",
  name: "Paul Ndayisaba",
  email: "paul@example.com",
  phone: "+250 788 987 654",
  role: "driver",
  vehicleType: "car",
  vehicleModel: "Toyota Prius",
  vehicleNumber: "RAA 123F",
  vehicleColor: "White",
  rating: 4.8,
  totalRides: 156,
  isOnline: true,
  earnings: 450000,
};

export const MOCK_RIDES = [
  {
    id: "r1",
    passenger: "Jean Umunyana",
    driver: "Paul Ndayisaba",
    pickup: "Kigali Convention Centre, Kigali",
    dropoff: "Kimihurura, Kigali",
    fare: 2500,
    distance: "3.2 km",
    duration: "12 min",
    status: "completed",
    paymentMethod: "cash",
    date: "2026-12-04 14:30",
  },
  {
    id: "r2",
    passenger: "Jean Umunyana",
    driver: "Alice Mukamana",
    pickup: "Kigali International Airport",
    dropoff: "Nyamirambo, Kigali",
    fare: 4500,
    distance: "8.5 km",
    duration: "25 min",
    status: "completed",
    paymentMethod: "mobile money",
    date: "2026-12-03 09:15",
  },
  {
    id: "r3",
    passenger: "Jean Umunyana",
    driver: "Coming soon",
    pickup: "Kimironko Market, Kigali",
    dropoff: "Remera, Kigali",
    fare: 3000,
    distance: "4.1 km",
    duration: "15 min",
    status: "requested",
    paymentMethod: "cash",
    date: "2026-12-05 08:00",
  },
];

export const MOCK_DRIVER_RIDES = [
  {
    id: "r3",
    passenger: "Jean Umunyana",
    pickup: "Kimironko Market, Kigali",
    dropoff: "Remera, Kigali",
    fare: 3000,
    status: "requested",
    date: "2026-12-05 08:00",
  },
  {
    id: "r4",
    passenger: "Grace Umutoni",
    pickup: "Kigali City Tower",
    dropoff: "Gisozi, Kigali",
    fare: 3500,
    status: "accepted",
    date: "2026-12-05 09:30",
  },
  {
    id: "r5",
    passenger: "Samuel Bizimana",
    pickup: "Nyarugenge, Kigali",
    dropoff: "Kacyiru, Kigali",
    fare: 2800,
    status: "completed",
    date: "2026-12-04 16:45",
  },
];

export const MOCK_ADMIN_STATS = {
  totalUsers: 1250,
  totalDrivers: 89,
  totalPassengers: 1161,
  totalRides: 3420,
  completedRides: 3150,
};

export const MOCK_ALL_USERS = [
  { id: "1", name: "Jean Umunyana", email: "jean@example.com", role: "passenger", phone: "+250 788 123 456" },
  { id: "2", name: "Paul Ndayisaba", email: "paul@example.com", role: "driver", phone: "+250 788 987 654" },
  { id: "3", name: "Alice Mukamana", email: "alice@example.com", role: "driver", phone: "+250 788 111 222" },
  { id: "4", name: "Grace Umutoni", email: "grace@example.com", role: "passenger", phone: "+250 788 333 444" },
  { id: "5", name: "Samuel Bizimana", email: "samuel@example.com", role: "passenger", phone: "+250 788 555 666" },
];

export const MOCK_ALL_RIDES = [
  { id: "r1", passenger: "Jean Umunyana", driver: "Paul Ndayisaba", pickup: "Kigali Convention Centre", dropoff: "Kimihurura", fare: 2500, status: "completed" },
  { id: "r2", passenger: "Jean Umunyana", driver: "Alice Mukamana", pickup: "Kigali International Airport", dropoff: "Nyamirambo", fare: 4500, status: "completed" },
  { id: "r3", passenger: "Jean Umunyana", driver: "Coming soon", pickup: "Kimironko Market", dropoff: "Remera", fare: 3000, status: "requested" },
  { id: "r4", passenger: "Grace Umutoni", driver: "Paul Ndayisaba", pickup: "Kigali City Tower", dropoff: "Gisozi", fare: 3500, status: "accepted" },
  { id: "r5", passenger: "Samuel Bizimana", driver: "Alice Mukamana", pickup: "Nyarugenge", dropoff: "Kacyiru", fare: 2800, status: "completed" },
];
