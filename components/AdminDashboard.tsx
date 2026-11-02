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
} from 'lucide-react';
import {
  buildOfficialReportPDF,
  consolidateFinancialData,
  formatConsolidatedReportText,
  getDefaultLogoDataUrl,
  getCompetenceFromDate,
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
        const allDates: string[] = [];
        for (const r of repData || []) {
          const comp = r.competence || (r.date ? r.date.slice(0, 7) : '');
          if (comp && !r.deletedAt) allDates.push(comp.replace('/', '-'));
        }
        const sortedCompetences = Array.from(new Set(allDates.filter(Boolean))).sort().reverse();
        const currentComp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        if (sortedCompetences.length > 0 && !sortedCompetences.includes(currentComp)) {
          const [latestYear, latestMonth] = sortedCompetences[0].split('-');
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

  const consolidatedReport = useMemo(() => {
    return consolidateFinancialData({
      reports: filteredReports,
      transactions: filteredTransactions,
      competenceLabel,
      startDate: filterMode === 'CUSTOM_DATES' ? customStartDate : undefined,
      endDate: filterMode === 'CUSTOM_DATES' ? customEndDate : undefined,
      settings: churchSettings,
      users,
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
    const doc = buildOfficialReportPDF(consolidatedReport, settings);
    const safeComp = competenceLabel.replace(/[^a-zA-Z0-9_-]/g, '_');
    doc.save(`ADGU_Relatorio_Geral_Consolidado_${safeComp}.pdf`);
  };

  const handlePrint = () => {
    window.print();
  };

  const handleCopyText = async () => {
    try {
      const text = formatConsolidatedReportText(consolidatedReport);
      await navigator.clipboard.writeText(text);
      setCopiedNotice(true);
      setTimeout(() => setCopiedNotice(false), 3000);
    } catch (e) {
      console.error('Erro ao copiar texto:', e);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-500 pb-10 print:space-y-0 print:pb-0">
      {/* Área Exclusiva de Impressão Nativa */}
      <div id="printable-report-area" className="hidden print:block w-full">
        <PrintableReportView report={consolidatedReport} settings={churchSettings} forceMode="CONSOLIDATED" />
      </div>

      {/* Barra de Controle e Seleção de Competência / Período (Oculta na Impressão) */}
      <div className="bg-white p-5 sm:p-6 rounded-[2rem] border border-slate-200/80 shadow-sm flex flex-col gap-4 print:hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg sm:text-xl font-black text-[#0f172a] uppercase tracking-tight">
              Relatório Financeiro Geral Consolidado (ADM)
            </h2>
            <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mt-0.5">
              Consolida todas as congregações (Taquara, Inconã, Sede, etc.) com regra ministerial de saldo zerado
            </p>
          </div>

          {/* Toggle Modo: Competência Mensal vs Período de Datas */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl self-start md:self-auto">
            <button
              type="button"
              onClick={() => setFilterMode('COMPETENCE')}
              className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all ${
                filterMode === 'COMPETENCE'
                  ? 'bg-white text-[#1d4ed8] shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Mês de Competência
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('CUSTOM_DATES')}
              className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all ${
                filterMode === 'CUSTOM_DATES'
                  ? 'bg-white text-[#1d4ed8] shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Período por Datas
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2.5">
            {filterMode === 'COMPETENCE' ? (
              /* Seletor de Competência (Mês/Ano) */
              <div className="flex items-center gap-2 bg-slate-50 px-3.5 py-2.5 rounded-xl border border-slate-200">
                <CalendarIcon size={15} className="text-[#1d4ed8]" />
                <span className="text-[9px] font-black uppercase tracking-widest text-slate-500">
                  Competência:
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
                  className="bg-transparent text-[11px] font-black uppercase text-slate-900 outline-none cursor-pointer"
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
                      className="bg-transparent text-[11px] font-black uppercase text-slate-900 outline-none cursor-pointer"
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
              <div className="flex flex-wrap items-center gap-2 bg-slate-50 p-2 rounded-xl border border-slate-200">
                <div className="flex items-center gap-1.5 px-2">
                  <span className="text-[9px] font-black uppercase tracking-wider text-slate-500">
                    De:
                  </span>
                  <input
                    type="date"
                    value={customStartDate}
                    onChange={(e) => setCustomStartDate(e.target.value)}
                    className="bg-white px-2 py-1 border border-slate-300 rounded text-xs font-bold text-slate-900 outline-none focus:border-blue-500"
                  />
                </div>
                <div className="flex items-center gap-1.5 px-2">
                  <span className="text-[9px] font-black uppercase tracking-wider text-slate-500">
                    Até:
                  </span>
                  <input
                    type="date"
                    value={customEndDate}
                    onChange={(e) => setCustomEndDate(e.target.value)}
                    className="bg-white px-2 py-1 border border-slate-300 rounded text-xs font-bold text-slate-900 outline-none focus:border-blue-500"
                  />
                </div>
                <div className="flex items-center gap-1.5 px-2">
                  <span className="text-[9px] font-black uppercase tracking-wider text-slate-500">
                    Título / Mês Ref.:
                  </span>
                  <input
                    type="text"
                    value={customCompetenceTitle}
                    onChange={(e) => setCustomCompetenceTitle(e.target.value)}
                    placeholder="Ex: OUTUBRO/2026"
                    className="bg-white px-2 py-1 border border-slate-300 rounded text-xs font-black uppercase text-slate-900 outline-none focus:border-blue-500 w-32"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Botões de Ação */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={loadData}
              className="p-2.5 bg-slate-50 text-slate-600 rounded-xl border border-slate-200 hover:text-[#1d4ed8] hover:bg-blue-50 transition-all"
              title="Sincronizar Dados"
            >
              <RefreshCw size={16} className={loading ? 'animate-spin text-[#1d4ed8]' : ''} />
            </button>

            <button
              type="button"
              onClick={handleCopyText}
              className="flex items-center gap-2 px-4 py-2.5 bg-blue-50 text-[#1d4ed8] border border-blue-200 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-blue-100 transition-all"
            >
              {copiedNotice ? <CheckCircle size={15} /> : <Copy size={15} />}
              {copiedNotice ? 'Copiado!' : 'Copiar Texto'}
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="flex items-center gap-2 px-4 py-2.5 bg-slate-900 text-white rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-slate-800 transition-all shadow-sm"
            >
              <Printer size={15} /> Imprimir
            </button>

            <button
              type="button"
              onClick={handleExportPDF}
              className="flex items-center gap-2 px-5 py-2.5 bg-[#1d4ed8] text-white rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-blue-800 transition-all shadow-sm"
            >
              <FileDown size={15} /> Baixar PDF
            </button>
          </div>
        </div>
      </div>

      {/* Resultado Final: SOMENTE O RELATÓRIO GERAL CONSOLIDADO */}
      <div className="print:hidden">
        <PrintableReportView report={consolidatedReport} settings={churchSettings} forceMode="CONSOLIDATED" />
      </div>
    </div>
  );
};
