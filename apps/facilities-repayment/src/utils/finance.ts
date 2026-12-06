import * as XLSX from "xlsx";
import {
  CalculationMethod,
  Category,
  Facility,
  ImportTargetField,
  PaymentMode,
  ScheduleRow,
} from "../types/finance";

export const r2 = (n: number | string | undefined | null): number =>
  Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;

export const parseMoney = (val: unknown): number => {
  if (typeof val === "number") return Number.isFinite(val) ? r2(val) : 0;
  const raw = String(val ?? "").trim();
  if (!raw || raw === "-" || raw === "—") return 0;
  const isNeg = raw.startsWith("(") && raw.endsWith(")");
  const cleaned = raw.replace(/[^0-9.-]/g, "");
  if (!cleaned || cleaned === "-" || cleaned === ".") return 0;
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return 0;
  return r2(isNeg ? -Math.abs(num) : num);
};

export const fmtRs = (n: number | string | undefined | null): string =>
  "Rs. " +
  r2(n).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export const formatPaymentModeLabel = (mode: PaymentMode): string => {
  switch (mode) {
    case "STANDING_ORDER":
      return "Standing Order";
    case "PDC_CHEQUE":
      return "PDC Cheque";
    case "CASH":
      return "Cash";
    case "COMBINED_CHEQUE":
      return "Combined Cheque";
    case "SCHEDULE_PAID":
      return "Schedule Paid";
    default:
      return mode;
  }
};

export function normalizeDateString(raw: string): string {
  const s = raw.trim();
  if (!s) return "2026-12-01";
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const slashMatch = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (slashMatch) {
    const m = slashMatch[1].padStart(2, "0");
    const d = slashMatch[2].padStart(2, "0");
    let y = slashMatch[3];
    if (y.length === 2) y = `20${y}`;
    return `${y}-${m}-${d}`;
  }
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().split("T")[0];
  }
  return s;
}

export function generateSchedule(params: {
  principal: number;
  annualRate: number;
  months: number;
  method: CalculationMethod;
  startDate: string;
  defaultPaymentMode?: PaymentMode;
}): {
  schedule: ScheduleRow[];
  totalInterest: number;
  monthlyInstallment: number;
} {
  const principal = r2(params.principal);
  const rate = Math.max(0, Number(params.annualRate || 0));
  const months = Math.max(1, Math.floor(Number(params.months || 12)));
  const method = params.method;

  if (principal <= 0) {
    return { schedule: [], totalInterest: 0, monthlyInstallment: 0 };
  }

  let balance = principal;
  const monthlyRate = rate / 100 / 12;

  const emi =
    method === "REDUCING"
      ? monthlyRate > 0
        ? r2(
            (principal * monthlyRate * Math.pow(1 + monthlyRate, months)) /
              (Math.pow(1 + monthlyRate, months) - 1)
          )
        : r2(principal / months)
      : r2((principal + principal * (rate / 100) * (months / 12)) / months);

  const schedule: ScheduleRow[] = [];
  let totalInterest = 0;

  const [y, m, d] = normalizeDateString(params.startDate || "2026-12-01")
    .split("-")
    .map(Number);
  const baseDate = new Date(Date.UTC(y || 2026, (m || 12) - 1, d || 1));

  for (let i = 1; i <= months; i++) {
    const dueDate = new Date(baseDate);
    dueDate.setUTCMonth(dueDate.getUTCMonth() + (i - 1));

    let interest = 0;
    let capital = 0;

    if (method === "EQUAL_CAPITAL") {
      capital = i === months ? r2(balance) : r2(principal / months);
      interest = r2(balance * monthlyRate);
    } else if (method === "REDUCING") {
      interest = r2(balance * monthlyRate);
      capital = i === months ? r2(balance) : r2(emi - interest);
    } else {
      interest = r2((principal * (rate / 100)) / 12);
      capital = i === months ? r2(balance) : r2(principal / months);
    }

    if (capital > balance) {
      capital = r2(balance);
    }

    balance = r2(Math.max(0, balance - capital));
    totalInterest = r2(totalInterest + interest);

    schedule.push({
      inst: i,
      due: dueDate.toISOString().split("T")[0],
      installment: r2(capital + interest),
      interest,
      capital,
      balance,
      status: "PENDING",
      paymentMode: params.defaultPaymentMode,
    });
  }

  return {
    schedule,
    totalInterest,
    monthlyInstallment: schedule[0]?.installment ?? emi,
  };
}

