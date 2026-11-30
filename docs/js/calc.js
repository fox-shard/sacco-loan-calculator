// The loan arithmetic. No DOM here, so the tests can run it in Node.
import { PRODUCTS, RULES } from './rates.js';

export { PRODUCTS, RULES };

// Half a cent: differences smaller than this are rounding noise.
const EPS = 0.005;

const DIGITS = 'Use digits only, for example 25,000.';
const MONTHS = `Enter whole months, from 1 to ${RULES.maxMonths}.`;

const twoPlaces = new Intl.NumberFormat('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const wholeShillings = new Intl.NumberFormat('en-KE', { maximumFractionDigits: 0 });

export function productById(id) {
  return PRODUCTS.find((product) => product.id === id) ?? PRODUCTS[0];
}

/** "150,000" or " KSh 1,500.50 " → number; empty → null; anything else → NaN. */
export function parseAmount(text) {
  if (text == null) return null;
  const compact = String(text).replace(/ksh|kes|[\s,]/gi, '');
  if (compact === '') return null;
  return /^-?(\d+\.?\d*|\.\d+)$/.test(compact) ? Number(compact) : NaN;
}

/** 0.135 → "13.5%" */
export function percent(rate) {
  return `${Number((rate * 100).toFixed(4))}%`;
}

/** 10067.708 → "10,067.71" */
export function figure(amount) {
  return twoPlaces.format(Math.abs(amount) < EPS ? 0 : amount);
}

/** 10067.708 → "KSh 10,067.71"; negatives get a minus sign. */
export function money(amount, decimals = 2) {
  const value = Math.abs(amount) < EPS ? 0 : amount;
  const digits = decimals === 0 ? wholeShillings.format(Math.abs(value)) : twoPlaces.format(Math.abs(value));
  return `${value < 0 ? '−' : ''}KSh ${digits}`;
}

export function monthsText(months) {
  return months === 1 ? '1 month' : `${months} months`;
}

/** A straight-line product's rate per month: its monthlyRate, or a twelfth of its yearlyRate. */
export function flatMonthlyRate(product) {
  return product.monthlyRate ?? product.yearlyRate / 12;
}

export function describeRate(product) {
  switch (product.method) {
    case 'reducing':
      return `${percent(product.yearlyRate)} a year on the reducing balance`;
    case 'flat':
      return product.monthlyRate != null
        ? `${percent(product.monthlyRate)} a month, straight line`
        : `${percent(product.yearlyRate)} a year (${percent(product.yearlyRate / 12)} a month), straight line`;
    default:
      throw new Error(`Unknown interest method: ${product.method}`);
  }
}

/** Interest for the whole loan. */
export function totalInterest(product, amount, months) {
  switch (product.method) {
    case 'reducing':
      return (amount * (product.yearlyRate / 12) * (months + 1)) / 2;
    case 'flat':
      return amount * flatMonthlyRate(product) * months;
    default:
      throw new Error(`Unknown interest method: ${product.method}`);
  }
}

/** The same deduction every month: (amount + interest) ÷ months. */
export function monthlyDeduction(product, amount, months) {
  return (amount + totalInterest(product, amount, months)) / months;
}

export function insurance(amount, months) {
  const { perMonth, fixed, divisor } = RULES.insurance;
  return (amount * (perMonth * months + fixed)) / divisor;
}

export function processingFee(amount) {
  return amount * RULES.processingFeeRate;
}

/** The largest whole-shilling loan whose monthly deduction fits in `room`. */
export function largestLoanFor(product, room, months) {
  if (!(room > 0)) return 0;
  let amount = Math.floor(room / monthlyDeduction(product, 1, months));
  while (amount > 0 && monthlyDeduction(product, amount, months) > room + 1e-9) amount -= 1;
  return amount;
}

function numberError(value, { above = false } = {}) {
  if (!Number.isFinite(value)) return DIGITS;
  if (above && value <= 0) return 'Enter more than 0.';
  if (value < 0) return 'Enter 0 or more.';
  return null;
}

function validate(product, input) {
  const errors = {};
  const { amount, months } = input;

  if (amount == null) errors.amount = 'Enter the amount, for example 150,000.';
  else if (numberError(amount, { above: true })) errors.amount = numberError(amount, { above: true });
  else if (amount > RULES.maxAmount) errors.amount = `Enter an amount up to ${money(RULES.maxAmount, 0)}.`;

  if (months == null) errors.months = 'Enter the number of months.';
  else if (!Number.isInteger(months) || months < 1 || months > RULES.maxMonths) errors.months = MONTHS;

  if (product.topUp) {
    const { oldBalance, oldDeduction } = input;
    if (oldBalance == null) errors.oldBalance = 'Enter the balance of the loan being topped up.';
    else if (numberError(oldBalance)) errors.oldBalance = numberError(oldBalance);
    else if (!errors.amount && oldBalance >= amount) errors.oldBalance = 'The new loan must be more than the balance it clears.';
    if (oldDeduction != null && numberError(oldDeduction)) errors.oldDeduction = numberError(oldDeduction);
  }

  if (product.checksShares) {
    for (const name of ['shares', 'shareCapital']) {
      if (input[name] != null && numberError(input[name])) errors[name] = numberError(input[name]);
    }
    loansOf(input).forEach((value, index) => {
      if (value != null && numberError(value)) errors[`loan${index + 1}`] = numberError(value);
    });
  }

  if (input.basic != null && numberError(input.basic, { above: true })) {
    errors.basic = Number.isFinite(input.basic) ? 'Enter a basic salary above 0.' : DIGITS;
  }
  if (input.netPay != null && numberError(input.netPay)) errors.netPay = numberError(input.netPay);

  if (input.shortTermAllowances != null) {
    if (numberError(input.shortTermAllowances)) errors.shortTermAllowances = numberError(input.shortTermAllowances);
    else if (Number.isFinite(input.netPay) && input.shortTermAllowances > input.netPay) {
      errors.shortTermAllowances = "Short-term allowances can't be more than the net pay.";
    }
  }
  clearedOf(input).forEach((value, index) => {
    if (value != null && numberError(value)) errors[`cleared${index + 1}`] = numberError(value);
  });
  return errors;
}

/** The member's other loan balances: a list, or a single figure. */
function loansOf(input) {
  return Array.isArray(input.otherLoans) ? input.otherLoans : [input.otherLoans ?? null];
}

/** The loans entered and their sum; blank and unreadable entries are left out. */
export function loansTotal(input) {
  const entered = loansOf(input).filter((value) => Number.isFinite(value) && value >= 0);
  return { total: entered.reduce((sum, value) => sum + value, 0), count: entered.filter((value) => value > 0).length };
}

/** Monthly deductions of loans paid off that still show on the payslip: a list, or a single figure. */
function clearedOf(input) {
  return Array.isArray(input.clearedLoans) ? input.clearedLoans : [input.clearedLoans ?? null];
}

/** The cleared loans' deductions added up; blank and unreadable entries are left out. */
export function clearedTotal(input) {
  return clearedOf(input).filter((value) => Number.isFinite(value) && value >= 0).reduce((sum, value) => sum + value, 0);
}

function sharesCheck(product, input, errors, loan) {
  if (!product.checksShares) return { status: 'skipped', shares: null };
  const loanErrors = Object.keys(errors).some((name) => /^loan\d+$/.test(name));
  if (input.shares == null || errors.shares || loanErrors || errors.shareCapital) return { status: 'missing', shares: null };

  const { total: others, count: loanCount } = loansTotal(input);
  // Share capital left empty counts as paid up.
  const capitalPaid = input.shareCapital;
  const capitalOwed = capitalPaid == null ? 0 : Math.max(0, RULES.minShareCapital - capitalPaid);
  const limit = input.shares * RULES.sharesMultiplier;
  // For a top-up the new loan replaces the old one, so its full amount counts.
  const newTotal = others + loan.amount;
  const required = newTotal / RULES.sharesMultiplier;
  const shortfall = Math.max(0, required - input.shares);
  const boostBase = shortfall + capitalOwed;
  const boostInterest = boostBase * RULES.boostInterestRate;
  const boost = boostBase + boostInterest;
  const shares = {
    shares: input.shares,
    others,
    loanCount,
    capitalPaid,
    capitalOwed,
    limit,
    newTotal,
    required,
    shortfall,
    boostBase,
    boostInterest,
    boost,
    withinLimit: newTotal <= limit + EPS,
    maxWithoutBoost: Math.max(0, limit - others),
  };
  let status = 'pass';
  if (boost > EPS) status = loan.payout - boost < -EPS ? 'fail' : 'boost';
  return { status, shares };
}

function payslipCheck(product, input, errors, loan) {
  const clearedErrors = Object.keys(errors).some((name) => /^cleared\d+$/.test(name));
  if (input.basic == null || input.netPay == null || errors.basic || errors.netPay || errors.oldDeduction || errors.shortTermAllowances || clearedErrors) {
    return { status: 'missing', payslip: null };
  }
  const third = input.basic * RULES.netPayFloor;
  // Short-term allowances inside the net pay will end, so they are taken off.
  const allowances = input.shortTermAllowances ?? 0;
  // A top-up replaces the old loan, so its deduction stops and that pay is added back.
  const freed = product.topUp ? (input.oldDeduction ?? 0) : 0;
  // Loans already paid off still show on the payslip; their deductions stop, so they are added back too.
  const cleared = clearedTotal(input);
  const adjustedNetPay = input.netPay - allowances + freed + cleared;
  const variance = adjustedNetPay - third;
  const within = loan.monthly <= variance + EPS;
  const payslip = {
    basic: input.basic,
    third,
    netPay: input.netPay,
    allowances,
    freed,
    cleared,
    adjustedNetPay,
    variance,
    deduction: loan.monthly,
    netPayAfter: adjustedNetPay - loan.monthly,
    within,
    serviceable: largestLoanFor(product, variance, loan.months),
  };
  return { status: within ? 'pass' : 'fail', payslip };
}

function verdictFor(result) {
  const { product, loan, shares, payslip, sharesStatus, payslipStatus } = result;
  if (!loan) {
    return { tone: 'empty', title: 'Waiting for figures', text: 'Enter the amount and the months to fill in this sheet.' };
  }
  if (payslipStatus === 'fail') {
    return {
      tone: 'fail',
      title: 'Too big for the payslip',
      text: `Net pay would drop to ${money(payslip.netPayAfter)}, below 1/3 of basic (${money(payslip.third)}). Up to ${money(payslip.serviceable, 0)} fits over ${monthsText(loan.months)}.`,
    };
  }
  if (sharesStatus === 'fail') {
    return {
      tone: 'fail',
      title: 'Boost is more than the pay-out',
      text: `The share boost of ${money(shares.boost)} is more than the ${money(loan.payout)} this loan pays out.`,
    };
  }
  const sharesRule = `${RULES.sharesMultiplier} × shares`;
  if (sharesStatus === 'missing' && payslipStatus === 'missing') {
    return { tone: 'incomplete', title: 'Not checked yet', text: `Add your shares, basic salary and net pay to check the ${sharesRule} and 1/3 rules.` };
  }
  if (sharesStatus === 'missing') {
    return { tone: 'incomplete', title: 'Shares not checked yet', text: `Add your shares to check the ${sharesRule} rule.` };
  }
  if (payslipStatus === 'missing') {
    return { tone: 'incomplete', title: 'Payslip not checked yet', text: 'Add basic salary and net pay to check the 1/3 rule.' };
  }
  if (sharesStatus === 'boost') {
    return {
      tone: 'boost',
      title: 'Fits with a share boost',
      text: `${money(shares.boost)} goes to shares first (${money(shares.boostBase)} plus ${percent(RULES.boostInterestRate)} interest), so you receive ${money(result.netTakeHome)}.`,
    };
  }
  return {
    tone: 'ok',
    title: 'Fits the rules',
    text: sharesStatus === 'skipped'
      ? `Within the 1/3 payslip rule. ${product.name}s don't depend on shares.`
      : `Within ${sharesRule} and the 1/3 payslip rule.`,
  };
}

/**
 * Works out a loan from the form's numbers (null for an empty field, NaN for text that is not a number).
 * input: { product, amount, months, oldBalance, oldDeduction, shares, otherLoans, shareCapital, basic, netPay, shortTermAllowances, clearedLoans }
 * otherLoans is a list of the member's other loan balances (or one figure); they are added up.
 * clearedLoans is a list of the monthly deductions of loans paid off that still show on the payslip; they are added back.
 */
export function calculate(input) {
  const product = productById(input.product);
  const errors = validate(product, input);
  const result = {
    product,
    errors,
    loan: null,
    shares: null,
    payslip: null,
    sharesStatus: product.checksShares ? 'missing' : 'skipped',
    payslipStatus: 'missing',
    netTakeHome: null,
  };

  if (!errors.amount && !errors.months && !errors.oldBalance) {
    const { amount, months } = input;
    const interest = totalInterest(product, amount, months);
    // Insurance and the processing fee are charged on the money paid out
    // (for a top-up, only the amount added to the old balance), on products that carry them.
    const added = product.topUp ? amount - input.oldBalance : amount;
    const charges = product.fees
      ? { insurance: insurance(added, months), processingFee: processingFee(added) }
      : { insurance: 0, processingFee: 0 };
    result.loan = {
      amount,
      months,
      interest,
      total: amount + interest,
      monthly: (amount + interest) / months,
      monthlyPrincipal: amount / months,
      monthlyInterest: interest / months,
      oldBalance: product.topUp ? input.oldBalance : null,
      added,
      ...charges,
      payout: added - charges.insurance - charges.processingFee,
    };

    const sharesResult = sharesCheck(product, input, errors, result.loan);
    result.sharesStatus = sharesResult.status;
    result.shares = sharesResult.shares;

    const payslipResult = payslipCheck(product, input, errors, result.loan);
    result.payslipStatus = payslipResult.status;
    result.payslip = payslipResult.payslip;

    result.netTakeHome = result.loan.payout - (result.shares?.boost ?? 0);
  }

  result.verdict = verdictFor(result);
  return result;
}

/**
 * Month-by-month rows: the same deduction every month and, after each one, two balances:
 * the principal still owed, and the total still owed (principal and interest together).
 */
export function schedule(loan) {
  const settled = (value) => (Math.abs(value) < EPS ? 0 : value);
  const rows = [];
  for (let month = 1; month <= loan.months; month += 1) {
    rows.push({
      month,
      principal: loan.monthlyPrincipal,
      interest: loan.monthlyInterest,
      deduction: loan.monthly,
      principalBalance: settled(loan.amount - loan.monthlyPrincipal * month),
      totalBalance: settled(loan.total - loan.monthly * month),
    });
  }
  return rows;
}
