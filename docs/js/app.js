// Wires the form to the arithmetic in calc.js and fills in the loan sheet.
import {
  PRODUCTS,
  RULES,
  calculate,
  clearedTotal,
  describeRate,
  figure,
  loansTotal,
  money,
  monthsText,
  parseAmount,
  percent,
  productById,
  schedule,
} from './calc.js';

const FIELDS = ['amount', 'months', 'oldBalance', 'oldDeduction', 'shares', 'shareCapital', 'basic', 'netPay', 'shortTermAllowances'];
// Short names keep shared links tidy; each loan still owed is its own "ol".
const LINK_KEYS = {
  amount: 'a', months: 'm', oldBalance: 'ob', oldDeduction: 'od', shares: 's',
  shareCapital: 'cp', basic: 'b', netPay: 'np', shortTermAllowances: 'sa',
};
// Loans still owed: one row for each loan product backed by shares; any other loans are added by type.
const LOAN_LINK_KEYS = { normal: 'ln', education: 'le', emergency: 'lm' };
const LOAN_ROWS = PRODUCTS.filter((product) => product.checksShares && !product.topUp)
  .map((product) => ({ label: product.name, linkKey: LOAN_LINK_KEYS[product.id] ?? `l${product.id}` }));
// "Add other loan" suggests the SACCO's other products; "Another type" takes any name.
const OTHER_LOAN_CHOICES = [...PRODUCTS.filter((product) => !product.checksShares).map((product) => product.name), ''];
const MAX_OTHER_LOANS = 8;
// "Add cleared loan": loans paid off that still show on the payslip; "Another type" takes any name.
const CLEARED_LOAN_CHOICES = ['Bank loan', 'Other SACCO loan', ''];
const MAX_CLEARED_LOANS = 8;

const $ = (id) => document.getElementById(id);
const form = $('loan-form');
const touched = new Set();
const plain = new Intl.NumberFormat('en-KE', { maximumFractionDigits: 2 });
let monthsEdited = false;
let latest = null;

function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

/** Text with every "1/3" set as a true fraction. */
function rich(text) {
  const nodes = [];
  String(text).split('1/3').forEach((part, index) => {
    if (index > 0) nodes.push(el('span', 'frac', '1/3'));
    if (part) nodes.push(part);
  });
  return nodes;
}

function isShown(node) {
  return !node.closest('[hidden]');
}

/* ---------- loans by type: the loans still owed, and loans cleared from the payslip ---------- */

const loanSlots = $('loan-slots');
const loanInputs = () => [...$('loans').querySelectorAll('input[data-amount]')];
const clearedInputs = () => [...$('cleared').querySelectorAll('input[data-amount]')];
const isListField = (name) => /^(loan|cleared)\d+$/.test(name);
const fieldNames = () => [...FIELDS, ...loanInputs().map((input) => input.name), ...clearedInputs().map((input) => input.name)];
const shillings = (amount) => `KSh ${Number.isInteger(amount) ? plain.format(amount) : figure(amount)}`;

