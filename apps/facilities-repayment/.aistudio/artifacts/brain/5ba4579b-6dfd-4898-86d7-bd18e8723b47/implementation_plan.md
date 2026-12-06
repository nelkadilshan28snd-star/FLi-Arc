# FLi Finance — Executive Redesign, Excel Import & Analytics Plan

Upgrades the Future Life Investments Limited **Facilities & Repayment Management** workspace with an **Executive Navy & Emerald** visual identity, direct **Excel (`.xlsx` / `.csv`) upload and paste-from-Excel** workflows, portfolio charts and upcoming due alerts, and printable facility and cheque payment vouchers while keeping tables compact and crisp.

---

### User Review & Critical Decisions

> [!IMPORTANT]
> All core preferences from the clarification step are locked in below. Review the layout and Excel import flow, then click **Proceed** (or share sample Excel columns if you want any extra custom fields mapped automatically).

- **Confirmed Color Direction**: **Executive Navy & Emerald** — deep navy (`#0F2547`) sidebar, headings, and structural anchors paired with emerald (`#059669`) repayment progress indicators and action highlights, warm amber (`#D97706`) for pending dues, and crisp slate-white ledger surfaces.
- **Confirmed Excel Integration**: **Upload `.xlsx` / `.csv` + Paste Rows** — supports multi-sheet Excel workbooks, direct copy-paste from Excel spreadsheets, smart column auto-mapping with live row preview, and `.xlsx` / `.csv` export.
- **Confirmed Visual Enhancements**: Repayment progress charts & upcoming due alerts, Bank-wise & Category exposure charts, printable Facility Statements & Cheque Payment Slips, and compact high-density tables.
- **Recommended Default for Persistence**: Automatic browser storage (`localStorage`) with one-click Excel/CSV backup export so your portfolio stays saved locally without requiring sign-in setup.

---

### 1. Overview & Core Concept

- **What It Does**: Transforms the finance module from a basic gray-and-white list into an institutional treasury and loan-repayment cockpit for tracking Loans, Leases, Hire Purchase agreements, schedules, and multi-facility cheques.
- **Target Audience / Persona**: Finance officers, accountants, and directors at Future Life Investments Limited managing bank facilities, standing orders, post-dated cheques (PDCs), and monthly repayment schedules.
- **Key Value**: Eliminates manual re-entry from existing Excel spreadsheets through instant `.xlsx` upload or copy-paste import, surfaces upcoming due installments at a glance, and generates clean printable payment slips for cheque sign-off.

---

### 2. User Experience & Visual Design

- **Key User Flows**:
  1. **Executive Overview & Alerts**: Landing view shows the 4-column KPI strip (Total Facilities, Paid to Date, Remaining Balance, Portfolio Status) directly above an **Upcoming Dues & Portfolio Analytics** band highlighting installments due soon alongside Bank-wise and Category exposure charts.
  2. **Excel Upload & Paste Import**: Clicking **Import Excel / CSV** opens a unified import dialog with two modes: (a) drop an `.xlsx`, `.xls`, or `.csv` file (choosing which worksheet tab to read if multiple exist), or (b) paste rows directly from Excel. Users preview parsed rows, adjust column mappings if headers differ, and merge or add facilities in one click.
  3. **Compact Facilities & Repayment Workspace**: Category tabs (`Loan`, `Lease`, custom categories) sit above a clean split view. Selecting a facility reveals its contract metadata, supporting document viewer, repayment progress bar, inline payment recorder (`Standing Order`, `PDC Cheque`, `Cash`), compact amortization schedule, and payment log—plus a **Print Statement** action.
  4. **Combined Cheque & Printable Voucher**: Recording a single cheque across 2–4+ facilities (or viewing any recorded payment) allows printing a clean **Cheque Payment Voucher** listing cheque number, date, bank, payee/facility breakdown, and signature lines.
  5. **New Loan / Lease Builder & Summary Ledger**: Creating a facility shows a live Reducing Balance or Flat Rate schedule preview; the Summary Ledger aggregates all categories with filters, totals footer, and `.xlsx` / `.csv` export.

- **Visual Identity & Theme**:
  - *Aesthetic Direction*: Authoritative institutional treasury console — structured, calm, high-contrast, zero clutter.
  - *Color Palette & Mood* (60-30-10 balance):
    - `--canvas`: Crisp Cool Slate (`#F4F6FA`) for the workspace backdrop (60%).
    - `--surface`: Pure White (`#FFFFFF`) cards and compact tables with subtle hairline borders (`#E2E8F0`) and Deep Executive Navy (`#0F2547`) left navigation rail + primary KPI accents (30%).
    - `--accent`: Rich Emerald (`#059669`) for completed facilities, paid installments, and progress bars; Royal Navy (`#1E3A8A`) for primary CTAs; Warm Amber (`#D97706`) for upcoming dues and remaining balances; Crimson (`#DC2626`) for overdue alerts (10%).
  - *Typography & Hierarchy*: `Plus Jakarta Sans` for crisp navigation, headers, and prose paired with `IBM Plex Mono` (`tabular-nums`) for all `Rs.` currency figures, contract numbers, dates, and vertical decimal alignment.
  - *Component Styling & Layout*: Single-elevation flat surfaces with `1px` borders (no nested card-within-card boxes or thick left accent stripes), compact `36px–40px` table rows, clean unboxed metadata (`·` separators instead of pill chips), and dedicated `@media print` formatting for vouchers and statements.

