# 💰 Finance Manager — Obsidian Plugin

Track income and expenses directly in your Obsidian notes.  
Each note is a separate **account** (cash, card, crypto wallet, etc.).

> **Translations:** [🇷🇺 Документация на русском языке (Russian)](README.ru.md)

**Version:** 2.2.0 | **Min Obsidian Version:** 1.8.7

---

## Installation

### Option 1: Manual

```bash
npm install
npm run build
```

Copy the contents of `dist/` to `.obsidian/plugins/finance-manager/`

Then: Obsidian Settings → Community plugins → enable **Finance Manager**.

### Option 2: Via BRAT

1. Install **BRAT** plugin (Beta Reviewers Auto-update Tool)
2. Run command: `BRAT: Add a beta plugin for testing`
3. Enter repo: `https://github.com/dimanchello/obsidian-finance`
4. Confirm → plugin installs automatically

---

## Language

Plugin auto-detects language from Obsidian settings:
- 🇷🇺 **Russian** (default)
- 🇬🇧 **English**

---

## Usage

Insert in any note:

````markdown
```finance-account
```
````

On first open the plugin automatically inserts an `id: <hex>` line into the block — a unique account identifier. This lets you rename or move the note without losing data.

Use `Insert account template` command from the command palette.

<img src="assets/screenshots/records_usage_en.png" width="900" alt="Finance-account code block in a note">

---

## Features

### Tab Navigation
Each account has tabs, switched via the `•••` menu:

- **Overview** — financial dashboard, interactive KPI cards, and selectable deposit/credit charts with color-coded payment schedules
- **Records** — income and expenses
- **Debts** — debt tracking
- **Credits** — loans with payment schedules
- **Deposits** — savings with interest accruals

### Account
| | |
|---|---|
| **Name** | Click the title → edit inline |
| **Currency** | Click the badge next to the title → select from list or custom |

### Records
- Only **Amount** is required
- **Date** and **Time** side by side
- **Smart autocomplete**: entering a category or payer auto-fills amount, tag, and the other field from the last matching record (shows "✨ data substituted" badge)
- **Note** — visually highlighted with accent color
- **Internal operations**: 🔄 button in the "Payer" field marks a record as internal — excluded from stats. Filter "Internal" in the filter panel shows only such records.
- **Calculator**: 🧮 button in the amount field opens a built-in calculator

<img src="assets/screenshots/records_add_en.png" width="400" alt="Add record modal">

### Table
- Desktop: full table with sticky header
- Mobile: each record renders as a card with field labels
- **Column visibility**: show/hide columns via ⚙️ menu — settings persist across Obsidian restarts

<img src="assets/screenshots/records_table_en.png" width="600" alt="Records table on desktop">
<br>
<img src="assets/screenshots/mobile_cards_en.png" width="200" alt="Mobile card layout">

### Filters & Sorting
- Search across all fields
- Filter by type (income/expense), category, tag, payer, dates
- Sort by date, amount, category, date added
- Filter state persists per note

<!-- ![Filters and sorting panel](assets/screenshots/filters_en.png) -->

### Analytics
- Statistics: income, expenses, balance (including debts)
- Credit burden compares monthly loan payments with non-internal income records over the last three months.
- Charts by category and month

<img src="assets/screenshots/analytic_charts_en.png" width="600" alt="Analytics bar chart">
<br>
<img src="assets/screenshots/analytic_pie_en.png" width="600" alt="Analytics pie chart">

### Attachments
- Photo receipts and documents
- Attached to records and open in Obsidian

### Import / Export
**Export:** CSV, JSON, XML, HTML. The HTML export produces a standalone multi-page site with overview, records, debts, credits, deposits and currency sections, a period filter, light/dark themes and optional attachments.

**Import:**
1. Select file (.csv / .json / .xml)
2. For JSON — specify array path (e.g. `data.records`)
3. For XML — specify record tag (auto-detected)
4. Map file fields to account fields
5. Choose type detection: by field, by amount sign, or all income/expense
6. Click "Import"

> **Exchange rate** is imported only when explicitly specified in the file and not equal to 1. Empty value or rate = 1 is not stored.

<img src="assets/screenshots/import1_en.png" width="450" alt="Import window step 1">
<br>
<img src="assets/screenshots/import2_en.png" width="450" alt="Import window step 2">
<br>
<img src="assets/screenshots/import3_en.png" width="450" alt="Import window step 3">

### Debts
- Two directions: "Owed to me" (lent) and "I owe" (borrowed)
- Payment tracking: borrow → repay
- Auto-calculated balance accounting for all additional disbursements
- Interest rate and due date
- Repayments automatically split principal from interest into separate operations (principal repayments stay internal while interest/excess is extracted into a separate external income operation for lent debts or expense operation for borrowed debts, with live preview and manual adjustment)
- Inner tabs **All / Open / Closed** — open debts (both directions) are shown by default, repaid ones live in «Closed»
- Filters by direction, person, dates
- Movement history for each debt

