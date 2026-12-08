import React, { useEffect, useRef, useState } from "react";
import { safeReadJson } from "../../../src/safeJson.js";
import {
  ArrowLeft,
  Building2,
  Download,
  FileSpreadsheet,
  Layers,
  LayoutDashboard,
  Menu,
  Plus,
  PlusCircle,
  RotateCcw,
  Upload,
  X,
} from "lucide-react";
import { BoardroomDashboard } from "./components/BoardroomDashboard";
import { CombinedChequeModal } from "./components/CombinedChequeModal";
import { DocumentPreviewModal } from "./components/DocumentPreviewModal";
import { ExcelImportModal } from "./components/ExcelImportModal";
import { FacilitiesWorkspace } from "./components/FacilitiesWorkspace";
import { KpiSummaryBar } from "./components/KpiSummaryBar";
import { NewFacilityView } from "./components/NewFacilityView";
import { PrintVoucherModal } from "./components/PrintVoucherModal";
import { SummaryReportView } from "./components/SummaryReportView";
import {
  Category,
  Facility,
  MainSection,
  PaymentMode,
  PrintDocumentRequest,
} from "./types/finance";
import {
  applyPaymentToFacility,
  DEFAULT_CATEGORIES,
  DEFAULT_FACILITIES,
  exportFacilitiesToExcel,
  fmtRs,
  r2,
} from "./utils/finance";

const STORAGE_KEY = "fli_finance_state_v5";
const EDITOR_IDS = ["nayomi", "mahasen", "kanishka", "hansi", "rangika"];

interface StoredState {
  categories: Category[];
  facilities: Facility[];
}

function patchSampathStandingOrder(facilities: Facility[]): Facility[] {
  return facilities.map((f) => {
    if (f.id !== "LN-SB-90M") return f;
    return {
      ...f,
      schedule: f.schedule.map((row) =>
        !row.paymentMode && !row.chequeNo
          ? { ...row, paymentMode: "STANDING_ORDER" as const }
          : row
      ),
    };
  });
}

function loadInitialState(): StoredState {
  try {
    const rawV5 = localStorage.getItem(STORAGE_KEY);
    if (rawV5) {
      const parsed = JSON.parse(rawV5) as StoredState;
      if (
        Array.isArray(parsed.categories) &&
        parsed.categories.length > 0 &&
        Array.isArray(parsed.facilities)
      ) {
        return {
          categories: parsed.categories,
          facilities: patchSampathStandingOrder(parsed.facilities),
        };
      }
    }

    const rawV4 = localStorage.getItem("fli_finance_state_v4");
    localStorage.removeItem("fli_finance_state_v4");
    if (rawV4) {
      const parsedV4 = JSON.parse(rawV4) as StoredState;
      if (
        Array.isArray(parsedV4.categories) &&
        parsedV4.categories.length > 0 &&
        Array.isArray(parsedV4.facilities)
      ) {
        return {
          categories: parsedV4.categories,
          facilities: patchSampathStandingOrder(parsedV4.facilities),
        };
      }
    }
  } catch {
    // Fall back to clean portfolio with attached Loan schedule
  }
  return {
    categories: DEFAULT_CATEGORIES,
    facilities: DEFAULT_FACILITIES,
  };
}

