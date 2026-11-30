// Wires the form to the arithmetic in calc.js and fills in the loan sheet.
import {
  PRODUCTS,
  RULES,
  calculate,
  describeRate,
  figure,
  money,
  monthsText,
  parseAmount,
  percent,
  productById,
  schedule,
} from './calc.js';

const FIELDS = ['amount', 'months', 'oldBalance', 'oldDeduction', 'shares', 'otherLoans', 'shareCapitalOwed', 'basic', 'netPay'];
// Short names keep shared links tidy.
const LINK_KEYS = {
  amount: 'a', months: 'm', oldBalance: 'ob', oldDeduction: 'od', shares: 's',
  otherLoans: 'ol', shareCapitalOwed: 'sc', basic: 'b', netPay: 'np',
};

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

function joinNames(names) {
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
}

function buildHow() {
  const items = [];
  const groups = new Map();
  for (const product of PRODUCTS) {
    const key = describeRate(product);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(product);
  }
  for (const [rate, products] of groups) {
    const first = products[0];
    let how;
    if (first.method === 'reducing') {
      how = `For the whole loan the interest comes to amount × ${percent(first.yearlyRate / 12)} × (months + 1) ÷ 2. It is spread evenly, so the deduction is the same every month.`;
    } else if (first.method === 'flat') {
      how = `Interest is amount × ${percent(first.yearlyRate / 12)} × months.`;
    } else {
      how = `The ${percent(first.rate)} is charged once, whatever the months.`;
    }
    items.push(`${joinNames(products.map((p) => p.name))}: ${rate}. ${how}`);
  }
  const { perMonth, fixed, divisor } = RULES.insurance;
  const skipped = PRODUCTS.filter((p) => !p.checksShares).map((p) => `${p.name.toLowerCase()}s`);
  items.push(`Insurance is amount × (${perMonth} × months + ${fixed}) ÷ ${plain.format(divisor)}, and the processing fee is ${percent(RULES.processingFeeRate)} of the amount. Both come off what you receive. For a top-up they are charged only on the amount added to the old balance.`);
  items.push(`${RULES.sharesMultiplier} × shares: all your loans together, this one included, may be up to ${RULES.sharesMultiplier} times your shares. When shares fall short, a share boost buys the missing shares out of the loan, with ${percent(RULES.boostInterestRate)} interest, together with any share capital still owed.${skipped.length ? ` ${joinNames(skipped).replace(/^./, (c) => c.toUpperCase())} don't depend on shares.` : ''}`);
  items.push('1/3 rule: after this loan\'s deduction, net pay must stay above 1/3 of basic salary. The room left, net pay − 1/3 of basic, is the variance. The loan serviceable is the largest loan whose deduction fits in it. For a top-up, the old loan\'s deduction is added back, because the top-up replaces it.');
  $('how-list').replaceChildren(...items.map((item) => el('li', '', ...rich(item))));
}

/* ---------- reading and checking the form ---------- */

function readInput() {
  const input = { product: form.elements.product.value || PRODUCTS[0].id };
  for (const name of FIELDS) input[name] = parseAmount(form.elements[name].value);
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
  $('otherLoans-hint').textContent = product.topUp
    ? 'Not counting the loan being topped up.'
    : 'Balances of SACCO loans you keep.';
  $('months-wrap').dataset.suffix = parseAmount(form.elements.months.value) === 1 ? 'month' : 'months';

  for (const name of FIELDS) {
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

/** rows: [label, value, options] — value null shows a blank line, as on the paper form. */
function fillLines(id, rows) {
  const lines = rows.filter(Boolean).map(([label, value, options = {}]) => {
    const line = el('div', options.total ? 'line total' : 'line');
    const dd = el('dd', '', value ?? BLANK);
    if (value == null) dd.classList.add('blank-value');
    if (options.tone) dd.dataset.tone = options.tone;
    line.append(el('dt', '', el('span', 'label', ...rich(label))), dd);
    return line;
  });
  $(id).replaceChildren(...lines);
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

  $('v-monthly').textContent = has ? money(loan.monthly) : BLANK;
  $('v-monthly').classList.toggle('blank-value', !has);
  $('v-monthly-for').textContent = has ? `every month for ${monthsText(loan.months)}` : 'every month';

  fillLines('lines-repay', [
    ['Principal each month', has ? money(loan.monthlyPrincipal) : null],
    ['Interest each month', has ? money(loan.monthlyInterest) : null],
    ['Interest in total', has ? money(loan.interest) : null],
    ['Total to repay', has ? money(loan.total) : null],
  ]);

  const boost = shares && shares.boost > 0.005 ? shares.boost : 0;
  fillLines('lines-payout', [
    [product.topUp ? 'New loan' : 'Amount', has ? money(loan.amount) : null],
    product.topUp && ['Clears the old balance', has ? money(-loan.oldBalance) : null],
    product.topUp && ['Amount added', has ? money(loan.added) : null],
    [`Insurance`, has ? money(-loan.insurance) : null],
    [`Processing fee (${percent(RULES.processingFeeRate)})`, has ? money(-loan.processingFee) : null],
    boost && ['Share boost', money(-boost)],
    ['You receive', has ? money(result.netTakeHome) : null, { total: true, tone: has && result.netTakeHome < 0 ? 'fail' : undefined }],
  ]);

  if (!product.checksShares) {
    setNote('note-shares', `${product.name}s don't depend on shares.`);
    fillLines('lines-shares', []);
  } else {
    setNote('note-shares', has && !shares ? 'Enter your shares to check this rule.' : '');
    const s = shares;
    fillLines('lines-shares', [
      ['Shares', s ? money(s.shares) : null],
      [`Shares × ${RULES.sharesMultiplier}`, s ? money(s.limit) : null],
      ['Loans outstanding', s ? money(s.others) : null],
      [product.topUp ? 'New loan requested' : 'Amount requested', has ? money(loan.amount) : null],
      ['New total', s ? money(s.newTotal) : null],
      s && s.shortfall > 0.005 && ['Shares short by', money(s.shortfall)],
      s && s.capitalOwed > 0.005 && ['Share capital owed', money(s.capitalOwed)],
      s && boost && [`Boost interest (${percent(RULES.boostInterestRate)})`, money(s.boostInterest)],
      s && boost
        ? ['Share boost', money(s.boost), { tone: result.sharesStatus === 'fail' ? 'fail' : 'boost' }]
        : [`Within ${RULES.sharesMultiplier} × shares`, s ? 'Yes' : null, { tone: s ? 'ok' : undefined }],
      [product.topUp ? 'Largest new loan without a boost' : 'Largest loan without a boost', s ? money(s.maxWithoutBoost) : null],
    ]);
  }

  setNote('note-payslip', has && !payslip ? 'Enter basic salary and net pay to check this rule.' : '');
  const p = payslip;
  fillLines('lines-payslip', [
    ['Basic salary', p ? money(p.basic) : null],
    ['1/3 of basic', p ? money(p.third) : null],
    ['Net pay now', p ? money(p.netPay) : null],
    p && p.freed > 0.005 && ['Old deduction that stops', money(p.freed)],
    ['Variance (net pay − 1/3 basic)', p ? money(p.variance) : null, { tone: p && p.variance < 0 ? 'fail' : undefined }],
    ['This loan\'s deduction', has ? money(loan.monthly) : null],
    ['Loan within variance', p ? (p.within ? 'Yes' : 'No') : null, { tone: p ? (p.within ? 'ok' : 'fail') : undefined }],
    [has ? `Loan serviceable over ${monthsText(loan.months)}` : 'Loan serviceable', p ? money(p.serviceable, 0) : null],
  ]);

  renderSchedule(result);
}

function renderSchedule(result) {
  const details = $('schedule');
  const body = $('schedule-body');
  if (!details.open) return;
  if (!result?.loan) {
    const cell = el('td', 'schedule-empty', 'Enter the amount and the months first.');
    cell.colSpan = 5;
    body.replaceChildren(el('tr', '', cell));
    return;
  }
  body.replaceChildren(...schedule(result.loan).map((row) => el('tr', '',
    el('td', '', String(row.month)),
    el('td', '', figure(row.principal)),
    el('td', '', figure(row.interest)),
    el('td', '', figure(row.deduction)),
    el('td', '', figure(row.balance)))));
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
  monthsEdited = params.has(LINK_KEYS.months);
  return true;
}

function setPrintDate() {
  $('print-date').textContent = new Intl.DateTimeFormat('en-KE', { dateStyle: 'long' }).format(new Date());
}

function clearAll() {
  form.reset();
  touched.clear();
  monthsEdited = false;
  form.elements.months.value = productById(form.elements.product.value).defaultMonths;
  history.replaceState(null, '', location.href.split('#')[0]);
  render();
  form.elements.amount.focus();
  showStatus('Cleared.');
}

/* ---------- start ---------- */

buildProducts();
buildHow();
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
  if (!FIELDS.includes(event.target.name)) return;
  touched.add(event.target.name);
  prettify(event.target);
  render();
});

$('btn-print').addEventListener('click', () => {
  setPrintDate();
  window.print();
});
window.addEventListener('beforeprint', setPrintDate);
$('btn-link').addEventListener('click', copyLink);
$('btn-clear').addEventListener('click', clearAll);
$('schedule').addEventListener('toggle', () => renderSchedule(latest));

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
