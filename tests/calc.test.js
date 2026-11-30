import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PRODUCTS,
  calculate,
  clearedTotal,
  describeRate,
  largestLoanFor,
  loansTotal,
  money,
  monthlyDeduction,
  parseAmount,
  productById,
  schedule,
} from '../docs/js/calc.js';

const close = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 1e-6, `${message ?? ''} expected ${expected}, got ${actual}`);

const run = (fields) => calculate({
  product: 'normal',
  amount: null,
  months: null,
  oldBalance: null,
  oldDeduction: null,
  shares: null,
  otherLoans: null,
  shareCapital: null,
  basic: null,
  netPay: null,
  shortTermAllowances: null,
  clearedLoans: null,
  ...fields,
});

test('a normal loan matches the spreadsheet row for 300,000 over 36 months', () => {
  const { loan } = run({ amount: 300000, months: 36 });
  close(loan.interest, 62437.5, 'interest');
  close(loan.monthlyPrincipal, 8333.333333333334, 'principal deduction');
  close(loan.monthlyInterest, 1734.375, 'interest deduction');
  close(loan.monthly, 10067.708333333334, 'monthly deduction');
  close(loan.total, 362437.5, 'total loan');
  close(loan.insurance, 10111.5, 'insurance');
  close(loan.processingFee, 1500, 'processing fee');
  close(loan.payout, 288388.5, 'take-home');
});

test('more spreadsheet rows: 150,000 over 12 and 312,890 over 36', () => {
  const short = run({ amount: 150000, months: 12 }).loan;
  close(short.interest, 10968.75);
  close(short.monthlyInterest, 914.0625);

  const long = run({ amount: 312890, months: 36 }).loan;
  close(long.interest, 65120.23125);
  close(long.monthly, 10500.284201388888);
  close(long.insurance, 10545.95745);
  close(long.processingFee, 1564.45);
});

test('the share boost example: 150,000 with no shares and 4,000 of the 10,000 share capital paid', () => {
  const result = run({ amount: 150000, months: 36, shares: 0, otherLoans: 0, shareCapital: 4000 });
  close(result.shares.capitalOwed, 6000, 'share capital deficit');
  close(result.loan.payout, 144194.25, 'take-home amount');
  close(result.shares.required, 50000, 'shares required');
  close(result.shares.boostBase, 56000, 'deficit');
  close(result.shares.boostInterest, 5600, 'interest');
  close(result.shares.boost, 61600, 'total to boost with');
  close(result.netTakeHome, 82594.25, 'net take home');
  assert.equal(result.sharesStatus, 'boost');
});

test('share capital: the minimum is 10,000, and empty means paid up', () => {
  const base = { amount: 200000, months: 36, shares: 100000, otherLoans: 50000 };
  close(run({ ...base, shareCapital: 10000 }).shares.capitalOwed, 0);
  close(run({ ...base, shareCapital: 15000 }).shares.capitalOwed, 0);
  close(run({ ...base }).shares.capitalOwed, 0);
  const short = run({ ...base, shareCapital: 7500 });
  close(short.shares.capitalOwed, 2500);
  // Deposits are enough, so the boost is only the share capital shortfall, with 10% interest.
  close(short.shares.shortfall, 0);
  close(short.shares.boost, 2750);
  assert.equal(short.sharesStatus, 'boost');
  assert.match(run({ ...base, shareCapital: -1 }).errors.shareCapital, /0 or more/);
});

test('several loans still owed are added up', () => {
  const result = run({ amount: 200000, months: 36, shares: 100000, otherLoans: [25000, 12000, null] });
  close(result.shares.others, 37000);
  assert.equal(result.shares.loanCount, 2);
  close(result.shares.newTotal, 237000);
  const many = run({ amount: 100000, months: 12, shares: 100000, otherLoans: [10000, 20000, 30000, 40000, 50000, 60000] });
  close(many.shares.others, 210000);
  // 210,000 + 100,000 = 310,000 needs 103,333.33 in shares: 3,333.33 short.
  close(many.shares.shortfall, 310000 / 3 - 100000);
  const bad = run({ amount: 100000, months: 12, shares: 100000, otherLoans: [5000, NaN, -2] });
  assert.match(bad.errors.loan2, /digits only/);
  assert.match(bad.errors.loan3, /0 or more/);
  assert.equal(bad.sharesStatus, 'missing');
  assert.deepEqual(loansTotal({ otherLoans: [5000, NaN, null, 0] }), { total: 5000, count: 1 });
});