function icon(...paths) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of paths) {
    const path = document.createElementNS(svg.namespaceURI, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

function amountInput(id, describedBy) {
  const input = el('input');
  input.id = id;
  input.name = id;
  input.inputMode = 'decimal';
  input.dataset.amount = '';
  input.setAttribute('aria-describedby', `${describedBy} ${id}-error`);
  const wrap = el('div', 'input-wrap', input);
  wrap.dataset.prefix = 'KSh';
  return { input, wrap };
}

function errorLine(id) {
  const error = el('p', 'error');
  error.id = `${id}-error`;
  error.hidden = true;
  return error;
}

function buildLoanRows() {
  loanSlots.replaceChildren(...LOAN_ROWS.map((row, index) => {
    const { input, wrap } = amountInput(`loan${index + 1}`, 'loans-hint');
    const label = el('label', '', row.label);
    label.htmlFor = input.id;
    return el('div', 'field loan-slot', label, wrap, errorLine(input.id));
  }));
}

/**
 * Loans added one at a time by type: each row is the type, an amount and a remove button.
 * The amounts are named prefix + number, counting from `first`, the way calc.js keys its errors.
 */
function loanList({ rows, add, menu, head, foot, choices, max, prefix, first, describedBy, amountLabel }) {
  const rowEls = () => [...rows.querySelectorAll('.other-row')];
  const numbered = new RegExp(`^${prefix}(\\d+)$`);

  function row(number, name, value) {
    const type = el('input');
    type.className = 'other-type';
    type.value = name;
    type.maxLength = 40;
    type.autocomplete = 'off';
    type.setAttribute('aria-label', 'Type of loan');
    const { input, wrap } = amountInput(`${prefix}${number}`, describedBy);
    input.value = value;
    input.setAttribute('aria-label', amountLabel);
    const remove = el('button', 'remove-loan', icon('M6 6l12 12M18 6 6 18'));
    remove.type = 'button';
    remove.setAttribute('aria-label', 'Remove this loan');
    return el('div', 'other-row', type, wrap, remove, errorLine(input.id));
  }

  /** The loans, in order: [{ name, value }]. */
  function list() {
    return rowEls().map((loan) => ({
      name: loan.querySelector('.other-type').value.trim(),
      value: loan.querySelector('input[data-amount]').value,
    }));
  }

  /** Lays out the loans, numbered on from `first`. */
  function set(loans) {
    const kept = loans.slice(0, max);
    rows.replaceChildren(...kept.map((loan, index) => {
      const amount = parseAmount(loan.value);
      const shown = Number.isFinite(amount) && amount >= 0 ? plain.format(amount) : (loan.value ?? '');
      return row(first + index, loan.name ?? '', shown);
    }));
    for (const name of [...touched]) {
      const match = numbered.exec(name);
      if (match && Number(match[1]) >= first) touched.delete(name);
    }
    rows.querySelectorAll('input[data-amount]').forEach((input) => { if (input.value) touched.add(input.name); });
    head.hidden = kept.length === 0;
    if (foot) foot.hidden = kept.length === 0;
    add.hidden = kept.length >= max;
    add.open = false;
  }

  menu.replaceChildren(...choices.map((name) => {
    const button = el('button', '', name || 'Another type');
    button.type = 'button';
    button.dataset.name = name;
    return button;
  }));

  menu.addEventListener('click', (event) => {
    const choice = event.target.closest('button[data-name]');
    if (!choice) return;
    set([...list(), { name: choice.dataset.name, value: '' }]);
    const last = rowEls().at(-1);
    // A named choice is ready for its amount; "Another type" asks for the name first.
    (choice.dataset.name ? last.querySelector('input[data-amount]') : last.querySelector('.other-type')).focus();
    render();
  });
  rows.addEventListener('click', (event) => {
    const button = event.target.closest('.remove-loan');
    if (!button) return;
    const index = rowEls().indexOf(button.closest('.other-row'));
    const loans = list();
    loans.splice(index, 1);
    set(loans);
    const left = rowEls();
    const next = left[Math.min(index, left.length - 1)];
    if (next) next.querySelector('input[data-amount]').focus();
    else add.querySelector('summary').focus();
    render();
  });
  // The list of types closes on a click elsewhere, or on Escape.
  document.addEventListener('click', (event) => {
    if (add.open && !add.contains(event.target)) add.open = false;
  });
  add.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !add.open) return;
    add.open = false;
    add.querySelector('summary').focus();
  });

  return { list, set };
}

const otherLoans = loanList({
  rows: $('other-rows'), add: $('add-loan'), menu: $('add-loan-menu'), head: $('other-head'),
  choices: OTHER_LOAN_CHOICES, max: MAX_OTHER_LOANS, prefix: 'loan', first: LOAN_ROWS.length + 1,
  describedBy: 'other-loans-title', amountLabel: 'Balance',
});

