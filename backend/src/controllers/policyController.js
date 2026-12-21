const asyncHandler = require("express-async-handler");
const P = require("../utils/policies");
const { audit } = require("../utils/audit");

const fail = (res, code, message) => { res.status(code); throw new Error(message); };

// ---------- public and signed-in users ----------

// Current published policies; ?audience=passenger|driver limits to what applies to that role.
exports.listPublished = asyncHandler(async (req, res) => {
  const role = ["passenger", "driver"].includes(req.query.audience) ? req.query.audience : undefined;
  res.json({ success: true, data: (await P.publishedPolicies(role)).map(P.publicView) });
});

exports.getPublished = asyncHandler(async (req, res) => {
  const p = (await P.publishedPolicies()).find((x) => x.type === req.params.type);
  if (!p) fail(res, 404, "This policy has not been published yet");
  res.json({ success: true, data: P.publicView(p) });
});

exports.myPending = asyncHandler(async (req, res) => {
  res.json({ success: true, data: (await P.pendingFor(req.user)).map(P.publicView) });
});

// Accepts exactly the policies the user was shown. Ids that are no longer current are refused,
// so nobody can accept text they did not see.
exports.accept = asyncHandler(async (req, res) => {
  const ids = Array.isArray(req.body?.policyIds) ? req.body.policyIds.map(String) : [];
  if (!ids.length) fail(res, 400, "Choose the policies to accept");
  const pending = await P.pendingFor(req.user);
  const current = new Set((await P.publishedPolicies(req.user.role)).map(P.idOf));
  const stale = ids.filter((id) => !current.has(id));
  if (stale.length) {
    return res.status(409).json({ success: false, code: "POLICY_CHANGED", error: "The policies were updated. Please review them again." });
  }
  const chosen = pending.filter((p) => ids.includes(P.idOf(p)));
  const channel = req.body?.channel === "web" ? "web" : "mobile";
  await P.recordAcceptance(req.user.id, chosen, channel);
  res.json({ success: true, data: { accepted: chosen.length, pending: (await P.pendingFor(req.user)).map(P.publicView) } });
});

// ---------- administrators ----------

exports.adminList = asyncHandler(async (req, res) => {
  const list = await P.allPolicies();
  const withCounts = await Promise.all(list.map(async (p) => {
    const x = P.plain(p);
    const stats = x.status === "draft" ? { total: 0 } : await P.acceptanceStats(P.idOf(x));
    return { ...x, _id: P.idOf(x), acceptances: stats.total };
  }));
  res.json({ success: true, data: withCounts });
});

exports.adminCreate = asyncHandler(async (req, res) => {
  const { value, error } = P.cleanPolicyInput(req.body || {});
  if (error) fail(res, 400, error);
  const p = await P.createDraft(value, String(req.user.id));
  await audit(req, "policy.create", "policy", P.idOf(p), `Draft created: ${value.title}`);
  res.status(201).json({ success: true, data: P.plain(p) });
});

exports.adminUpdate = asyncHandler(async (req, res) => {
  const p = await P.findPolicy(req.params.id);
  if (!p) fail(res, 404, "Policy not found");
  if (p.status !== "draft") fail(res, 400, "Published versions cannot be changed. Create a new draft instead.");
  const { value, error } = P.cleanPolicyInput(req.body || {}, { partial: true });
  if (error) fail(res, 400, error);
  delete value.type; // a draft keeps its type
  const saved = await P.updateDraft(p, value, String(req.user.id));
  await audit(req, "policy.update", "policy", P.idOf(p), `Draft edited: ${saved.title}`);
  res.json({ success: true, data: P.plain(saved) });
});

exports.adminPublish = asyncHandler(async (req, res) => {
  const p = await P.findPolicy(req.params.id);
  if (!p) fail(res, 404, "Policy not found");
  if (p.status !== "draft") fail(res, 400, "Only drafts can be published");
  const saved = await P.publish(p, String(req.user.id));
  await audit(req, "policy.publish", "policy", P.idOf(saved), `${P.TYPE_LABEL[saved.type]} version ${saved.version} published`, { type: saved.type, version: saved.version, audience: saved.audience, requiresAcceptance: saved.requiresAcceptance });
  res.json({ success: true, data: P.plain(saved) });
});

exports.adminDeleteDraft = asyncHandler(async (req, res) => {
  const p = await P.findPolicy(req.params.id);
  if (!p) fail(res, 404, "Policy not found");
  if (p.status !== "draft") fail(res, 400, "Published and archived versions are kept as a record and cannot be deleted");
  await P.removeDraft(p);
  await audit(req, "policy.delete_draft", "policy", P.idOf(p), `Draft deleted: ${p.title}`);
  res.json({ success: true, data: { _id: P.idOf(p) } });
});

// Starts a new draft from a published or archived version (so it can be revised).
exports.adminDuplicate = asyncHandler(async (req, res) => {
  const p = await P.findPolicy(req.params.id);
  if (!p) fail(res, 404, "Policy not found");
  const x = P.plain(p);
  const d = await P.createDraft({ type: x.type, title: x.title, body: x.body, audience: x.audience, requiresAcceptance: x.requiresAcceptance !== false, summary: "" }, String(req.user.id));
  await audit(req, "policy.create", "policy", P.idOf(d), `Draft started from version ${x.version}: ${x.title}`);
  res.status(201).json({ success: true, data: P.plain(d) });
});

exports.adminAcceptances = asyncHandler(async (req, res) => {
  const p = await P.findPolicy(req.params.id);
  if (!p) fail(res, 404, "Policy not found");
  res.json({ success: true, data: await P.acceptanceStats(req.params.id) });
});
