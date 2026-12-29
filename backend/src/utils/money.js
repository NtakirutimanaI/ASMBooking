// One place for the money rules used by driver earnings, bills and reports.
// Commission is taken from the trip fare of completed rides (the voucher discount is
// not deducted from the driver's share), exactly as the driver earnings screen shows it.
// The platform's share of a fare (system owner + payment provider fee) comes from the fare split
// administrators set (Payments > Fare split); utils/settlement.js keeps it up to date here.
let RATE = 0.2;
const commissionRate = () => RATE;
const setCommissionRate = (r) => { const n = Number(r); if (Number.isFinite(n) && n >= 0 && n <= 1) RATE = n; };

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const parkingOf = (r) => Math.max(0, num(r?.extraCharges?.parking?.fee));
// What DIRECT RIDE keeps from one completed ride: once the driver ended the trip it is the
// recorded split (system owner income + payment provider fee); before, the current rate (parking excluded).
const settledCut = (r) => (r?.settlement && r.settlement.driverShare != null ? Math.max(0, num(r.settlement.systemShare) + num(r.settlement.providerFee)) : null);
const commissionOf = (r) => settledCut(r) ?? Math.round(Math.max(0, num(r.fare) - parkingOf(r)) * RATE);

// Money figures of one ride.
function rideMoney(r) {
  const fare = Math.max(0, num(r.fare));
  const discount = Math.min(fare, Math.max(0, num(r.discount)));
  const paid = r.paymentStatus === "paid";
  // What the passenger was (or will be) charged: the recorded amount when paid.
  const charged = paid && r.amountPaid !== undefined && r.amountPaid !== null ? Math.max(0, num(r.amountPaid)) : fare - discount;
  const completed = r.status === "completed";
  // Parking is paid back to the driver in full: no commission on it.
  const parking = completed ? Math.min(fare, parkingOf(r)) : 0;
  const commission = completed ? (settledCut(r) ?? Math.round((fare - parking) * RATE)) : 0;
  // Paid before waiting/parking were added: that part is paid, the rest is still due.
  const prepaid = !paid && r.prepaid ? Math.max(0, num(r.prepaid.amount)) : 0;
  return {
    fare, discount, charged, parking,
    amountPaid: paid ? charged : prepaid,
    balanceDue: paid ? 0 : (r.status === "cancelled" ? 0 : Math.max(0, charged - prepaid)),
    commission,
    driverNet: completed ? fare - commission : 0,
  };
}

const rwf = (n) => `RWF ${Math.round(num(n)).toLocaleString("en-US")}`;

module.exports = { commissionRate, setCommissionRate, rideMoney, rwf, num, commissionOf, parkingOf };