const clearedLoans = loanList({
  rows: $('cleared-rows'), add: $('add-cleared'), menu: $('add-cleared-menu'), head: $('cleared-head'), foot: $('cleared-foot'),
  choices: CLEARED_LOAN_CHOICES, max: MAX_CLEARED_LOANS, prefix: 'cleared', first: 1,
  describedBy: 'cleared-hint', amountLabel: 'Monthly deduction',
});

/* ---------- building the page from rates.js ---------- */

function buildProducts() {
  const list = $('products');
  for (const product of PRODUCTS) {
    const input = el('input');
    input.type = 'radio';
    input.name = 'product';
    input.value = product.id;
    input.defaultChecked = product === PRODUCTS[0];
    input.checked = input.defaultChecked;
    const text = el('span', 'product-text',
      el('span', 'product-name', product.name),
      el('span', 'product-rate', describeRate(product)));
    list.append(el('label', 'product', input, text));
  }
}

/* ---------- reading and checking the form ---------- */

function readInput() {
  const input = { product: form.elements.product.value || PRODUCTS[0].id };
  for (const name of FIELDS) input[name] = parseAmount(form.elements[name].value);
  input.otherLoans = loanInputs().map((loan) => parseAmount(loan.value));
  input.clearedLoans = clearedInputs().map((loan) => parseAmount(loan.value));
  return input;
}

function prettify(input) {
  const value = parseAmount(input.value);
  if (value == null || !Number.isFinite(value) || value < 0) return;
  input.value = input.name === 'months' ? String(value) : plain.format(value);
}

function updateForm(result) {
  const { product } = result;
  document.querySelectorAll('[data-topup]').forEach((node) => { node.hidden = !product.topUp; });
  $('amount-label').textContent = product.topUp ? 'New loan amount' : 'Amount';
  $('amount-hint').hidden = !product.topUp;
  $('shares-fields').hidden = !product.checksShares;
  $('shares-skip').hidden = product.checksShares;
  $('shares-skip').textContent = `${product.name}s don't depend on shares.`;
  $('loans-hint').textContent = product.topUp
    ? 'Balance of each loan you keep, not counting the one being topped up.'
    : 'Balance of each loan you have now. Leave empty if none.';
  const balances = loanInputs().map((input) => parseAmount(input.value));
  $('loans-total').textContent = shillings(loansTotal({ otherLoans: balances }).total);
  $('other-total').textContent = shillings(loansTotal({ otherLoans: balances.slice(LOAN_ROWS.length) }).total);
  $('cleared-hint').textContent = product.topUp
    ? 'Optional. Loans paid off, other than the one being topped up, whose deductions are still on the latest payslip. They are added back to the net pay.'
    : 'Optional. Loans paid off whose deductions are still on the latest payslip. They are added back to the net pay.';
  $('cleared-total').textContent = shillings(clearedTotal({ clearedLoans: clearedInputs().map((input) => parseAmount(input.value)) }));
  $('months-wrap').dataset.suffix = parseAmount(form.elements.months.value) === 1 ? 'month' : 'months';

  for (const name of fieldNames()) {
    const input = form.elements[name];
    const message = touched.has(name) && isShown(input) ? result.errors[name] : null;
    const errorNode = $(`${name}-error`);
    errorNode.hidden = !message;
    errorNode.textContent = message ?? '';
    if (message) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }
}

/* ---------- filling in the sheet ---------- */

const BLANK = '—';

/** rows: [label, value, options] — a null value shows a dash until there is a figure. */
function fillLines(id, rows) {
  const lines = rows.filter(Boolean).map(([label, value, options = {}]) => {
    const row = el('tr', options.total ? 'total' : options.key ? 'key' : '');
    const th = el('th', '', ...rich(label));
    th.scope = 'row';
    const td = el('td', value == null ? 'blank-value' : '', value ?? BLANK);
    if (options.tone) td.dataset.tone = options.tone;
    row.append(th, td);
    return row;
  });
  $(id).replaceChildren(...lines);
}