export function applyPaymentToFacility(
  facility: Facility,
  payment: {
    date: string;
    mode: PaymentMode;
    ref: string;
    amount: number;
    note?: string;
    targetInstIndex?: number;
  }
): Facility {
  const amt = r2(payment.amount);
  if (amt <= 0) return facility;

  let nextCap = facility.remainingCapital;
  let nextInt = facility.remainingInterest;
  const nextSchedule = facility.schedule.map((row) => ({ ...row }));
  let remainingToAllocate = amt;
  let settledAnyScheduleRow = false;

  const isChequeMode =
    payment.mode === "PDC_CHEQUE" || payment.mode === "COMBINED_CHEQUE";

  if (
    payment.targetInstIndex !== undefined &&
    nextSchedule[payment.targetInstIndex] &&
    nextSchedule[payment.targetInstIndex].status === "PENDING"
  ) {
    const target = nextSchedule[payment.targetInstIndex];
    target.status = "PAID";
    target.chequeNo = payment.ref || target.chequeNo;
    target.chequeDate = payment.date || target.chequeDate;
    target.chequeStatus = target.chequeNo ? "CLEARED" : target.chequeStatus;
    target.paymentMode = payment.mode;

    if (Math.abs(amt - target.installment) <= 1) {
      nextCap = r2(Math.max(0, nextCap - target.capital));
      nextInt = r2(Math.max(0, nextInt - target.interest));
      remainingToAllocate = 0;
    } else {
      const rem = r2(nextCap + nextInt);
      if (rem > 0) {
        const capPart = Math.min(nextCap, r2(amt * (nextCap / rem)));
        const intPart = Math.min(nextInt, r2(amt - capPart));
        nextCap = r2(Math.max(0, nextCap - capPart));
        nextInt = r2(Math.max(0, nextInt - intPart));
      }
      remainingToAllocate = 0;
    }
    settledAnyScheduleRow = true;
  } else {
    // First check if a pending installment matches the exact payment amount
    const exactIdx = nextSchedule.findIndex(
      (s) => s.status === "PENDING" && Math.abs(s.installment - amt) <= 1
    );

    if (exactIdx >= 0) {
      const target = nextSchedule[exactIdx];
      target.status = "PAID";
      if (isChequeMode || payment.ref) {
        target.chequeNo = payment.ref || target.chequeNo;
        target.chequeDate = payment.date || target.chequeDate;
        target.chequeStatus = target.chequeNo ? "CLEARED" : target.chequeStatus;
      }
      target.paymentMode = payment.mode;
      nextCap = r2(Math.max(0, nextCap - target.capital));
      nextInt = r2(Math.max(0, nextInt - target.interest));
      remainingToAllocate = 0;
      settledAnyScheduleRow = true;
    } else {
      // Settle consecutive pending installments covered by the payment amount
      for (let i = 0; i < nextSchedule.length; i++) {
        const row = nextSchedule[i];
        if (row.status !== "PENDING" || row.installment <= 0) continue;
        if (remainingToAllocate + 0.5 >= row.installment) {
          row.status = "PAID";
          if (isChequeMode || payment.ref) {
            row.chequeNo = payment.ref || row.chequeNo;
            row.chequeDate = payment.date || row.chequeDate;
            row.chequeStatus = row.chequeNo ? "CLEARED" : row.chequeStatus;
          }
          row.paymentMode = payment.mode;
          nextCap = r2(Math.max(0, nextCap - row.capital));
          nextInt = r2(Math.max(0, nextInt - row.interest));
          remainingToAllocate = r2(Math.max(0, remainingToAllocate - row.installment));
          settledAnyScheduleRow = true;
        } else {
          break;
        }
      }
    }
  }

  // Apply any unallocated partial remainder proportionally
  if (remainingToAllocate > 0.01) {
    const rem = r2(nextCap + nextInt);
    if (rem > 0) {
      const capPart = Math.min(
        nextCap,
        r2(remainingToAllocate * (nextCap / rem))
      );
      const intPart = Math.min(
        nextInt,
        r2(remainingToAllocate - capPart)
      );
      nextCap = r2(Math.max(0, nextCap - capPart));
      nextInt = r2(Math.max(0, nextInt - intPart));
    }
  } else if (!settledAnyScheduleRow) {
    const rem = r2(nextCap + nextInt);
    if (rem > 0) {
      const capPart = Math.min(nextCap, r2(amt * (nextCap / rem)));
      const intPart = Math.min(nextInt, r2(amt - capPart));
      nextCap = r2(Math.max(0, nextCap - capPart));
      nextInt = r2(Math.max(0, nextInt - intPart));
    }
  }

  return {
    ...facility,
    remainingCapital: nextCap,
    remainingInterest: nextInt,
    schedule: nextSchedule,
    payments: [
      {
        id: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        date: payment.date,
        mode: payment.mode,
        ref: payment.ref,
        amount: amt,
        note: payment.note,
      },
      ...facility.payments,
    ],
  };
}

