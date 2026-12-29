// Ratings: passengers rate drivers with stars, quick tags and a comment once a trip is completed.
// A rating cannot be changed, the driver is told, and administrators see the summary on the dashboard.
const { test } = require("node:test");
const assert = require("node:assert/strict");

function registerRatingTests(ctx) {
  const { state } = require("../src/utils/fallbackStore");
  const { summarizeRatings, cleanTags } = require("../src/utils/ratingStats");
  const login = async (role) => (await ctx.api.post("/auth/login", ctx.creds[role])).body.data.token;
  const idOf = (role) => String(state.users.find((u) => u.email === ctx.creds[role].email)._id);

  test("ratings: stars, known tags and a comment are saved once; the rating cannot be changed", async () => {
    const [passenger, admin] = [await login("passenger"), await login("admin")];
    const passengerId = idOf("passenger"); const driverId = idOf("driver");
    const ride = { _id: `ride-rating-${Date.now()}`, passenger: passengerId, driver: driverId, status: "completed", fare: 3000, pickup: { address: "A" }, dropoff: { address: "B" }, statusHistory: [], createdAt: new Date().toISOString() };
    state.rides.unshift(ride);
    try {
      const r = await ctx.api.post("/ratings", { rideId: ride._id, toUserId: driverId, stars: 4, tags: ["Polite", "On time", "Not a real tag"], comment: "Nice trip" }, { token: passenger });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      assert.deepEqual(r.body.data.tags, ["Polite", "On time"], "unknown tags are dropped");
      assert.equal(ride.ratedByPassenger, true);

      const again = await ctx.api.post("/ratings", { rideId: ride._id, toUserId: driverId, stars: 1, comment: "changed my mind" }, { token: passenger });
      assert.equal(again.status, 400, "a second rating (an edit) is refused");
      const saved = state.ratings.filter((x) => String(x.ride) === ride._id);
      assert.equal(saved.length, 1);
      assert.equal(saved[0].stars, 4, "the first rating is kept unchanged");

      const told = (state.notifications || []).find((n) => String(n.user) === driverId && n.title === "New rating: 4 stars" && String(n.ride) === ride._id);
      assert.ok(told, "the driver is told about the rating");
      assert.match(told.message, /Polite, On time/);

      const stats = await ctx.api.get("/admin/stats", { token: admin });
      assert.equal(stats.status, 200);
      const rs = stats.body.data.ratings;
      assert.ok(rs.count >= 1 && rs.average > 0);
      assert.equal(rs.distribution.length, 5);
      assert.ok(rs.praise.some((x) => x.tag === "Polite"));
      assert.ok(rs.recent.some((x) => x.comment === "Nice trip"));
    } finally {
      state.rides = state.rides.filter((x) => x !== ride);
      state.ratings = (state.ratings || []).filter((x) => String(x.ride) !== ride._id);
    }
  });

  test("ratings: one rating per trip; each other trip can be rated once too", async () => {
    const passenger = await login("passenger");
    const passengerId = idOf("passenger"); const driverId = idOf("driver");
    const trip = (n) => ({ _id: `ride-once-${n}-${Date.now()}`, passenger: passengerId, driver: driverId, status: "completed", fare: 2000, pickup: { address: "A" }, dropoff: { address: "B" }, statusHistory: [], createdAt: new Date().toISOString() });
    const [a, b, c] = [trip("a"), trip("b"), trip("c")];
    state.rides.unshift(a, b, c);
    const rate = (ride, stars) => ctx.api.post("/ratings", { rideId: ride._id, toUserId: driverId, stars }, { token: passenger });
    try {
      assert.equal((await rate(a, 5)).status, 201, "first trip");
      assert.equal((await rate(b, 3)).status, 201, "another trip can be rated");
      const again = await rate(a, 1);
      assert.equal(again.status, 400, "the first trip cannot be rated again");
      assert.match(again.body.error || again.body.message || "", /already rated this trip/);
      // Two taps at the same moment on a third trip: exactly one rating is kept.
      const both = await Promise.all([rate(c, 4), rate(c, 2)]);
      assert.deepEqual(both.map((x) => x.status).sort(), [201, 400]);
      for (const ride of [a, b, c]) assert.equal(state.ratings.filter((x) => String(x.ride) === ride._id).length, 1, `one rating for ${ride._id}`);
      assert.equal(state.ratings.find((x) => String(x.ride) === a._id).stars, 5, "the first trip keeps its first rating");
    } finally {
      const ids = [a._id, b._id, c._id];
      state.rides = state.rides.filter((x) => !ids.includes(x._id));
      state.ratings = (state.ratings || []).filter((x) => !ids.includes(String(x.ride)));
    }
  });

  test("ratings: only the admin dashboard has the summary", async () => {
    const passenger = await login("passenger");
    assert.equal((await ctx.api.get("/admin/stats", { token: passenger })).status, 403);
  });

  test("rating summary: averages, stars given, tags, drivers needing attention", () => {
    const now = new Date(2026, 11, 20);
    const at = (m, d) => new Date(2026, m, d).toISOString();
    const users = [{ _id: "d1", name: "Ann", plateNumber: "RAA 1" }, { _id: "d2", name: "Bob" }, { _id: "p1", name: "Pat" }];
    const ratings = [
      { _id: "r1", toUser: "d1", fromUser: "p1", fromRole: "passenger", stars: 5, tags: ["Polite"], createdAt: at(11, 1) },
      { _id: "r2", toUser: "d1", fromUser: "p1", fromRole: "passenger", stars: 4, tags: ["Polite", "Clean car"], createdAt: at(10, 5) },
      { _id: "r3", toUser: "d2", fromUser: "p1", fromRole: "passenger", stars: 1, tags: ["Late", "Rude"], comment: "Very late", createdAt: at(11, 10) },
      { _id: "r4", toUser: "p1", fromUser: "d1", fromRole: "driver", stars: 2, createdAt: at(11, 11) }, // a driver rating a passenger: left out
    ];
    const s = summarizeRatings({ ratings, users, completedTrips: 6, now });
    assert.equal(s.count, 3);
    assert.equal(s.average, 3.3);
    assert.equal(s.ratedShare, 0.5);
    assert.deepEqual(s.distribution.map((x) => x.count), [1, 1, 0, 0, 1]);
    assert.equal(s.monthly.length, 6);
    assert.deepEqual(s.monthly.slice(-2).map((x) => [x.label, x.count, x.average]), [["Nov", 1, 4], ["Dec", 2, 3]]);
    assert.deepEqual(s.praise[0], { tag: "Polite", count: 2 });
    assert.deepEqual(s.complaints.map((x) => x.tag).sort(), ["Late", "Rude"]);
    assert.equal(s.drivers[0].name, "Ann");
    assert.deepEqual(s.needsAttention.map((x) => x.name), ["Bob"]);
    assert.equal(s.recent[0].comment, "Very late");
    assert.deepEqual(cleanTags(["Late", "Late", "hack", 5]), ["Late"]);
  });
}

module.exports = { registerRatingTests };
