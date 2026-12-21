// One place for the money rules used by driver earnings, bills and reports.
// Commission is taken from the trip fare of completed rides (the voucher discount is
// not deducted from the driver's share), exactly as the driver earnings screen shows it.
const COMMISSION_RATE = 0.2;

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

// Money figures of one ride.
function rideMoney(r) {
  const fare = Math.max(0, num(r.fare));
  const discount = Math.min(fare, Math.max(0, num(r.discount)));
  const paid = r.paymentStatus === "paid";
  // What the passenger was (or will be) charged: the recorded amount when paid.
  const charged = paid && r.amountPaid !== undefined && r.amountPaid !== null ? Math.max(0, num(r.amountPaid)) : fare - discount;
  const completed = r.status === "completed";
  const commission = completed ? Math.round(fare * COMMISSION_RATE) : 0;
  return {
    fare, discount, charged,
    amountPaid: paid ? charged : 0,
    balanceDue: paid ? 0 : (r.status === "cancelled" ? 0 : charged),
    commission,
    driverNet: completed ? fare - commission : 0,
  };
}

const rwf = (n) => `RWF ${Math.round(num(n)).toLocaleString("en-US")}`;

module.exports = { COMMISSION_RATE, rideMoney, rwf, num };