/** A figure in the tables: shillings without "KSh" (the headline figures carry it), a real minus sign for amounts taken off. */
function amt(amount, decimals = 2) {
  const value = Math.abs(amount) < 0.005 ? 0 : amount;
  const digits = decimals === 0 ? plain.format(Math.round(Math.abs(value))) : figure(Math.abs(value));
  return `${value < 0 ? '−' : ''}${digits}`;
}

function setNote(id, text) {
  const note = $(id);
  note.hidden = !text;
  note.replaceChildren(...(text ? rich(text) : []));
}

function renderSheet(result) {
  const { product, loan, shares, payslip, verdict } = result;
  const has = Boolean(loan);

  $('sheet-title').textContent = product.name;
  $('sheet-rate').textContent = describeRate(product);
  $('verdict').dataset.tone = verdict.tone;
  $('verdict-title').textContent = verdict.title;
  $('verdict-text').replaceChildren(...rich(verdict.text));

  fillLines('lines-monthly', [
    [has ? `For ${monthsText(loan.months)}` : 'Every month', has ? money(loan.monthly) : null, { key: true }],
  ]);

  fillLines('lines-repay', [
    ['Principal each month', has ? amt(loan.monthlyPrincipal) : null],
    ['Interest each month', has ? amt(loan.monthlyInterest) : null],
    ['Interest in total', has ? amt(loan.interest) : null],
    ['Total to repay', has ? amt(loan.total) : null],
  ]);

  const boost = shares && shares.boost > 0.005 ? shares.boost : 0;
  setNote('note-payout', product.fees ? '' : `${product.name}s have no insurance or processing fee.`);
  fillLines('lines-payout', [
    [product.topUp ? 'New loan' : 'Amount', has ? amt(loan.amount) : null],
    product.topUp && ['Clears the old balance', has ? amt(-loan.oldBalance) : null],
    product.topUp && ['Amount added', has ? amt(loan.added) : null],
    product.fees && ['Insurance', has ? amt(-loan.insurance) : null],
    product.fees && [`Processing fee (${percent(RULES.processingFeeRate)})`, has ? amt(-loan.processingFee) : null],
    boost && ['Share boost', amt(-boost)],
    ['You receive', has ? money(result.netTakeHome) : null, { total: true, tone: has && result.netTakeHome < 0 ? 'fail' : undefined }],
  ]);

  if (!product.checksShares) {
    setNote('note-shares', `${product.name}s don't depend on shares.`);
    fillLines('lines-shares', []);
  } else {
    setNote('note-shares', has && !shares ? 'Enter your shares to check this rule.' : '');
    const s = shares;
    fillLines('lines-shares', [
      ['Shares', s ? amt(s.shares) : null],
      [`Shares × ${RULES.sharesMultiplier}`, s ? amt(s.limit) : null],
      [s && s.loanCount > 1 ? `Loans outstanding (${s.loanCount} loans)` : 'Loans outstanding', s ? amt(s.others) : null],
      [product.topUp ? 'New loan requested' : 'Amount requested', has ? amt(loan.amount) : null],
      ['New total', s ? amt(s.newTotal) : null],
      s && s.shortfall > 0.005 && ['Shares short by', amt(s.shortfall)],
      s && s.capitalPaid != null && ['Share capital paid', amt(s.capitalPaid)],
      s && s.capitalOwed > 0.005 && [`Share capital short of ${amt(RULES.minShareCapital, 0)}`, amt(s.capitalOwed)],
      s && boost && [`Boost interest (${percent(RULES.boostInterestRate)})`, amt(s.boostInterest)],
      s && boost
        ? ['Share boost', amt(s.boost), { tone: result.sharesStatus === 'fail' ? 'fail' : 'boost' }]
        : [`Within ${RULES.sharesMultiplier} × shares`, s ? 'Yes' : null, { tone: s ? 'ok' : undefined }],
      [product.topUp ? 'Largest new loan without a boost' : 'Largest loan without a boost', s ? amt(s.maxWithoutBoost) : null],
    ]);
  }

  setNote('note-payslip', has && !payslip ? 'Enter basic salary and net pay to check this rule.' : '');
  const p = payslip;
  fillLines('lines-payslip', [
    ['Basic salary', p ? amt(p.basic) : null],
    ['1/3 of basic', p ? amt(p.third) : null],
    ['Net pay now', p ? amt(p.netPay) : null],
    p && p.allowances > 0.005 && ['Less short-term allowances', amt(-p.allowances)],
    p && p.freed > 0.005 && ['Add previous loan deduction', amt(p.freed)],
    p && p.cleared > 0.005 && ['Add cleared loans', amt(p.cleared)],
    p && (p.allowances > 0.005 || p.freed > 0.005 || p.cleared > 0.005) && ['Adjusted net pay', amt(p.adjustedNetPay)],
    ['Variance (net pay − 1/3 basic)', p ? amt(p.variance) : null, { tone: p && p.variance < 0 ? 'fail' : undefined }],
    ['This loan\'s deduction', has ? amt(loan.monthly) : null],
    ['New net pay', p ? amt(p.netPayAfter) : null, { tone: p ? (p.within ? 'ok' : 'fail') : undefined }],
    ['Loan within variance', p ? (p.within ? 'Yes' : 'No') : null, { tone: p ? (p.within ? 'ok' : 'fail') : undefined }],
    [has ? `Loan serviceable over ${monthsText(loan.months)}` : 'Loan serviceable', p ? amt(p.serviceable, 0) : null],
  ]);

  renderSchedule(result);
}