export function exportFacilitiesToCSV(facilities: Facility[]): void {
  const headers = [
    "ID",
    "Category",
    "Name",
    "Contract No",
    "Lender",
    "Principal",
    "Remaining Capital",
    "Remaining Interest",
    "Remaining Total",
    "Status",
  ];
  const escapeCsv = (val: string) => `"${String(val).replace(/"/g, '""')}"`;

  const lines = [headers.join(",")];
  facilities.forEach((f) => {
    const rem = r2(f.remainingCapital + f.remainingInterest);
    const st = rem <= 0 ? "COMPLETED" : "REMAINING";
    lines.push(
      [
        escapeCsv(f.id),
        escapeCsv(f.category),
        escapeCsv(f.name),
        escapeCsv(f.contractNo),
        escapeCsv(f.lender),
        f.principal.toFixed(2),
        f.remainingCapital.toFixed(2),
        f.remainingInterest.toFixed(2),
        rem.toFixed(2),
        st,
      ].join(",")
    );
  });

  const blob = new Blob([lines.join("\n")], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "FLi_Facilities_Report.csv";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportFacilitiesToExcel(
  facilities: Facility[],
  categories: Category[]
): void {
  const wb = XLSX.utils.book_new();

  const summaryRows = facilities.map((f) => {
    const rem = r2(f.remainingCapital + f.remainingInterest);
    const catName =
      categories.find((c) => c.code === f.category)?.name ?? f.category;
    return {
      ID: f.id,
      Category: catName,
      Name: f.name,
      "Contract No": f.contractNo,
      "Lender / Bank": f.lender,
      "Rate (%)": f.rate ?? 0,
      "Start Date": f.startDate,
      Principal: r2(f.principal),
      "Remaining Capital": r2(f.remainingCapital),
      "Remaining Interest": r2(f.remainingInterest),
      "Remaining Total": rem,
      Status: rem <= 0 ? "COMPLETED" : "REMAINING",
    };
  });

  const scheduleRows = facilities.flatMap((f) =>
    f.schedule.map((s) => ({
      "Facility ID": f.id,
      "Facility Name": f.name,
      Inst: s.inst,
      "Installment Date": s.due,
      Installment: r2(s.installment),
      Interest: r2(s.interest),
      Capital: r2(s.capital),
      Balance: r2(s.balance),
      "Payment Mode": s.paymentMode
        ? formatPaymentModeLabel(s.paymentMode)
        : "",
      "Ref / Cheque No": s.chequeNo || "",
      "Payment / Cheque Date": s.chequeDate || "",
      "Cheque Status": s.chequeStatus || "",
      Status: s.status,
    }))
  );

  const paymentRows = facilities.flatMap((f) =>
    f.payments.map((p) => ({
      "Facility ID": f.id,
      "Facility Name": f.name,
      Lender: f.lender,
      Date: p.date,
      Mode: formatPaymentModeLabel(p.mode),
      Reference: p.ref,
      Amount: r2(p.amount),
      Note: p.note || "",
    }))
  );

  const wsSummary = XLSX.utils.json_to_sheet(
    summaryRows.length > 0
      ? summaryRows
      : [{ Info: "No facilities recorded yet" }]
  );
  XLSX.utils.book_append_sheet(wb, wsSummary, "Facilities Summary");

  const wsSchedules = XLSX.utils.json_to_sheet(
    scheduleRows.length > 0
      ? scheduleRows
      : [{ Info: "No schedule rows recorded yet" }]
  );
  XLSX.utils.book_append_sheet(wb, wsSchedules, "Repayment Schedules");

  const wsPayments = XLSX.utils.json_to_sheet(
    paymentRows.length > 0
      ? paymentRows
      : [{ Info: "No payments recorded yet" }]
  );
  XLSX.utils.book_append_sheet(wb, wsPayments, "Payment Log");

  XLSX.writeFile(wb, "FLi_Facilities_Portfolio.xlsx");
}

export function downloadInstallmentScheduleTemplate(): void {
  const wb = XLSX.utils.book_new();
  const scheduleSheetRows = [
    {
      "Installment Date": "2026-12-01",
      Installment: 1250000.0,
      Interest: 250000.0,
      Capital: 1000000.0,
      Balance: 11000000.0,
      "Payment Mode": "STANDING ORDER",
      "Ref / Cheque No": "SO-SAMPATH-01",
      "Payment / Cheque Date": "2026-12-01",
      Status: "PAID",
    },
    {
      "Installment Date": "2027-01-01",
      Installment: 1235000.0,
      Interest: 235000.0,
      Capital: 1000000.0,
      Balance: 10000000.0,
      "Payment Mode": "STANDING ORDER",
      "Ref / Cheque No": "SO-SAMPATH-02",
      "Payment / Cheque Date": "2027-01-01",
      Status: "PENDING",
    },
    {
      "Installment Date": "2027-02-01",
      Installment: 1220000.0,
      Interest: 220000.0,
      Capital: 1000000.0,
      Balance: 9000000.0,
      "Payment Mode": "PDC CHEQUE",
      "Ref / Cheque No": "CHQ-445012",
      "Payment / Cheque Date": "2027-02-01",
      Status: "PDC",
    },
    {
      "Installment Date": "2027-03-01",
      Installment: 1205000.0,
      Interest: 205000.0,
      Capital: 1000000.0,
      Balance: 8000000.0,
      "Payment Mode": "CASH",
      "Ref / Cheque No": "",
      "Payment / Cheque Date": "",
      Status: "PENDING",
    },
  ];
  const ws = XLSX.utils.json_to_sheet(scheduleSheetRows);
  XLSX.utils.book_append_sheet(wb, ws, "Installment Schedule");
  XLSX.writeFile(wb, "FLi_Installment_Schedule_Template.xlsx");
}

export function downloadExcelTemplate(): void {
  const wb = XLSX.utils.book_new();
  const scheduleSheetRows = [
    {
      "Installment Date": "2026-12-01",
      Installment: 1250000.0,
      Interest: 250000.0,
      Capital: 1000000.0,
      Balance: 11000000.0,
      "Payment Mode": "STANDING ORDER",
      "Ref / Cheque No": "SO-001",
      "Payment / Cheque Date": "2026-12-01",
      Status: "PAID",
    },
    {
      "Installment Date": "2027-01-01",
      Installment: 1235000.0,
      Interest: 235000.0,
      Capital: 1000000.0,
      Balance: 10000000.0,
      "Payment Mode": "STANDING ORDER",
      "Ref / Cheque No": "SO-002",
      "Payment / Cheque Date": "2027-01-01",
      Status: "PENDING",
    },
    {
      "Installment Date": "2027-02-01",
      Installment: 1220000.0,
      Interest: 220000.0,
      Capital: 1000000.0,
      Balance: 9000000.0,
      "Payment Mode": "PDC CHEQUE",
      "Ref / Cheque No": "CHQ-445012",
      "Payment / Cheque Date": "2027-02-01",
      Status: "PDC",
    },
  ];
  const wsSchedule = XLSX.utils.json_to_sheet(scheduleSheetRows);
  XLSX.utils.book_append_sheet(wb, wsSchedule, "Installment Schedule");

  const sampleRows = [
    {
      ID: "LN-010",
      Category: "Loan",
      Name: "Equipment Loan - Sampath Bank",
      "Contract No": "FLI/CON/LN/2026/010",
      "Lender / Bank": "Sampath Bank",
      Principal: 90000000,
      "Remaining Capital": 45000000,
      "Remaining Interest": 3920625,
      "Rate (%)": 10.32,
      "Tenure (Months)": 12,
      "Start Date": "2026-06-01",
    },
    {
      ID: "LS-005",
      Category: "Lease",
      Name: "LOLC Finance PLC - Lease",
      "Contract No": "FLI/CON/LS/2026/005",
      "Lender / Bank": "LOLC Finance PLC",
      Principal: 145749996,
      "Remaining Capital": 120812496,
      "Remaining Interest": 30503576,
      "Rate (%)": 13.5,
      "Tenure (Months)": 41,
      "Start Date": "2026-05-01",
    },
  ];
  const ws = XLSX.utils.json_to_sheet(sampleRows);
  XLSX.utils.book_append_sheet(wb, ws, "Facilities Summary");
  XLSX.writeFile(wb, "FLi_Import_Template.xlsx");
}

export async function parseWorkbookFile(
  file: File
): Promise<{ sheetNames: string[]; sheets: Record<string, string[][]> }> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: "array", cellDates: true });
  const sheets: Record<string, string[][]> = {};

  wb.SheetNames.forEach((name) => {
    const ws = wb.Sheets[name];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      defval: "",
      raw: false,
    });
    const normalized = rows.map((row) =>
      row.map((cell) => String(cell ?? "").trim())
    );
    sheets[name] = normalized;
  });

  return {
    sheetNames: wb.SheetNames,
    sheets,
  };
}

function splitDelimitedLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function parsePastedSpreadsheet(text: string): string[][] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];

  const firstLine = lines[0];
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const delimiter = tabCount >= commaCount && tabCount > 0 ? "\t" : ",";

  return lines.map((line) => splitDelimitedLine(line, delimiter));
}

export interface DetectedScheduleBlock {
  title: string;
  categoryCode: string;
  categoryName: string;
  lender: string;
  rate: number;
  openingBalance: number;
  rows: ScheduleRow[];
}

export interface ScheduleParseOptions {
  referenceDate?: string;
  keepAllPending?: boolean;
  preferSheetNameAsTitle?: boolean;
}

/**
 * Parses amortization schedule sheets structured like the user's attached CSVs
 * or custom installment + cheque sheets:
 * e.g. "Installment Date | Installment | Interest | Capital | Balance | Cheque No | Cheque Date | Status"
 * and supports side-by-side blocks in the same worksheet.
 */
export function parseScheduleBlocksFromGrid(
  grid: string[][],
  fallbackSheetName = "Imported Schedule",
  options: ScheduleParseOptions | string = {}
): DetectedScheduleBlock[] {
  const opts: ScheduleParseOptions =
    typeof options === "string" ? { referenceDate: options } : options;
  const referenceDate =
    opts.referenceDate || new Date().toISOString().split("T")[0];
  const keepAllPending = opts.keepAllPending ?? true;
  const preferSheetNameAsTitle = opts.preferSheetNameAsTitle ?? false;

  if (!grid || grid.length === 0) return [];

  const blocks: DetectedScheduleBlock[] = [];
  const maxCols = grid.reduce((m, r) => Math.max(m, r.length), 0);

  // Locate every cell that starts a schedule table header ("Date" / "Installment Date" / "Due Date")
  for (let r = 0; r < grid.length; r++) {
    const row = grid[r];
    for (let c = 0; c < row.length; c++) {
      const cell = (row[c] || "").toLowerCase().trim();
      const isDateCol =
        cell === "date" ||
        cell === "installment date" ||
        cell === "due date" ||
        cell === "due";
      if (!isDateCol) continue;

      // Scan ahead up to 9 columns for schedule columns (stop if another Date column starts a side-by-side block)
      let blockEndCol = Math.min(row.length, c + 10);
      for (let k = c + 1; k < blockEndCol; k++) {
        const h = (row[k] || "").toLowerCase().trim();
        if (
          h === "date" ||
          h === "installment date" ||
          h === "due date"
        ) {
          blockEndCol = k;
          break;
        }
      }

      let colInstNo = -1;
      let colInst = -1;
      let colInt = -1;
      let colCap = -1;
      let colBal = -1;
      let colPayMode = -1;
      let colChequeNo = -1;
      let colChequeDate = -1;
      let colStatus = -1;

      // Check immediately preceding column for Inst #
      if (c > 0) {
        const prevH = (row[c - 1] || "").toLowerCase().trim();
        if (prevH === "inst" || prevH === "inst #" || prevH === "no" || prevH === "#") {
          colInstNo = c - 1;
        }
      }

      for (let k = c + 1; k < blockEndCol; k++) {
        const h = (row[k] || "").toLowerCase().trim();
        if (!h) continue;
        if (
          colInst === -1 &&
          (h === "installment" ||
            h.includes("installment") ||
            h === "emi" ||
            h === "rental" ||
            h === "amount")
        ) {
          colInst = k;
        } else if (colInt === -1 && (h === "interest" || h.includes("interest"))) {
          colInt = k;
        } else if (
          colCap === -1 &&
          (h === "capital" || h.includes("capital") || h.includes("principal"))
        ) {
          colCap = k;
        } else if (colBal === -1 && (h === "balance" || h.includes("balance"))) {
          colBal = k;
        } else if (
          colPayMode === -1 &&
          (h.includes("payment mode") ||
            h.includes("pay mode") ||
            h === "mode" ||
            h === "method" ||
            h === "payment method")
        ) {
          colPayMode = k;
        } else if (
          colChequeDate === -1 &&
          (h.includes("cheque date") ||
            h.includes("chq date") ||
            h.includes("pdc date") ||
            h.includes("pay date") ||
            h.includes("payment date"))
        ) {
          colChequeDate = k;
        } else if (
          colChequeNo === -1 &&
          (h.includes("cheque") ||
            h.includes("chq") ||
            h.includes("pdc") ||
            h.includes("so no") ||
            h === "ref" ||
            h.includes("reference"))
        ) {
          colChequeNo = k;
        } else if (colStatus === -1 && (h.includes("status") || h === "state")) {
          colStatus = k;
        }
      }

      // Require at least an installment or capital column to qualify as a schedule block
      if (colInst === -1 && colCap === -1) continue;

      // Scan upwards (up to 5 rows) around columns [c..blockEndCol] for title & % rate
      let title = "";
      let rate = 0;
      for (let tr = Math.max(0, r - 5); tr < r; tr++) {
        const tRow = grid[tr] || [];
        for (let tc = c; tc < Math.min(maxCols, blockEndCol); tc++) {
          const val = (tRow[tc] || "").trim();
          if (!val) continue;
          const pctMatch = val.match(/(\d+(?:\.\d+)?)\s*%/);
          if (pctMatch) {
            rate = Number(pctMatch[1]);
          } else if (!title && /[a-zA-Z]{3,}/.test(val)) {
            title = val;
          }
        }
      }

      const innerTitle = title;
      if (
        preferSheetNameAsTitle &&
        fallbackSheetName &&
        fallbackSheetName !== "Imported Schedule"
      ) {
        title = fallbackSheetName;
      } else if (!title) {
        title = fallbackSheetName;
      }

      // Infer category and lender from title + inner header
      const upperTitle = `${title} ${innerTitle}`.toUpperCase();
      const isLease = upperTitle.includes("LEASE");
      const categoryCode = isLease ? "LEASE" : "LOAN";
      const categoryName = isLease ? "Lease" : "Loan";

      let lender = "Lender";
      const dashSplit = title.split(/[-–]/).map((s) => s.trim());
      if (upperTitle.includes("SAMPATH")) lender = "Sampath Bank";
      else if (upperTitle.includes("LOLC")) lender = "LOLC Finance PLC";
      else if (upperTitle.includes("BOC")) lender = "Bank of Ceylon";
      else if (upperTitle.includes("COMMERCIAL")) lender = "Commercial Bank";
      else if (upperTitle.includes("HNB")) lender = "Hatton National Bank";
      else if (dashSplit.length >= 2) {
        lender = dashSplit[0].includes("SCHEDULE")
          ? dashSplit[1]
          : dashSplit[0];
      }

      let openingBalance = 0;
      const scheduleRows: ScheduleRow[] = [];
      let instCounter = 1;

      for (let dr = r + 1; dr < grid.length; dr++) {
        const dRow = grid[dr] || [];
        const rawDate = (dRow[c] || "").trim();
        const rawInst = colInst >= 0 ? parseMoney(dRow[colInst]) : 0;
        const rawInt = colInt >= 0 ? parseMoney(dRow[colInt]) : 0;
        const rawCap = colCap >= 0 ? parseMoney(dRow[colCap]) : 0;
        const rawBal = colBal >= 0 ? parseMoney(dRow[colBal]) : 0;
        const rawPayMode =
          colPayMode >= 0 ? (dRow[colPayMode] || "").trim().toUpperCase() : "";
        const rawChequeNo = colChequeNo >= 0 ? (dRow[colChequeNo] || "").trim() : "";
        const rawChequeDate =
          colChequeDate >= 0 ? (dRow[colChequeDate] || "").trim() : "";
        const rawStatus =
          colStatus >= 0 ? (dRow[colStatus] || "").trim().toUpperCase() : "";
        const rawInstNo =
          colInstNo >= 0 ? Math.floor(parseMoney(dRow[colInstNo])) : 0;

        // Stop if another header row appears in this column
        if (
          rawDate.toLowerCase() === "date" ||
          rawDate.toLowerCase() === "installment date" ||
          rawDate.toLowerCase() === "due date"
        ) {
          break;
        }

        // Opening balance row (no date, but has a capital/balance figure)
        if (!rawDate && rawInst === 0 && (rawBal > 0 || rawCap > 0)) {
          openingBalance = rawBal > 0 ? rawBal : rawCap;
          continue;
        }

        // Empty row after schedule started -> end block if no more rows
        if (!rawDate && rawInst === 0 && rawCap === 0 && rawInt === 0) {
          if (scheduleRows.length > 0) break;
          continue;
        }

        if (rawDate) {
          const isoDate = normalizeDateString(rawDate);
          const capital =
            rawCap > 0
              ? rawCap
              : rawInst > 0
                ? r2(Math.max(0, rawInst - rawInt))
                : 0;
          const installment =
            rawInst > 0 ? rawInst : r2(capital + rawInt);

          // Infer payment mode from Payment Mode column or Status/Ref hints
          let detectedMode: PaymentMode | undefined;
          const modeHint = `${rawPayMode} ${rawStatus}`.trim();
          if (
            modeHint.includes("STANDING") ||
            modeHint === "SO" ||
            modeHint.startsWith("SO ")
          ) {
            detectedMode = "STANDING_ORDER";
          } else if (
            modeHint.includes("PDC") ||
            modeHint.includes("CHEQUE") ||
            modeHint.includes("CHQ")
          ) {
            detectedMode = "PDC_CHEQUE";
          } else if (modeHint.includes("CASH")) {
            detectedMode = "CASH";
          } else if (rawChequeNo) {
            detectedMode = rawChequeNo.toUpperCase().startsWith("SO")
              ? "STANDING_ORDER"
              : "PDC_CHEQUE";
          }

          let status: "PENDING" | "PAID";
          let chequeStatus: "PDC_ISSUED" | "CLEARED" | undefined;

          if (
            rawStatus.includes("PAID") ||
            rawStatus.includes("CLEARED") ||
            rawStatus === "DONE" ||
            rawStatus === "YES"
          ) {
            status = "PAID";
            chequeStatus =
              detectedMode === "PDC_CHEQUE" && rawChequeNo
                ? "CLEARED"
                : undefined;
          } else if (
            rawStatus.includes("PDC") ||
            rawStatus.includes("ISSUED") ||
            rawStatus.includes("CHEQUE")
          ) {
            status = "PENDING";
            chequeStatus = rawChequeNo ? "PDC_ISSUED" : undefined;
          } else if (
            rawStatus.includes("PENDING") ||
            rawStatus.includes("UNPAID") ||
            rawStatus.includes("DUE") ||
            rawStatus.includes("STANDING") ||
            rawStatus === "SO"
          ) {
            status = "PENDING";
            chequeStatus =
              detectedMode === "PDC_CHEQUE" && rawChequeNo
                ? "PDC_ISSUED"
                : undefined;
          } else if (keepAllPending) {
            status = "PENDING";
            if (detectedMode === "PDC_CHEQUE" && rawChequeNo) {
              chequeStatus = "PDC_ISSUED";
            }
          } else {
            const isPast = isoDate < referenceDate;
            status = isPast ? "PAID" : "PENDING";
            if (detectedMode === "PDC_CHEQUE" && rawChequeNo) {
              chequeStatus = isPast ? "CLEARED" : "PDC_ISSUED";
            }
          }

          scheduleRows.push({
            inst: rawInstNo > 0 ? rawInstNo : instCounter,
            due: isoDate,
            installment,
            interest: rawInt,
            capital,
            balance: rawBal,
            status,
            chequeNo: rawChequeNo || undefined,
            chequeDate: rawChequeDate
              ? normalizeDateString(rawChequeDate)
              : rawChequeNo
                ? isoDate
                : undefined,
            chequeStatus,
            paymentMode: detectedMode,
          });
          instCounter++;
        }
      }

      if (scheduleRows.length > 0) {
        if (openingBalance === 0) {
          openingBalance = r2(
            scheduleRows.reduce((s, row) => s + row.capital, 0)
          );
        }
        blocks.push({
          title,
          categoryCode,
          categoryName,
          lender,
          rate,
          openingBalance,
          rows: scheduleRows,
        });
      }
    }
  }

  return blocks;
}