test('no boost when shares cover 3 × all loans', () => {
  const result = run({ amount: 200000, months: 36, shares: 100000, otherLoans: 50000 });
  assert.equal(result.sharesStatus, 'pass');
  assert.equal(result.shares.withinLimit, true);
  close(result.shares.boost, 0);
  close(result.shares.maxWithoutBoost, 250000);
  close(result.netTakeHome, result.loan.payout);
});

test('a boost buys only the missing shares', () => {
  const result = run({ amount: 300000, months: 36, shares: 80000, otherLoans: 30000 });
  // (300,000 + 30,000) ÷ 3 = 110,000 needed, 80,000 held.
  close(result.shares.shortfall, 30000);
  close(result.shares.boost, 33000);
  close(result.netTakeHome, 288388.5 - 33000);
});

test('a boost larger than the pay-out fails', () => {
  const result = run({ amount: 30000, months: 12, shares: 0, otherLoans: 300000 });
  assert.equal(result.sharesStatus, 'fail');
  assert.equal(result.verdict.tone, 'fail');
  assert.ok(result.netTakeHome < 0);
});

test('a top-up charges interest on the new loan and fees on the amount added', () => {
  const result = run({ product: 'topup', amount: 120000, months: 36, oldBalance: 65208 });
  const { loan } = result;
  close(loan.added, 54792, 'difference');
  close(loan.interest, 120000 * 0.01125 * 37 / 2, 'interest on the whole new loan');
  close(loan.insurance, 54792 * (5.03 * 36 + 21.15) / 6000, 'insurance on the amount added');
  close(loan.processingFee, 54792 * 0.005, 'fee on the amount added');
  close(loan.payout, 54792 - loan.insurance - loan.processingFee);
});

test('a top-up must be more than the balance it clears', () => {
  const result = run({ product: 'topup', amount: 60000, months: 12, oldBalance: 65208 });
  assert.match(result.errors.oldBalance, /more than the balance/);
  assert.equal(result.loan, null);
  assert.match(run({ product: 'topup', amount: 60000, months: 12 }).errors.oldBalance, /Enter the balance/);
});

test('a top-up counts the new loan, not the old balance, against shares', () => {
  const result = run({ product: 'topup', amount: 120000, months: 36, oldBalance: 65208, shares: 40000, otherLoans: 0 });
  close(result.shares.newTotal, 120000);
  assert.equal(result.sharesStatus, 'pass');
});

test('product loans are 15% a year straight line and skip the shares check', () => {
  const result = run({ product: 'product', amount: 100000, months: 12, shares: 0, otherLoans: 900000 });
  close(result.loan.interest, 15000);
  close(result.loan.monthly, 115000 / 12);
  close(result.loan.insurance, 0, 'no insurance');
  close(result.loan.processingFee, 0, 'no processing fee');
  close(result.netTakeHome, 100000, 'the whole amount is paid out');
  assert.equal(result.sharesStatus, 'skipped');
  assert.equal(result.shares, null);
  assert.equal(describeRate(productById('product')), '15% a year (1.25% a month), straight line');
});

test('a salary advance charges 10% a month, straight line', () => {
  close(run({ product: 'advance', amount: 20000, months: 1 }).loan.interest, 2000);
  const threeMonths = run({ product: 'advance', amount: 20000, months: 3 }).loan;
  close(threeMonths.interest, 6000);
  close(threeMonths.monthly, 26000 / 3);
  assert.equal(describeRate(productById('advance')), '10% a month, straight line');
  const advance = run({ product: 'advance', amount: 20000, months: 1, shares: 0 });
  assert.equal(advance.sharesStatus, 'skipped');
  close(advance.loan.insurance + advance.loan.processingFee, 0, 'no insurance or processing fee');
  close(advance.netTakeHome, 20000);
});

test('insurance and the processing fee are on normal, educational, emergency and top-up loans only', () => {
  for (const product of PRODUCTS) {
    const { loan } = run({ product: product.id, amount: 100000, months: 12, oldBalance: 0 });
    assert.equal(loan.insurance > 0 && loan.processingFee > 0, ['normal', 'education', 'emergency', 'topup'].includes(product.id), product.id);
  }
});

