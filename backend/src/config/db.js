const mongoose = require("mongoose");

// Reject query-selector injection such as { "$gt": "" } in filters built from user input.
mongoose.set("sanitizeFilter", true);
mongoose.set("strictQuery", true);

const connectDB = async () => {
  if (!process.env.MONGO_URI) {
    console.warn("MONGO_URI is not set: running in offline development mode (local fallback data).");
    return;
  }
  const options = { serverSelectionTimeoutMS: 10000, socketTimeoutMS: 45000, family: 4 };
  try {
    let conn;
    try {
      conn = await mongoose.connect(process.env.MONGO_URI, options);
    } catch (error) {
      // Some routers and phone hotspots refuse the SRV lookups that "mongodb+srv://" addresses need,
      // although normal browsing works. Retry once with public DNS servers (MONGO_DNS_SERVERS to change).
      if (!/querySrv|queryTxt/i.test(error.message)) throw error;
      const servers = String(process.env.MONGO_DNS_SERVERS || "8.8.8.8,1.1.1.1").split(",").map((x) => x.trim()).filter(Boolean);
      console.warn(`Database address lookup failed (${error.message}). Retrying with DNS ${servers.join(", ")}.`);
      require("dns").setServers(servers);
      conn = await mongoose.connect(process.env.MONGO_URI, options);
    }
    console.log(`MongoDB Connected: ${conn.connection.host}`);
  } catch (error) {
    console.error(`Database connection error: ${error.message}`);
    if (process.env.NODE_ENV === "production") process.exit(1);
  }
};

module.exports = connectDB;