/* ---------- month-by-month schedule, in its own window ---------- */

const scheduleDialog = $('schedule-dialog');

function renderSchedule(result) {
  if (!scheduleDialog.open) return;
  const loan = result?.loan;
  $('schedule-print').disabled = !loan;
  if (!loan) {
    $('schedule-summary').textContent = '';
    const cell = el('td', 'schedule-empty', 'Enter the amount and the months first.');
    cell.colSpan = 6;
    $('schedule-body').replaceChildren(el('tr', '', cell));
    $('schedule-foot').replaceChildren();
    return;
  }
  const { product } = result;
  $('schedule-summary').textContent = `${product.name}, ${describeRate(product)}: ${money(loan.amount, 0)} over ${monthsText(loan.months)}. Each month ${money(loan.monthly)}: principal ${figure(loan.monthlyPrincipal)}, interest ${figure(loan.monthlyInterest)}.`;
  $('schedule-body').replaceChildren(...schedule(loan).map((row) => el('tr', '',
    el('td', '', String(row.month)),
    el('td', '', figure(row.principal)),
    el('td', '', figure(row.interest)),
    el('td', '', figure(row.deduction)),
    el('td', '', figure(row.principalBalance)),
    el('td', '', figure(row.totalBalance)))));
  const label = el('th', '', 'Total');
  label.scope = 'row';
  $('schedule-foot').replaceChildren(el('tr', '', label,
    el('td', '', figure(loan.amount)),
    el('td', '', figure(loan.interest)),
    el('td', '', figure(loan.total)),
    el('td', '', ''),
    el('td', '', '')));
}

/** The printed schedule: a copy outside the window, so it can run over several pages. */
function fillScheduleSheet() {
  const table = $('schedule-table').cloneNode(true);
  table.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
  table.removeAttribute('id');
  $('schedule-sheet').replaceChildren(
    el('p', 'print-title', 'Month-by-month schedule'),
    el('p', '', $('schedule-summary').textContent),
    el('p', '', `Worked out on ${$('print-date').textContent}. Figures in shillings.`),
    table);
}

/* ---------- small-screen summary bar ---------- */

