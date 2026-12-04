import React, { useState, useEffect, useMemo } from 'react';
import { DailyTransaction, FinancialReport, UserAccount, UserSession } from '../types';
import {
  deleteReport,
  getReports,
  getSettings,
  getTransactions,
  getUsers,
  updateReportApprovalStatus,
  updateReportLockStatus,
  updateReportCompetence,
} from '../services/storageService';
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  CheckCircle,
  Copy,
  Edit3,
  Eye,
  FileDown,
  FilePlus,
  FileText,
  Filter,
  FolderKanban,
  Lock,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  Unlock,
  X,
  Download,
  Camera,
  Sparkles,
  Church,
  Building2,
  Clock,
  FolderOpen,
} from 'lucide-react';
import { downloadAttachment, downloadAllAttachments } from '../services/attachmentDownloadService';
import {
  buildConsolidatedReportPDF,
  buildNormalReportPDF,
  buildOfficialReportPDF,
  consolidateFinancialData,
  consolidateCongregationMonth,
  convertCongregationConsolidatedToOfficialReport,
  formatBRL,
  formatConsolidatedReportText,
  formatNormalReportText,
  getDefaultLogoDataUrl,
  OfficialReportPDFData,
  formatDateBR,
  getCompetenceFromDate,
} from '../services/reportPdfService';
import {
  ReportDraft,
  getDraftsForSession,
  deleteReportDraft,
  formatDraftTime,
} from '../services/draftService';
import { PrintableReportView } from './PrintableReportView';

interface ReportHistoryProps {
  session: UserSession;
  onBack: () => void;
  onEdit?: (report: FinancialReport, readOnly?: boolean) => void;
  onResumeDraft?: (draft: ReportDraft) => void;
  onGoToTrash?: () => void;
  showArchivedOnly?: boolean;
}

const MONTHS_LIST = [
  { value: '01', label: '01 - Janeiro' },
  { value: '02', label: '02 - Fevereiro' },
  { value: '03', label: '03 - Março' },
  { value: '04', label: '04 - Abril' },
  { value: '05', label: '05 - Maio' },
  { value: '06', label: '06 - Junho' },
  { value: '07', label: '07 - Julho' },
  { value: '08', label: '08 - Agosto' },
  { value: '09', label: '09 - Setembro' },
  { value: '10', label: '10 - Outubro' },
  { value: '11', label: '11 - Novembro' },
  { value: '12', label: '12 - Dezembro' },
];