export default function App() {
  const searchParams = new URLSearchParams(window.location.search);
  const isSummaryView = searchParams.get("view") === "summary";
  const actorId = searchParams.get("actor");
  const canEdit =
    searchParams.get("mode") === "edit" &&
    actorId !== null &&
    EDITOR_IDS.includes(actorId);
  const [initial] = useState<StoredState>(() => loadInitialState());
  const [categories, setCategories] = useState<Category[]>(initial.categories);
  const [facilities, setFacilities] = useState<Facility[]>(initial.facilities);
  const [serverDataLoaded, setServerDataLoaded] = useState(false);
  const [serverDataError, setServerDataError] = useState("");
  const lastLocalSaveAt = useRef(0);
  const latestState = useRef<StoredState>({ categories, facilities });

  const [activeSection, setActiveSection] = useState<MainSection>("dashboard");
  const [activeCategory, setActiveCategory] = useState<string>(
    initial.categories[0]?.code || "LOAN"
  );
  const [selectedFacilityId, setSelectedFacilityId] = useState<string | null>(
    initial.facilities.find(
      (f) => f.category === (initial.categories[0]?.code || "LOAN")
    )?.id ?? null
  );
  const [navHistory, setNavHistory] = useState<
    { section: MainSection; category: string; facilityId: string | null }[]
  >([]);

  const [isCombinedChequeOpen, setIsCombinedChequeOpen] = useState(false);
  const [isExcelImportOpen, setIsExcelImportOpen] = useState(false);
  const [excelTargetFacilityId, setExcelTargetFacilityId] = useState<string | null>(
    null
  );
  const [previewDocFacility, setPreviewDocFacility] =
    useState<Facility | null>(null);
  const [printRequest, setPrintRequest] =
    useState<PrintDocumentRequest | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarAddCatOpen, setSidebarAddCatOpen] = useState(false);
  const [sidebarNewCatName, setSidebarNewCatName] = useState("");
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    latestState.current = { categories, facilities };
  }, [categories, facilities]);

  useEffect(() => {
    let active = true;
    const loadSharedState = async () => {
      try {
        const response = await fetch("/api/app-data?key=facilitiesState", { credentials: "same-origin" });
        const payload = await safeReadJson(response);
        if (!response.ok) throw new Error(payload.error || "Could not load shared Facilities data.");
        const sharedState = payload.values?.facilitiesState as StoredState | undefined;
        if (
          sharedState &&
          Array.isArray(sharedState.categories) &&
          sharedState.categories.length > 0 &&
          Array.isArray(sharedState.facilities)
        ) {
          if (active) {
            setCategories(sharedState.categories);
            setFacilities(patchSampathStandingOrder(sharedState.facilities));
            setServerDataError("");
          }
        } else if (canEdit) {
          const serializableFacilities = latestState.current.facilities.map((facility) => ({
            ...facility,
            doc: facility.doc.url.startsWith("blob:")
              ? { name: facility.doc.name, url: "#" }
              : facility.doc,
          }));
          const initializeResponse = await fetch("/api/app-data", {
            method: "PUT",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              key: "facilitiesState",
              value: { ...latestState.current, facilities: serializableFacilities },
              initialize: true,
            }),
          });
          const initializePayload = await initializeResponse.json();
          if (!initializeResponse.ok) {
            throw new Error(initializePayload.error || "Could not initialize shared Facilities data.");
          }
          if (active) setServerDataError("");
        } else if (active) {
          setServerDataError("Shared Facilities data is not initialized. An authorized editor must sign in first.");
        }
      } catch (error) {
        if (active) {
          const message = error instanceof Error ? error.message : "Could not load shared Facilities data.";
          setServerDataError(message);
          setToastMessage(message);
        }
      } finally {
        if (active) setServerDataLoaded(true);
      }
    };
    void loadSharedState();
    return () => {
      active = false;
    };
  }, [canEdit]);

  useEffect(() => {
    try {
      const serializableFacilities = facilities.map((f) => ({
        ...f,
        doc: f.doc.url.startsWith("blob:")
          ? { name: f.doc.name, url: "#" }
          : f.doc,
      }));
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          categories,
          facilities: serializableFacilities,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [categories, facilities]);

  useEffect(() => {
    if (!serverDataLoaded || !canEdit) return;
    const timer = window.setTimeout(async () => {
      const serializableFacilities = facilities.map((facility) => ({
        ...facility,
        doc: facility.doc.url.startsWith("blob:")
          ? { name: facility.doc.name, url: "#" }
          : facility.doc,
      }));
      lastLocalSaveAt.current = Date.now();
      try {
        const response = await fetch("/api/app-data", {
          method: "PUT",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            key: "facilitiesState",
            value: { categories, facilities: serializableFacilities },
          }),
        });
        const payload = await safeReadJson(response);
        if (!response.ok) throw new Error(payload.error || "Could not save shared Facilities data.");
        setServerDataError("");
      } catch (error) {
        const message = error instanceof Error ? error.message : "Could not save shared Facilities data.";
        setServerDataError(message);
        setToastMessage(message);
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [categories, facilities, serverDataLoaded, canEdit]);

  useEffect(() => {
    if (!serverDataLoaded) return;
    const refresh = async () => {
      if (Date.now() - lastLocalSaveAt.current < 1500) return;
      try {
        const response = await fetch("/api/app-data?key=facilitiesState", { credentials: "same-origin" });
        const payload = await safeReadJson(response);
        if (!response.ok) throw new Error(payload.error || "Could not refresh shared Facilities data.");
        const sharedState = payload.values?.facilitiesState as StoredState | undefined;
        if (
          !sharedState ||
          !Array.isArray(sharedState.categories) ||
          !Array.isArray(sharedState.facilities)
        ) return;
        const current = latestState.current;
        if (JSON.stringify(current) !== JSON.stringify(sharedState)) {
          setCategories(sharedState.categories);
          setFacilities(patchSampathStandingOrder(sharedState.facilities));
          setServerDataError("");
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "Could not refresh shared Facilities data.";
        setServerDataError(message);
        setToastMessage(message);
      }
    };
    const interval = window.setInterval(() => void refresh(), 30_000);
    return () => window.clearInterval(interval);
  }, [serverDataLoaded]);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 3500);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const showToast = (msg: string) => setToastMessage(msg);
  const requireEditPermission = () => {
    if (canEdit) return true;
    showToast("This module is view-only for your account.");
    return false;
  };

  if (isSummaryView) {
    return (
      <div className="min-h-full bg-transparent p-2">
        <KpiSummaryBar facilities={facilities} />
      </div>
    );
  }

  const navigateTo = (next: {
    section: MainSection;
    category?: string;
    facilityId?: string | null;
  }) => {
    const nextCat = next.category ?? activeCategory;
    const nextFac =
      next.facilityId !== undefined ? next.facilityId : selectedFacilityId;
    if (
      next.section === activeSection &&
      nextCat === activeCategory &&
      nextFac === selectedFacilityId
    ) {
      return;
    }
    setNavHistory((prev) => [
      ...prev.slice(-24),
      {
        section: activeSection,
        category: activeCategory,
        facilityId: selectedFacilityId,
      },
    ]);
    setActiveSection(next.section);
    setActiveCategory(nextCat);
    setSelectedFacilityId(nextFac);
  };

  const canGoBack = navHistory.length > 0 || activeSection !== "dashboard";

  const handleGoBack = () => {
    if (navHistory.length > 0) {
      const prev = navHistory[navHistory.length - 1];
      setNavHistory((h) => h.slice(0, -1));
      setActiveSection(prev.section);
      setActiveCategory(prev.category);
      setSelectedFacilityId(prev.facilityId);
    } else if (activeSection !== "dashboard") {
      setActiveSection("dashboard");
    }
  };

  const handleSelectCategory = (code: string) => {
    const firstInCat = facilities.find((f) => f.category === code);
    navigateTo({
      section: "overview",
      category: code,
      facilityId: firstInCat?.id ?? null,
    });
  };

  const handleAddCategory = (name: string) => {
    if (!requireEditPermission()) return;
    const code = name.toUpperCase().replace(/[^A-Z0-9]+/g, "_");
    if (!code) return;
    if (!categories.some((c) => c.code === code)) {
      setCategories((prev) => [...prev, { code, name }]);
      showToast(`Category "${name}" added.`);
    }
    navigateTo({
      section: "overview",
      category: code,
      facilityId: null,
    });
  };

  const handleUploadDoc = (facilityId: string, file: File) => {
    if (!requireEditPermission()) return;
    const url = URL.createObjectURL(file);
    setFacilities((prev) =>
      prev.map((f) =>
        f.id === facilityId
          ? {
              ...f,
              doc: {
                name: file.name,
                url,
                size: file.size,
                type: file.type,
              },
            }
          : f
      )
    );
    showToast(`Attached "${file.name}" to ${facilityId}.`);
  };

  const handleToggleInstallment = (
    facilityId: string,
    instIndex: number,
    paymentOverride?: { mode: PaymentMode; ref: string; date: string }
  ) => {
    if (!requireEditPermission()) return;
    setFacilities((prev) =>
      prev.map((f) => {
        if (f.id !== facilityId) return f;
        const row = f.schedule[instIndex];
        if (!row || row.status === "PAID") return f;

        const usedMode: PaymentMode =
          paymentOverride?.mode ||
          row.paymentMode ||
          (row.chequeNo ? "PDC_CHEQUE" : "SCHEDULE_PAID");
        const usedRef =
          paymentOverride?.ref ||
          row.chequeNo ||
          (usedMode === "STANDING_ORDER" ? `SO-${row.inst}` : `INST-${row.inst}`);
        const usedDate =
          paymentOverride?.date ||
          row.chequeDate ||
          new Date().toISOString().split("T")[0];

        const nextSchedule = f.schedule.map((s, idx) =>
          idx === instIndex
            ? {
                ...s,
                status: "PAID" as const,
                chequeNo:
                  usedMode === "PDC_CHEQUE" || paymentOverride?.ref || s.chequeNo
                    ? usedRef
                    : s.chequeNo,
                chequeDate: usedDate,
                chequeStatus:
                  usedMode === "PDC_CHEQUE" || (usedMode !== "STANDING_ORDER" && s.chequeNo)
                    ? ("CLEARED" as const)
                    : s.chequeStatus,
                paymentMode: usedMode,
              }
            : s
        );

        const modeNote =
          usedMode === "STANDING_ORDER"
            ? `Installment #${row.inst} paid (Standing Order ${usedRef})`
            : usedMode === "PDC_CHEQUE" || row.chequeNo
              ? `Installment #${row.inst} paid (Cheque ${usedRef})`
              : usedMode === "CASH"
                ? `Installment #${row.inst} paid (Cash)`
                : `Installment #${row.inst} paid`;

        return {
          ...f,
          remainingCapital: r2(Math.max(0, f.remainingCapital - row.capital)),
          remainingInterest: r2(
            Math.max(0, f.remainingInterest - row.interest)
          ),
          schedule: nextSchedule,
          payments: [
            {
              id: `pay-${Date.now()}-${instIndex}`,
              date: usedDate,
              mode: usedMode,
              ref: usedRef,
              amount: row.installment,
              note: modeNote,
            },
            ...f.payments,
          ],
        };
      })
    );
    showToast(`Marked installment paid for ${facilityId}.`);
  };

  const handleAssignInstallmentMode = (
    facilityId: string,
    instIndex: number,
    payload: { mode: PaymentMode; ref?: string; date?: string }
  ) => {
    if (!requireEditPermission()) return;
    const cleanRef = payload.ref?.trim() || undefined;
    setFacilities((prev) =>
      prev.map((f) => {
        if (f.id !== facilityId) return f;
        const nextSchedule = f.schedule.map((s, idx) =>
          idx === instIndex
            ? {
                ...s,
                chequeNo: cleanRef,
                chequeDate: payload.date || s.due,
                chequeStatus:
                  payload.mode === "PDC_CHEQUE" && cleanRef
                    ? ("PDC_ISSUED" as const)
                    : undefined,
                paymentMode: payload.mode,
              }
            : s
        );
        return { ...f, schedule: nextSchedule };
      })
    );
    if (payload.mode === "STANDING_ORDER") {
      showToast(
        cleanRef
          ? `Set installment to Standing Order (${cleanRef}).`
          : "Set installment to Standing Order."
      );
    } else if (payload.mode === "PDC_CHEQUE") {
      showToast(`Assigned PDC ${cleanRef || ""} to installment.`);
    } else {
      showToast("Set installment payment mode to Cash.");
    }
  };

  const handleSetAllInstallmentsMode = (
    facilityId: string,
    mode: PaymentMode
  ) => {
    if (!requireEditPermission()) return;
    setFacilities((prev) =>
      prev.map((f) => {
        if (f.id !== facilityId) return f;
        return {
          ...f,
          schedule: f.schedule.map((s) =>
            s.status === "PENDING"
              ? {
                  ...s,
                  paymentMode: mode,
                  chequeStatus:
                    mode === "PDC_CHEQUE" && s.chequeNo
                      ? ("PDC_ISSUED" as const)
                      : undefined,
                }
              : s
          ),
        };
      })
    );
    showToast(
      mode === "STANDING_ORDER"
        ? `Set all pending installments of ${facilityId} to Standing Order.`
        : mode === "PDC_CHEQUE"
          ? `Set all pending installments of ${facilityId} to PDC Cheque.`
          : `Set all pending installments of ${facilityId} to Cash.`
    );
  };

  const handleAddInstallment = (
    facilityId: string,
    payload: {
      inst: number;
      due: string;
      capital: number;
      interest: number;
      balance?: number;
      paymentMode?: PaymentMode;
      chequeNo?: string;
      chequeDate?: string;
    }
  ) => {
    if (!requireEditPermission()) return;
    setFacilities((prev) =>
      prev.map((f) => {
        if (f.id !== facilityId) return f;
        const cap = r2(payload.capital);
        const interest = r2(payload.interest);
        const installment = r2(cap + interest);
        const balance = r2(payload.balance ?? Math.max(0, f.remainingCapital - cap));
        const resolvedMode =
          payload.paymentMode || (payload.chequeNo ? "PDC_CHEQUE" : undefined);
        const nextSchedule = [
          ...f.schedule,
          {
            inst: payload.inst,
            due: payload.due,
            installment,
            interest,
            capital: cap,
            balance,
            status: "PENDING" as const,
            chequeNo: payload.chequeNo,
            chequeDate: payload.chequeDate,
            chequeStatus:
              resolvedMode === "PDC_CHEQUE" && payload.chequeNo
                ? ("PDC_ISSUED" as const)
                : undefined,
            paymentMode: resolvedMode,
          },
        ].sort((a, b) => a.inst - b.inst);

        return {
          ...f,
          remainingCapital: r2(f.remainingCapital + cap),
          remainingInterest: r2(f.remainingInterest + interest),
          months: nextSchedule.length,
          schedule: nextSchedule,
        };
      })
    );
    showToast(`Added installment #${payload.inst} to ${facilityId}.`);
  };

  const handleRecordPayment = (
    facilityId: string,
    payload: { mode: PaymentMode; ref: string; amount: number; date: string }
  ) => {
    if (!requireEditPermission()) return;
    setFacilities((prev) =>
      prev.map((f) =>
        f.id === facilityId
          ? applyPaymentToFacility(f, {
              date: payload.date,
              mode: payload.mode,
              ref: payload.ref,
              amount: payload.amount,
              note: `${payload.mode.replace(/_/g, " ")} payment`,
            })
          : f
      )
    );
    showToast(`Recorded ${fmtRs(payload.amount)} payment for ${facilityId}.`);
  };

  const handleCreateFacility = (facility: Facility) => {
    if (!requireEditPermission()) return;
    setFacilities((prev) => [facility, ...prev]);
    setActiveCategory(facility.category);
    setSelectedFacilityId(facility.id);
    setActiveSection("overview");
    showToast(`Created ${facility.name} (${facility.id}).`);
  };

  const handleUpdateFacilityDetails = (
    facilityId: string,
    updates: {
      name: string;
      category: string;
      lender: string;
      contractNo: string;
      rate: number;
    }
  ) => {
    if (!requireEditPermission()) return;
    setFacilities((prev) =>
      prev.map((f) =>
        f.id === facilityId
          ? {
              ...f,
              name: updates.name,
              category: updates.category,
              lender: updates.lender,
              contractNo: updates.contractNo,
              rate: updates.rate,
            }
          : f
      )
    );
    setActiveCategory(updates.category);
    showToast(`Updated "${updates.name}".`);
  };

  const handleDeleteFacility = (facilityId: string) => {
    if (!requireEditPermission()) return;
    const remaining = facilities.filter((f) => f.id !== facilityId);
    setFacilities(remaining);
    const nextInCat = remaining.find((f) => f.category === activeCategory);
    setSelectedFacilityId(nextInCat?.id ?? remaining[0]?.id ?? null);
    showToast(`Removed facility ${facilityId}.`);
  };

  const handleApplyCombinedCheque = (payload: {
    chequeNo: string;
    chequeDate: string;
    bank: string;
    allocations: Record<string, number>;
    openPrintAfter?: boolean;
  }) => {
    if (!requireEditPermission()) return;
    let totalApplied = 0;
    let countApplied = 0;
    const printItems: {
      facilityId: string;
      facilityName: string;
      contractNo: string;
      lender: string;
      amount: number;
    }[] = [];

    setFacilities((prev) =>
      prev.map((f) => {
        const amt = payload.allocations[f.id];
        if (!amt || amt <= 0) return f;
        totalApplied = r2(totalApplied + amt);
        countApplied++;
        printItems.push({
          facilityId: f.id,
          facilityName: f.name,
          contractNo: f.contractNo,
          lender: f.lender,
          amount: amt,
        });
        return applyPaymentToFacility(f, {
          date: payload.chequeDate,
          mode: "COMBINED_CHEQUE",
          ref: payload.chequeNo,
          amount: amt,
          note: `Multi-facility cheque${payload.bank ? ` (${payload.bank})` : ""}`,
        });
      })
    );

    if (countApplied > 0) {
      showToast(
        `Applied cheque ${payload.chequeNo} (${fmtRs(totalApplied)}) across ${countApplied} facilities.`
      );
      if (payload.openPrintAfter) {
        setPrintRequest({
          type: "COMBINED_CHEQUE_VOUCHER",
          chequeNo: payload.chequeNo,
          chequeDate: payload.chequeDate,
          bank: payload.bank,
          items: printItems,
        });
      }
    }
  };

  const handleExcelImportCommit = (payload: {
    categories: Category[];
    facilities: Facility[];
    addedCount: number;
    updatedCount: number;
    focusFacilityId?: string;
    focusCategoryCode?: string;
  }) => {
    if (!requireEditPermission()) return;
    setCategories(payload.categories);
    setFacilities(payload.facilities);
    if (payload.focusFacilityId && payload.focusCategoryCode) {
      setActiveCategory(payload.focusCategoryCode);
      setSelectedFacilityId(payload.focusFacilityId);
      setActiveSection("overview");
    } else if (payload.facilities.length > 0) {
      setActiveCategory(payload.facilities[0].category);
      setSelectedFacilityId(payload.facilities[0].id);
      setActiveSection("overview");
    }
    showToast(
      `Imported Excel data: ${payload.addedCount} added, ${payload.updatedCount} updated.`
    );
  };

  const handleClearAllData = () => {
    if (!requireEditPermission()) return;
    setCategories(DEFAULT_CATEGORIES);
    setFacilities([]);
    setActiveCategory("LOAN");
    setSelectedFacilityId(null);
    setActiveSection("dashboard");
    setConfirmClearAll(false);
    localStorage.removeItem(STORAGE_KEY);
    showToast("Cleared all portfolio data.");
  };

  const sectionTitle =
    activeSection === "dashboard"
      ? "Boardroom Dashboard"
      : activeSection === "overview"
        ? "Facilities & Schedules"
        : activeSection === "newFacility"
          ? "New Loan / Lease"
          : "Loan & Lease Summary";

  const allNavItems: {
    id: MainSection;
    label: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: "dashboard",
      label: "Boardroom Dashboard",
      icon: <LayoutDashboard className="w-4 h-4 shrink-0" />,
    },
    {
      id: "overview",
      label: "Facilities & Schedules",
      icon: <Layers className="w-4 h-4 shrink-0" />,
    },
    {
      id: "newFacility",
      label: "New Loan / Lease",
      icon: <PlusCircle className="w-4 h-4 shrink-0" />,
    },
    {
      id: "summaryReport",
      label: "Loan & Lease Summary",
      icon: <FileSpreadsheet className="w-4 h-4 shrink-0" />,
    },
  ];
  const navItems = allNavItems.filter(
    (item) => canEdit || item.id !== "newFacility"
  );

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#B8D0EC] via-[#C8E0F4] to-[#B6E3D4] text-slate-900 flex">
      {serverDataError && (
        <div
          role="alert"
          className="no-print fixed top-3 right-3 z-50 max-w-lg rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-950 shadow-lg"
        >
          Facilities sync: {serverDataError}
        </div>
      )}
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 lg:hidden no-print"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Executive Navy Sidebar */}
      <aside
        className={`no-print fixed lg:sticky top-0 left-0 z-40 h-screen w-64 shrink-0 bg-[#0B1F3A] text-white border-r border-white/10 flex flex-col justify-between transition-transform duration-200 lg:translate-x-0 ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div>
          <div className="h-16 px-5 border-b border-white/10 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-emerald-500 text-white flex items-center justify-center shrink-0">
                <Building2 className="w-4 h-4" />
              </div>
              <span className="text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0">
                FLi Finance
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10"
              aria-label="Close navigation menu"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav className="p-3 space-y-1" aria-label="Primary navigation">
            {navItems.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    navigateTo({ section: item.id });
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                    isActive
                      ? "bg-emerald-600 text-white shadow-xs"
                      : "text-slate-300 hover:text-white hover:bg-white/8"
                  }`}
                >
                  <span
                    className={
                      isActive ? "text-white" : "text-slate-400"
                    }
                  >
                    {item.icon}
                  </span>
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Category Quick List with + Add icon */}
          <div className="px-4 pt-4 pb-2 border-t border-white/10 mt-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-400">
                Categories
              </span>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => setSidebarAddCatOpen((v) => !v)}
                  className="p-1 rounded bg-emerald-600/80 hover:bg-emerald-500 text-white transition-colors"
                  title="Add new category"
                  aria-label="Add new category"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {canEdit && sidebarAddCatOpen && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const name = sidebarNewCatName.trim();
                  if (!name) return;
                  handleAddCategory(name);
                  setSidebarNewCatName("");
                  setSidebarAddCatOpen(false);
                  setMobileMenuOpen(false);
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  type="text"
                  value={sidebarNewCatName}
                  onChange={(e) => setSidebarNewCatName(e.target.value)}
                  placeholder="Category name..."
                  autoFocus
                  className="flex-1 min-w-0 px-2 py-1 text-xs rounded bg-white/10 border border-white/20 text-white placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-400"
                />
                <button
                  type="submit"
                  className="px-2 py-1 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white rounded shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </form>
            )}

            <ul className="space-y-2 max-h-[42vh] overflow-y-auto pr-0.5">
              {categories.map((c) => {
                const catFacilities = facilities.filter(
                  (f) => f.category === c.code
                );
                const isSelected =
                  activeSection === "overview" && activeCategory === c.code;
                return (
                  <li key={c.code} className="space-y-1">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          handleSelectCategory(c.code);
                          setMobileMenuOpen(false);
                        }}
                        className={`flex-1 min-w-0 flex items-center justify-between px-2.5 py-1.5 text-xs rounded-md transition-colors ${
                          isSelected
                            ? "bg-white/15 text-emerald-300 font-semibold"
                            : "text-slate-200 hover:bg-white/8 hover:text-white font-medium"
                        }`}
                      >
                        <span className="truncate">{c.name}</span>
                        <span className="font-mono tabular-nums text-slate-400 ml-1.5">
                          {catFacilities.length}
                        </span>
                      </button>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => {
                            navigateTo({
                              section: "newFacility",
                              category: c.code,
                            });
                            setMobileMenuOpen(false);
                          }}
                          className="p-1.5 rounded text-slate-400 hover:text-emerald-300 hover:bg-white/10 transition-colors shrink-0"
                          title={`Add new ${c.name}`}
                          aria-label={`Add new ${c.name}`}
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      )}
                    </div>

                    {catFacilities.length > 0 && (
                      <ul className="pl-3 border-l border-white/15 ml-2.5 space-y-0.5">
                        {catFacilities.map((fac) => {
                          const isFacSelected =
                            activeSection === "overview" &&
                            selectedFacilityId === fac.id;
                          return (
                            <li key={fac.id}>
                              <button
                                type="button"
                                onClick={() => {
                                  navigateTo({
                                    section: "overview",
                                    category: c.code,
                                    facilityId: fac.id,
                                  });
                                  setMobileMenuOpen(false);
                                }}
                                className={`w-full text-left px-2 py-1 text-[11px] rounded transition-colors truncate ${
                                  isFacSelected
                                    ? "bg-emerald-600/30 text-emerald-200 font-semibold"
                                    : "text-slate-400 hover:text-white hover:bg-white/6"
                                }`}
                                title={fac.name}
                              >
                                {fac.name}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="text-xs text-slate-400 leading-snug">
            <div className="font-semibold text-white">
              Future Life Investments Limited
            </div>
            <div>Facilities &amp; Repayment</div>
          </div>
          {canEdit && confirmClearAll ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleClearAllData}
                className="flex-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-500 rounded-lg transition-colors whitespace-nowrap"
              >
                Confirm Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClearAll(false)}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-white/10 hover:bg-white/20 rounded-lg transition-colors whitespace-nowrap"
              >
                Cancel
              </button>
            </div>
          ) : canEdit ? (
            <button
              type="button"
              onClick={() => setConfirmClearAll(true)}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white bg-white/8 hover:bg-white/14 rounded-lg transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Clear All Data
            </button>
          ) : null}
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col no-print">
        {/* Colored Executive Navy Top Bar */}
        <header className="sticky top-0 z-30 h-16 bg-gradient-to-r from-[#0F2547] via-[#132F57] to-[#0B3B3A] text-white border-b border-white/15 px-4 sm:px-6 flex items-center justify-between gap-4 shadow-sm">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            {canGoBack && (
              <button
                type="button"
                onClick={handleGoBack}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-white bg-white/15 hover:bg-white/25 border border-white/20 rounded-lg transition-colors whitespace-nowrap shrink-0"
                title="Go back to previous screen"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
            )}
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-sky-200 hidden sm:inline whitespace-nowrap">
                Finance Module
              </span>
              <span className="text-sky-400 hidden sm:inline">/</span>
              <h1 className="font-semibold text-white truncate">
                {sectionTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  setExcelTargetFacilityId(null);
                  setIsExcelImportOpen(true);
                }}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-white/12 border border-white/20 rounded-lg hover:bg-white/22 transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5 text-emerald-300" />
                <span>Import Excel</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                exportFacilitiesToExcel(facilities, categories);
                showToast("Exported FLi_Facilities_Portfolio.xlsx.");
              }}
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-white/12 border border-white/20 rounded-lg hover:bg-white/22 transition-colors whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-300" />
              <span>Export Excel</span>
            </button>

            {canEdit && (
              <button
                type="button"
                onClick={() => navigateTo({ section: "newFacility" })}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-500 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Loan / Lease</span>
              </button>
            )}

            {canEdit && (
              <button
                type="button"
                onClick={() => setIsCombinedChequeOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0B1F3A] bg-amber-300 rounded-lg hover:bg-amber-200 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Combined Cheque</span>
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto space-y-5">
          {/* Mobile Excel / CSV actions */}
          <div className="flex sm:hidden items-center gap-2">
            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  setExcelTargetFacilityId(null);
                  setIsExcelImportOpen(true);
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0F2547] bg-white border border-slate-300 rounded-lg"
              >
                <Upload className="w-3.5 h-3.5 text-emerald-700" />
                <span>Import Excel</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                exportFacilitiesToExcel(facilities, categories);
                showToast("Exported FLi_Facilities_Portfolio.xlsx.");
              }}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg"
            >
              <Download className="w-3.5 h-3.5 text-emerald-700" />
              <span>Export Excel</span>
            </button>
          </div>

          {activeSection === "dashboard" && (
            <BoardroomDashboard
              categories={categories}
              facilities={facilities}
              canEdit={canEdit}
              onInspectFacility={(facId, catCode) => {
                navigateTo({
                  section: "overview",
                  category: catCode,
                  facilityId: facId,
                });
              }}
              onGoToNewFacility={(catCode) => {
                navigateTo({
                  section: "newFacility",
                  category: catCode ?? activeCategory,
                });
              }}
              onOpenCombinedCheque={() => setIsCombinedChequeOpen(true)}
              onPrintBoardBrief={() =>
                setPrintRequest({
                  type: "BOARD_BRIEF",
                  facilities,
                  categories,
                })
              }
            />
          )}

          {activeSection === "overview" && (
            <FacilitiesWorkspace
              categories={categories}
              facilities={facilities}
              canEdit={canEdit}
              activeCategory={activeCategory}
              selectedFacilityId={selectedFacilityId}
              onSelectCategory={handleSelectCategory}
              onAddCategory={handleAddCategory}
              onSelectFacility={(facId) =>
                navigateTo({
                  section: "overview",
                  category: activeCategory,
                  facilityId: facId,
                })
              }
              onUploadDoc={handleUploadDoc}
              onPreviewDoc={setPreviewDocFacility}
              onPrintStatement={(facility) =>
                setPrintRequest({ type: "FACILITY_STATEMENT", facility })
              }
              onPrintPaymentSlip={(facility, payment) =>
                setPrintRequest({
                  type: "PAYMENT_VOUCHER",
                  facility,
                  payment,
                })
              }
              onToggleInstallment={handleToggleInstallment}
              onAssignInstallmentMode={handleAssignInstallmentMode}
              onSetAllInstallmentsMode={handleSetAllInstallmentsMode}
              onAddInstallment={handleAddInstallment}
              onRecordPayment={handleRecordPayment}
              onFeedExcelToFacility={(facId) => {
                setExcelTargetFacilityId(facId);
                setIsExcelImportOpen(true);
              }}
              onUpdateFacilityDetails={handleUpdateFacilityDetails}
              onDeleteFacility={handleDeleteFacility}
              onGoToNewFacility={() => navigateTo({ section: "newFacility" })}
              onBack={canGoBack ? handleGoBack : undefined}
            />
          )}

          {activeSection === "newFacility" && canEdit && (
            <NewFacilityView
              categories={categories}
              defaultCategory={activeCategory}
              onCreateFacility={handleCreateFacility}
              onBack={handleGoBack}
            />
          )}

          {activeSection === "summaryReport" && (
            <SummaryReportView
              categories={categories}
              facilities={facilities}
              canEdit={canEdit}
              onInspectFacility={(f) => {
                navigateTo({
                  section: "overview",
                  category: f.category,
                  facilityId: f.id,
                });
              }}
              onPrintStatement={(facility) =>
                setPrintRequest({ type: "FACILITY_STATEMENT", facility })
              }
              onGoToNewFacility={() => navigateTo({ section: "newFacility" })}
              onBack={canGoBack ? handleGoBack : undefined}
            />
          )}
        </main>
      </div>

      {/* Modals */}
      <CombinedChequeModal
        isOpen={isCombinedChequeOpen}
        facilities={facilities}
        onClose={() => setIsCombinedChequeOpen(false)}
        onApply={handleApplyCombinedCheque}
      />

      <ExcelImportModal
        isOpen={isExcelImportOpen}
        existingCategories={categories}
        existingFacilities={facilities}
        defaultCategoryCode={activeCategory}
        initialTargetFacilityId={excelTargetFacilityId}
        onClose={() => {
          setIsExcelImportOpen(false);
          setExcelTargetFacilityId(null);
        }}
        onImport={handleExcelImportCommit}
      />

      <DocumentPreviewModal
        facility={previewDocFacility}
        onClose={() => setPreviewDocFacility(null)}
      />

      <PrintVoucherModal
        request={printRequest}
        onClose={() => setPrintRequest(null)}
      />

      {/* Toast Notification */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-5 right-5 z-50 bg-[#0B1F3A] text-white text-xs font-medium px-4 py-2.5 rounded-lg shadow-lg border border-emerald-500/40 flex items-center gap-3"
        >
          <span>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="text-slate-400 hover:text-white"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