// The bar shows while the monthly deduction is still below the screen, as when filling in the form on a phone.
let headlineBelow = false;

function renderPeek() {
  const show = Boolean(latest?.loan) && headlineBelow;
  $('peek').hidden = !show;
  document.body.classList.toggle('has-peek', show);
  if (latest?.loan) {
    $('peek-monthly').textContent = money(latest.loan.monthly);
    $('peek-receive').textContent = money(latest.netTakeHome);
  }
}

/* ---------- screen reader summary, after typing pauses ---------- */

let announceTimer;
function announce(result) {
  clearTimeout(announceTimer);
  announceTimer = setTimeout(() => {
    $('announcer').textContent = result.loan
      ? `Monthly deduction ${money(result.loan.monthly)}. You receive ${money(result.netTakeHome)}. ${result.verdict.title}.`
      : '';
  }, 900);
}

function render() {
  latest = calculate(readInput());
  updateForm(latest);
  renderSheet(latest);
  renderPeek();
  announce(latest);
}

/* ---------- actions ---------- */

let statusTimer;
function showStatus(text) {
  clearTimeout(statusTimer);
  $('action-status').textContent = text;
  statusTimer = setTimeout(() => { $('action-status').textContent = ''; }, 8000);
}

function linkToThisPage() {
  const params = new URLSearchParams({ p: form.elements.product.value });
  const input = readInput();
  for (const name of FIELDS) {
    const value = input[name];
    if (value != null && Number.isFinite(value) && isShown(form.elements[name])) params.set(LINK_KEYS[name], String(value));
  }
  loanInputs().slice(0, LOAN_ROWS.length).forEach((loan, index) => {
    const value = parseAmount(loan.value);
    if (value != null && Number.isFinite(value) && value > 0 && isShown(loan)) params.set(LOAN_ROWS[index].linkKey, String(value));
  });
  for (const loan of otherLoans.list()) {
    const value = parseAmount(loan.value);
    if (value != null && Number.isFinite(value) && value > 0 && isShown($('loans'))) params.append('lx', `${loan.name}~${value}`);
  }
  for (const loan of clearedLoans.list()) {
    const value = parseAmount(loan.value);
    if (value != null && Number.isFinite(value) && value > 0) params.append('cx', `${loan.name}~${value}`);
  }
  return `${location.href.split('#')[0]}#${params}`;
}

async function copyLink() {
  const url = linkToThisPage();
  history.replaceState(null, '', url);
  try {
    await navigator.clipboard.writeText(url);
    showStatus('Link copied. It carries the figures on this page.');
  } catch {
    showStatus(`Copy this link from the address bar: ${url}`);
  }
}

/** A loan carried in a link as "name~amount". */
function linkedLoan(entry) {
  const cut = entry.lastIndexOf('~');
  return cut < 0 ? { name: '', value: entry } : { name: entry.slice(0, cut).trim(), value: entry.slice(cut + 1) };
}

function loadFromLink() {
  const params = new URLSearchParams(location.hash.slice(1));
  if (![...params.keys()].length) return false;
  const product = PRODUCTS.find((p) => p.id === params.get('p'));
  if (product) {
    for (const radio of form.elements.product) radio.checked = radio.value === product.id;
  }
  for (const name of FIELDS) {
    const value = parseAmount(params.get(LINK_KEYS[name]));
    if (value == null || !Number.isFinite(value)) continue;
    form.elements[name].value = name === 'months' ? String(value) : plain.format(value);
    touched.add(name);
  }
  loanInputs().slice(0, LOAN_ROWS.length).forEach((loan, index) => {
    const value = parseAmount(params.get(LOAN_ROWS[index].linkKey));
    if (value == null || !Number.isFinite(value)) return;
    loan.value = plain.format(value);
    touched.add(loan.name);
  });
  const others = params.getAll('lx').map(linkedLoan);
  // Older links: one "Other loans" figure (lo), or every loan as "ol".
  for (const key of ['lo', 'ol']) for (const value of params.getAll(key)) others.push({ name: 'Other loan', value });
  const usable = others.filter((loan) => Number.isFinite(parseAmount(loan.value)));
  if (usable.length) otherLoans.set(usable);
  const cleared = params.getAll('cx').map(linkedLoan).filter((loan) => Number.isFinite(parseAmount(loan.value)));
  if (cleared.length) clearedLoans.set(cleared);
  monthsEdited = params.has(LINK_KEYS.months);
  return true;
}