export const ReportHistory: React.FC<ReportHistoryProps> = ({
  session,
  onEdit,
  onResumeDraft,
  onGoToTrash,
}) => {
  const now = new Date();
  const [reports, setReports] = useState<FinancialReport[]>([]);
  const [drafts, setDrafts] = useState<ReportDraft[]>(() =>
    getDraftsForSession(session.id, session.institution, session.role === 'ADMIN')
  );
  const [transactions, setTransactions] = useState<DailyTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [churchSettings, setChurchSettings] = useState<any>(null);
  const [usersList, setUsersList] = useState<UserAccount[]>([]);

  // Navigation mode for Admin: Normal reports vs Consolidated General Report
  const [activeTab, setActiveTab] = useState<'NORMAL' | 'CONSOLIDATED_ADM'>('NORMAL');

  // Filters
  const [filterMonth, setFilterMonth] = useState<string>(
    String(now.getMonth() + 1).padStart(2, '0')
  );
  const [filterYear, setFilterYear] = useState<string>(String(now.getFullYear()));
  const [allCompetences, setAllCompetences] = useState<boolean>(true);
  const [selectedInstitution, setSelectedInstitution] = useState<string>(
    session.role === 'ADMIN' ? 'ALL' : session.institution
  );
  const [filterStatus, setFilterStatus] = useState<'TODOS' | 'APROVADO' | 'PENDENTE' | 'REJEITADO'>('TODOS');
  const [searchTerm, setSearchTerm] = useState<string>('');

  // Custom date range for Consolidated Report (ADM)
  const [rangeStartDate, setRangeStartDate] = useState<string>('');
  const [rangeEndDate, setRangeEndDate] = useState<string>('');

  const currentComp = `${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
  const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const previousComp = `${String(prevDate.getMonth() + 1).padStart(2, '0')}/${prevDate.getFullYear()}`;
  const currentCompMonthName =
    MONTHS_LIST[now.getMonth()]?.label.replace(/^\d+\s*-\s*/, '') || currentComp.split('/')[0];
  const previousCompMonthName =
    MONTHS_LIST[prevDate.getMonth()]?.label.replace(/^\d+\s*-\s*/, '') || previousComp.split('/')[0];

  // 1-Click Competence Modification dialog
  const [editingCompetenceReport, setEditingCompetenceReport] = useState<FinancialReport | null>(null);
  const [newCompetenceInput, setNewCompetenceInput] = useState<string>(currentComp);
  const [isSavingCompetence, setIsSavingCompetence] = useState<boolean>(false);

  // Selected report for viewing in modal / printing
  const [viewingReport, setViewingReport] = useState<FinancialReport | null>(null);
  const [selectedPhotoPreview, setSelectedPhotoPreview] = useState<{ name: string; data: string; viewLink?: string } | null>(null);
  const [downloadingReportId, setDownloadingReportId] = useState<string | null>(null);

  // Status message & dialogs
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [copiedNotice, setCopiedNotice] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string;
    message: string;
    onConfirm: () => void;
    onCancel: () => void;
  } | null>(null);
  const [rejectDialog, setRejectDialog] = useState<{
    report: FinancialReport;
    reason: string;
  } | null>(null);

  // Modal de visualização do Consolidado Mensal da Congregação (juntar semanas)
  const [viewingCongregationConsolidated, setViewingCongregationConsolidated] = useState<boolean>(false);

  useEffect(() => {
    if (statusMessage) {
      const timer = setTimeout(() => setStatusMessage(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [statusMessage]);

  const fetchAllData = async () => {
    try {
      setLoading(true);
      const [allReports, allTxs, settingsData, usersData] = await Promise.all([
        getReports(),
        getTransactions(),
        getSettings(),
        getUsers(),
      ]);

      setReports(allReports || []);
      setTransactions(allTxs || []);
      setChurchSettings(settingsData || null);
      setUsersList(usersData || []);

      // Limpa competência temporária após envio, mantendo todos os relatórios visíveis
      const lastComp = sessionStorage.getItem('adgu_last_competence');
      if (lastComp && lastComp.includes('/')) {
        const [m, y] = lastComp.split('/');
        if (m && y) {
          setFilterMonth(m.padStart(2, '0'));
          setFilterYear(y);
        }
        sessionStorage.removeItem('adgu_last_competence');
      }
    } catch (err) {
      console.error('Erro ao buscar relatórios:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAllData();
    const handleUpdate = () => fetchAllData();
    const handleDraftsUpdate = () => {
      setDrafts(getDraftsForSession(session.id, session.institution, session.role === 'ADMIN'));
    };
    window.addEventListener('reports-updated', handleUpdate);
    window.addEventListener('transactions-updated', handleUpdate);
    window.addEventListener('settings-updated', handleUpdate);
    window.addEventListener('drafts-updated', handleDraftsUpdate);
    window.addEventListener('storage', handleDraftsUpdate);
    return () => {
      window.removeEventListener('reports-updated', handleUpdate);
      window.removeEventListener('transactions-updated', handleUpdate);
      window.removeEventListener('settings-updated', handleUpdate);
      window.removeEventListener('drafts-updated', handleDraftsUpdate);
      window.removeEventListener('storage', handleDraftsUpdate);
    };
  }, [session.id, session.institution, session.role]);

  const handleDeleteDraft = (draftId: string) => {
    deleteReportDraft(draftId);
    setDrafts(getDraftsForSession(session.id, session.institution, session.role === 'ADMIN'));
    setStatusMessage({ type: 'success', text: 'Rascunho removido.' });
  };

  const availableYears = useMemo(() => {
    const yrs = new Set<string>([String(now.getFullYear()), filterYear]);
    reports.forEach((r) => {
      if (r.date) yrs.add(r.date.slice(0, 4));
    });
    return Array.from(yrs).filter(Boolean).sort().reverse();
  }, [reports, filterYear]);

  const availableInstitutions = useMemo(() => {
    const setInst = new Set<string>();
    reports.forEach((r) => {
      if (r.institutionName && !r.deletedAt) setInst.add(r.institutionName.trim());
    });
    return Array.from(setInst).sort();
  }, [reports]);

  const competenceLabel = useMemo(() => {
    if (allCompetences) return 'TODAS AS COMPETÊNCIAS';
    return `${filterMonth}/${filterYear}`;
  }, [allCompetences, filterMonth, filterYear]);

  const totalAccessibleReports = useMemo(() => {
    return reports.filter((r) => {
      if (r.deletedAt) return false;
      if (session.role !== 'ADMIN') {
        const userInst = (session.institution || '').trim().toLowerCase();
        const repInst = (r.institutionName || '').trim().toLowerCase();
        return repInst === userInst || r.userId === session.id;
      }
      return true;
    }).length;
  }, [reports, session]);

  const hasActiveFilters =
    !allCompetences ||
    (session.role === 'ADMIN' && selectedInstitution !== 'ALL') ||
    filterStatus !== 'TODOS' ||
    searchTerm.trim() !== '';

  const handleResetFilters = () => {
    setAllCompetences(true);
    setSelectedInstitution(session.role === 'ADMIN' ? 'ALL' : session.institution);
    setFilterStatus('TODOS');
    setSearchTerm('');
  };

  // Filtered reports for Normal List
  const filteredReports = useMemo(() => {
    return reports.filter((r) => {
      if (r.deletedAt) return false;

      // Permission filter
      if (session.role !== 'ADMIN') {
        const userInst = (session.institution || '').trim().toLowerCase();
        const repInst = (r.institutionName || '').trim().toLowerCase();
        if (repInst !== userInst && r.userId !== session.id) return false;
      } else if (selectedInstitution !== 'ALL') {
        const filterInst = selectedInstitution.trim().toLowerCase();
        const repInst = (r.institutionName || '').trim().toLowerCase();
        if (repInst !== filterInst) return false;
      }

      // Competence filter (manual competence priority)
      if (!allCompetences) {
        const rComp = r.competence || getCompetenceFromDate(r.date);
        const targetComp = `${filterMonth}/${filterYear}`;
        if (rComp !== targetComp) return false;
      }

      // Status filter
      if (filterStatus !== 'TODOS') {
        const st = r.approvalStatus || 'PENDENTE';
        if (st !== filterStatus) return false;
      }

      // Search term
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase();
        const matchInst = (r.institutionName || '').toLowerCase().includes(term);
        const matchRep = (r.reporterName || '').toLowerCase().includes(term);
        const matchDate = (r.date || '').toLowerCase().includes(term);
        if (!matchInst && !matchRep && !matchDate) return false;
      }

      return true;
    });
  }, [
    reports,
    session,
    selectedInstitution,
    allCompetences,
    filterYear,
    filterMonth,
    filterStatus,
    searchTerm,
  ]);

  // Consolidated General Report data (for Admin view)
  const competenceReports = useMemo(() => {
    if (rangeStartDate || rangeEndDate) {
      return reports.filter((r) => {
        if (r.deletedAt) return false;
        const d = r.reportDate || r.date || '';
        if (rangeStartDate && d < rangeStartDate) return false;
        if (rangeEndDate && d > rangeEndDate) return false;
        return true;
      });
    }
    if (allCompetences) return reports.filter((r) => !r.deletedAt);
    const targetComp = `${filterMonth}/${filterYear}`;
    return reports.filter(
      (r) => !r.deletedAt && (r.competence || getCompetenceFromDate(r.date)) === targetComp
    );
  }, [reports, allCompetences, filterMonth, filterYear, rangeStartDate, rangeEndDate]);

  const competenceTransactions = useMemo(() => {
    if (rangeStartDate || rangeEndDate) {
      return transactions.filter((t) => {
        if ((t as any).deletedAt || t.status === 'AGENDADO') return false;
        const d = t.date || '';
        if (rangeStartDate && d < rangeStartDate) return false;
        if (rangeEndDate && d > rangeEndDate) return false;
        return true;
      });
    }
    if (allCompetences) {
      return transactions.filter((t) => !(t as any).deletedAt && t.status !== 'AGENDADO');
    }
    const targetComp = `${filterMonth}/${filterYear}`;
    return transactions.filter(
      (t) =>
        !(t as any).deletedAt &&
        t.status !== 'AGENDADO' &&
        getCompetenceFromDate(t.date) === targetComp
    );
  }, [transactions, allCompetences, filterMonth, filterYear, rangeStartDate, rangeEndDate]);

  const consolidatedReport = useMemo(() => {
    const hasCustomRange = Boolean(rangeStartDate || rangeEndDate);
    const dateRangeLabel = hasCustomRange
      ? `${formatDateBR(rangeStartDate) || 'Início'} a ${formatDateBR(rangeEndDate) || 'Fim'}`
      : undefined;

    return consolidateFinancialData({
      reports: competenceReports,
      transactions: competenceTransactions,
      competenceLabel: hasCustomRange ? `${competenceLabel} (${dateRangeLabel})` : competenceLabel,
      startDate: rangeStartDate || undefined,
      endDate: rangeEndDate || undefined,
      dateRangeLabel,
      applyCongregationZeroing: true,
      settings: churchSettings,
      users: usersList,
    });
  }, [
    competenceReports,
    competenceTransactions,
    competenceLabel,
    rangeStartDate,
    rangeEndDate,
    churchSettings,
    usersList,
  ]);

  // Consolidado do Mês da Congregação (juntando semanas)
  const congregationMonthConsolidated = useMemo(() => {
    const inst =
      session.role === 'ADMIN' && selectedInstitution !== 'ALL'
        ? selectedInstitution
        : session.institution;
    return consolidateCongregationMonth({
      reports,
      institutionName: inst,
      competence: competenceLabel,
      settings: churchSettings,
      users: usersList,
      applyZeroing: true,
    });
  }, [reports, session, selectedInstitution, competenceLabel, churchSettings, usersList]);

  const handleDownloadCongregationConsolidatedPDF = async () => {
    const officialData = convertCongregationConsolidatedToOfficialReport(congregationMonthConsolidated, churchSettings);
    const doc = buildOfficialReportPDF(officialData, churchSettings);
    const safeUnit = congregationMonthConsolidated.institutionName.replace(/[^a-zA-Z0-9_-]/g, '_');
    const safeComp = competenceLabel.replace(/[^a-zA-Z0-9_-]/g, '_');
    doc.save(`ADGU_Consolidado_${safeUnit}_${safeComp}.pdf`);
  };

  // Actions
  const handleUpdateCompetence = async (reportId: string, newComp: string) => {
    try {
      setIsSavingCompetence(true);
      await updateReportCompetence(reportId, newComp);
      setReports((prev) =>
        prev.map((r) => (r.id === reportId ? { ...r, competence: newComp } : r))
      );
      setStatusMessage({
        type: 'success',
        text: `Competência alterada para ${newComp} com sucesso!`,
      });
      setEditingCompetenceReport(null);
      fetchAllData();
    } catch (err) {
      console.error(err);
      setStatusMessage({
        type: 'error',
        text: 'Erro ao alterar a competência do relatório.',
      });
    } finally {
      setIsSavingCompetence(false);
    }
  };

  const handleDeleteReport = async (id: string) => {
    setConfirmDialog({
      title: 'Excluir Relatório',
      message: 'Deseja realmente mover este relatório para a lixeira?',
      onConfirm: async () => {
        try {
          await deleteReport(id, session.name);
          setReports((prev) => prev.filter((r) => r.id !== id));
          setStatusMessage({ type: 'success', text: 'Relatório movido para a lixeira.' });
          setConfirmDialog(null);
          fetchAllData();
        } catch (err) {
          setStatusMessage({
            type: 'error',
            text: 'Erro ao excluir relatório.',
          });
          setConfirmDialog(null);
        }
      },
      onCancel: () => setConfirmDialog(null),
    });
  };

  const handleToggleLock = async (report: FinancialReport) => {
    if (session.role !== 'ADMIN') return;
    const newStatus = !report.locked;

    setConfirmDialog({
      title: newStatus ? 'Bloquear Período' : 'Desbloquear Período',
      message: `Deseja ${newStatus ? 'BLOQUEAR' : 'DESBLOQUEAR'} este período para edições?`,
      onConfirm: async () => {
        try {
          await updateReportLockStatus(report.id, newStatus);
          setReports((prev) =>
            prev.map((r) => (r.id === report.id ? { ...r, locked: newStatus } : r))
          );
          setStatusMessage({
            type: 'success',
            text: `Período ${newStatus ? 'bloqueado' : 'desbloqueado'} com sucesso.`,
          });
          setConfirmDialog(null);
          fetchAllData();
        } catch (err) {
          setStatusMessage({ type: 'error', text: 'Erro ao alterar bloqueio.' });
          setConfirmDialog(null);
        }
      },
      onCancel: () => setConfirmDialog(null),
    });
  };

  const handleApproveReport = async (report: FinancialReport) => {
    setConfirmDialog({
      title: 'Aprovar Relatório Financeiro',
      message: `Deseja APROVAR o fechamento de "${report.institutionName}" (${report.date
        .split('-')
        .reverse()
        .join('/')})?`,
      onConfirm: async () => {
        try {
          await updateReportApprovalStatus(report.id, 'APROVADO', session.name);
          setStatusMessage({
            type: 'success',
            text: 'Relatório aprovado com sucesso!',
          });
          setConfirmDialog(null);
          fetchAllData();
        } catch (err) {
          setStatusMessage({ type: 'error', text: 'Erro ao aprovar relatório.' });
          setConfirmDialog(null);
        }
      },
      onCancel: () => setConfirmDialog(null),
    });
  };

  const confirmRejectReport = async () => {
    if (!rejectDialog) return;
    try {
      await updateReportApprovalStatus(
        rejectDialog.report.id,
        'REJEITADO',
        session.name,
        rejectDialog.reason.trim() || 'Solicitado ajustes pelo ADM'
      );
      setStatusMessage({ type: 'success', text: 'Relatório devolvido para ajustes.' });
      setRejectDialog(null);
      fetchAllData();
    } catch (err) {
      setStatusMessage({ type: 'error', text: 'Erro ao rejeitar relatório.' });
      setRejectDialog(null);
    }
  };

  // Convert FinancialReport to OfficialReportPDFData for Normal View/PDF
  const mapToNormalReportData = (r: FinancialReport): OfficialReportPDFData => {
    const rawDate = r.date || '';
    const competence = rawDate ? `${rawDate.slice(5, 7)}/${rawDate.slice(0, 4)}` : 'GERAL';
    return {
      institutionName: r.institutionName || 'CONGREGAÇÃO LOCAL',
      dateLabel: competence,
      reportDate: rawDate,
      reporterName: r.reporterName || 'Tesoureiro Local',
      tithes: r.tithes || 0,
      offers: r.offers || 0,
      specialOffers: r.specialOffers || 0,
      financialRevenue:
        r.financialRevenue || (Number(r.interestRevenue) || 0) + (Number(r.rentRevenue) || 0),
      otherRevenues: r.otherRevenues || [],
      totalRevenue: r.totalRevenue || 0,
      sedeExpense: r.sedeExpense || 0,
      prebendaExpense: r.prebendaExpense || 0,
      rent: r.rent || 0,
      energy: r.energy || 0,
      water: r.water || 0,
      internet: r.internet || 0,
      cleaning: r.cleaning || 0,
      maintenance: r.maintenance || 0,
      missions: r.missions || 0,
      social: r.social || 0,
      otherExpenses: r.otherExpenses || [],
      totalFixedExpenses: r.totalFixedExpenses || 0,
      previousBalance: r.previousBalance || 0,
      saldoGU: r.saldoGU || 0,
      currentBalance: r.currentBalance || 0,
      cashBalance: r.cashBalance || 0,
      pixBalance: r.pixBalance || 0,
      noDiscount: r.noDiscount,
    };
  };

  const handleDownloadNormalPDF = async (r: FinancialReport) => {
    const normalData = mapToNormalReportData(r);
    const settings = churchSettings || (await getSettings());
    await getDefaultLogoDataUrl();
    const doc = buildNormalReportPDF(normalData, settings);
    const safeName = (r.institutionName || 'Congregacao').replace(/[^a-zA-Z0-9_-]/g, '_');
    const safeDate = (r.date || 'Data').replace(/[^a-zA-Z0-9_-]/g, '_');
    doc.save(`ADGU_Relatorio_Semanal_${safeName}_${safeDate}.pdf`);
  };

  const handleDownloadConsolidatedPDF = async () => {
    const settings = churchSettings || (await getSettings());
    await getDefaultLogoDataUrl();
    const doc = buildConsolidatedReportPDF(consolidatedReport, settings);
    const safeComp = competenceLabel.replace(/[^a-zA-Z0-9_-]/g, '_');
    doc.save(`ADGU_Relatorio_Geral_Consolidado_${safeComp}.pdf`);
  };

  const handleDownloadReportPhotos = async (r: FinancialReport) => {
    if (!r.attachments || r.attachments.length === 0) return;
    setDownloadingReportId(r.id);
    try {
      const cleanDate = (r.date || 'relatorio').replace(/\//g, '-');
      const cleanInst = (r.institutionName || 'unidade').replace(/[^a-zA-Z0-9_-]/g, '_');
      await downloadAllAttachments(r.attachments, `comprovante_${cleanInst}_${cleanDate}`);
    } catch (err) {
      console.error('Erro ao baixar fotos do relatório:', err);
    } finally {
      setDownloadingReportId(null);
    }
  };

  const handleCopyNormalText = async (r: FinancialReport) => {
    try {
      const normalData = mapToNormalReportData(r);
      const text = formatNormalReportText(normalData, churchSettings);
      await navigator.clipboard.writeText(text);
      setCopiedNotice(true);
      setTimeout(() => setCopiedNotice(false), 3000);
    } catch (e) {
      console.error('Erro ao copiar texto:', e);
    }
  };

  const handleCopyConsolidatedText = async () => {
    try {
      const text = formatConsolidatedReportText(consolidatedReport);
      await navigator.clipboard.writeText(text);
      setCopiedNotice(true);
      setTimeout(() => setCopiedNotice(false), 3000);
    } catch (e) {
      console.error('Erro ao copiar texto:', e);
    }
  };

  const canManage = (report: FinancialReport) => {
    if (session.role === 'ADMIN') return true;
    const isSameUnit =
      report.userId === session.id ||
      (report.institutionName || '').trim().toLowerCase() ===
        (session.institution || '').trim().toLowerCase();
    return isSameUnit && !report.locked;
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-500 pb-10 print:space-y-0 print:pb-0">
      {/* Notificação Temporária */}
      {statusMessage && (
        <div
          className={`p-4 rounded-2xl flex items-center gap-3 text-xs font-black uppercase tracking-wider print:hidden ${
            statusMessage.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              : 'bg-rose-50 text-rose-800 border border-rose-200'
          }`}
        >
          {statusMessage.type === 'success' ? (
            <CheckCircle size={18} className="text-emerald-600" />
          ) : (
            <AlertCircle size={18} className="text-rose-600" />
          )}
          <span>{statusMessage.text}</span>
        </div>
      )}

      {/* Cabeçalho Principal e Ações Rápidas */}
      <div className="bg-white p-4 sm:p-6 rounded-2xl sm:rounded-[2rem] border border-slate-200/80 shadow-sm flex flex-col gap-4 sm:gap-5 print:hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 sm:gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 sm:p-3 bg-[#1d4ed8] rounded-2xl text-white shadow-md shadow-blue-100 shrink-0">
              <FileText size={20} />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-xl font-black text-slate-900 uppercase tracking-tight leading-snug">
                {activeTab === 'CONSOLIDATED_ADM'
                  ? 'Relatório Geral Consolidado (ADM)'
                  : 'Relatórios Financeiros'}
              </h2>
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mt-0.5 leading-snug">
                {activeTab === 'CONSOLIDATED_ADM'
                  ? 'Visão consolidada do Administrador'
                  : 'Fechamentos com Entradas, Saídas e Saldos'}
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2">
            {/* Alternador exclusivo para o ADMIN */}
            {session.role === 'ADMIN' && (
              <div className="grid grid-cols-2 sm:flex bg-slate-100 p-1 rounded-xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => setActiveTab('NORMAL')}
                  className={`min-h-[40px] px-3 py-2 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all ${
                    activeTab === 'NORMAL'
                      ? 'bg-white text-[#1d4ed8] shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Normais
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('CONSOLIDATED_ADM')}
                  className={`min-h-[40px] px-3 py-2 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all ${
                    activeTab === 'CONSOLIDATED_ADM'
                      ? 'bg-[#1d4ed8] text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Consolidado ADM
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 sm:flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  window.dispatchEvent(new CustomEvent('change-view', { detail: 'REPORT_NEW' }));
                }}
                className="min-h-[44px] flex items-center justify-center gap-1.5 px-3.5 sm:px-4 py-2.5 bg-[#1d4ed8] text-white rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-blue-800 transition-all shadow-sm active-scale"
              >
                <FilePlus size={15} className="shrink-0" /> Novo Relatório
              </button>

              <button
                type="button"
                onClick={() => setViewingCongregationConsolidated(true)}
                className="min-h-[44px] flex items-center justify-center gap-1.5 px-3.5 sm:px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-[10px] font-black uppercase tracking-wider transition-all shadow-sm active-scale"
                title="Juntar todas as semanas do mês desta congregação em um único relatório consolidado"
              >
                <Church size={15} className="shrink-0" /> Consolidado Mês
              </button>

              {onGoToTrash && session.role === 'ADMIN' && (
                <button
                  type="button"
                  onClick={onGoToTrash}
                  className="col-span-2 sm:col-span-1 min-h-[44px] flex items-center justify-center gap-1.5 px-3.5 py-2.5 bg-slate-50 text-slate-600 border border-slate-200 rounded-xl text-[10px] font-black uppercase tracking-wider hover:text-rose-600 hover:border-rose-200 transition-all active-scale"
                  title="Lixeira"
                >
                  <Trash2 size={15} /> Lixeira
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Barra de Filtros */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 sm:gap-3 pt-3.5 border-t border-slate-100">
          <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-stretch sm:items-center gap-2.5 flex-1">
            {/* Seletor de Competência */}
            <div className="min-h-[44px] flex items-center gap-2 bg-slate-50 px-3.5 py-2 rounded-xl border border-slate-200">
              <Calendar size={15} className="text-[#1d4ed8] shrink-0" />
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 shrink-0">
                Mês:
              </span>
              <select
                value={allCompetences ? 'ALL' : filterMonth}
                onChange={(e) => {
                  if (e.target.value === 'ALL') {
                    setAllCompetences(true);
                  } else {
                    setAllCompetences(false);
                    setFilterMonth(e.target.value);
                  }
                }}
                className="flex-1 sm:flex-none bg-transparent text-xs font-black uppercase text-slate-900 outline-none cursor-pointer"
              >
                {MONTHS_LIST.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
                <option value="ALL">Todas as Competências</option>
              </select>

              {!allCompetences && (
                <>
                  <span className="text-slate-300 font-bold">/</span>
                  <select
                    value={filterYear}
                    onChange={(e) => setFilterYear(e.target.value)}
                    className="bg-transparent text-xs font-black uppercase text-slate-900 outline-none cursor-pointer"
                  >
                    {availableYears.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                </>
              )}
            </div>

            {/* Filtro de Congregação (para ADMIN) */}
            {session.role === 'ADMIN' && activeTab === 'NORMAL' && (
              <div className="min-h-[44px] flex items-center gap-2 bg-slate-50 px-3.5 py-2 rounded-xl border border-slate-200">
                <Filter size={14} className="text-slate-500 shrink-0" />
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 shrink-0">
                  Igreja:
                </span>
                <select
                  value={selectedInstitution}
                  onChange={(e) => setSelectedInstitution(e.target.value)}
                  className="flex-1 bg-transparent text-xs font-black uppercase text-slate-900 outline-none cursor-pointer sm:max-w-[180px] truncate"
                >
                  <option value="ALL">Todas as Congregações</option>
                  {availableInstitutions.map((inst) => (
                    <option key={inst} value={inst}>
                      {inst}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Filtro de Status */}
            {activeTab === 'NORMAL' && (
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value as any)}
                className="min-h-[44px] bg-slate-50 border border-slate-200 text-xs font-black uppercase text-slate-700 px-3.5 py-2 rounded-xl outline-none cursor-pointer"
              >
                <option value="TODOS">Todos os Status</option>
                <option value="APROVADO">Aprovados</option>
                <option value="PENDENTE">Pendentes</option>
                <option value="REJEITADO">Rejeitados</option>
              </select>
            )}

            {/* Busca textual + Atualizar */}
            {activeTab === 'NORMAL' && (
              <div className="flex items-center gap-2">
                <div className="relative flex-1 sm:w-56">
                  <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Buscar relatório..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full min-h-[44px] pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-900 outline-none focus:bg-white focus:border-[#1d4ed8]"
                  />
                </div>
                <button
                  type="button"
                  onClick={fetchAllData}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-slate-50 text-slate-600 border border-slate-200 rounded-xl hover:bg-blue-50 hover:text-[#1d4ed8] transition-all shrink-0 active-scale"
                  title="Atualizar dados"
                >
                  <RefreshCw size={16} className={loading ? 'animate-spin text-[#1d4ed8]' : ''} />
                </button>
              </div>
            )}
          </div>

          {activeTab !== 'NORMAL' && (
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={fetchAllData}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-slate-50 text-slate-600 border border-slate-200 rounded-xl hover:bg-blue-50 hover:text-[#1d4ed8] transition-all active-scale"
                title="Atualizar dados"
              >
                <RefreshCw size={16} className={loading ? 'animate-spin text-[#1d4ed8]' : ''} />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ============================================================== */}
      {/* ABA 1: LISTA DE RELATÓRIOS NORMAIS (CONGREGAÇÕES)              */}
      {/* ============================================================== */}
      {activeTab === 'NORMAL' && (
        <div className="space-y-4">
          {/* Seção de Rascunhos Salvos */}
          {drafts.length > 0 && (
            <div className="bg-amber-50/70 border border-amber-200/90 rounded-2xl sm:rounded-3xl p-4 sm:p-5 space-y-3 print:hidden">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="p-2 bg-amber-100 text-amber-800 rounded-xl shrink-0">
                    <FolderOpen size={17} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-xs sm:text-sm font-black text-slate-900 uppercase tracking-tight">
                      Rascunhos Salvos ({drafts.length})
                    </h3>
                    <p className="text-[11px] font-semibold text-slate-600 leading-snug">
                      Continue de onde parou sem perder os dados preenchidos.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {drafts.map((draft) => {
                  const draftDateFormatted = draft.date ? formatDateBR(draft.date) : 'Sem data';
                  return (
                    <div
                      key={draft.id}
                      className="bg-white rounded-2xl border border-amber-200/80 p-3.5 sm:p-4 flex flex-col justify-between gap-3 shadow-2xs"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-[10px] font-bold text-slate-500">
                          <span className="uppercase tracking-wider text-amber-700 font-black">
                            {draft.kind === 'AUTO' ? 'Salvo automaticamente' : 'Rascunho manual'}
                          </span>
                          <span className="inline-flex items-center gap-1 shrink-0 tabular-nums">
                            <Clock size={11} className="text-slate-400" />
                            {formatDraftTime(draft.updatedAt)}
                          </span>
                        </div>

                        <h4 className="text-sm font-black text-slate-900 uppercase tracking-tight truncate">
                          {draft.institutionName || session.institution}
                        </h4>

                        <p className="text-[11px] font-semibold text-slate-500">
                          Data {draftDateFormatted} · Comp. {draft.competence || 'Atual'}
                        </p>
                      </div>

                      <div className="grid grid-cols-3 gap-2 bg-slate-50 rounded-xl px-2.5 py-2 border border-slate-100 text-center">
                        <div className="min-w-0">
                          <span className="text-[9px] font-bold uppercase text-slate-400 block">
                            Entradas
                          </span>
                          <span className="text-xs font-black text-emerald-700 tabular-nums block truncate">
                            {formatBRL(draft.totalRevenue || 0)}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <span className="text-[9px] font-bold uppercase text-slate-400 block">
                            Saídas
                          </span>
                          <span className="text-xs font-black text-rose-600 tabular-nums block truncate">
                            {formatBRL(draft.totalExpenses || 0)}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <span className="text-[9px] font-bold uppercase text-slate-400 block">
                            Saldo
                          </span>
                          <span
                            className={`text-xs font-black tabular-nums block truncate ${
                              (draft.currentBalance || 0) < 0 ? 'text-rose-600' : 'text-[#1d4ed8]'
                            }`}
                          >
                            {formatBRL(draft.currentBalance || 0)}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => onResumeDraft?.(draft)}
                          className="flex-1 min-h-[44px] flex items-center justify-center gap-1.5 px-3.5 py-2 bg-[#1d4ed8] text-white rounded-xl text-xs font-black uppercase tracking-wider hover:bg-blue-800 transition-all active-scale"
                        >
                          <Edit3 size={14} /> Continuar Rascunho
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteDraft(draft.id)}
                          className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-slate-50 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl border border-slate-200 transition-all active-scale"
                          title="Excluir rascunho"
                          aria-label="Excluir rascunho"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 px-2">
            <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
              Exibindo {filteredReports.length}
              {totalAccessibleReports !== filteredReports.length
                ? ` de ${totalAccessibleReports}`
                : ''}{' '}
              {filteredReports.length === 1 ? 'relatório enviado' : 'relatórios enviados'}
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="text-[10px] font-black uppercase tracking-wider text-[#1d4ed8] hover:underline"
              >
                Mostrar Todos os Relatórios ({totalAccessibleReports})
              </button>
            )}
          </div>

          {filteredReports.length === 0 ? (
            <div className="bg-white rounded-3xl border border-dashed border-slate-200 p-12 text-center space-y-3">
              <FileText size={36} className="mx-auto text-slate-300" />
              <h3 className="text-sm font-black text-slate-700 uppercase tracking-wide">
                Nenhum relatório encontrado
              </h3>
              <p className="text-xs text-slate-400 max-w-sm mx-auto">
                {totalAccessibleReports > 0
                  ? `Existem ${totalAccessibleReports} relatórios enviados, mas nenhum corresponde aos filtros atuais (${competenceLabel}).`
                  : `Não há relatórios enviados ainda para ${competenceLabel}.`}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {totalAccessibleReports > 0 && hasActiveFilters && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-slate-100 text-slate-800 border border-slate-200 rounded-xl text-xs font-black uppercase tracking-wider hover:bg-slate-200 transition-all"
                  >
                    Mostrar Todos os Relatórios ({totalAccessibleReports})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    window.dispatchEvent(new CustomEvent('change-view', { detail: 'REPORT_NEW' }));
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-[#1d4ed8] text-white rounded-xl text-xs font-black uppercase tracking-wider hover:bg-blue-800 transition-all"
                >
                  <FilePlus size={14} /> Criar Novo Relatório
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredReports.map((report) => {
                const totalSaidas =
                  (report.sedeExpense || 0) +
                  (report.prebendaExpense || 0) +
                  (report.totalFixedExpenses || 0);
                const approvalStatus = report.approvalStatus || 'PENDENTE';
                const dateFormatted = report.date
                  ? `${report.date.slice(8, 10)}/${report.date.slice(5, 7)}/${report.date.slice(0, 4)}`
                  : 'N/D';
                const rawComp = report.date
                  ? `${report.date.slice(5, 7)}/${report.date.slice(0, 4)}`
                  : 'N/D';
                const activeComp = report.competence || rawComp;

                return (
                  <div
                    key={report.id}
                    className="bg-white p-4 sm:p-5 rounded-2xl sm:rounded-3xl border border-slate-200/90 shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-3.5 sm:gap-4"
                  >
                    {/* Header do Card */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-blue-100 text-[#1d4ed8] border border-blue-200 flex items-center gap-1">
                            <Calendar size={11} /> {dateFormatted}
                          </span>
                          <span className="text-[9.5px] font-black uppercase px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center gap-1">
                            Comp: {activeComp}
                          </span>
                          {session.role === 'ADMIN' && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCompetenceReport(report);
                                setNewCompetenceInput(activeComp !== 'N/D' ? activeComp : currentComp);
                              }}
                              className="text-[9px] font-black uppercase px-2.5 py-0.5 rounded-full bg-white text-indigo-700 border border-indigo-300 hover:bg-indigo-600 hover:text-white transition-all"
                              title="Alterar o mês de competência deste relatório"
                            >
                              Alterar Comp.
                            </button>
                          )}
                          {report.locked && (
                            <span className="inline-flex items-center gap-1 text-[9.5px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                              <Lock size={10} /> Fechado
                            </span>
                          )}
                          <span
                            className={`text-[9.5px] font-black uppercase px-2 py-0.5 rounded-full ${
                              approvalStatus === 'APROVADO'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : approvalStatus === 'REJEITADO'
                                ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                : 'bg-slate-100 text-slate-700 border border-slate-200'
                            }`}
                          >
                            {approvalStatus}
                          </span>
                        </div>
                        <h3 className="text-sm font-black text-slate-900 uppercase tracking-tight leading-snug">
                          {report.institutionName}
                        </h3>
                        <div className="flex flex-wrap items-center gap-x-2 text-[10px] font-bold text-slate-500 uppercase">
                          <span>Tesoureiro: <strong className="text-slate-800">{report.reporterName}</strong></span>
                        </div>
                      </div>
                    </div>

                    {/* Valores Resumidos */}
                    <div className="grid grid-cols-3 gap-2 bg-slate-50 p-3 rounded-2xl border border-slate-100 text-center">
                      <div className="min-w-0">
                        <span className="text-[8.5px] font-black uppercase tracking-wider text-slate-400 block">
                          Entradas
                        </span>
                        <span className="text-[11px] sm:text-xs font-black text-emerald-600 tabular-nums block truncate mt-0.5">
                          {formatBRL(report.totalRevenue || 0)}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <span className="text-[8.5px] font-black uppercase tracking-wider text-slate-400 block">
                          Saídas
                        </span>
                        <span className="text-[11px] sm:text-xs font-black text-rose-600 tabular-nums block truncate mt-0.5">
                          {formatBRL(totalSaidas)}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <span className="text-[8.5px] font-black uppercase tracking-wider text-slate-400 block">
                          Saldo Atual
                        </span>
                        <span
                          className={`text-[11px] sm:text-xs font-black tabular-nums block truncate mt-0.5 ${
                            (report.currentBalance || 0) < 0 ? 'text-rose-600' : 'text-[#1d4ed8]'
                          }`}
                        >
                          {formatBRL(report.currentBalance || 0)}
                        </span>
                      </div>
                    </div>

                    {/* Botões de Ação */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setViewingReport(report)}
                          className="min-h-[40px] flex items-center gap-1.5 px-3.5 py-2 bg-blue-50 text-[#1d4ed8] border border-blue-200 rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-[#1d4ed8] hover:text-white transition-all active-scale"
                          title="Visualizar e Imprimir Relatório Normal"
                        >
                          <Eye size={14} /> Visualizar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadNormalPDF(report)}
                          className="min-h-[40px] flex items-center gap-1.5 px-3 py-2 bg-slate-100 text-slate-700 rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-slate-200 transition-all active-scale"
                          title="Baixar PDF do Relatório Normal"
                        >
                          <FileDown size={14} /> PDF
                        </button>
                        {report.attachments && report.attachments.length > 0 && (
                          <button
                            type="button"
                            onClick={() => handleDownloadReportPhotos(report)}
                            disabled={downloadingReportId === report.id}
                            className="min-h-[40px] flex items-center gap-1.5 px-3 py-2 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-emerald-600 hover:text-white transition-all disabled:opacity-50 active-scale"
                            title={`Baixar ${report.attachments.length} foto(s) anexada(s)`}
                          >
                            {downloadingReportId === report.id ? (
                              <RefreshCw size={13} className="animate-spin" />
                            ) : (
                              <Download size={13} />
                            )}
                            Fotos ({report.attachments.length})
                          </button>
                        )}
                        {canManage(report) && onEdit && (
                          <button
                            type="button"
                            onClick={() => onEdit(report, report.locked && session.role !== 'ADMIN')}
                            className="min-w-[40px] min-h-[40px] flex items-center justify-center bg-slate-50 text-slate-600 hover:text-[#1d4ed8] hover:bg-blue-50 rounded-xl border border-slate-200 transition-all active-scale"
                            title="Editar Relatório"
                          >
                            <Edit3 size={15} />
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {session.role === 'ADMIN' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleToggleLock(report)}
                              className={`min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl border transition-all active-scale ${
                                report.locked
                                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                                  : 'bg-slate-50 text-slate-500 border-slate-200 hover:text-amber-600'
                              }`}
                              title={report.locked ? 'Desbloquear edição' : 'Bloquear período'}
                            >
                              {report.locked ? <Lock size={14} /> : <Unlock size={14} />}
                            </button>

                            {approvalStatus !== 'APROVADO' && (
                              <button
                                type="button"
                                onClick={() => handleApproveReport(report)}
                                className="min-h-[40px] px-3 py-2 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-emerald-600 hover:text-white transition-all active-scale"
                                title="Aprovar fechamento"
                              >
                                Aprovar
                              </button>
                            )}

                            {approvalStatus !== 'REJEITADO' && (
                              <button
                                type="button"
                                onClick={() => setRejectDialog({ report, reason: '' })}
                                className="min-h-[40px] px-3 py-2 bg-rose-50 text-rose-700 border border-rose-200 rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-rose-600 hover:text-white transition-all active-scale"
                                title="Solicitar ajustes"
                              >
                                Devolver
                              </button>
                            )}
                          </>
                        )}

                        {canManage(report) && (
                          <button
                            type="button"
                            onClick={() => handleDeleteReport(report.id)}
                            className="min-w-[40px] min-h-[40px] flex items-center justify-center bg-slate-50 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl border border-slate-200 transition-all active-scale"
                            title="Excluir Relatório (Mover para Lixeira)"
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* ABA 2: RELATÓRIO GERAL CONSOLIDADO (EXCLUSIVO DO ADMINISTRADOR)*/}
      {/* ============================================================== */}
      {activeTab === 'CONSOLIDATED_ADM' && session.role === 'ADMIN' && (
        <div className="space-y-4">
          {/* Caixa de Intervalo de Datas Customizado (Definir Período de Competência) */}
          <div className="bg-gradient-to-r from-blue-50 via-indigo-50/60 to-slate-50 p-4 sm:p-5 rounded-2xl border border-indigo-100 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-black uppercase tracking-wide text-slate-900 flex items-center gap-1.5">
                  <Sparkles size={14} className="text-[#1d4ed8]" /> Intervalo de Datas do Relatório Geral Consolidado
                </h4>
                <p className="text-[9px] text-slate-500 font-semibold mt-0.5">
                  Especifique a data inicial e final para calcular o fechamento da semana ou mês (ex: 26/10 a 02/11 para fechamento de Outubro).
                </p>
              </div>
              {(rangeStartDate || rangeEndDate) && (
                <button
                  type="button"
                  onClick={() => {
                    setRangeStartDate('');
                    setRangeEndDate('');
                  }}
                  className="text-[9px] font-black uppercase text-rose-600 bg-white border border-rose-200 px-3 py-1 rounded-xl hover:bg-rose-50 transition-all self-start"
                >
                  Limpar Intervalo (Usar Mês Selecionado)
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 bg-white px-3 py-2 rounded-xl border border-slate-200 shadow-2xs">
                <span className="text-[9px] font-black text-slate-500 uppercase">De:</span>
                <input
                  type="date"
                  value={rangeStartDate}
                  onChange={(e) => setRangeStartDate(e.target.value)}
                  className="text-xs font-black text-slate-800 bg-transparent outline-none cursor-pointer"
                />
              </div>

              <div className="flex items-center gap-2 bg-white px-3 py-2 rounded-xl border border-slate-200 shadow-2xs">
                <span className="text-[9px] font-black text-slate-500 uppercase">Até:</span>
                <input
                  type="date"
                  value={rangeEndDate}
                  onChange={(e) => setRangeEndDate(e.target.value)}
                  className="text-xs font-black text-slate-800 bg-transparent outline-none cursor-pointer"
                />
              </div>

              {/* Botões rápidos */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setRangeStartDate('2026-10-26');
                    setRangeEndDate('2026-11-02');
                  }}
                  className="text-[8.5px] font-black uppercase px-2.5 py-1.5 rounded-xl bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-50 transition-all shadow-2xs"
                >
                  Fechamento Outubro (26/10 a 02/11)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRangeStartDate('2026-10-01');
                    setRangeEndDate('2026-10-31');
                  }}
                  className="text-[8.5px] font-black uppercase px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 transition-all shadow-2xs"
                >
                  Outubro Completo (01/10 a 31/10)
                </button>
              </div>
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-xl p-2.5 text-[9px] text-amber-900 font-semibold flex items-center gap-2">
              <span className="font-black uppercase bg-amber-200 text-amber-950 px-1.5 py-0.5 rounded text-[8px]">
                Regra ADGU
              </span>
              <span>
                Todas as congregações encerram com saldo zerado (diferenças positivas alocadas em Outras Despesas). Apenas a <strong>SEDE</strong> mantém o saldo real positivo ou negativo.
              </span>
            </div>
          </div>

          <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span className="text-[11px] sm:text-[10px] font-black text-slate-600 uppercase tracking-wider leading-snug">
              Consolidação Geral: <span className="text-[#1d4ed8]">{competenceLabel}</span>
              {(rangeStartDate || rangeEndDate) && (
                <span className="block sm:inline sm:ml-2 text-indigo-700 font-bold">
                  (Período: {formatDateBR(rangeStartDate) || 'Início'} a {formatDateBR(rangeEndDate) || 'Fim'})
                </span>
              )}
            </span>

            <div className="grid grid-cols-2 sm:flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyConsolidatedText}
                className="min-h-[42px] sm:min-h-0 flex items-center justify-center gap-1.5 px-3 py-2 bg-blue-50 text-[#1d4ed8] border border-blue-200 rounded-xl text-[10px] sm:text-[9px] font-black uppercase tracking-wider hover:bg-blue-100 transition-all active-scale"
              >
                {copiedNotice ? <CheckCircle size={13} /> : <Copy size={13} />}
                {copiedNotice ? 'Copiado!' : 'Copiar Texto'}
              </button>

              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[42px] sm:min-h-0 flex items-center justify-center gap-1.5 px-3 py-2 bg-slate-900 text-white rounded-xl text-[10px] sm:text-[9px] font-black uppercase tracking-wider hover:bg-slate-800 transition-all shadow-sm active-scale"
              >
                <Printer size={13} /> Imprimir
              </button>

              <button
                type="button"
                onClick={handleDownloadConsolidatedPDF}
                className="col-span-2 sm:col-span-1 min-h-[44px] sm:min-h-0 flex items-center justify-center gap-1.5 px-4 py-2 bg-[#1d4ed8] text-white rounded-xl text-[10px] sm:text-[9px] font-black uppercase tracking-wider hover:bg-blue-800 transition-all shadow-sm active-scale"
              >
                <FileDown size={14} /> Baixar PDF Consolidado
              </button>
            </div>
          </div>

          {/* Renderização do Relatório Geral Consolidado */}
          <PrintableReportView
            report={consolidatedReport}
            settings={churchSettings}
            forceMode="CONSOLIDATED"
          />
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL DE VISUALIZAÇÃO DO RELATÓRIO NORMAL                      */}
      {/* ============================================================== */}
      {viewingReport && (
        <div className="fixed inset-0 z-[80] bg-slate-900/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl border border-slate-200 w-full max-w-4xl h-[94dvh] sm:h-auto sm:max-h-[92vh] flex flex-col overflow-hidden animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200">
            {/* Topo do Modal */}
            <div className="px-4 py-3.5 sm:px-6 sm:py-4 border-b border-slate-200 flex flex-col gap-3 bg-slate-50 shrink-0">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                    <span className="px-2 py-0.5 rounded-full bg-blue-100 text-[#1d4ed8] text-[9px] font-black uppercase tracking-wider">
                      Relatório Semanal
                    </span>
                    <span className="text-[10px] font-black text-slate-800 bg-white px-2 py-0.5 rounded border border-slate-200">
                      {viewingReport.date ? viewingReport.date.split('-').reverse().join('/') : 'N/D'}
                    </span>
                  </div>
                  <h3 className="text-sm font-black text-slate-900 uppercase truncate">
                    {viewingReport.institutionName}
                  </h3>
                  <p className="text-[10px] font-bold text-slate-500 uppercase truncate">
                    Comp. {viewingReport.competence || (viewingReport.date ? `${viewingReport.date.slice(5, 7)}/${viewingReport.date.slice(0, 4)}` : 'N/D')} • {viewingReport.reporterName}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setViewingReport(null)}
                  className="min-w-[40px] min-h-[40px] flex items-center justify-center bg-white border border-slate-200 hover:bg-slate-200 text-slate-600 rounded-xl transition-all shrink-0 active-scale"
                  aria-label="Fechar relatório"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopyNormalText(viewingReport)}
                  className="min-h-[40px] flex items-center justify-center gap-1.5 px-3 py-2 bg-blue-50 text-[#1d4ed8] border border-blue-200 rounded-xl text-[10px] font-black uppercase hover:bg-blue-100 transition-all active-scale"
                >
                  {copiedNotice ? <CheckCircle size={13} /> : <Copy size={13} />}
                  {copiedNotice ? 'Copiado' : 'Copiar'}
                </button>

                <button
                  type="button"
                  onClick={() => handleDownloadNormalPDF(viewingReport)}
                  className="min-h-[40px] flex items-center justify-center gap-1.5 px-3 py-2 bg-white text-slate-700 border border-slate-200 rounded-xl text-[10px] font-black uppercase hover:bg-slate-100 transition-all active-scale"
                >
                  <FileDown size={13} /> Baixar PDF
                </button>

                {viewingReport.attachments && viewingReport.attachments.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleDownloadReportPhotos(viewingReport)}
                    disabled={downloadingReportId === viewingReport.id}
                    className="min-h-[40px] flex items-center justify-center gap-1.5 px-3 py-2 bg-emerald-600 text-white rounded-xl text-[10px] font-black uppercase hover:bg-emerald-700 transition-all shadow-sm disabled:opacity-50 active-scale"
                    title="Baixar todas as fotos anexadas a este relatório"
                  >
                    {downloadingReportId === viewingReport.id ? (
                      <RefreshCw size={13} className="animate-spin" />
                    ) : (
                      <Download size={13} />
                    )}
                    Fotos ({viewingReport.attachments.length})
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => window.print()}
                  className="min-h-[40px] flex items-center justify-center gap-1.5 px-3 py-2 bg-[#1d4ed8] text-white rounded-xl text-[10px] font-black uppercase hover:bg-blue-800 transition-all active-scale"
                >
                  <Printer size={13} /> Imprimir
                </button>
              </div>
            </div>

            {/* Conteúdo do Relatório Normal no Modal */}
            <div className="flex-1 overflow-y-auto p-2.5 sm:p-6 bg-slate-100/60 space-y-4 sm:space-y-5 pb-safe">
              <PrintableReportView
                report={mapToNormalReportData(viewingReport)}
                settings={churchSettings}
                forceMode="NORMAL"
              />

              {/* Seção de Fotos Anexadas */}
              {viewingReport.attachments && viewingReport.attachments.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4 max-w-[210mm] mx-auto print:hidden">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <Camera size={16} className="text-[#1d4ed8]" />
                      <h4 className="text-xs font-black uppercase text-slate-800 tracking-wider">
                        Fotos e Comprovantes Anexados ({viewingReport.attachments.length})
                      </h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDownloadReportPhotos(viewingReport)}
                      disabled={downloadingReportId === viewingReport.id}
                      className="flex items-center justify-center gap-1.5 px-3 py-1.5 bg-[#1d4ed8] text-white rounded-xl text-[9px] font-black uppercase tracking-wider hover:bg-blue-800 transition-all shadow-sm active-scale disabled:opacity-50"
                    >
                      {downloadingReportId === viewingReport.id ? (
                        <RefreshCw size={12} className="animate-spin" />
                      ) : (
                        <Download size={12} />
                      )}
                      Baixar Todas as Fotos
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    {viewingReport.attachments.map((at, idx) => (
                      <div
                        key={idx}
                        className="relative rounded-2xl overflow-hidden aspect-square border border-slate-200 bg-slate-50 group hover:shadow-md transition-all"
                      >
                        <img
                          src={at.data}
                          alt={at.name || `Comprovante ${idx + 1}`}
                          onClick={() => setSelectedPhotoPreview(at)}
                          className="w-full h-full object-cover cursor-pointer hover:scale-105 transition-transform"
                        />
                        <button
                          type="button"
                          onClick={() => downloadAttachment(at, `comprovante_${idx + 1}.jpg`)}
                          title="Baixar esta foto"
                          className="absolute top-2 left-2 z-10 p-2 bg-slate-900/80 hover:bg-[#1d4ed8] text-white rounded-xl transition-all shadow-md active-scale"
                        >
                          <Download size={13} />
                        </button>
                        <div className="absolute inset-0 bg-slate-900/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2 pointer-events-none group-hover:pointer-events-auto">
                          <button
                            type="button"
                            onClick={() => setSelectedPhotoPreview(at)}
                            className="p-2 bg-white text-slate-800 rounded-lg hover:bg-slate-100 shadow-md"
                            title="Visualizar em tamanho real"
                          >
                            <Eye size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadAttachment(at, `comprovante_${idx + 1}.jpg`)}
                            className="px-2.5 py-1.5 bg-[#1d4ed8] text-white rounded-lg hover:bg-blue-800 shadow-md flex items-center gap-1 text-[9px] font-black uppercase"
                            title="Baixar Foto"
                          >
                            <Download size={12} /> Baixar
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Área invisível em tela, usada para acionar impressão nativa do navegador */}
      <div id="printable-report-area" className="hidden print:block w-full">
        {viewingReport ? (
          <PrintableReportView
            report={mapToNormalReportData(viewingReport)}
            settings={churchSettings}
            forceMode="NORMAL"
          />
        ) : (
          <PrintableReportView
            report={consolidatedReport}
            settings={churchSettings}
            forceMode={activeTab === 'CONSOLIDATED_ADM' ? 'CONSOLIDATED' : 'NORMAL'}
          />
        )}
      </div>

      {/* DIÁLOGO DE CONFIRMAÇÃO */}
      {confirmDialog && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl border border-slate-100 space-y-4 animate-in zoom-in-95">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-amber-50 rounded-2xl text-amber-600">
                <AlertTriangle size={22} />
              </div>
              <h3 className="text-base font-black text-slate-900 uppercase">
                {confirmDialog.title}
              </h3>
            </div>
            <p className="text-xs text-slate-600 font-medium leading-relaxed">
              {confirmDialog.message}
            </p>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={confirmDialog.onCancel}
                className="px-4 py-2.5 bg-slate-100 text-slate-700 rounded-xl text-xs font-black uppercase tracking-wider hover:bg-slate-200 transition-all"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmDialog.onConfirm}
                className="px-4 py-2.5 bg-[#1d4ed8] text-white rounded-xl text-xs font-black uppercase tracking-wider hover:bg-blue-800 transition-all shadow-sm"
              >
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DIÁLOGO DE REJEIÇÃO / AJUSTE */}
      {rejectDialog && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl border border-slate-100 space-y-4 animate-in zoom-in-95">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-rose-50 rounded-2xl text-rose-600">
                <AlertCircle size={22} />
              </div>
              <div>
                <h3 className="text-base font-black text-slate-900 uppercase">
                  Solicitar Ajustes no Relatório
                </h3>
                <p className="text-[10px] font-bold text-slate-500 uppercase">
                  {rejectDialog.report.institutionName}
                </p>
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-[9px] font-black text-slate-500 uppercase tracking-wider">
                Motivo / Instruções de Correção:
              </label>
              <textarea
                value={rejectDialog.reason}
                onChange={(e) =>
                  setRejectDialog((prev) => (prev ? { ...prev, reason: e.target.value } : null))
                }
                placeholder="Informe as correções necessárias que o tesoureiro deve fazer..."
                rows={3}
                className="w-full p-3 bg-slate-50 border border-slate-200 rounded-2xl text-xs outline-none focus:border-[#1d4ed8]"
              />
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setRejectDialog(null)}
                className="px-4 py-2.5 bg-slate-100 text-slate-700 rounded-xl text-xs font-black uppercase hover:bg-slate-200 transition-all"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmRejectReport}
                className="px-4 py-2.5 bg-rose-600 text-white rounded-xl text-xs font-black uppercase hover:bg-rose-700 transition-all shadow-sm"
              >
                Enviar Devolução
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Pré-visualização da Foto em Alta Resolução */}
      {selectedPhotoPreview && (
        <div className="fixed inset-0 z-[100] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-3xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl animate-in zoom-in-95">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2 truncate">
                <Camera size={16} className="text-[#1d4ed8] shrink-0" />
                <span className="text-xs font-black text-slate-800 uppercase truncate">
                  {selectedPhotoPreview.name || 'Foto do Comprovante'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadAttachment(selectedPhotoPreview, 'comprovante.jpg')}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-[#1d4ed8] text-white rounded-xl text-[9px] font-black uppercase tracking-wider hover:bg-blue-800 transition-all shadow-sm active-scale"
                >
                  <Download size={13} /> Baixar Foto
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPhotoPreview(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200 rounded-xl transition-all"
                >
                  <X size={18} />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-4 bg-slate-900/5 flex items-center justify-center min-h-[300px]">
              <img
                src={selectedPhotoPreview.data}
                alt={selectedPhotoPreview.name || 'Comprovante'}
                className="max-h-[75vh] max-w-full object-contain rounded-xl shadow-md"
              />
            </div>
          </div>
        </div>
      )}

      {/* Modal para Alterar Competência do Relatório (1-Click) */}
      {editingCompetenceReport && (
        <div className="fixed inset-0 z-[110] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl p-6 max-w-md w-full border border-slate-100 shadow-2xl space-y-4 animate-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2 text-indigo-700 font-black uppercase text-xs">
                <Sparkles size={16} /> Alterar Mês de Competência
              </div>
              <button
                type="button"
                onClick={() => setEditingCompetenceReport(null)}
                className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-400 hover:text-slate-700"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-1.5 text-xs bg-slate-50 p-3.5 rounded-2xl border border-slate-100">
              <p className="font-bold text-slate-700">
                Congregação: <strong className="text-slate-900">{editingCompetenceReport.institutionName}</strong>
              </p>
              <p className="font-bold text-slate-700">
                Data do Relatório: <strong className="text-slate-900">{formatDateBR(editingCompetenceReport.date)}</strong>
              </p>
              <p className="text-[10px] text-slate-500 font-semibold">
                Competência atual: <span className="font-black text-indigo-700">{editingCompetenceReport.competence || getCompetenceFromDate(editingCompetenceReport.date)}</span>
              </p>
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-black uppercase text-slate-600 block">
                Selecione o Mês a que este relatório pertence:
              </label>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={newCompetenceInput.split('/')[0] || currentComp.split('/')[0]}
                  onChange={(e) => {
                    const m = e.target.value;
                    const y = newCompetenceInput.split('/')[1] || String(now.getFullYear());
                    setNewCompetenceInput(`${m}/${y}`);
                  }}
                  className="bg-white border border-slate-200 rounded-xl p-2.5 text-xs font-black text-slate-900 outline-none focus:border-indigo-600"
                >
                  <option value="01">01 - Janeiro</option>
                  <option value="02">02 - Fevereiro</option>
                  <option value="03">03 - Março</option>
                  <option value="04">04 - Abril</option>
                  <option value="05">05 - Maio</option>
                  <option value="06">06 - Junho</option>
                  <option value="07">07 - Julho</option>
                  <option value="08">08 - Agosto</option>
                  <option value="09">09 - Setembro</option>
                  <option value="10">10 - Outubro</option>
                  <option value="11">11 - Novembro</option>
                  <option value="12">12 - Dezembro</option>
                </select>
                <select
                  value={newCompetenceInput.split('/')[1] || String(now.getFullYear())}
                  onChange={(e) => {
                    const y = e.target.value;
                    const m = newCompetenceInput.split('/')[0] || currentComp.split('/')[0];
                    setNewCompetenceInput(`${m}/${y}`);
                  }}
                  className="bg-white border border-slate-200 rounded-xl p-2.5 text-xs font-black text-slate-900 outline-none focus:border-indigo-600"
                >
                  {Array.from(
                    new Set([
                      String(now.getFullYear() - 1),
                      String(now.getFullYear()),
                      String(now.getFullYear() + 1),
                      newCompetenceInput.split('/')[1] || String(now.getFullYear()),
                    ])
                  )
                    .sort()
                    .map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                </select>
              </div>

              <div className="flex items-center gap-1.5 pt-1 flex-wrap">
                <button
                  type="button"
                  onClick={() => setNewCompetenceInput(currentComp)}
                  className={`text-[8px] font-black uppercase px-2 py-1 rounded-lg border transition-all ${
                    newCompetenceInput === currentComp
                      ? 'bg-indigo-600 text-white border-indigo-700'
                      : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'
                  }`}
                >
                  {currentCompMonthName}/{now.getFullYear()} (Mês Atual)
                </button>
                <button
                  type="button"
                  onClick={() => setNewCompetenceInput(previousComp)}
                  className={`text-[8px] font-black uppercase px-2 py-1 rounded-lg border transition-all ${
                    newCompetenceInput === previousComp
                      ? 'bg-indigo-600 text-white border-indigo-700'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {previousCompMonthName}/{prevDate.getFullYear()} (Anterior)
                </button>
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingCompetenceReport(null)}
                className="flex-1 py-3 bg-slate-100 text-slate-700 rounded-xl text-[9px] font-black uppercase tracking-wider hover:bg-slate-200 transition-all"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isSavingCompetence}
                onClick={() =>
                  handleUpdateCompetence(editingCompetenceReport.id, newCompetenceInput)
                }
                className="flex-1 py-3 bg-[#1d4ed8] text-white rounded-xl text-[9px] font-black uppercase tracking-wider hover:bg-blue-800 transition-all flex items-center justify-center gap-1.5 shadow-md active-scale"
              >
                {isSavingCompetence ? (
                  <RefreshCw className="animate-spin" size={14} />
                ) : (
                  <CheckCircle size={14} />
                )}
                Salvar Competência
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Visualização do Consolidado Mensal da Congregação (Juntando Semanas) */}
      {viewingCongregationConsolidated && (
        <div className="fixed inset-0 z-[80] bg-slate-950/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-5 animate-in fade-in duration-200">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl max-w-4xl w-full h-[94dvh] sm:h-auto sm:max-h-[92vh] flex flex-col overflow-hidden shadow-2xl animate-in slide-in-from-bottom-4 sm:zoom-in-95">
            <div className="px-4 py-3.5 sm:px-6 sm:py-4 border-b border-slate-200 flex flex-col gap-3 bg-slate-50 shrink-0">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0">
                  <Church size={18} className="text-[#1d4ed8] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <h3 className="text-xs sm:text-sm font-black text-slate-900 uppercase truncate">
                      Consolidado: {congregationMonthConsolidated.institutionName}
                    </h3>
                    <p className="text-[10px] text-slate-500 font-bold">
                      {competenceLabel} • {congregationMonthConsolidated.weeklyReportsCount} relatório(s) semanal(is)
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingCongregationConsolidated(false)}
                  className="min-w-[40px] min-h-[40px] flex items-center justify-center bg-white border border-slate-200 text-slate-600 hover:bg-slate-200 rounded-xl transition-all shrink-0 active-scale"
                  aria-label="Fechar consolidado"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="grid grid-cols-2 sm:flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadCongregationConsolidatedPDF}
                  className="min-h-[42px] flex items-center justify-center gap-1.5 px-3.5 py-2 bg-[#1d4ed8] text-white rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-blue-800 transition-all shadow-sm active-scale"
                >
                  <FileDown size={14} /> Baixar PDF
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="min-h-[42px] flex items-center justify-center gap-1.5 px-3.5 py-2 bg-slate-900 text-white rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-slate-800 transition-all shadow-sm active-scale"
                >
                  <Printer size={14} /> Imprimir
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-2.5 sm:p-6 bg-slate-100/50 pb-safe">
              <PrintableReportView
                report={convertCongregationConsolidatedToOfficialReport(congregationMonthConsolidated, churchSettings)}
                settings={churchSettings}
                forceMode="NORMAL"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