- **Interactive Feedback & Motion**:
  - Subtle 150ms hover and tab transitions, live schedule recalculation while typing loan terms, live column-mapping feedback during Excel paste/upload, and concise status toast notifications on saves, imports, and payments.

---

### 3. Key Product Decisions & Trade-Offs

- **Decision 1: Client-Side Excel Parsing & Generation**
  - *Chosen Approach*: Parse `.xlsx`, `.xls`, and `.csv` workbooks directly in the browser using a lightweight spreadsheet parser, plus a dedicated TSV/CSV clipboard parser for direct Excel copy-paste.
  - *Why*: Instant zero-latency preview of sheets and rows with complete data privacy—sensitive company loan figures never leave the browser.
  - *Alternatives Considered*: Server-side upload endpoint (rejected because it adds network latency and unnecessary backend complexity for single-user finance tracking).

- **Decision 2: Flexible Column Mapping for Existing Excel Sheets**
  - *Chosen Approach*: Auto-detect common column names (e.g., `Facility`, `Loan Name`, `Contract No`, `Bank`, `Principal`, `Capital`, `Interest`, `Balance`, `Category`) while letting the user remap any unmatched column in the preview table.
  - *Why*: Real-world company Excel sheets rarely use identical header spellings; flexible mapping lets you bring your existing Excel data straight in without reformatting it first.
  - *Alternatives Considered*: Strict fixed CSV header template only (kept available as an optional downloadable template, not a hard blocker).

- **Decision 3: Print-Ready Vouchers via Dedicated Modal & Print Stylesheet**
  - *Chosen Approach*: Render clean, structured Facility Statements and Cheque Payment Vouchers in a print-ready modal using `@media print` CSS rules so browser Print / Save as PDF outputs crisp A4-ready slips without sidebar or button chrome.
  - *Why*: Reliable across all browsers without fragile popup windows (`window.open` is blocked in embedded frames).

---

### 4. Technical Architecture & Data Strategy *(Technical Reference)*

- **Architecture & Component Diagram**:

```text
┌────────────────────────────────────────────────────────────────────────────┐
│                           FLi Finance Workspace                            │
│  ┌──────────────────┐   ┌───────────────────────────────────────────────┐  │
│  │ Executive Navy   │   │ Top Header Bar (Breadcrumb · Import · Print   │  │
│  │ Sidebar Rail     │   │ Export .xlsx/.csv · + Combined Cheque)        │  │
│  │                  │   └───────────────────────────────────────────────┘  │
│  │ - Overview       │                                                      │
│  │ - New Facility   │   ┌───────────────────────────────────────────────┐  │
│  │ - Summary Ledger │   │ KPI Summary Strip (4 Cards · Tabular Rs.)     │  │
│  │ - Category Jump  │   └───────────────────────────────────────────────┘  │
│  └──────────────────┘                                                      │
│                         ┌───────────────────────────────────────────────┐  │
│                         │ Active View Viewport                          │  │
│                         │                                               │  │
│                         │  [Overview]                                   │  │
│                         │   ├─ Due Alerts & Analytics Charts (Bank/Cat) │  │
│                         │   └─ Split Master List <-> Facility Detail    │  │
│                         │                                               │  │
│                         │  [New Facility]                               │  │
│                         │   └─ Loan/Lease Form <-> Live Schedule Table  │  │
│                         │                                               │  │
│                         │  [Summary Ledger]                             │  │
│                         │   └─ Compact Portfolio Table + Exposure Chart │  │
│                         └───────────────────────────────────────────────┘  │
│                                                                            │
│  ┌──────────────────────────────────────────────────────────────────────┐  │
│  │ Modals & Engines                                                     │  │
│  │  • Excel (.xlsx/.csv) Upload & Paste Importer (Sheet + Column Map)   │  │
│  │  • Combined Multi-Facility Cheque Allocator                          │  │
│  │  • Supporting Document Previewer                                     │  │
│  │  • Print Voucher / Facility Statement Engine (@media print)          │  │
│  └──────────────────────────────────────────────────────────────────────┘  │
│                                    ▲                                       │
│                                    ▼                                       │
│                    Browser Persistence (localStorage)                      │
└────────────────────────────────────────────────────────────────────────────┘
```

- **Data Model & State**:
  - **Categories**: Dynamic list (`Loan`, `Lease`, plus user-created or Excel-imported categories).
  - **Facilities**: Core entity containing `id`, `category`, `name`, `contractNo`, `lender`, `principal`, `remainingCapital`, `remainingInterest`, `startDate`, `rate`, `months`, `method`, `doc`, `schedule[]`, and `payments[]`.
  - **Analytics Derivations**: Pure memoized selectors compute due-date alerts (comparing pending schedule due dates against today), bank-wise principal vs. remaining exposure, category totals, and overall repayment percentages.

- **Interactive Component & State Mapping**:
  - **Excel Importer**: Accepts `.xlsx` / `.xls` / `.csv` files or pasted spreadsheet text -> extracts sheet tabs and headers -> presents editable column mapping -> validates numbers & categories -> upserts into facility state and registers new categories automatically.
  - **Analytics & Due Alerts**: Clicking a bank bar, category slice, or due-installment alert jumps directly to that filtered view or selects the corresponding facility in the detail workspace.
  - **Print Vouchers**: Selecting "Print Statement" on any facility or "Print Voucher" on any payment / combined cheque opens a formatted A4 slip preview and triggers `window.print()` cleanly with non-print UI hidden.