export function buildFacilityFromScheduleBlock(
  block: DetectedScheduleBlock,
  id: string,
  sourceDocName: string,
  overrideCategory?: { code: string; name: string }
): Facility {
  const pendingRows = block.rows.filter((r) => r.status === "PENDING");
  const paidRows = block.rows.filter((r) => r.status === "PAID");

  const remainingCapital = r2(
    pendingRows.reduce((sum, r) => sum + r.capital, 0)
  );
  const remainingInterest = r2(
    pendingRows.reduce((sum, r) => sum + r.interest, 0)
  );
  const catCode = overrideCategory?.code || block.categoryCode;

  return {
    id,
    category: catCode,
    name: block.title,
    contractNo: `FLI/${catCode}/${id}`,
    lender: block.lender,
    principal: r2(block.openingBalance),
    remainingCapital,
    remainingInterest,
    startDate: block.rows[0]?.due || "2026-12-01",
    rate: block.rate,
    months: block.rows.length,
    method: "EQUAL_CAPITAL",
    doc: { name: sourceDocName, url: "#" },
    schedule: block.rows,
    payments: paidRows
      .slice()
      .reverse()
      .map((row, idx) => {
        const rowMode: PaymentMode =
          row.paymentMode ||
          (row.chequeNo ? "PDC_CHEQUE" : "SCHEDULE_PAID");
        const defaultRef =
          row.chequeNo ||
          (rowMode === "STANDING_ORDER" ? `SO-${row.inst}` : `INST-${row.inst}`);
        return {
          id: `imp-pay-${id}-${row.inst}-${idx}`,
          date: row.chequeDate || row.due,
          mode: rowMode,
          ref: defaultRef,
          amount: row.installment,
          note:
            rowMode === "STANDING_ORDER"
              ? `Imported paid installment #${row.inst} (Standing Order)`
              : row.chequeNo
                ? `Imported paid installment #${row.inst} (Cheque ${row.chequeNo})`
                : `Imported settled installment #${row.inst}`,
        };
      }),
  };
}

