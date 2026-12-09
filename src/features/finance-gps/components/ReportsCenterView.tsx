import React, { useMemo, useRef, useState } from 'react';
import { Download, FileSpreadsheet, Upload } from 'lucide-react';
import { GpsActivity } from '../types/gps';
import { calcGoalProgress } from '../utils/compliance';
import {
  exportComplianceSummaryReport,
  exportGPSReport,
  exportMemberWorkplanReport,
  importGPSCSVText,
} from '../utils/csv';

interface ReportsCenterViewProps {
  activities: GpsActivity[];
  managerNotes: Record<string, string>;
  onImportActivities: (nextActivities: GpsActivity[]) => void;
}

export const ReportsCenterView: React.FC<ReportsCenterViewProps> = ({
  activities,
  managerNotes,
  onImportActivities,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importStatus, setImportStatus] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const stats = useMemo(() => calcGoalProgress(activities), [activities]);

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const content = String(ev.target?.result || '');
      const result = importGPSCSVText(content, activities);
      if (result.updatedCount === 0) {
        setImportStatus({
          type: 'error',
          message: `No matching activity Ref Nos found in "${file.name}". Please upload a CSV exported from the Finance 1414 GPS Master Report.`,
        });
      } else {
        onImportActivities(result.updatedActivities);
        setImportStatus({
          type: 'success',
          message: `Updated ${result.updatedCount} activities from "${file.name}"${
            result.skippedCount > 0
              ? ` (${result.skippedCount} unmatched rows skipped)`
              : ''
          }.`,
        });
      }
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    };
    reader.onerror = () => {
      setImportStatus({
        type: 'error',
        message: `Unable to read "${file.name}". Please check file permissions and try again.`,
      });
    };
    reader.readAsText(file);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
      {/* Left: Export Center */}
      <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between space-y-5">
        <div>
          <div className="pb-3 border-b border-slate-100">
            <h2 className="text-base font-bold text-slate-900">
              Excel Reports Export Center
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Download UTF-8 CSV workbooks formatted to match your FY 2026/27 Finance 1414 GPS Excel sheets for management review and audit trails.
            </p>
          </div>

          <div className="mt-4 divide-y divide-slate-200">
            {/* Report 1 */}
            <div className="py-4 first:pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <FileSpreadsheet className="w-4 h-4 text-[#1E3A8A] shrink-0" />
                  <span>1. Finance 1414 GPS Master Report</span>
                </div>
                <p className="text-xs text-slate-600 mt-1">
                  Full activity register with Priority, Strategy, Owners, KPI, Required Evidence, Evidence Reference, Status, and Q3/Q4 progress.
                </p>
                <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-1">
                  {stats.totalActivities} activity rows <span aria-hidden="true">·</span> 14 columns
                </div>
              </div>
              <button
                type="button"
                onClick={() => exportGPSReport(activities)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1E3A8A] rounded-md hover:bg-[#172e6e] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Download CSV
              </button>
            </div>

            {/* Report 2 */}
            <div className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <FileSpreadsheet className="w-4 h-4 text-teal-700 shrink-0" />
                  <span>2. Member Workplan Report</span>
                </div>
                <p className="text-xs text-slate-600 mt-1">
                  Expanded per-employee breakdown across all {stats.totalMembers} team members, splitting shared activities into individual accountability rows.
                </p>
                <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-1">
                  {stats.totalMemberLinks} member-activity links <span aria-hidden="true">·</span> 14 columns
                </div>
              </div>
              <button
                type="button"
                onClick={() => exportMemberWorkplanReport(activities)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 rounded-md hover:bg-teal-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Download CSV
              </button>
            </div>

            {/* Report 3 */}
            <div className="py-4 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>
                    3. Workload, Progress &amp; Compliance Rating Summary
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-1">
                  Executive scorecard summarizing cadence counts (D/W/M/O), Q3–Q4 averages, evidence rates, weighted scores, grades (A+–C), and Manager Review Remarks.
                </p>
                <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-1">
                  {stats.totalMembers} employee summary rows <span aria-hidden="true">·</span> 13 columns
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  exportComplianceSummaryReport(activities, managerNotes)
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-md hover:bg-emerald-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Download CSV
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Right: CSV Import */}
      <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between">
        <div>
          <div className="pb-3 border-b border-slate-100">
            <h2 className="text-base font-bold text-slate-900">
              Import Updated Progress Sheet (CSV)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Upload an updated &ldquo;Finance 1414 GPS&rdquo; Master CSV to batch-update Evidence Submitted, Evidence Reference, Status, Q3 %, and Q4 %.
            </p>
          </div>

          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleFile(e.dataTransfer.files?.[0]);
            }}
            className="mt-5 border border-dashed border-slate-300 rounded-lg p-6 text-center bg-slate-50/70"
          >
            <Upload className="w-6 h-6 text-slate-400 mx-auto" />
            <div className="mt-2 text-xs font-semibold text-slate-800">
              Select or drop your updated CSV file
            </div>
            <p className="mt-1 text-[11px] text-slate-500">
              Matches rows by <span className="font-mono">No</span> (Ref No, e.g. 1.1.1) and persists updates locally.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv"
              onChange={(e) => handleFile(e.target.files?.[0])}
              className="hidden"
              id="gps-csv-import-input"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#0F2942] bg-white border border-slate-300 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Choose CSV File
            </button>
          </div>

          {importStatus && (
            <div
              role="status"
              className={`mt-4 px-3.5 py-2.5 rounded-md border text-xs font-medium ${
                importStatus.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {importStatus.message}
            </div>
          )}
        </div>

        <div className="mt-6 pt-4 border-t border-slate-100 text-[11px] text-slate-500 space-y-1">
          <div className="font-semibold text-slate-700">
            Expected Import Columns (from Report #1):
          </div>
          <div className="font-mono leading-relaxed">
            No · Priority · Strategy · Activities · Person Responsible · Frequency · Date of Completion · Measure / Target (KPI) · Report / Evidence · Evidence Submitted · Evidence Reference · Status · Q3 % · Q4 %
          </div>
        </div>
      </section>
    </div>
  );
};
