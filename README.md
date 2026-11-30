# SACCO loan calculator

A free, one-page loan calculator for SACCO members and credit committees. It works out the monthly deduction, insurance, processing fee and what the member receives. It also checks the 3 × shares rule, with the share boost, and the payslip 1/3 rule. A print view lays the result out like the eligibility section of the loan form, with space for the committee's decision, and the month-by-month schedule opens in its own window and prints on its own.

**Live:** https://fox-shard.github.io/sacco-loan-calculator/

The arithmetic follows the SACCO's own loan spreadsheet. All 231 loan rows in that spreadsheet, 1,617 figures in all, come out the same to the cent.

## Loan products

| Product | Interest | Insurance and processing fee | Shares check |
|---|---|---|---|
| Normal loan, Educational loan, Emergency loan | 13.5% a year on the reducing balance | Yes | Yes |
| Top-up loan | 13.5% a year on the reducing balance, on the whole new loan | On the amount added | Yes |
| Product loan | 15% a year (1.25% a month), straight line | No | No |
| Salary advance | 10% a month, straight line | No | No |

## Rules

- **Reducing balance:** interest for the whole loan = amount × 1.125% × (months + 1) ÷ 2, spread evenly, so the deduction is the same every month: (amount + interest) ÷ months.
- **Straight line:** interest = amount × monthly rate × months: 1.25% for product loans, 10% for salary advances.
- **Insurance:** amount × (5.03 × months + 21.15) ÷ 6,000. **Processing fee:** 0.5% of the amount. Both come off what the member receives, on normal, educational, emergency and top-up loans; product loans and salary advances have neither.
- **Schedule:** after each month it shows two balances: the principal balance (principal still owed) and the total balance (principal and interest still owed). Each deduction takes the total balance down by the same amount; both reach 0 in the last month.
- **Top-up:** the new loan clears the old balance. Interest is on the whole new loan; insurance and the processing fee are on the amount added only.
- **3 × shares:** all loans together, the new one included, may be up to 3 × shares. The loans still owed are entered by type: normal, educational and emergency loans each have a row, and any other loans (product loans, salary advances or any other type, by name) are added under Other loans. All of them are added up. When shares fall short, a share boost buys the missing shares out of the loan, plus any shortfall in share capital below the KSh 10,000 minimum, with 10% interest on the whole boost. Product loans and salary advances skip this check.
- **1/3 rule:** after the new deduction, net pay must stay above 1/3 of basic salary. The net pay counted is the payslip's net pay less short-term allowances (temporary pay such as overtime), plus the deductions of loans already paid off that still show on the payslip (added by type under Loans cleared: bank loan, other SACCO loan or any other type) and, for a top-up, plus the previous loan's deduction, which stops. Variance = that net pay − 1/3 of basic; the loan is within variance when its deduction fits, and the new net pay is that net pay less the new deduction. Loan serviceable = the largest loan whose deduction fits.

## Changing a rate

Every rate and rule is in [`docs/js/rates.js`](docs/js/rates.js). The page and the print-out both read from it. Run the tests after a change.

## Working on it

```sh
npm start   # serves docs/ at http://localhost:8080
npm test    # Node's built-in test runner, no packages to install
```

Plain HTML, CSS and JavaScript modules, no build step. The fonts are Roboto Condensed for headings and Public Sans for text, both served from this site under the SIL Open Font License ([Roboto Condensed](docs/fonts/OFL-RobotoCondensed.txt), [Public Sans](docs/fonts/OFL-PublicSans.txt)).

## Publishing

GitHub Pages serves the `docs/` folder of `main`, so every push to `main` goes live within a minute or two. The Tests workflow runs the tests on every push and pull request.

## Privacy

No accounts, cookies, analytics or requests to other sites; the page's Content-Security-Policy allows nothing else. **Copy link** puts the figures in the part of the link after `#`, which browsers never send to a server.