export function mergeScheduleIntoFacility(
  facility: Facility,
  importedRows: ScheduleRow[],
  mode: "REPLACE" | "APPEND"
): Facility {
  const combined =
    mode === "REPLACE"
      ? importedRows.map((row, idx) => ({ ...row, inst: idx + 1 }))
      : [
          ...facility.schedule,
          ...importedRows.map((row, idx) => ({
            ...row,
            inst: facility.schedule.length + idx + 1,
          })),
        ];

  const pendingRows = combined.filter((r) => r.status === "PENDING");
  const remainingCapital = r2(pendingRows.reduce((s, r) => s + r.capital, 0));
  const remainingInterest = r2(pendingRows.reduce((s, r) => s + r.interest, 0));
  const totalPrincipal = r2(combined.reduce((s, r) => s + r.capital, 0));

  const newPaidLogs = importedRows
    .filter((r) => r.status === "PAID")
    .slice()
    .reverse()
    .map((row, idx) => {
      const rowMode: PaymentMode =
        row.paymentMode || (row.chequeNo ? "PDC_CHEQUE" : "SCHEDULE_PAID");
      const defaultRef =
        row.chequeNo ||
        (rowMode === "STANDING_ORDER" ? `SO-${row.inst}` : `INST-${row.inst}`);
      return {
        id: `imp-pay-${facility.id}-${Date.now()}-${idx}`,
        date: row.chequeDate || row.due,
        mode: rowMode,
        ref: defaultRef,
        amount: row.installment,
        note:
          rowMode === "STANDING_ORDER"
            ? `Excel installment #${row.inst} settled (Standing Order)`
            : row.chequeNo
              ? `Excel installment #${row.inst} settled (Cheque ${row.chequeNo})`
              : `Excel installment #${row.inst} settled`,
      };
    });

  return {
    ...facility,
    principal:
      mode === "REPLACE" && totalPrincipal > 0
        ? totalPrincipal
        : facility.principal,
    remainingCapital,
    remainingInterest,
    months: combined.length,
    schedule: combined,
    payments:
      mode === "REPLACE"
        ? newPaidLogs
        : [...newPaidLogs, ...facility.payments],
  };
}