test('the largest salary advance a payslip allows counts 10% for every month', () => {
  const advance = productById('advance');
  const room = 11666.67;
  const most = largestLoanFor(advance, room, 3);
  assert.ok(monthlyDeduction(advance, most, 3) <= room);
  assert.ok(monthlyDeduction(advance, most + 1, 3) > room);
  close(most, Math.floor(room * 3 / 1.3));
});

test('the 1/3 rule: variance, within variance and loan serviceable', () => {
  const result = run({ amount: 300000, months: 36, basic: 60000, netPay: 35000 });
  const { payslip } = result;
  close(payslip.third, 20000);
  close(payslip.variance, 15000);
  assert.equal(payslip.within, true);
  close(payslip.netPayAfter, 35000 - 10067.708333333334);
  const normal = productById('normal');
  assert.ok(monthlyDeduction(normal, payslip.serviceable, 36) <= 15000);
  assert.ok(monthlyDeduction(normal, payslip.serviceable + 1, 36) > 15000);
});

test('a loan over the 1/3 rule fails and says what fits', () => {
  const result = run({ amount: 300000, months: 36, basic: 60000, netPay: 28000, shares: 100000 });
  assert.equal(result.payslipStatus, 'fail');
  assert.equal(result.verdict.tone, 'fail');
  assert.match(result.verdict.text, /below 1\/3 of basic/);
  assert.match(result.verdict.text, new RegExp(money(result.payslip.serviceable, 0)));
});

test('a top-up adds the old deduction back before the 1/3 rule', () => {
  const base = { product: 'topup', amount: 120000, months: 36, oldBalance: 65208, basic: 45000, netPay: 18000 };
  const without = run(base);
  const withOld = run({ ...base, oldDeduction: 4000 });
  close(without.payslip.variance, 3000);
  close(withOld.payslip.variance, 7000);
  assert.equal(without.payslip.within, false);
  assert.equal(withOld.payslip.within, true);
});

test('short-term allowances are taken off the net pay before the 1/3 rule', () => {
  const base = { amount: 300000, months: 36, basic: 60000, netPay: 35000 };
  const without = run(base).payslip;
  const withAllowances = run({ ...base, shortTermAllowances: 5000 }).payslip;
  close(without.variance, 15000);
  close(withAllowances.adjustedNetPay, 30000);
  close(withAllowances.variance, 10000);
  // 10,067.71 a month fitted in 15,000 but not in 10,000.
  assert.equal(without.within, true);
  assert.equal(withAllowances.within, false);
  close(withAllowances.netPayAfter, 30000 - 10067.708333333334);
  assert.match(run({ ...base, shortTermAllowances: 40000 }).errors.shortTermAllowances, /more than the net pay/);
  assert.match(run({ ...base, shortTermAllowances: -1 }).errors.shortTermAllowances, /0 or more/);
});

test('a top-up: net pay less allowances, plus the previous loan deduction, less the new deduction', () => {
  const result = run({ product: 'topup', amount: 120000, months: 36, oldBalance: 65208, oldDeduction: 4000, basic: 45000, netPay: 18000, shortTermAllowances: 2000 });
  const { payslip, loan } = result;
  close(payslip.adjustedNetPay, 18000 - 2000 + 4000);
  close(payslip.variance, 20000 - 15000);
  close(payslip.netPayAfter, 20000 - loan.monthly);
  assert.equal(payslip.within, true);
});

test('loans already cleared are added back to the net pay before the 1/3 rule', () => {
  const base = { amount: 300000, months: 36, basic: 60000, netPay: 25000 };
  const without = run(base).payslip;
  const withCleared = run({ ...base, clearedLoans: [6000, null, 2000] }).payslip;
  close(without.variance, 5000);
  close(withCleared.cleared, 8000);
  close(withCleared.adjustedNetPay, 33000);
  close(withCleared.variance, 13000);
  // 10,067.71 a month did not fit in 5,000 but fits in 13,000.
  assert.equal(without.within, false);
  assert.equal(withCleared.within, true);
  close(withCleared.netPayAfter, 33000 - 10067.708333333334);
  assert.equal(clearedTotal({ clearedLoans: [6000, null, NaN, 2000] }), 8000);
  // Every product counts them, not only top-ups.
  close(run({ ...base, product: 'advance', amount: 10000, months: 1, clearedLoans: [6000] }).payslip.cleared, 6000);
});

