import React, { useState, useEffect, useMemo } from 'react';
import { DailyTransaction, FinancialReport, UserAccount, UserSession } from '../types';
import { getReports, getSettings, getTransactions, getUsers } from '../services/storageService';
import {
  Calendar as CalendarIcon,
  CheckCircle,
  Copy,
  FileDown,
  Printer,
  RefreshCw,
  Building2,
  Church,
  Layers,
  ArrowLeft,
  Eye,
  TrendingUp,
  TrendingDown,
  Sparkles,
} from 'lucide-react';
import {
  buildOfficialReportPDF,
  consolidateFinancialData,
  consolidateCongregationMonth,
  convertCongregationConsolidatedToOfficialReport,
  formatConsolidatedReportText,
  formatNormalReportText,
  getDefaultLogoDataUrl,
  getCompetenceFromDate,
  formatBRL,
  formatDateBR,
  DEFAULT_CONGREGATIONS,
} from '../services/reportPdfService';
import { PrintableReportView } from './PrintableReportView';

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

export const AdminDashboard: React.FC<{ session: UserSession }> = () => {
  const now = new Date();
  const [reports, setReports] = useState<FinancialReport[]>([]);
  const [transactions, setTransactions] = useState<DailyTransaction[]>([]);
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [churchSettings, setChurchSettings] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  // Tabs: Relatório Geral (Todas as congregações juntas) vs Consolidado de Cada Congregação (juntar semanas)
  const [dashboardTab, setDashboardTab] = useState<'GENERAL' | 'CONGREGATIONS'>('GENERAL');
  const [selectedCongregation, setSelectedCongregation] = useState<string>('ALL');

  const [selectedMonth, setSelectedMonth] = useState<string>(
    String(now.getMonth() + 1).padStart(2, '0')
  );
  const [selectedYear, setSelectedYear] = useState<string>(String(now.getFullYear()));
  const [consolidateAllMonths, setConsolidateAllMonths] = useState<boolean>(false);
  const [filterMode, setFilterMode] = useState<'COMPETENCE' | 'CUSTOM_DATES'>('COMPETENCE');
  const [customStartDate, setCustomStartDate] = useState<string>(() => {
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}-01`;
  });
  const [customEndDate, setCustomEndDate] = useState<string>(() => {
    return now.toISOString().slice(0, 10);
  });
  const [customCompetenceTitle, setCustomCompetenceTitle] = useState<string>(() => {
    const m = String(now.getMonth() + 1).padStart(2, '0');
    return `${m}/${now.getFullYear()}`;
  });
  const [hasAutoSelectedCompetence, setHasAutoSelectedCompetence] = useState<boolean>(false);
  const [copiedNotice, setCopiedNotice] = useState<boolean>(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [repData, txData, settingsData, usersData] = await Promise.all([
        getReports(),
        getTransactions(),
        getSettings(),
        getUsers(),
      ]);
      setReports(repData || []);
      setTransactions(txData || []);
      setChurchSettings(settingsData || null);
      setUsers(usersData || []);

      if (!hasAutoSelectedCompetence) {
        // Collect competences normalized as YYYY-MM for correct chronological sorting
        const sortedYmSet = new Set<string>();
        for (const r of repData || []) {
          if (r.deletedAt) continue;
          const comp = r.competence || (r.date ? getCompetenceFromDate(r.date) : '');
          if (comp && comp.includes('/')) {
            const [m, y] = comp.split('/');
            if (m && y) sortedYmSet.add(`${y}-${m.padStart(2, '0')}`);
          }
        }
        const sortedYm = Array.from(sortedYmSet).sort().reverse();
        const currentYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        if (sortedYm.length > 0 && !sortedYm.includes(currentYm)) {
          const [latestYear, latestMonth] = sortedYm[0].split('-');
          if (latestYear && latestMonth) {
            setSelectedYear(latestYear);
            setSelectedMonth(latestMonth);
            setCustomCompetenceTitle(`${latestMonth}/${latestYear}`);
          }
        }
        setHasAutoSelectedCompetence(true);
      }
    } catch (err) {
      console.error('Erro ao carregar dados para consolidação:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const handleUpdate = () => loadData();
    window.addEventListener('reports-updated', handleUpdate);
    window.addEventListener('transactions-updated', handleUpdate);
    window.addEventListener('settings-updated', handleUpdate);
    return () => {
      window.removeEventListener('reports-updated', handleUpdate);
      window.removeEventListener('transactions-updated', handleUpdate);
      window.removeEventListener('settings-updated', handleUpdate);
    };
  }, []);

  const availableYears = useMemo(() => {
    const yrs = new Set<string>([String(now.getFullYear()), selectedYear]);
    reports.forEach((r) => {
      if (r.competence && r.competence.includes('/')) {
        yrs.add(r.competence.split('/')[1]);
      } else if (r.date) {
        yrs.add(r.date.slice(0, 4));
      }
    });
    transactions.forEach((t) => {
      if (t.date) yrs.add(t.date.slice(0, 4));
    });
    return Array.from(yrs).filter(Boolean).sort().reverse();
  }, [reports, transactions, selectedYear]);

  const competenceLabel = useMemo(() => {
    if (filterMode === 'CUSTOM_DATES') {
      return customCompetenceTitle.trim().toUpperCase() || 'PERÍODO PERSONALIZADO';
    }
    if (consolidateAllMonths) return 'TODAS AS COMPETÊNCIAS';
    return `${selectedMonth}/${selectedYear}`;
  }, [filterMode, customCompetenceTitle, consolidateAllMonths, selectedMonth, selectedYear]);

  // Filtered reports for the selected competence or date range
  const filteredReports = useMemo(() => {
    if (filterMode === 'CUSTOM_DATES') {
      return reports.filter((r) => {
        if (r.deletedAt) return false;
        const rDate = (r.date || '').slice(0, 10);
        if (customStartDate && rDate && rDate < customStartDate) return false;
        if (customEndDate && rDate && rDate > customEndDate) return false;
        return true;
      });
    }
    if (consolidateAllMonths) return reports.filter((r) => !r.deletedAt);
    const targetComp = `${selectedMonth}/${selectedYear}`;
    return reports.filter(
      (r) => !r.deletedAt && (r.competence || getCompetenceFromDate(r.date)) === targetComp
    );
  }, [reports, filterMode, customStartDate, customEndDate, consolidateAllMonths, selectedMonth, selectedYear]);

  const filteredTransactions = useMemo(() => {
    if (filterMode === 'CUSTOM_DATES') {
      return transactions.filter((t) => {
        if ((t as any).deletedAt || t.status === 'AGENDADO') return false;
        const tDate = (t.date || '').slice(0, 10);
        if (customStartDate && tDate && tDate < customStartDate) return false;
        if (customEndDate && tDate && tDate > customEndDate) return false;
        return true;
      });
    }
    if (consolidateAllMonths) {
      return transactions.filter((t) => !(t as any).deletedAt && t.status !== 'AGENDADO');
    }
    const targetComp = `${selectedMonth}/${selectedYear}`;
    return transactions.filter(
      (t) =>
        !(t as any).deletedAt &&
        t.status !== 'AGENDADO' &&
        getCompetenceFromDate(t.date) === targetComp
    );
  }, [transactions, filterMode, customStartDate, customEndDate, consolidateAllMonths, selectedMonth, selectedYear]);

  // List of distinct congregations that have reports in the selected period (plus defaults)
  const availableCongregations = useMemo(() => {
    const setInst = new Set<string>();
    for (const r of filteredReports) {
      if (r.institutionName && !r.deletedAt) {
        setInst.add(r.institutionName.trim());
      }
    }
    for (const def of DEFAULT_CONGREGATIONS) {
      setInst.add(def);
    }
    return Array.from(setInst).sort((a, b) => {
      const aIsSede = a.toUpperCase().includes('SEDE');
      const bIsSede = b.toUpperCase().includes('SEDE');
      if (aIsSede && !bIsSede) return -1;
      if (!aIsSede && bIsSede) return 1;
      return a.localeCompare(b);
    });
  }, [filteredReports]);

  // Consolidations of EACH congregation (joining weeks of the month)
  const congregationConsolidations = useMemo(() => {
    return availableCongregations.map((instName) => {
      const congResult = consolidateCongregationMonth({
        reports: filteredReports,
        institutionName: instName,
        competence: competenceLabel,
        startDate: filterMode === 'CUSTOM_DATES' ? customStartDate : undefined,
        endDate: filterMode === 'CUSTOM_DATES' ? customEndDate : undefined,
        settings: churchSettings,
        users,
        applyZeroing: true,
      });
      return congResult;
    });
  }, [availableCongregations, filteredReports, competenceLabel, filterMode, customStartDate, customEndDate, churchSettings, users]);

  // Selected congregation result when viewing a specific church
  const activeCongregationResult = useMemo(() => {
    if (selectedCongregation === 'ALL') return null;
    return (
      congregationConsolidations.find((c) => c.institutionName.toLowerCase() === selectedCongregation.toLowerCase()) ||
      consolidateCongregationMonth({
        reports: filteredReports,
        institutionName: selectedCongregation,
        competence: competenceLabel,
        startDate: filterMode === 'CUSTOM_DATES' ? customStartDate : undefined,
        endDate: filterMode === 'CUSTOM_DATES' ? customEndDate : undefined,
        settings: churchSettings,
        users,
        applyZeroing: true,
      })
    );
  }, [selectedCongregation, congregationConsolidations, filteredReports, competenceLabel, filterMode, customStartDate, customEndDate, churchSettings, users]);

  // Relatório Geral (Todas as congregações juntas em um só relatório)
  const generalConsolidatedReport = useMemo(() => {
    return consolidateFinancialData({
      reports: filteredReports,
      transactions: filteredTransactions,
      competenceLabel,
      startDate: filterMode === 'CUSTOM_DATES' ? customStartDate : undefined,
      endDate: filterMode === 'CUSTOM_DATES' ? customEndDate : undefined,
      settings: churchSettings,
      users,
      applyCongregationZeroing: true,
    });
  }, [
    filteredReports,
    filteredTransactions,
    competenceLabel,
    filterMode,
    customStartDate,
    customEndDate,
    churchSettings,
    users,
  ]);

  const handleExportPDF = async () => {
    const [settings] = await Promise.all([getSettings(), getDefaultLogoDataUrl()]);
    if (dashboardTab === 'GENERAL') {
      const doc = buildOfficialReportPDF(generalConsolidatedReport, settings);
      const safeComp = competenceLabel.replace(/[^a-zA-Z0-9_-]/g, '_');
      doc.save(`ADGU_Relatorio_Geral_Consolidado_${safeComp}.pdf`);
    } else if (activeCongregationResult) {
      const officialData = convertCongregationConsolidatedToOfficialReport(activeCongregationResult, settings);
      const doc = buildOfficialReportPDF(officialData, settings);
      const safeUnit = activeCongregationResult.institutionName.replace(/[^a-zA-Z0-9_-]/g, '_');
      const safeComp = competenceLabel.replace(/[^a-zA-Z0-9_-]/g, '_');
      doc.save(`ADGU_Consolidado_${safeUnit}_${safeComp}.pdf`);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const handleCopyText = async () => {
    try {
      if (dashboardTab === 'GENERAL') {
        const text = formatConsolidatedReportText(generalConsolidatedReport);
        await navigator.clipboard.writeText(text);
      } else if (activeCongregationResult) {
        const officialData = convertCongregationConsolidatedToOfficialReport(activeCongregationResult, churchSettings);
        const text = formatNormalReportText(officialData, churchSettings);
        await navigator.clipboard.writeText(text);
      }
      setCopiedNotice(true);
      setTimeout(() => setCopiedNotice(false), 3000);
    } catch (e) {
      console.error('Erro ao copiar texto:', e);
    }
  };

  const totalCongregationsWithReports = useMemo(() => {
    return congregationConsolidations.filter((c) => c.weeklyReportsCount > 0).length;
  }, [congregationConsolidations]);

  const totalAggregatedRevenue = useMemo(() => {
    return congregationConsolidations.reduce((sum, c) => sum + c.totalRevenue, 0);
  }, [congregationConsolidations]);

  const totalAggregatedExpenses = useMemo(() => {
    return congregationConsolidations.reduce((sum, c) => sum + c.totalExpenses, 0);
  }, [congregationConsolidations]);

  const totalAggregatedZeroing = useMemo(() => {
    return congregationConsolidations.reduce((sum, c) => sum + c.zeroingAdjustment, 0);
  }, [congregationConsolidations]);

  return (
    <div className="space-y-6 animate-in fade-in duration-500 pb-10 print:space-y-0 print:pb-0">
      {/* Área Exclusiva de Impressão Nativa */}
      <div id="printable-report-area" className="hidden print:block w-full">
        {dashboardTab === 'GENERAL' ? (
          <PrintableReportView report={generalConsolidatedReport} settings={churchSettings} forceMode="CONSOLIDATED" />
        ) : activeCongregationResult ? (
          <PrintableReportView
            report={convertCongregationConsolidatedToOfficialReport(activeCongregationResult, churchSettings)}
            settings={churchSettings}
            forceMode="NORMAL"
          />
        ) : (
          <PrintableReportView report={generalConsolidatedReport} settings={churchSettings} forceMode="CONSOLIDATED" />
        )}
      </div>

      {/* Barra de Controle e Seleção de Abas Principais (Oculta na Impressão) */}
      <div className="bg-white p-4 sm:p-6 rounded-2xl sm:rounded-[2rem] border border-slate-200/80 shadow-sm flex flex-col gap-4 sm:gap-5 print:hidden">
        {/* Seletor de Modo Principal: Relatório Geral vs Consolidado de Cada Congregação */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 sm:gap-4 border-b border-slate-100 pb-4">
          <div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[9.5px] sm:text-[10px] font-black uppercase text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-full border border-blue-200">
                Painel ADM
              </span>
              <span className="text-[9.5px] sm:text-[10px] font-black uppercase text-amber-800 bg-amber-50 px-2.5 py-0.5 rounded-full border border-amber-200">
                Regra de Zeramento
              </span>
            </div>
            <h1 className="text-lg sm:text-2xl font-black text-slate-900 uppercase tracking-tight mt-1.5 flex items-center gap-2">
              <Layers className="text-[#1d4ed8] shrink-0" size={20} />
              <span>Gestão de Relatórios</span>
            </h1>
            <p className="text-xs text-slate-500 mt-0.5 leading-snug">
              Escolha entre o relatório geral unificado ou o consolidado mensal de cada congregação.
            </p>
          </div>

          {/* Abas Alternadoras no Topo */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex items-center gap-1.5 bg-slate-100 p-1.5 rounded-2xl w-full lg:w-auto border border-slate-200">
            <button
              type="button"
              onClick={() => {
                setDashboardTab('GENERAL');
                setSelectedCongregation('ALL');
              }}
              className={`min-h-[44px] flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl text-[11px] sm:text-xs font-black uppercase tracking-wider transition-all active-scale ${
                dashboardTab === 'GENERAL'
                  ? 'bg-[#1d4ed8] text-white shadow-md shadow-blue-200'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
              }`}
            >
              <Building2 size={16} className="shrink-0" />
              <span className="truncate">1. Relatório Geral</span>
            </button>

            <button
              type="button"
              onClick={() => setDashboardTab('CONGREGATIONS')}
              className={`min-h-[44px] flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl text-[11px] sm:text-xs font-black uppercase tracking-wider transition-all active-scale ${
                dashboardTab === 'CONGREGATIONS'
                  ? 'bg-[#1d4ed8] text-white shadow-md shadow-blue-200'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
              }`}
            >
              <Church size={16} className="shrink-0" />
              <span className="truncate">2. Por Congregação</span>
            </button>
          </div>
        </div>

        {/* Linha de Filtros: Competência / Período e Congregação */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 sm:gap-4">
          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3">
            {/* Toggle Modo: Competência Mensal vs Período de Datas */}
            <div className="grid grid-cols-2 sm:flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setFilterMode('COMPETENCE')}
                className={`min-h-[40px] px-3 py-2 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all ${
                  filterMode === 'COMPETENCE'
                    ? 'bg-white text-[#1d4ed8] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Competência
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('CUSTOM_DATES')}
                className={`min-h-[40px] px-3 py-2 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all ${
                  filterMode === 'CUSTOM_DATES'
                    ? 'bg-white text-[#1d4ed8] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Por Datas
              </button>
            </div>

            {filterMode === 'COMPETENCE' ? (
              /* Seletor de Competência (Mês/Ano) */
              <div className="min-h-[44px] flex items-center gap-2 bg-slate-50 px-3.5 py-2 rounded-xl border border-slate-200">
                <CalendarIcon size={15} className="text-[#1d4ed8] shrink-0" />
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 shrink-0">
                  Mês:
                </span>
                <select
                  value={consolidateAllMonths ? 'ALL' : selectedMonth}
                  onChange={(e) => {
                    if (e.target.value === 'ALL') {
                      setConsolidateAllMonths(true);
                    } else {
                      setConsolidateAllMonths(false);
                      setSelectedMonth(e.target.value);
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

                {!consolidateAllMonths && (
                  <>
                    <span className="text-slate-300 font-bold">/</span>
                    <select
                      value={selectedYear}
                      onChange={(e) => setSelectedYear(e.target.value)}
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
            ) : (
              /* Seletor por Período de Datas Personalizado */
              <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 w-9 sm:w-auto">
                    De:
                  </span>
                  <input
                    type="date"
                    value={customStartDate}
                    onChange={(e) => setCustomStartDate(e.target.value)}
                    className="flex-1 sm:flex-none min-h-[40px] bg-white px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-bold text-slate-900 outline-none focus:border-blue-500"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 w-9 sm:w-auto">
                    Até:
                  </span>
                  <input
                    type="date"
                    value={customEndDate}
                    onChange={(e) => setCustomEndDate(e.target.value)}
                    className="flex-1 sm:flex-none min-h-[40px] bg-white px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-bold text-slate-900 outline-none focus:border-blue-500"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 w-9 sm:w-auto">
                    Ref.:
                  </span>
                  <input
                    type="text"
                    value={customCompetenceTitle}
                    onChange={(e) => setCustomCompetenceTitle(e.target.value)}
                    placeholder="Ex: OUTUBRO/2026"
                    className="flex-1 sm:w-36 min-h-[40px] bg-white px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs font-black uppercase text-slate-900 outline-none focus:border-blue-500"
                  />
                </div>
              </div>
            )}

            {/* Se estiver na aba de cada congregação, permite escolher diretamente a congregação */}
            {dashboardTab === 'CONGREGATIONS' && (
              <div className="min-h-[44px] flex items-center gap-2 bg-slate-50 px-3.5 py-2 rounded-xl border border-slate-200">
                <Church size={15} className="text-[#1d4ed8] shrink-0" />
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 shrink-0">
                  Igreja:
                </span>
                <select
                  value={selectedCongregation}
                  onChange={(e) => setSelectedCongregation(e.target.value)}
                  className="flex-1 bg-transparent text-xs font-black uppercase text-slate-900 outline-none cursor-pointer sm:max-w-[200px] truncate"
                >
                  <option value="ALL">Todas as Congregações</option>
                  {availableCongregations.map((inst) => (
                    <option key={inst} value={inst}>
                      {inst}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Botões de Ação */}
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
            {dashboardTab === 'CONGREGATIONS' && selectedCongregation !== 'ALL' && (
              <button
                type="button"
                onClick={() => setSelectedCongregation('ALL')}
                className="col-span-2 sm:col-span-1 min-h-[44px] flex items-center justify-center gap-1.5 px-3 py-2 bg-slate-100 text-slate-700 rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-slate-200 transition-all active-scale"
              >
                <ArrowLeft size={14} /> Voltar à Lista
              </button>
            )}

            <button
              type="button"
              onClick={loadData}
              className="min-h-[44px] flex items-center justify-center gap-2 px-3 py-2 bg-slate-50 text-slate-700 rounded-xl border border-slate-200 hover:text-[#1d4ed8] hover:bg-blue-50 text-[10px] font-black uppercase tracking-wider transition-all active-scale"
              title="Sincronizar Dados"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin text-[#1d4ed8]' : ''} />
              <span className="sm:hidden">Atualizar</span>
            </button>

            <button
              type="button"
              onClick={handleCopyText}
              className="min-h-[44px] flex items-center justify-center gap-1.5 px-3.5 py-2 bg-blue-50 text-[#1d4ed8] border border-blue-200 rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-blue-100 transition-all active-scale"
            >
              {copiedNotice ? <CheckCircle size={15} /> : <Copy size={15} />}
              {copiedNotice ? 'Copiado!' : 'Copiar'}
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="min-h-[44px] flex items-center justify-center gap-1.5 px-4 py-2 bg-slate-900 text-white rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-slate-800 transition-all shadow-sm active-scale"
            >
              <Printer size={15} /> Imprimir
            </button>

            <button
              type="button"
              onClick={handleExportPDF}
              className="min-h-[44px] flex items-center justify-center gap-1.5 px-4 py-2 bg-[#1d4ed8] text-white rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-blue-800 transition-all shadow-sm active-scale"
            >
              <FileDown size={15} /> Baixar PDF
            </button>
          </div>
        </div>
      </div>

      {/* CONTEÚDO PRINCIPAL: ABA 1 OU ABA 2 */}
      {dashboardTab === 'GENERAL' ? (
        /* ABA 1: RELATÓRIO GERAL (TODAS AS CONGREGAÇÕES EM UM SÓ) */
        <div className="space-y-4 print:hidden">
          <div className="bg-blue-50/70 border border-blue-200 p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-[10px] font-black text-blue-900 uppercase tracking-wider block">
                Relatório Geral Consolidado do Ministério ADGU • Competência: {competenceLabel}
              </span>
              <p className="text-xs text-blue-800 mt-0.5">
                Somando todas as ofertas e despesas de todas as congregações (Taquara, Inconã, Sede, Novo Oriente, Presidente Vargas, Campos Belos, etc.). As congregações encerram com saldo zerado (diferença positiva transferida para Outras Despesas). A Sede não zera e define o resultado final.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDashboardTab('CONGREGATIONS')}
              className="px-3.5 py-2 bg-white text-blue-700 font-black text-[10px] uppercase tracking-wider rounded-xl border border-blue-300 hover:bg-blue-100 shrink-0 self-start sm:self-auto"
            >
              Ver Consolidado Individual de Cada Igreja →
            </button>
          </div>

          <PrintableReportView report={generalConsolidatedReport} settings={churchSettings} forceMode="CONSOLIDATED" />
        </div>
      ) : (
        /* ABA 2: CONSOLIDADO DE CADA CONGREGAÇÃO (JUNTANDO AS SEMANAS) */
        <div className="space-y-6 print:hidden">
          {selectedCongregation === 'ALL' ? (
            /* VISÃO GERAL DE TODAS AS CONGREGAÇÕES CONSOLIDADAS */
            <div className="space-y-6">
              {/* Cards de Métricas Gerais do Mês */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
                <div className="bg-white p-3.5 sm:p-5 rounded-2xl border border-slate-200 shadow-xs">
                  <span className="text-[9px] font-black text-slate-500 uppercase tracking-widest block">
                    Igrejas no Mês
                  </span>
                  <span className="text-lg sm:text-2xl font-black text-slate-900 mt-1 block tabular-nums">
                    {totalCongregationsWithReports}
                  </span>
                  <span className="text-[10px] text-slate-400 block truncate">com relatórios em {competenceLabel}</span>
                </div>

                <div className="bg-white p-3.5 sm:p-5 rounded-2xl border border-slate-200 shadow-xs">
                  <span className="text-[9px] font-black text-blue-700 uppercase tracking-widest block">
                    Entradas Somadas
                  </span>
                  <span className="text-base sm:text-2xl font-black text-[#1d4ed8] mt-1 block tabular-nums">
                    {formatBRL(totalAggregatedRevenue)}
                  </span>
                  <span className="text-[10px] text-blue-500">Dízimos e Ofertas</span>
                </div>

                <div className="bg-white p-3.5 sm:p-5 rounded-2xl border border-slate-200 shadow-xs">
                  <span className="text-[9px] font-black text-rose-700 uppercase tracking-widest block">
                    Saídas Somadas
                  </span>
                  <span className="text-base sm:text-2xl font-black text-rose-600 mt-1 block tabular-nums">
                    {formatBRL(totalAggregatedExpenses)}
                  </span>
                  <span className="text-[10px] text-rose-400">Despesas + 20%</span>
                </div>

                <div className="bg-white p-3.5 sm:p-5 rounded-2xl border border-slate-200 shadow-xs">
                  <span className="text-[9px] font-black text-amber-800 uppercase tracking-widest block">
                    Zerado p/ Sede
                  </span>
                  <span className="text-base sm:text-2xl font-black text-amber-700 mt-1 block tabular-nums">
                    {formatBRL(totalAggregatedZeroing)}
                  </span>
                  <span className="text-[10px] text-amber-600 truncate block">Zeramento congregações</span>
                </div>
              </div>

              {/* Grid de Cards de Cada Congregação */}
              <div>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-3 px-1">
                  <h3 className="text-xs sm:text-sm font-black text-slate-900 uppercase tracking-wide flex items-center gap-2">
                    <Church size={18} className="text-[#1d4ed8] shrink-0" />
                    Consolidado Mensal ({competenceLabel})
                  </h3>
                  <span className="text-[10px] text-slate-500 font-bold">
                    Toque em "Ver Consolidado" para abrir a folha oficial
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {congregationConsolidations.map((cong) => {
                    const hasReports = cong.weeklyReportsCount > 0;
                    return (
                      <div
                        key={cong.institutionName}
                        className={`bg-white p-5 rounded-2xl border transition-all flex flex-col justify-between ${
                          cong.isSede
                            ? 'border-blue-400 ring-2 ring-blue-100 shadow-sm'
                            : hasReports
                            ? 'border-slate-200 shadow-xs hover:border-blue-300'
                            : 'border-slate-200/60 opacity-60 bg-slate-50/50'
                        }`}
                      >
                        <div>
                          {/* Topo do Card */}
                          <div className="flex items-start justify-between gap-2 mb-2">
                            <div>
                              <span
                                className={`text-[8.5px] font-black uppercase px-2 py-0.5 rounded-full ${
                                  cong.isSede
                                    ? 'bg-blue-600 text-white'
                                    : 'bg-slate-100 text-slate-700'
                                }`}
                              >
                                {cong.isSede ? 'SEDE ADMINISTRATIVA' : 'CONGREGAÇÃO'}
                              </span>
                              <h4 className="text-sm font-black text-slate-900 uppercase mt-1 leading-snug">
                                {cong.institutionName}
                              </h4>
                            </div>

                            {/* Badge de Status */}
                            <span
                              className={`text-[8px] font-black uppercase px-2 py-0.5 rounded ${
                                cong.status === 'SUPERÁVIT (SEDE)'
                                  ? 'bg-blue-100 text-blue-800'
                                  : cong.status === 'DÉFICIT (SEDE)' || cong.status === 'DÉFICIT'
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              {cong.status}
                            </span>
                          </div>

                          {/* Semanas Juntadas */}
                          <div className="text-[10px] text-slate-500 mb-3 bg-slate-50 p-2 rounded-xl">
                            {hasReports ? (
                              <>
                                <span className="font-black text-slate-800">
                                  {cong.weeklyReportsCount} relatório{cong.weeklyReportsCount !== 1 ? 's' : ''} semanal{cong.weeklyReportsCount !== 1 ? 'is' : ''} juntado{cong.weeklyReportsCount !== 1 ? 's' : ''}
                                </span>
                                {cong.weeklyDates.length > 0 && (
                                  <span className="block text-[9px] text-slate-400 mt-0.5 truncate">
                                    {cong.weeklyDates.join(' • ')}
                                  </span>
                                )}
                              </>
                            ) : (
                              <span className="italic text-slate-400">Nenhum relatório enviado para {competenceLabel}</span>
                            )}
                          </div>

                          {/* Linhas de Valores */}
                          <div className="space-y-1.5 text-xs mb-4">
                            <div className="flex justify-between text-slate-600">
                              <span>Total de Entradas:</span>
                              <span className="font-mono font-bold text-slate-900">{formatBRL(cong.totalRevenue)}</span>
                            </div>
                            <div className="flex justify-between text-slate-600">
                              <span>Total de Saídas:</span>
                              <span className="font-mono font-bold text-slate-900">{formatBRL(cong.totalExpenses)}</span>
                            </div>
                            {cong.zeroingAdjustment > 0 && (
                              <div className="flex justify-between text-amber-700 bg-amber-50 px-2 py-0.5 rounded">
                                <span className="text-[10px] font-bold">Zeramento p/ Sede:</span>
                                <span className="font-mono font-bold">{formatBRL(cong.zeroingAdjustment)}</span>
                              </div>
                            )}
                            <div className="flex justify-between pt-1.5 border-t border-slate-100 font-bold">
                              <span className="text-slate-800">Saldo Final:</span>
                              <span
                                className={`font-mono font-black ${
                                  cong.finalBalance < 0
                                    ? 'text-rose-600'
                                    : cong.isSede
                                    ? 'text-blue-700'
                                    : 'text-slate-800'
                                }`}
                              >
                                {formatBRL(cong.finalBalance)}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Botão de Ação do Card */}
                        <div className="pt-2 border-t border-slate-100 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedCongregation(cong.institutionName)}
                            className="flex-1 min-h-[44px] py-2.5 bg-blue-50 hover:bg-[#1d4ed8] text-[#1d4ed8] hover:text-white rounded-xl text-[11px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all active-scale"
                          >
                            <Eye size={14} /> Ver Consolidado
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            /* VISUALIZAÇÃO DO CONSOLIDADO DE UMA CONGREGAÇÃO ESPECÍFICA */
            activeCongregationResult && (
              <div className="space-y-4">
                <div className="bg-slate-50 border border-slate-200 p-3.5 sm:p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start sm:items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setSelectedCongregation('ALL')}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-white text-slate-700 rounded-xl border border-slate-200 hover:bg-slate-100 transition-all shrink-0 active-scale"
                      title="Voltar à lista de congregações"
                    >
                      <ArrowLeft size={18} />
                    </button>
                    <div className="min-w-0">
                      <span className="text-[9.5px] font-black uppercase text-blue-700 bg-blue-100/70 px-2.5 py-0.5 rounded-full">
                        Consolidado Mensal
                      </span>
                      <h2 className="text-sm sm:text-lg font-black text-slate-900 uppercase mt-1 leading-snug">
                        {activeCongregationResult.institutionName} • {competenceLabel}
                      </h2>
                      <p className="text-xs text-slate-500">
                        Juntando {activeCongregationResult.weeklyReportsCount} relatório(s) semanal(is) do mês.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 sm:flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyText}
                      className="min-h-[44px] flex items-center justify-center gap-1.5 px-3 py-2 bg-white text-slate-700 border border-slate-200 rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-slate-100 transition-all active-scale"
                    >
                      {copiedNotice ? <CheckCircle size={14} /> : <Copy size={14} />}
                      {copiedNotice ? 'Copiado' : 'Copiar'}
                    </button>
                    <button
                      type="button"
                      onClick={handlePrint}
                      className="min-h-[44px] flex items-center justify-center gap-1.5 px-3 py-2 bg-slate-900 text-white rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-slate-800 transition-all shadow-sm active-scale"
                    >
                      <Printer size={14} /> Imprimir
                    </button>
                    <button
                      type="button"
                      onClick={handleExportPDF}
                      className="min-h-[44px] flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 bg-[#1d4ed8] text-white rounded-xl text-[10px] font-black uppercase tracking-wider hover:bg-blue-800 transition-all shadow-sm active-scale"
                    >
                      <FileDown size={14} /> PDF
                    </button>
                  </div>
                </div>

                {/* Exibição da Folha Oficial Formatada */}
                <PrintableReportView
                  report={convertCongregationConsolidatedToOfficialReport(activeCongregationResult, churchSettings)}
                  settings={churchSettings}
                  forceMode="NORMAL"
                />
              </div>
            )
          )}
        </div>
      )}
    </div>
  );
};
