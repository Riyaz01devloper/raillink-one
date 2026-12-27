const GST_RATE_BY_TYPE = {
  rail: 0.05,
  ev_cab: 0.05,
  metro: 0.0,
  locker: 0.18,
};

const DEFAULT_COMMISSION_BY_TYPE = {
  rail: 0.02,
  metro: 0.02,
  ev_cab: 0.05,
  locker: 0.05,
};

function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function calculateLegFinancials(legType, fareAmount, partnerCommissionRate) {
  const base = round2(fareAmount);
  const gstRate = GST_RATE_BY_TYPE[legType] ?? 0.05;
  const commissionRate =
    typeof partnerCommissionRate === 'number' && !Number.isNaN(partnerCommissionRate)
      ? partnerCommissionRate
      : DEFAULT_COMMISSION_BY_TYPE[legType] ?? 0.05;

  const gstAmount = round2(base * gstRate);
  const grossAmount = round2(base + gstAmount);
  const platformFee = round2(base * commissionRate);
  const netPayout = round2(base - platformFee);

  return {
    fareAmount: base,
    gstRate,
    gstAmount,
    grossAmount,
    commissionRate,
    platformFee,
    netPayout,
  };
}

function summarizeTotals(legFinancials) {
  const baseTotal = round2(legFinancials.reduce((s, l) => s + l.fareAmount, 0));
  const gstTotal = round2(legFinancials.reduce((s, l) => s + l.gstAmount, 0));
  const grandTotal = round2(baseTotal + gstTotal);
  return { baseTotal, gstTotal, grandTotal };
}

module.exports = {
  GST_RATE_BY_TYPE,
  DEFAULT_COMMISSION_BY_TYPE,
  round2,
  calculateLegFinancials,
  summarizeTotals,
};