test('a top-up: allowances off, the previous deduction and cleared loans back on', () => {
  const { payslip } = run({ product: 'topup', amount: 120000, months: 36, oldBalance: 65208, oldDeduction: 4000, basic: 45000, netPay: 18000, shortTermAllowances: 2000, clearedLoans: [3000] });
  close(payslip.adjustedNetPay, 18000 - 2000 + 4000 + 3000);
  close(payslip.variance, 23000 - 15000);
});

test('a cleared loan\'s deduction must be a number of 0 or more', () => {
  const base = { amount: 300000, months: 36, basic: 60000, netPay: 25000 };
  const negative = run({ ...base, clearedLoans: [6000, -1] });
  assert.match(negative.errors.cleared2, /0 or more/);
  assert.equal(negative.errors.cleared1, undefined);
  assert.equal(negative.payslip, null);
  assert.ok(run({ ...base, clearedLoans: [NaN] }).errors.cleared1);
});

test('the verdict asks for what is missing', () => {
  assert.equal(run({}).verdict.tone, 'empty');
  assert.equal(run({ amount: 100000, months: 12 }).verdict.tone, 'incomplete');
  assert.equal(run({ amount: 100000, months: 12, shares: 50000 }).verdict.title, 'Payslip not checked yet');
  assert.equal(run({ amount: 100000, months: 12, basic: 50000, netPay: 40000 }).verdict.title, 'Shares not checked yet');
  assert.equal(run({ amount: 100000, months: 12, shares: 50000, basic: 50000, netPay: 40000 }).verdict.tone, 'ok');
});

test('typed amounts are read the way people write them', () => {
  assert.equal(parseAmount('150,000'), 150000);
  assert.equal(parseAmount(' KSh 1,500.50 '), 1500.5);
  assert.equal(parseAmount('ksh150000'), 150000);
  assert.equal(parseAmount(''), null);
  assert.equal(parseAmount('   '), null);
  assert.ok(Number.isNaN(parseAmount('12a')));
  assert.ok(Number.isNaN(parseAmount('1.2.3')));
  assert.equal(parseAmount('-5'), -5);
});

test('bad input is named, not calculated', () => {
  assert.match(run({ amount: NaN, months: 12 }).errors.amount, /digits only/);
  assert.match(run({ amount: 0, months: 12 }).errors.amount, /more than 0/);
  assert.match(run({ amount: 1000, months: 0 }).errors.months, /whole months/);
  assert.match(run({ amount: 1000, months: 1.5 }).errors.months, /whole months/);
  assert.match(run({ amount: 1000, months: 121 }).errors.months, /whole months/);
  assert.match(run({ amount: 1000, months: 12, shares: -1 }).errors.shares, /0 or more/);
  assert.match(run({ amount: 1000, months: 12, basic: 0 }).errors.basic, /above 0/);
  assert.equal(run({ amount: NaN, months: 12 }).loan, null);
});

test('the schedule repays the loan in equal deductions', () => {
  const { loan } = run({ amount: 150000, months: 18 });
  const rows = schedule(loan);
  assert.equal(rows.length, 18);
  close(rows.reduce((sum, row) => sum + row.deduction, 0), loan.total);
  close(rows.reduce((sum, row) => sum + row.interest, 0), loan.interest);
  // Two balances after each month: the principal still owed, and the total still owed with interest.
  close(rows[0].principalBalance, loan.amount - loan.monthlyPrincipal, 'principal balance, month 1');
  close(rows[0].totalBalance, loan.total - loan.monthly, 'total balance, month 1');
  rows.forEach((row) => close(row.totalBalance - row.principalBalance, loan.interest - loan.monthlyInterest * row.month, `interest still owed, month ${row.month}`));
  assert.equal(rows.at(-1).principalBalance, 0);
  assert.equal(rows.at(-1).totalBalance, 0);
});

test('largest loan for no room is nothing', () => {
  assert.equal(largestLoanFor(productById('normal'), -500, 12), 0);
  assert.equal(largestLoanFor(productById('normal'), 0, 12), 0);
});

test('money is written in shillings with a real minus sign', () => {
  assert.equal(money(10067.708333), 'KSh 10,067.71');
  assert.equal(money(-1500), '−KSh 1,500.00');
  assert.equal(money(446973.6, 0), 'KSh 446,974');
  assert.equal(money(-0.001), 'KSh 0.00');
});

test('every product has a known interest method and a default period', () => {
  for (const product of PRODUCTS) {
    assert.ok(describeRate(product));
    assert.ok(Number.isInteger(product.defaultMonths) && product.defaultMonths >= 1);
  }
});
