// Platform policies (privacy, terms, rules): versions, publishing and user acceptance.
// Works the same with MongoDB and with the offline development store.
const mongoose = require("mongoose");
const Policy = require("../models/Policy");
const PolicyAcceptance = require("../models/PolicyAcceptance");
const { state, makeId } = require("./fallbackStore");

const dbReady = () => mongoose.connection.readyState === 1;
const TYPES = ["privacy", "terms", "rules"];
const AUDIENCES = ["all", "passenger", "driver"];
const TYPE_LABEL = { privacy: "Privacy Policy", terms: "Terms & Conditions", rules: "Rules & Regulations" };

const plain = (p) => (p && typeof p.toObject === "function" ? p.toObject() : p);
const idOf = (p) => String(p?._id || "");

// Fields an admin may set, checked and trimmed. Returns { value } or { error }.
function cleanPolicyInput(body, { partial = false } = {}) {
  const out = {};
  if (!partial || body.type !== undefined) {
    if (!TYPES.includes(body.type)) return { error: "Choose a policy type" };
    out.type = body.type;
  }
  if (!partial || body.title !== undefined) {
    const title = String(body.title || "").trim();
    if (title.length < 3 || title.length > 120) return { error: "Title must be 3-120 characters" };
    out.title = title;
  }
  if (!partial || body.body !== undefined) {
    const text = String(body.body || "").replace(/\r\n/g, "\n").trim();
    if (text.length < 20) return { error: "Write the policy text (at least 20 characters)" };
    if (text.length > 50000) return { error: "Policy text is too long (50,000 characters at most)" };
    out.body = text;
  }
  if (body.audience !== undefined) {
    if (!AUDIENCES.includes(body.audience)) return { error: "Choose who the policy applies to" };
    out.audience = body.audience;
  }
  if (body.requiresAcceptance !== undefined) out.requiresAcceptance = body.requiresAcceptance !== false;
  if (body.summary !== undefined) out.summary = String(body.summary || "").trim().slice(0, 300);
  return { value: out };
}

const appliesTo = (policy, role) => policy.audience === "all" || policy.audience === role;

async function allPolicies() {
  if (dbReady()) return (await Policy.find().sort({ type: 1, version: -1, updatedAt: -1 }).lean());
  return (state.policies || []).slice().sort((a, b) => a.type.localeCompare(b.type) || (b.version || 0) - (a.version || 0));
}

async function findPolicy(id) {
  if (dbReady()) return mongoose.isValidObjectId(id) ? Policy.findById(id) : null;
  return (state.policies || []).find((p) => idOf(p) === String(id)) || null;
}

// Current published version of each type, optionally only those that apply to a role.
async function publishedPolicies(role) {
  const list = dbReady() ? await Policy.find({ status: "published" }).lean() : (state.policies || []).filter((p) => p.status === "published");
  return list.filter((p) => !role || appliesTo(p, role)).sort((a, b) => TYPES.indexOf(a.type) - TYPES.indexOf(b.type));
}

async function acceptancesOf(userId) {
  if (dbReady()) return PolicyAcceptance.find({ user: String(userId) }).lean();
  return (state.policyAcceptances || []).filter((a) => a.user === String(userId));
}

// Published policies the user must accept and has not yet accepted in their current version.
// Administrators are not asked (they publish the policies).
async function pendingFor(user) {
  if (!user || user.role === "admin") return [];
  const required = (await publishedPolicies(user.role)).filter((p) => p.requiresAcceptance !== false);
  if (!required.length) return [];
  const accepted = new Set((await acceptancesOf(user.id || user._id)).map((a) => String(a.policy)));
  return required.filter((p) => !accepted.has(idOf(p)));
}

async function recordAcceptance(userId, policies, channel = "mobile") {
  const rows = policies.map((p) => ({ user: String(userId), policy: idOf(p), type: p.type, version: p.version, channel, acceptedAt: new Date() }));
  if (!rows.length) return [];
  if (dbReady()) {
    for (const r of rows) {
      await PolicyAcceptance.updateOne({ user: r.user, policy: r.policy }, { $setOnInsert: r }, { upsert: true });
    }
    return rows;
  }
  state.policyAcceptances = state.policyAcceptances || [];
  rows.forEach((r) => {
    if (!state.policyAcceptances.some((a) => a.user === r.user && a.policy === r.policy)) {
      state.policyAcceptances.push({ _id: makeId("acc"), ...r, acceptedAt: r.acceptedAt.toISOString() });
    }
  });
  return rows;
}