export function autoDetectColumnMapping(
  headers: string[]
): ImportTargetField[] {
  const used = new Set<ImportTargetField>();

  return headers.map((raw) => {
    const h = raw.toLowerCase().trim();
    if (!h) return "IGNORE";

    const pick = (field: ImportTargetField): ImportTargetField => {
      if (used.has(field)) return "IGNORE";
      used.add(field);
      return field;
    };

    if (
      h === "id" ||
      h.includes("facility id") ||
      h.includes("loan id") ||
      h === "code"
    ) {
      return pick("id");
    }
    if (h.includes("category") || h === "type" || h.includes("facility type")) {
      return pick("category");
    }
    if (
      h.includes("contract") ||
      h.includes("agreement") ||
      h.includes("ref no")
    ) {
      return pick("contractNo");
    }
    if (
      h.includes("lender") ||
      h.includes("bank") ||
      h.includes("finance co") ||
      h.includes("institution")
    ) {
      return pick("lender");
    }
    if (
      h.includes("rem cap") ||
      h.includes("remaining capital") ||
      h.includes("capital balance") ||
      h.includes("outstanding capital") ||
      h === "balance"
    ) {
      return pick("remainingCapital");
    }
    if (
      h.includes("rem int") ||
      h.includes("remaining interest") ||
      h.includes("interest balance")
    ) {
      return pick("remainingInterest");
    }
    if (
      h.includes("principal") ||
      h.includes("facility amount") ||
      h.includes("loan amount") ||
      h.includes("capital")
    ) {
      return pick("principal");
    }
    if (h.includes("rate") || h.includes("interest %")) {
      return pick("rate");
    }
    if (h.includes("tenure") || h.includes("months") || h.includes("period")) {
      return pick("months");
    }
    if (h.includes("start") || h.includes("date")) {
      return pick("startDate");
    }
    if (
      h.includes("name") ||
      h.includes("description") ||
      h.includes("facility") ||
      h.includes("purpose") ||
      h.includes("vehicle")
    ) {
      return pick("name");
    }

    return "IGNORE";
  });
}

