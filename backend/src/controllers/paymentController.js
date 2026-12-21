// Passenger payments: available methods, wallet, top-ups, transaction status and vouchers.
const asyncHandler = require("express-async-handler");
const { METHODS, LABELS, TOPUP_MIN, TOPUP_MAX } = require("../utils/payments");
const { isConfigured } = require("../utils/mobileMoney");
const svc = require("../utils/paymentService");
const vouchers = require("../utils/vouchers");

const fail = (status, message) => { throw Object.assign(new Error(message), { statusCode: status }); };

exports.getPaymentConfig = asyncHandler(async (req, res) => {
  res.json({
    success: true,
    data: {
      currency: "RWF",
      topUp: { min: TOPUP_MIN, max: TOPUP_MAX },
      methods: METHODS.map((key) => ({
        key,
        label: LABELS[key],
        available: key === "cash" || key === "wallet" ? true : isConfigured(key),
      })),
    },
  });
});

exports.getWallet = asyncHandler(async (req, res) => {
  // Settle mobile money requests still waiting (the passenger may have left the screen
  // before approving), so an approved top-up or ride payment always shows up.
  const waiting = (await svc.listTx(req.user.id)).filter((t) => t.status === "pending" && t.providerRef).slice(0, 5);
  await Promise.all(waiting.map((t) => svc.refreshTransaction(t).catch(() => null)));
  const [balance, txs] = await Promise.all([svc.walletBalance(req.user.id), svc.listTx(req.user.id)]);
  res.json({ success: true, data: { balance, currency: "RWF", transactions: txs.map(svc.publicTx) } });
});

exports.topUpWallet = asyncHandler(async (req, res) => {
  const tx = await svc.startTopUp({ userId: req.user.id, amount: req.body.amount, method: req.body.method, phone: req.body.phone });
  res.status(202).json({
    success: true,
    message: `Approve the payment on ${tx.phone} to add ${Number(tx.amount).toLocaleString("en-US")} RWF to your wallet.`,
    data: svc.publicTx(tx),
  });
});

// Also used to follow a mobile money ride payment until it is approved or declined.
exports.getTransaction = asyncHandler(async (req, res) => {
  const tx = await svc.findTx(req.params.id, req.user.id);
  if (!tx) fail(404, "Transaction not found");
  await svc.refreshTransaction(tx);
  const balance = await svc.walletBalance(req.user.id);
  res.json({ success: true, data: { ...svc.publicTx(tx), walletBalance: balance } });
});

exports.listVouchers = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await vouchers.availableVouchers(req.user.id) });
});

// Checks a code; with a fare it also says how much it takes off.
exports.checkVoucher = asyncHandler(async (req, res) => {
  const v = await vouchers.usableVoucher(req.body.code, req.user.id);
  const fare = Number(req.body.fare) || 0;
  res.json({ success: true, data: { ...vouchers.publicVoucher(v), discount: fare ? vouchers.discountFor(v, fare) : null } });
});
