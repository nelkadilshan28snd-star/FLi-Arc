import React, { useMemo, useState } from 'react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { getPresenceLabel, getStaffPresence } from '../staff-directory/staffDirectoryModel.js';

function printableValue(value) {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function columnsFor(rows) {
  return [...new Set(rows.flatMap(row => Object.keys(row || {})))];
}

function loadLogo() {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Unable to load the FLi logo for the report.'));
    image.src = '/fli-logo.png';
  });
}

function safeFilename(value) {
  return value.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '');
}

function getUniqueSheetName(name, usedNames, index) {
  const base = (name.replace(/[\\/?*:[\]]/g, ' ').trim() || `Report ${index + 1}`).slice(0, 31).trimEnd();
  let candidate = base;
  let suffix = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    const tail = ` ${suffix}`;
    candidate = `${base.slice(0, 31 - tail.length)}${tail}`;
    suffix += 1;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

function buildReportModules(data) {
  const { users, tasks, bankRecs, allocatedEntries, dutyInRecords, monthEndItems, financeGpsActivities, financeGpsSettings, financeGpsManagerNotes, collectionPulseReport, leaveRequests, calendarEvents, birthdays, pledgeRatings, ideas, feedbacks, pettyCashJob, waterGlassesByUser } = data;
  const employees = users.map(user => ({
    EmployeeCode: user.empCode || user.employeeNo || '',
    Name: user.name,
    Role: user.roleTitle,
    Department: user.department || 'Finance',
    Branch: user.branch || 'Not specified',
    BrainColor: user.brainColor || '',
    Presence: getPresenceLabel(getStaffPresence(user, data.currentUser)),
    OnLeave: user.onLeave ? 'Yes' : 'No'
  }));
  const taskRows = tasks.map(task => ({
    Employee: users.find(user => user.id === task.userId)?.name || task.userId,
    Task: task.title,
    Category: task.category || '',
    TimeSlot: task.timeSlot || '',
    AllocatedMinutes: task.allocatedMinutes ?? '',
    ActualMinutes: task.actualMinutes ?? '',
    Status: task.status,
    Remark: task.remark || ''
  }));
  const gpsRows = financeGpsActivities.map(activity => ({
    Ref: activity.ref,
    Priority: activity.p,
    Strategy: activity.strategy,
    Activity: activity.activity,
    Owner: activity.owner,
    Frequency: activity.freq,
    Target: activity.target,
    Unit: activity.unit,
    DecActual: activity.dec ?? '',
    JanActual: activity.jan ?? '',
    FebActual: activity.feb ?? '',
    MarActual: activity.mar ?? '',
    Status: activity.status,
    EvidenceVerified: activity.verified ? 'Yes' : 'No'
  }));
  const gpsPeople = [
    ...(financeGpsSettings.customEmployees || []).map(name => ({ Employee: name })),
    ...Object.entries(financeGpsManagerNotes || {}).map(([Employee, ManagerNote]) => ({ Employee, ManagerNote }))
  ];
  const collectionRows = collectionPulseReport?.branches || [];

  return [
    { id: 'all', label: 'All Available Modules', description: 'One workbook with separate sheets for every module with available report data.', sections: null },
    { id: 'staff', label: 'Staff Directory & Attendance', description: 'Staff records and available duty-in information.', sections: [
      { name: 'Staff Directory', rows: employees },
      { name: 'Attendance', rows: users.map(user => ({ EmployeeCode: user.empCode || user.employeeNo || '', Name: user.name, Role: user.roleTitle, DutyIn: data.dutyInRecords[user.id] || 'Not recorded', Status: user.onLeave ? 'On Leave' : getPresenceLabel(getStaffPresence(user, data.currentUser)) })) }
    ] },
    { id: 'tasks', label: 'Tasks & KPIs', description: 'Task ownership, progress, time and remarks.', sections: [{ name: 'Tasks and KPIs', rows: taskRows }] },
    { id: 'reconciliations', label: 'Bank Reconciliations', description: 'Account assignment, status, variance tags and remarks.', sections: [{ name: 'Reconciliations', rows: bankRecs.map(item => ({ Account: item.account, AssignedTo: users.find(user => user.id === item.userId)?.name || item.userId, Tag: item.tag || '', Status: item.status, Remark: item.remark || '' })) }] },
    { id: 'entries', label: 'Daily Ledger Entries', description: 'Allocated bank entries, acknowledgement and escalation details.', sections: [{ name: 'Ledger Entries', rows: allocatedEntries.map(item => ({ Date: item.date, Bank: item.bank, Reference: item.ref, Side: item.side, Amount: item.amount, Description: item.desc, AssignedTo: users.find(user => user.id === item.assigneeId)?.name || item.assigneeId, Acknowledged: item.acknowledged ? 'Yes' : 'No', Status: item.status, PendingReason: item.pendingReason || '', EscalatedTo: users.find(user => user.id === item.escalatedToId)?.name || '' })) }] },
    { id: 'month-end', label: 'Month-End Closing', description: 'Closing checklist, owners, due dates, status and audit trail.', sections: [{ name: 'Month End', rows: monthEndItems.map(item => ({ Job: item.title, Owner: users.find(user => user.id === item.ownerId)?.name || item.ownerId, Assigned: item.assignmentDate, Deadline: item.deadlineDate, Approver: users.find(user => user.id === item.approverId)?.name || item.approverId, Dependency: item.dependency, Status: item.status, RejectionReason: item.rejectionReason || '', Audit: item.audit || [] })) }] },
    { id: 'finance-gps', label: 'Finance 1414 GPS', description: 'Activities and available employee strategy notes.', sections: [{ name: 'GPS Activities', rows: gpsRows }, { name: 'GPS Team Notes', rows: gpsPeople }] },
    { id: 'collectionpulse', label: 'CollectionPulse Analytics', description: collectionPulseReport ? `${collectionPulseReport.label} · ${collectionPulseReport.fromDate} to ${collectionPulseReport.toDate}` : 'No CollectionPulse report has been uploaded.', sections: [{ name: 'CollectionPulse', rows: collectionRows }] },
    { id: 'calendar-leave', label: 'Calendar & Leave', description: 'Calendar events, leave requests and upcoming birthday records.', sections: [
      { name: 'Calendar Events', rows: calendarEvents.map(item => ({ Date: item.date, Type: item.type, Title: item.title, AssignedTo: users.find(user => user.id === item.assignedToId)?.name || item.assignedToId || '', Status: item.status || '' })) },
      { name: 'Leave Requests', rows: leaveRequests.map(item => ({ Employee: users.find(user => user.id === item.employeeId)?.name || item.employeeId, Type: item.type, From: item.startDate || item.fromDate, To: item.endDate || item.toDate, Status: item.status, Reason: item.reason || '' })) },
      { name: 'Birthdays', rows: birthdays.map(item => ({ Employee: item.name, MonthDay: item.monthDay })) }
    ] },
    { id: 'pledge', label: 'FLI Pledge Ratings', description: 'Submitted colleague ratings and scores.', sections: [{ name: 'Pledge Ratings', rows: pledgeRatings.map(item => ({ Colleague: users.find(user => user.id === item.toUserId)?.name || item.toUserId, RatedBy: users.find(user => user.id === item.fromUserId)?.name || item.fromUserId, Scores: item.scores, Comment: item.comment || '' })) }] },
    { id: 'ideas-feedback', label: 'Ideas & Feedback', description: 'Submitted ideas, votes and feedback records.', sections: [
      { name: 'Ideas', rows: ideas.map(item => ({ Title: item.title, Category: item.category, Description: item.desc, Author: users.find(user => user.id === item.authorId)?.name || item.authorId, Votes: item.votes })) },
      { name: 'Feedback', rows: feedbacks.map(item => ({ Category: item.category, Feedback: item.anonymous ? 'Anonymous feedback' : item.text, SubmittedBy: item.anonymous ? 'Anonymous' : (users.find(user => user.id === item.authorId)?.name || item.authorId), Anonymous: item.anonymous ? 'Yes' : 'No' })) }
    ] },
    ...(pettyCashJob ? [{ id: 'petty-cash', label: 'Private Petty Cash', description: 'Authorized user only · balance and transaction ledger.', sections: [
      { name: 'Balance', rows: [{ Balance: pettyCashJob.balance, Currency: 'LKR' }] },
      { name: 'Transactions', rows: pettyCashJob.transactions.map(item => ({ Date: item.date, Type: item.type, Description: item.description, Amount: item.amount, Reference: item.reference || '' })) }
    ] }] : []),
    { id: 'wellness', label: 'Wellness Tracker', description: 'Available hydration tracker totals by team member.', sections: [{ name: 'Hydration', rows: users.map(user => ({ Employee: user.name, WaterGlassesLogged: waterGlassesByUser[user.id] || 0 })) }] },
  ];
}

function ReportExportCenter({ data, currentUser, darkMode, showToast }) {
  const modules = useMemo(() => buildReportModules(data), [data]);
  const [selectedId, setSelectedId] = useState('all');
  const [busy, setBusy] = useState(false);
  const selectedModule = modules.find(module => module.id === selectedId) || modules[0];
  const sections = selectedModule.id === 'all'
    ? modules.filter(module => module.id !== 'all').flatMap(module => module.sections.map(section => ({ ...section, name: `${module.label} - ${section.name}` })))
    : selectedModule.sections;
  const generatedAt = new Date();
  const recordCount = sections.reduce((total, section) => total + section.rows.length, 0);
  const surface = darkMode ? 'bg-[#0F1B33] border-slate-800' : 'bg-white border-slate-200 shadow-sm';

  const reportMetadata = [
    ['Organization', 'Future Life Investments Limited'],
    ['Product', 'FLi Arc'],
    ['Report', selectedModule.label],
    ['Generated By', currentUser.name],
    ['Generated At', generatedAt.toLocaleString()],
    ['Records', String(recordCount)]
  ];

  const exportExcel = () => {
    setBusy(true);
    try {
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([['FLi Arc - Management Report'], ...reportMetadata, [], ['Section', 'Records'] , ...sections.map(section => [section.name, section.rows.length])]), 'Report Cover');
      const usedSheetNames = new Set(['report cover']);
      sections.forEach((section, index) => {
        const columns = columnsFor(section.rows);
        const dataRows = section.rows.length
          ? section.rows.map(row => columns.map(column => printableValue(row[column])))
          : [['No records available']];
        const worksheet = XLSX.utils.aoa_to_sheet([[section.name], [`Generated: ${generatedAt.toLocaleString()}`], [], columns.length ? columns : ['Status'], ...dataRows]);
        worksheet['!cols'] = (columns.length ? columns : ['Status']).map(column => ({ wch: Math.min(42, Math.max(14, column.length + 2)) }));
        XLSX.utils.book_append_sheet(workbook, worksheet, getUniqueSheetName(section.name, usedSheetNames, index));
      });
      XLSX.writeFile(workbook, `FLi_Arc_${safeFilename(selectedModule.label)}_${generatedAt.toISOString().slice(0, 10)}.xlsx`);
    } catch (error) {
      console.error('Unable to generate the Excel report.', error);
      showToast(error.message || 'Unable to generate the Excel report.');
    } finally {
      setBusy(false);
    }
  };

  const exportPdf = async () => {
    setBusy(true);
    try {
      const logo = await loadLogo();
      const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
      const logoCanvas = document.createElement('canvas');
      logoCanvas.width = logo.naturalWidth;
      logoCanvas.height = logo.naturalHeight;
      logoCanvas.getContext('2d').drawImage(logo, 0, 0);
      doc.addImage(logoCanvas.toDataURL('image/png'), 'PNG', 40, 28, 54, 42);
      doc.setTextColor(13, 43, 91);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(18);
      doc.text('FLi Arc', 108, 48);
      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      doc.text('Future Life Investments Limited', 108, 65);
      doc.setTextColor(45, 55, 72);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(15);
      doc.text(selectedModule.label, 40, 100);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.text(`Generated by ${currentUser.name}  |  ${generatedAt.toLocaleString()}  |  ${recordCount} records`, 40, 116);
      let startY = 138;
      sections.forEach((section, index) => {
        if (startY > 500) {
          doc.addPage();
          startY = 48;
        }
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        doc.setTextColor(13, 43, 91);
        doc.text(`${section.name} (${section.rows.length})`, 40, startY);
        const columns = columnsFor(section.rows);
        const body = section.rows.length
          ? section.rows.map(row => columns.map(column => printableValue(row[column])))
          : [['No records available']];
        autoTable(doc, {
          startY: startY + 8,
          head: [columns.length ? columns : ['Status']],
          body,
          margin: { left: 40, right: 40, top: 44, bottom: 36 },
          styles: { font: 'helvetica', fontSize: 7, cellPadding: 4, overflow: 'linebreak' },
          headStyles: { fillColor: [13, 43, 91], textColor: [255, 204, 51], fontStyle: 'bold' },
          alternateRowStyles: { fillColor: [246, 248, 251] },
          didDrawPage: () => {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(8);
            doc.setTextColor(100, 116, 139);
            doc.text('FLi Arc • Confidential internal report', 40, doc.internal.pageSize.height - 18);
            doc.text(`Generated ${generatedAt.toLocaleString()} • Page ${doc.internal.getNumberOfPages()}`, doc.internal.pageSize.width - 40, doc.internal.pageSize.height - 18, { align: 'right' });
          }
        });
        startY = doc.lastAutoTable.finalY + (index < sections.length - 1 ? 22 : 0);
      });
      doc.save(`FLi_Arc_${safeFilename(selectedModule.label)}_${generatedAt.toISOString().slice(0, 10)}.pdf`);
    } catch (error) {
      console.error('Unable to generate the PDF report.', error);
      showToast(error.message || 'Unable to generate the PDF report.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={`mb-5 rounded-3xl border p-5 ${surface}`} aria-labelledby="report-export-title">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="report-export-title" className="text-lg font-black text-[#0D2B5B] dark:text-amber-300">Branded Reports Center</h2>
          <p className="mt-1 max-w-3xl text-xs text-slate-600 dark:text-slate-300">Generate FLi Arc reports for available modules. PDF reports include the company logo, report title, generator and exact generation time; Excel exports include a cover sheet and separate module data sheets.</p>
        </div>
        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[10px] font-black text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">{recordCount} records available</span>
      </header>
      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
        <label className="text-[10px] font-bold text-slate-600 dark:text-slate-300">
          Select report
          <select value={selectedId} onChange={event => setSelectedId(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
            {modules.map(module => <option key={module.id} value={module.id}>{module.label}</option>)}
          </select>
        </label>
        <div className="flex items-end gap-2">
          <button type="button" disabled={busy} onClick={() => void exportPdf()} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#0D2B5B] px-4 py-2 text-xs font-black text-amber-300 hover:bg-[#153E82] disabled:opacity-50"><FileText className="h-4 w-4" />PDF</button>
          <button type="button" disabled={busy} onClick={exportExcel} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-black text-white hover:bg-emerald-800 disabled:opacity-50"><FileSpreadsheet className="h-4 w-4" />Excel</button>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-[10px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
        <p>{selectedModule.description}</p>
        <p className="inline-flex items-center gap-1"><Download className="h-3 w-3" />{recordCount ? 'Ready to export' : 'No records available for this module yet'}</p>
      </div>
      {busy && <p role="status" className="mt-2 text-xs font-bold text-blue-700 dark:text-blue-300">Preparing your report…</p>}
    </section>
  );
}

export default ReportExportCenter;
