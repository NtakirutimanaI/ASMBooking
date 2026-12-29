// Passengers' ratings of drivers, summed up for the administrators' dashboards (web and app):
// average and count, how many of each star, the monthly trend, what passengers praise or complain
// about (quick tags), each driver's standing and the latest comments.

// Quick tags a passenger can add to a rating (the app shows the same list). Kept short and plain.
const RATING_TAGS = {
  good: ["Safe driving", "Polite", "On time", "Clean car", "Knows the way", "Smooth ride"],
  bad: ["Late", "Unsafe driving", "Rude", "Dirty car", "Wrong route", "Asked for extra money"],
};
const ALL_TAGS = [...RATING_TAGS.good, ...RATING_TAGS.bad];
const cleanTags = (tags) => [...new Set((Array.isArray(tags) ? tags : []).map(String).filter((t) => ALL_TAGS.includes(t)))].slice(0, 6);

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const idOf = (v) => (v && typeof v === "object" ? String(v._id || "") : v ? String(v) : "");
const round1 = (n) => Math.round(n * 10) / 10;
const avgOf = (list) => (list.length ? round1(list.reduce((s, r) => s + Number(r.stars || 0), 0) / list.length) : 0);
const LOW = 2; // 1-2 stars: a rating that needs attention

// ratings: passenger -> driver ratings ({ toUser, fromUser, stars, tags, comment, createdAt, ride })
// users:   the people named in them ({ _id, name, plateNumber, role })
// completedTrips: number of completed trips (for "share of trips rated")
function summarizeRatings({ ratings = [], users = [], completedTrips = 0, now = new Date(), months = 6 } = {}) {
  const list = ratings.filter((r) => !r.fromRole || r.fromRole === "passenger");
  const byId = new Map(users.map((u) => [String(u._id), u]));

  const distribution = [5, 4, 3, 2, 1].map((stars) => ({ stars, count: list.filter((r) => Number(r.stars) === stars).length }));

  const monthly = Array.from({ length: months }, (_, i) => {
    const start = new Date(now.getFullYear(), now.getMonth() - (months - 1) + i, 1);
    const end = new Date(start.getFullYear(), start.getMonth() + 1, 1);
    const inMonth = list.filter((r) => { const t = new Date(r.createdAt); return t >= start && t < end; });
    return { label: MONTHS[start.getMonth()], long: `${MONTHS[start.getMonth()]} ${start.getFullYear()}`, average: avgOf(inMonth), count: inMonth.length };
  });

  const tagCount = (names) => names.map((tag) => ({ tag, count: list.filter((r) => (r.tags || []).includes(tag)).length })).filter((x) => x.count).sort((a, b) => b.count - a.count);

  const perDriver = new Map();
  list.forEach((r) => { const id = idOf(r.toUser); if (!perDriver.has(id)) perDriver.set(id, []); perDriver.get(id).push(r); });
  const drivers = [...perDriver.entries()].map(([id, rs]) => {
    const u = byId.get(id) || {};
    const last = rs.slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0];
    return { _id: id, name: u.name || "Driver", plate: u.plateNumber || "", average: avgOf(rs), count: rs.length, low: rs.filter((r) => Number(r.stars) <= LOW).length, lastAt: last?.createdAt || null };
  }).sort((a, b) => b.average - a.average || b.count - a.count);

  const recent = list.slice().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 8).map((r) => ({
    _id: idOf(r._id),
    stars: Number(r.stars),
    tags: r.tags || [],
    comment: r.comment || "",
    driverName: byId.get(idOf(r.toUser))?.name || "Driver",
    passengerName: byId.get(idOf(r.fromUser))?.name || "Passenger",
    ride: idOf(r.ride),
    createdAt: r.createdAt,
  }));

  return {
    average: avgOf(list),
    count: list.length,
    low: list.filter((r) => Number(r.stars) <= LOW).length,
    ratedShare: completedTrips ? Math.min(1, list.length / completedTrips) : 0,
    distribution,
    monthly,
    praise: tagCount(RATING_TAGS.good),
    complaints: tagCount(RATING_TAGS.bad),
    drivers,
    // Lowest first among drivers with at least one rating of 1-2 stars.
    needsAttention: drivers.filter((d) => d.low > 0 || d.average < 3.5).sort((a, b) => a.average - b.average).slice(0, 5),
    recent,
  };
}

module.exports = { RATING_TAGS, ALL_TAGS, cleanTags, summarizeRatings };