export interface DueAlertItem {
  facilityId: string;
  facilityName: string;
  lender: string;
  category: string;
  inst: number;
  dueDate: string;
  amount: number;
  daysDiff: number;
  urgency: "OVERDUE" | "DUE_TODAY" | "DUE_SOON" | "UPCOMING";
}

export function getUpcomingDueAlerts(
  facilities: Facility[],
  referenceDateStr?: string
): DueAlertItem[] {
  const refStr = referenceDateStr || new Date().toISOString().split("T")[0];
  const refTime = new Date(`${refStr}T00:00:00Z`).getTime();
  const alerts: DueAlertItem[] = [];

  facilities.forEach((f) => {
    const rem = r2(f.remainingCapital + f.remainingInterest);
    if (rem <= 0) return;

    f.schedule.forEach((row) => {
      if (row.status !== "PENDING") return;
      const dueTime = new Date(`${row.due}T00:00:00Z`).getTime();
      if (!Number.isFinite(dueTime)) return;
      const daysDiff = Math.round((dueTime - refTime) / 86400000);

      if (daysDiff <= 45) {
        const urgency: DueAlertItem["urgency"] =
          daysDiff < 0
            ? "OVERDUE"
            : daysDiff === 0
              ? "DUE_TODAY"
              : daysDiff <= 14
                ? "DUE_SOON"
                : "UPCOMING";
        alerts.push({
          facilityId: f.id,
          facilityName: f.name,
          lender: f.lender,
          category: f.category,
          inst: row.inst,
          dueDate: row.due,
          amount: row.installment,
          daysDiff,
          urgency,
        });
      }
    });
  });

  return alerts.sort((a, b) => a.daysDiff - b.daysDiff);
}

export const DEFAULT_CATEGORIES: Category[] = [
  { code: "LOAN", name: "Loan" },
  { code: "LEASE", name: "Lease" },
];

const SAMPATH_90M_SCHEDULE: ScheduleRow[] = [
  { inst: 1, due: "2026-06-01", installment: 8222169.86, interest: 722169.86, capital: 7500000.0, balance: 82500000.0, status: "PENDING", paymentMode: "STANDING_ORDER" },
  { inst: 2, due: "2026-07-01", installment: 8232916.44, interest: 732916.44, capital: 7500000.0, balance: 75000000.0, status: "PENDING", paymentMode: "STANDING_ORDER" },
  { inst: 3, due: "2026-08-01", installment: 8144794.52, interest: 644794.52, capital: 7500000.0, balance: 67500000.0, status: "PENDING", paymentMode: "STANDING_ORDER" },
  { inst: 4, due: "2026-09-01", installment: 8033307.07, interest: 533307.07, capital: 7500000.0, balance: 60000000.0, status: "PENDING", paymentMode: "STANDING_ORDER" },
  { inst: 5, due: "2026-10-01", installment: 7957625.0, interest: 457625.0, capital: 7500000.0, balance: 52500000.0, status: "PENDING", paymentMode: "STANDING_ORDER" },
  { inst: 6, due: "2026-11-01", installment: 7892250.0, interest: 392250.0, capital: 7500000.0, balance: 45000000.0, status: "PENDING", paymentMode: "STANDING_ORDER" },
  { inst: 7, due: "2026-12-01", installment: 10766875.0, interest: 3266875.0, capital: 7500000.0, balance: 37500000.0, status: "PENDING", paymentMode: "STANDING_ORDER" },
  { inst: 8, due: "2027-01-01", installment: 7761500.0, interest: 261500.0, capital: 7500000.0, balance: 30000000.0, status: "PENDING", paymentMode: "STANDING_ORDER" },
  { inst: 9, due: "2027-02-01", installment: 7696125.0, interest: 196125.0, capital: 7500000.0, balance: 22500000.0, status: "PENDING", paymentMode: "STANDING_ORDER" },
  { inst: 10, due: "2027-03-01", installment: 7630750.0, interest: 130750.0, capital: 7500000.0, balance: 15000000.0, status: "PENDING", paymentMode: "STANDING_ORDER" },
  { inst: 11, due: "2027-04-01", installment: 7565375.0, interest: 65375.0, capital: 7500000.0, balance: 7500000.0, status: "PENDING", paymentMode: "STANDING_ORDER" },
  { inst: 12, due: "2027-05-01", installment: 7500000.0, interest: 0.0, capital: 7500000.0, balance: 0.0, status: "PENDING", paymentMode: "STANDING_ORDER" },
];

export const DEFAULT_FACILITIES: Facility[] = [
  {
    id: "LN-SB-90M",
    category: "LOAN",
    name: "SAMPATH BANK 90 MN",
    contractNo: "-",
    lender: "Sampath Bank",
    principal: 90000000.0,
    remainingCapital: 90000000.0,
    remainingInterest: 7403687.89,
    startDate: "2026-06-01",
    rate: 10.32,
    months: 12,
    method: "EQUAL_CAPITAL",
    doc: {
      name: "26_Repayment_Schedules_-_Loan_aa7c2cf1.csv",
      url: "/assets/aistudio/26_Repayment_Schedules_-_Loan_aa7c2cf1.csv",
    },
    schedule: SAMPATH_90M_SCHEDULE,
    payments: [],
  },
];


