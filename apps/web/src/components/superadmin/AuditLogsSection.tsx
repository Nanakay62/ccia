import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Download } from 'lucide-react';
import { formatAccraTimestamp, type ChurchTenant, type SuperAdminAuditLog } from '@church/domain';
import { exportReportToExcel, generateCsv, downloadCsv } from '../../utils/exports/index.js';

interface AuditLogsSectionProps {
  logs: readonly SuperAdminAuditLog[];
  churches: readonly ChurchTenant[];
  fixedChurchId?: string;
}

const PAGE_SIZE = 15;

export const AuditLogsSection: React.FC<AuditLogsSectionProps> = ({
  logs,
  churches,
  fixedChurchId,
}) => {
  const [churchFilter, setChurchFilter] = useState<string>(fixedChurchId || 'ALL');
  const [actionFilter, setActionFilter] = useState<string>('ALL');
  const [actorQuery, setActorQuery] = useState<string>('');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const actionTypes = useMemo(() => {
    const set = new Set(logs.map((l) => l.action));
    return Array.from(set).sort();
  }, [logs]);

  const filtered = useMemo(() => {
    return logs.filter((log) => {
      if (fixedChurchId && log.churchId !== fixedChurchId) return false;
      if (!fixedChurchId && churchFilter !== 'ALL' && log.churchId !== churchFilter) return false;
      if (actionFilter !== 'ALL' && log.action !== actionFilter) return false;
      if (actorQuery.trim()) {
        const hay = `${log.actorName || ''} ${log.actorUserId} ${log.reason || ''}`.toLowerCase();
        if (!hay.includes(actorQuery.trim().toLowerCase())) return false;
      }
      const dateStr = log.createdAt.slice(0, 10);
      if (fromDate && dateStr < fromDate) return false;
      if (toDate && dateStr > toDate) return false;
      return true;
    });
  }, [logs, fixedChurchId, churchFilter, actionFilter, actorQuery, fromDate, toDate]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const handleExport = async (format: 'excel' | 'csv') => {
    const today = new Date().toISOString().slice(0, 10);
    const columns = [
      { header: 'Timestamp (Accra)', key: 'timestamp', width: 22 },
      { header: 'Actor', key: 'actor', width: 24 },
      { header: 'Church', key: 'church', width: 26 },
      { header: 'Action', key: 'action', width: 24 },
      { header: 'Reason', key: 'reason', width: 32 },
      { header: 'Second Approver', key: 'secondApprover', width: 20 },
      { header: 'Before State', key: 'beforeState', width: 28 },
      { header: 'After State', key: 'afterState', width: 28 },
      { header: 'Metadata', key: 'metadata', width: 28 },
    ];
    const data = filtered.map((l) => ({
      timestamp: formatAccraTimestamp(l.createdAt),
      actor: l.actorName || l.actorUserId,
      church: l.churchName || l.churchId || 'Platform',
      action: l.action,
      reason: l.reason || '—',
      secondApprover: l.secondApprover || '—',
      beforeState: l.beforeState ? JSON.stringify(l.beforeState) : '',
      afterState: l.afterState ? JSON.stringify(l.afterState) : '',
      metadata: JSON.stringify(l.metadata),
    }));

    if (format === 'excel') {
      await exportReportToExcel({
        filename: `super_admin_audit_logs_${today}.xlsx`,
        sheetName: 'Platform Audit Logs',
        reportTitle: 'Super Admin Platform Audit Log',
        churchName: 'Platform SaaS Control Plane',
        branchName: 'Multi-Tenant Governance',
        periodText: `Exported ${today}`,
        currency: 'GHS',
        columns,
        data,
        summaryRows: [{ label: 'Total Audit Events', value: String(data.length) }],
      });
    } else {
      downloadCsv(
        `super_admin_audit_logs_${today}.csv`,
        generateCsv(
          columns.map((c) => c.header),
          data.map((row) => columns.map((c) => String(row[c.key as keyof typeof row] ?? '')))
        )
      );
    }
  };

  return (
    <div className="space-y-4">
      {/* Append-only notice + Export */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-[var(--text-secondary)]">
          Append-only ledger of platform actions. Entries cannot be modified or deleted. Times shown in Africa/Accra.
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleExport('excel')}
            disabled={filtered.length === 0}
            className="px-3 py-1.5 rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-panel)] text-[13px] font-medium hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Excel ({filtered.length})</span>
          </button>
          <button
            type="button"
            onClick={() => void handleExport('csv')}
            disabled={filtered.length === 0}
            className="px-3 py-1.5 rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-panel)] text-[13px] font-medium hover:bg-[var(--surface-subtle)] inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV ({filtered.length})</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="p-3.5 rounded-[6px] bg-[var(--surface-panel)] border border-[var(--surface-border)] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-[13px]">
        {!fixedChurchId && (
          <div>
            <label htmlFor="audit-church-filter" className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
              Church
            </label>
            <select
              id="audit-church-filter"
              value={churchFilter}
              onChange={(e) => {
                setChurchFilter(e.target.value);
                setPage(1);
              }}
              className="w-full px-2.5 py-1.5 text-[14px] rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)]"
            >
              <option value="ALL">All churches</option>
              {churches.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.shortName}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label htmlFor="audit-action-filter" className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
            Action type
          </label>
          <select
            id="audit-action-filter"
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
            className="w-full px-2.5 py-1.5 text-[14px] rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)]"
          >
            <option value="ALL">All actions</option>
            {actionTypes.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="audit-actor-search" className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
            Actor or reason
          </label>
          <input
            id="audit-actor-search"
            type="text"
            value={actorQuery}
            onChange={(e) => {
              setActorQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Search actor or reason"
            className="w-full px-2.5 py-1.5 text-[14px] rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)]"
          />
        </div>

        <div>
          <label htmlFor="audit-from-date" className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
            From date
          </label>
          <input
            id="audit-from-date"
            type="date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setPage(1);
            }}
            className="w-full px-2.5 py-1.5 text-[14px] rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)] tabular-nums"
          />
        </div>

        <div>
          <label htmlFor="audit-to-date" className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
            To date
          </label>
          <input
            id="audit-to-date"
            type="date"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
              setPage(1);
            }}
            className="w-full px-2.5 py-1.5 text-[14px] rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-ground)] tabular-nums"
          />
        </div>
      </div>

      {/* Table */}
      <div className="rounded-[6px] bg-[var(--surface-panel)] border border-[var(--surface-border)] overflow-x-auto">
        {pageRows.length === 0 ? (
          <div className="p-8 text-center text-[14px] text-[var(--text-muted)]">
            No audit log entries match your current filters.
          </div>
        ) : (
          <table className="w-full text-left text-[14px] border-collapse">
            <thead>
              <tr className="border-b border-[var(--surface-border)] bg-[var(--surface-subtle)] text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                <th className="py-2.5 px-3 w-8" aria-label="Expand details" />
                <th className="py-2.5 px-3">Timestamp (Accra)</th>
                <th className="py-2.5 px-3">Actor</th>
                {!fixedChurchId && <th className="py-2.5 px-3">Church</th>}
                <th className="py-2.5 px-3">Action</th>
                <th className="py-2.5 px-3">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--surface-border)]">
              {pageRows.map((log) => {
                const isExpanded = expandedId === log.id;
                return (
                  <React.Fragment key={log.id}>
                    <tr className="hover:bg-[var(--surface-subtle)]/50">
                      <td className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => setExpandedId(isExpanded ? null : log.id)}
                          aria-expanded={isExpanded}
                          aria-label={`Inspect details for ${log.action}`}
                          className="p-1 rounded-[4px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        >
                          {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                        </button>
                      </td>
                      <td className="py-2.5 px-3 tabular-nums whitespace-nowrap text-[13px]">
                        {formatAccraTimestamp(log.createdAt)}
                      </td>
                      <td className="py-2.5 px-3 font-medium">{log.actorName || log.actorUserId}</td>
                      {!fixedChurchId && (
                        <td className="py-2.5 px-3">{log.churchName || log.churchId || 'Platform'}</td>
                      )}
                      <td className="py-2.5 px-3 font-semibold text-[13px]">{log.action}</td>
                      <td className="py-2.5 px-3 text-[13px] text-[var(--text-secondary)] max-w-xs truncate">
                        {log.reason || '—'}
                      </td>
                    </tr>
                    {isExpanded && (
                      <tr className="bg-[var(--surface-subtle)]/40">
                        <td colSpan={fixedChurchId ? 5 : 6} className="px-6 py-3 text-[13px] space-y-2">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            <div className="p-2.5 rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-panel)]">
                              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                                Before state
                              </div>
                              <pre className="text-[12px] font-sans whitespace-pre-wrap text-[var(--text-secondary)]">
                                {log.beforeState ? JSON.stringify(log.beforeState, null, 2) : 'None recorded'}
                              </pre>
                            </div>
                            <div className="p-2.5 rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-panel)]">
                              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-1">
                                After state
                              </div>
                              <pre className="text-[12px] font-sans whitespace-pre-wrap text-[var(--text-secondary)]">
                                {log.afterState ? JSON.stringify(log.afterState, null, 2) : 'None recorded'}
                              </pre>
                            </div>
                          </div>
                          <div className="text-[12px] text-[var(--text-muted)] flex flex-wrap gap-4">
                            {log.secondApprover && <span>Second approver: {log.secondApprover}</span>}
                            {log.userAgent && <span className="truncate max-w-md">Client: {log.userAgent}</span>}
                            <span>Metadata: {JSON.stringify(log.metadata)}</span>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-[13px] text-[var(--text-secondary)]">
          <span className="tabular-nums">
            Page {safePage} of {totalPages} ({filtered.length} entries)
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1 rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-panel)] disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1 rounded-[4px] border border-[var(--surface-border)] bg-[var(--surface-panel)] disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
