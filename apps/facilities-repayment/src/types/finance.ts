export type MainSection = "dashboard" | "overview" | "newFacility" | "summaryReport";

export type PaymentMode =
  | "STANDING_ORDER"
  | "PDC_CHEQUE"
  | "CASH"
  | "COMBINED_CHEQUE"
  | "SCHEDULE_PAID";

export type CalculationMethod = "EQUAL_CAPITAL" | "REDUCING" | "FLAT";

export interface Category {
  code: string;
  name: string;
}

export interface FacilityDoc {
  name: string;
  url: string;
  size?: number;
  type?: string;
}

export interface ScheduleRow {
  inst: number;
  due: string;
  installment: number;
  interest: number;
  capital: number;
  balance: number;
  status: "PENDING" | "PAID";
  chequeNo?: string;
  chequeDate?: string;
  chequeStatus?: "PDC_ISSUED" | "CLEARED";
  paymentMode?: PaymentMode;
}

export interface PaymentRecord {
  id: string;
  date: string;
  mode: PaymentMode;
  ref: string;
  amount: number;
  note?: string;
}

export interface Facility {
  id: string;
  category: string;
  name: string;
  contractNo: string;
  lender: string;
  principal: number;
  remainingCapital: number;
  remainingInterest: number;
  startDate: string;
  rate?: number;
  months?: number;
  method?: CalculationMethod;
  doc: FacilityDoc;
  schedule: ScheduleRow[];
  payments: PaymentRecord[];
}

export type PrintDocumentRequest =
  | { type: "FACILITY_STATEMENT"; facility: Facility }
  | { type: "PAYMENT_VOUCHER"; facility: Facility; payment: PaymentRecord }
  | {
      type: "COMBINED_CHEQUE_VOUCHER";
      chequeNo: string;
      chequeDate: string;
      bank: string;
      items: {
        facilityId: string;
        facilityName: string;
        contractNo: string;
        lender: string;
        amount: number;
      }[];
    }
  | {
      type: "BOARD_BRIEF";
      facilities: Facility[];
      categories: Category[];
    };

export type ImportTargetField =
  | "IGNORE"
  | "id"
  | "category"
  | "name"
  | "contractNo"
  | "lender"
  | "principal"
  | "remainingCapital"
  | "remainingInterest"
  | "rate"
  | "months"
  | "startDate";