function setPrintDate() {
  $('print-date').textContent = new Intl.DateTimeFormat('en-KE', { dateStyle: 'long' }).format(new Date());
}

function clearAll() {
  form.reset();
  touched.clear();
  otherLoans.set([]);
  clearedLoans.set([]);
  monthsEdited = false;
  form.elements.months.value = productById(form.elements.product.value).defaultMonths;
  history.replaceState(null, '', location.href.split('#')[0]);
  render();
  form.elements.amount.focus();
  showStatus('Cleared.');
}

/* ---------- start ---------- */

buildProducts();
buildLoanRows();
otherLoans.set([]);
clearedLoans.set([]);
$('shareCapital-hint').textContent = `Minimum ${money(RULES.minShareCapital, 0)}. Leave empty if paid up.`;
if (!loadFromLink() || !monthsEdited) {
  form.elements.months.value = productById(form.elements.product.value).defaultMonths;
}

form.addEventListener('submit', (event) => event.preventDefault());
form.addEventListener('input', (event) => {
  if (event.target.name === 'product') return;
  if (event.target.name === 'months') monthsEdited = true;
  render();
});
form.addEventListener('change', (event) => {
  if (event.target.name !== 'product') return;
  if (!monthsEdited) form.elements.months.value = productById(event.target.value).defaultMonths;
  render();
});
form.addEventListener('focusout', (event) => {
  if (!FIELDS.includes(event.target.name) && !isListField(event.target.name)) return;
  touched.add(event.target.name);
  prettify(event.target);
  render();
});

// Printing with the schedule open prints the schedule; otherwise the loan sheet.
window.addEventListener('beforeprint', () => {
  setPrintDate();
  const scheduleOnly = scheduleDialog.open && Boolean(latest?.loan);
  if (scheduleOnly) fillScheduleSheet();
  document.documentElement.classList.toggle('print-schedule', scheduleOnly);
});
window.addEventListener('afterprint', () => document.documentElement.classList.remove('print-schedule'));

$('btn-print').addEventListener('click', () => window.print());
$('btn-link').addEventListener('click', copyLink);
$('btn-clear').addEventListener('click', clearAll);

$('btn-schedule').addEventListener('click', () => {
  scheduleDialog.showModal();
  renderSchedule(latest);
});
$('schedule-x').addEventListener('click', () => scheduleDialog.close());
$('schedule-close').addEventListener('click', () => scheduleDialog.close());
$('schedule-print').addEventListener('click', () => window.print());
// A click on the dimmed page around the window closes it.
scheduleDialog.addEventListener('click', (event) => {
  if (event.target === scheduleDialog) scheduleDialog.close();
});
scheduleDialog.addEventListener('close', () => $('btn-schedule').focus());

// In-page links move focus and scroll without touching the address bar,
// so a shared link's figures stay in it.
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
document.querySelector('.peek-link').addEventListener('click', (event) => {
  event.preventDefault();
  $('headline').scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth', block: 'start' });
});
document.querySelector('.skip-link').addEventListener('click', (event) => {
  event.preventDefault();
  form.elements.amount.focus();
});

if ('IntersectionObserver' in window) {
  new IntersectionObserver(([entry]) => {
    headlineBelow = !entry.isIntersecting && entry.boundingClientRect.top > 0;
    renderPeek();
  }).observe($('headline'));
}

render();