// Checks a list of policy ids sent by a client against what is required now for a role.
// Returns { ok, policies } or { ok: false, changed } when the client saw an older version.
async function checkAccepted(role, acceptedIds) {
  const required = (await publishedPolicies(role)).filter((p) => p.requiresAcceptance !== false);
  const given = new Set((Array.isArray(acceptedIds) ? acceptedIds : []).map(String));
  const missing = required.filter((p) => !given.has(idOf(p)));
  return { ok: missing.length === 0, policies: required, missing };
}

async function createDraft(fields, actorId) {
  const now = new Date();
  if (dbReady()) return Policy.create({ ...fields, status: "draft", version: 0, createdBy: actorId, updatedBy: actorId });
  const p = { _id: makeId("pol"), audience: "all", requiresAcceptance: true, summary: "", ...fields, status: "draft", version: 0, createdBy: actorId, updatedBy: actorId, createdAt: now.toISOString(), updatedAt: now.toISOString() };
  state.policies = (state.policies || []).concat(p);
  return p;
}

async function updateDraft(policy, fields, actorId) {
  Object.assign(policy, fields, { updatedBy: actorId });
  if (dbReady()) return policy.save();
  policy.updatedAt = new Date().toISOString();
  return policy;
}

// Publishes a draft as the next version of its type; the previous published version is archived.
async function publish(policy, actorId) {
  const type = policy.type;
  const all = dbReady() ? await Policy.find({ type }).lean() : (state.policies || []).filter((p) => p.type === type);
  const version = Math.max(0, ...all.map((p) => Number(p.version) || 0)) + 1;
  const now = new Date();
  if (dbReady()) {
    await Policy.updateMany({ type, status: "published" }, { $set: { status: "archived" } });
    policy.status = "published"; policy.version = version; policy.publishedAt = now; policy.publishedBy = actorId; policy.updatedBy = actorId;
    return policy.save();
  }
  (state.policies || []).forEach((p) => { if (p.type === type && p.status === "published") p.status = "archived"; });
  Object.assign(policy, { status: "published", version, publishedAt: now.toISOString(), publishedBy: actorId, updatedBy: actorId, updatedAt: now.toISOString() });
  return policy;
}

async function removeDraft(policy) {
  if (dbReady()) return Policy.deleteOne({ _id: policy._id });
  state.policies = (state.policies || []).filter((p) => idOf(p) !== idOf(policy));
  return true;
}

async function acceptanceStats(policyId) {
  if (dbReady()) {
    const rows = await PolicyAcceptance.find({ policy: String(policyId) }).sort({ acceptedAt: -1 }).limit(500).lean();
    const total = await PolicyAcceptance.countDocuments({ policy: String(policyId) });
    return { total, recent: rows };
  }
  const rows = (state.policyAcceptances || []).filter((a) => a.policy === String(policyId));
  return { total: rows.length, recent: rows.slice().sort((a, b) => String(b.acceptedAt).localeCompare(String(a.acceptedAt))).slice(0, 500) };
}

// Public view: what a passenger or driver may read (no author ids).
const publicView = (p) => {
  const x = plain(p);
  return { _id: idOf(x), type: x.type, label: TYPE_LABEL[x.type], title: x.title, body: x.body, summary: x.summary || "", version: x.version, audience: x.audience, requiresAcceptance: x.requiresAcceptance !== false, publishedAt: x.publishedAt };
};

module.exports = {
  TYPES, AUDIENCES, TYPE_LABEL, cleanPolicyInput, allPolicies, findPolicy, publishedPolicies, pendingFor,
  recordAcceptance, checkAccepted, createDraft, updateDraft, publish, removeDraft, acceptanceStats, publicView, idOf, plain,
};