<img src="assets/screenshots/debt_usage_en.png" width="600" alt="Debt list">
<br>
<img src="assets/screenshots/debt_add_en.png" width="450" alt="Add debt">

### Credits
- Types: consumer, auto loan, mortgage
- Monthly payment schedule
- Calendar-day interest calculation (ACT/365–366 across year boundaries and shifted payment dates) with an optional interest-only first partial payment
- Automatic payment creation and expense records
- Early repayment (reduce amount or term)
- Inner tabs **All / Open / Closed** — active credits by default, repaid ones in «Closed»

<img src="assets/screenshots/credit_view_en.png" width="700" alt="Credit list">
<br>
<img src="assets/screenshots/credit_modals_en.png" width="450" alt="Add credit">
<br>
<img src="assets/screenshots/credit_early_repayment_en.png" width="450" alt="Early repayment">

### Deposits
- Types: term, demand, savings
- Automatic interest calculation based on actual calendar days (rate × days / 365)
- Accrual type: to account or capitalization
- Top-ups and partial withdrawals
- Automatic income records on interest accrual
- Automatic deposit closure at term end
- Inner tabs **All / Open / Closed** — active deposits by default, closed ones in «Closed»

<img src="assets/screenshots/deposits_usage_en.png" width="700" alt="Deposit list">
<br>
<img src="assets/screenshots/deposits_view_en.png" width="600" alt="Deposit details">
<br>
<img src="assets/screenshots/deposits_modal_en.png" width="450" alt="Add deposit">

### Plugin Settings
- **Default currency** for new accounts
- **Currency management**: add, remove, reorder currencies via drag-and-drop
- **Records per page**

Per-account settings are available via **⚙️ Settings** in the records toolbar: page size, accent color, the account's currency list, import/export and data reset. The currency badge in the account header switches the account currency; removing the active currency always asks for confirmation.

### Commands

**Find orphaned accounts** — shows data folders whose `id` does not appear in any note. This can happen if a note was deleted or its `finance-account` block was removed. The command lets you delete such folders manually.

---

## Data Structure

> **Obsidian Sync:** [Obsidian Sync does not track arbitrary files in plugin folders](https://obsidian.md/changelog/2024-06-07-desktop-v1.6.2/#obsidian-sync). Finance Manager stores account data in separate JSON files, so your transactions are not synced even if the plugin and its settings are. Keep a separate backup of the entire accounts folder shown below.

Data is stored in `.obsidian/plugins/finance-manager/accounts/{accountId}/` in separate JSON files:

```
.obsidian/plugins/finance-manager/accounts/{accountId}/
  meta.json       # name, currency, accent color, note path
  records.json    # income/expense records
  debts.json      # debts
  credits.json    # credits
  deposits.json   # deposits
  exchanges.json  # currency exchanges
  state.json      # filter state and column visibility settings
```

### meta.json
```json
{
  "version": 4,
  "name": "Sberbank Card",
  "currency": "₽",
  "accentColor": "#7c3aed",
  "currencies": ["₽", "$", "€"]
}
```

### records.json
```json
{
  "version": 4,
  "records": [
    {
      "id": "uuid",
      "createdAt": 1700000000000,
      "date": "2024-11-15",
      "time": "14:30",
      "type": "expense",
      "amount": 1500.00,
      "category": "Groceries",
      "tag": "food",
      "payer": "Ivan",
      "note": "Supermarket",
      "attachmentPath": "",
      "isInternal": false
    }
  ],
  "categories": ["Groceries", "Transport"],
  "tags": ["food"],
  "payers": ["Ivan"]
}
```

---

## Development

```bash
npm run dev     # Watch mode
npm run build   # Build to dist/
npm test        # Unit tests
npm run lint    # ESLint check
```

---

## Roadmap

- [x] CRUD records with date and time
- [x] Inline account name editing
- [x] Per-account currency
- [x] Filters and sorting with persistence
- [x] Pagination
- [x] Statistics (income/expenses/balance)
- [x] Smart autocomplete
- [x] Attachments (photo receipts)
- [x] Import CSV/JSON/XML with field mapping
- [x] Export CSV/JSON/XML
- [x] HTML export with period filter, themes and attachments
- [x] Mobile responsive layout
- [x] Debt system
- [x] Analytics with charts
- [x] Multi-language (RU/EN)
- [x] Internal operations (excluded from stats)
- [x] Credit management
- [x] Deposit management
- [x] Auto-accruals for deposits and payments for credits
- [x] Table column visibility
- [x] Built-in calculator
- [x] Future scheduled transactions (excluded from statistics until due)
- [x] One-click recalculation of credit and deposit schedules

---

## License

MIT
