/*
 * Every rate and rule the calculator uses.
 * Change a number here and the page, the print-out and the explanations follow.
 *
 * Interest methods:
 *   reducing  interest on the reducing balance. For the whole loan it is
 *             amount × (yearly rate ÷ 12) × (months + 1) ÷ 2, spread evenly over
 *             the months, as in the SACCO's loan spreadsheet.
 *   flat      straight line: amount × monthly rate × months. Give the product
 *             a monthlyRate, or a yearlyRate whose twelfth is the monthly rate.
 */
// checksShares: the loan must fit within the shares multiplier (with a share boost if not).
// fees: insurance and the processing fee come off the pay-out.
export const PRODUCTS = [
  { id: 'normal', name: 'Normal loan', method: 'reducing', yearlyRate: 0.135, checksShares: true, fees: true, defaultMonths: 36 },
  { id: 'education', name: 'Educational loan', method: 'reducing', yearlyRate: 0.135, checksShares: true, fees: true, defaultMonths: 12 },
  { id: 'emergency', name: 'Emergency loan', method: 'reducing', yearlyRate: 0.135, checksShares: true, fees: true, defaultMonths: 12 },
  { id: 'topup', name: 'Top-up loan', method: 'reducing', yearlyRate: 0.135, checksShares: true, fees: true, topUp: true, defaultMonths: 36 },
  { id: 'product', name: 'Product loan', method: 'flat', yearlyRate: 0.15, checksShares: false, fees: false, defaultMonths: 12 },
  { id: 'advance', name: 'Salary advance', method: 'flat', monthlyRate: 0.1, checksShares: false, fees: false, defaultMonths: 1 },
];

export const RULES = {
  // All loans together, the new one included, may be up to this many times the member's shares.
  sharesMultiplier: 3,
  // Interest on a share boost; the boost and this interest come out of the loan.
  boostInterestRate: 0.1,
  // Every member must hold at least this much share capital; a shortfall joins the share boost.
  minShareCapital: 10_000,
  // Processing fee, as a share of the amount (for a top-up, of the amount added).
  processingFeeRate: 0.005,
  // Insurance = amount × (perMonth × months + fixed) ÷ divisor (for a top-up, on the amount added).
  insurance: { perMonth: 5.03, fixed: 21.15, divisor: 6000 },
  // After the new deduction, net pay must stay above this share of basic salary.
  netPayFloor: 1 / 3,
  maxMonths: 120,
  maxAmount: 100_000_000,
};
