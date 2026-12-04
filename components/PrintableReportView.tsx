import React from 'react';
import {
  ConsolidatedReportResult,
  formatBRL,
  formatDateBR,
  getCompetenceFromDate,
  isSedeTransferRevenue,
  OfficialReportPDFData,
  SystemSettings,
  isReportExemptFromDiscount,
  getPastorForInstitution,
  getSignaturesForInstitution,
} from '../services/reportPdfService';
import { Logo } from './Logo';

interface PrintableReportViewProps {
  report: OfficialReportPDFData | ConsolidatedReportResult;
  settings?: Partial<SystemSettings> | null;
  className?: string;
  forceMode?: 'NORMAL' | 'CONSOLIDATED';
}

const DottedRow: React.FC<{
  label: string;
  value: number;
  bold?: boolean;
  highlight?: 'blue' | 'negative' | 'positive' | 'default';
  badge?: string;
}> = ({ label, value, bold = false, highlight = 'default', badge }) => {
  const valueClass =
    highlight === 'negative'
      ? 'text-rose-700 font-black'
      : highlight === 'positive'
      ? 'text-emerald-700 font-black'
      : highlight === 'blue'
      ? 'text-[#1d4ed8] font-black'
      : bold
      ? 'text-[#0f172a] font-black'
      : 'text-[#0f172a] font-bold';

  return (
    <div className="flex items-start sm:items-baseline print:items-baseline justify-between gap-3 sm:gap-2 py-2.5 sm:py-1 print:py-1 text-xs sm:text-xs print:text-[10px] leading-snug">
      <div className="flex flex-col sm:flex-row sm:items-center print:flex-row print:items-center gap-0.5 sm:gap-1.5 flex-1 sm:flex-none min-w-0 sm:max-w-[68%] print:max-w-[68%]">
        <span
          className={`uppercase tracking-wide break-words ${
            bold ? 'font-black text-[#0f172a]' : 'font-semibold text-[#1e293b]'
          }`}
        >
          {label}
        </span>
        {badge && (
          <span className="text-[9px] sm:text-[8px] font-bold sm:font-black uppercase sm:px-1.5 sm:py-0.5 sm:rounded text-emerald-700 sm:bg-emerald-100 sm:text-emerald-800 print:bg-emerald-100 print:text-emerald-800 print:px-1.5 print:py-0.5 print:rounded print:border print:border-emerald-600 shrink-0">
            {badge}
          </span>
        )}
      </div>
      <span
        className="hidden sm:block print:block flex-1 mx-2 border-b-2 border-dotted border-slate-300 print:border-slate-400 min-w-[12px]"
        aria-hidden="true"
      />
      <span className={`shrink-0 whitespace-nowrap tabular-nums font-mono text-right ${valueClass}`}>
        {formatBRL(value)}
      </span>
    </div>
  );
};

export const PrintableReportView: React.FC<PrintableReportViewProps> = ({
  report,
  settings,
  className = '',
  forceMode,
}) => {
  const isConsolidated =
    forceMode === 'CONSOLIDATED' ||
    (forceMode !== 'NORMAL' && 'revenueItems' in report && 'surplusOrDeficit' in report);

  const institutionTitle = (
    settings?.institutionName ||
    ('institutionTitle' in report ? report.institutionTitle : '') ||
    'ASSEMBLEIA DE DEUS GERAÇÃO UNIDA'
  ).toUpperCase();

  const cnpj =
    settings?.cnpj ||
    ('cnpj' in report ? report.cnpj : '') ||
    '49.386.673/0001-10';

  const targetInstitution = ('institutionName' in report ? (report as any).institutionName : '') || '';
  const sigScopeInstitution = isConsolidated ? 'ADGU SEDE' : targetInstitution || institutionTitle;
  const congSigs = getSignaturesForInstitution(sigScopeInstitution, settings);

  const pastorInfo = getPastorForInstitution(sigScopeInstitution, settings);
  const pastorNameDisplay = pastorInfo.pastorName;
  const pastorRoleDisplay = pastorInfo.pastorRole;

  const president =
    congSigs.pastorName ||
    settings?.president ||
    settings?.pastorName ||
    ('president' in report ? (report as any).president : '') ||
    'Pr. Antônio Chaves Crus';

  const treasurerName =
    ('reporterName' in report ? (report as any).reporterName : '') ||
    congSigs.treasurerName ||
    settings?.treasurerName ||
    'TESOUREIRO RESPONSÁVEL';
  const treasurerRole = congSigs.treasurerRole || settings?.treasurerRole || 'Tesoureiro Local';
  const pastorRole = congSigs.pastorRole || settings?.pastorRole || 'Pastor Presidente';
  const treasurerSig = congSigs.treasurerSignature || '';
  const pastorSig = congSigs.pastorSignature || '';

  // -------------------------------------------------------------
  // MODO 1: RELATÓRIO GERAL CONSOLIDADO (EXCLUSIVO DO ADMINISTRADOR)
  // Com RECEITA, DESPESAS e RESUMO: SUPERÁVIT OU DÉFICIT
  // -------------------------------------------------------------
  if (isConsolidated) {
    const data = report as ConsolidatedReportResult;
    return (
      <div
        className={`bg-white text-[#0f172a] font-sans border border-slate-200 rounded-2xl shadow-sm overflow-hidden max-w-[210mm] mx-auto print:border-0 print:shadow-none print:rounded-none print:max-w-none print:w-full ${className}`}
      >
        {/* Cabeçalho do Relatório Geral Consolidado */}
        <div className="bg-[#f8fafc] border-b border-slate-200 px-4 py-4 sm:px-8 sm:py-5 print:px-4 print:py-3 space-y-3 sm:space-y-0 sm:flex sm:items-center sm:gap-5 print:flex print:items-center print:gap-5">
          <div className="flex items-center gap-3 sm:contents print:contents">
            {settings?.logo ? (
              <img
                src={settings.logo}
                alt="Logo"
                className="w-11 h-11 sm:w-14 sm:h-14 object-contain shrink-0"
              />
            ) : (
              <Logo size="sm" className="w-11 h-11 sm:w-14 sm:h-14 shrink-0" />
            )}
            <div className="min-w-0 sm:hidden print:hidden">
              <p className="text-[10px] font-black text-[#1d4ed8] uppercase tracking-wider">
                Relatório Geral Consolidado (ADM)
              </p>
              <h2 className="text-sm font-black text-[#0f172a] uppercase tracking-tight leading-snug">
                {institutionTitle}
              </h2>
            </div>
          </div>

          <div className="space-y-0.5 min-w-0 flex-1">
            <h2 className="hidden sm:block print:block text-base font-black text-[#0f172a] uppercase tracking-tight leading-snug">
              {institutionTitle}
            </h2>
            <div className="hidden sm:inline-block print:inline-block bg-blue-100 text-[#1d4ed8] text-[9px] font-black uppercase px-2 py-0.5 rounded tracking-wider mb-0.5">
              RELATÓRIO FINANCEIRO GERAL CONSOLIDADO (ADM)
            </div>

            {/* Mobile unboxed 2-col metadata */}
            <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 pt-2.5 border-t border-slate-200/80 sm:hidden print:hidden">
              <div>
                <span className="block text-[9px] font-bold uppercase text-slate-400">Competência</span>
                <span className="block text-xs font-black text-[#1d4ed8] uppercase truncate">{data.competence}</span>
              </div>
              <div>
                <span className="block text-[9px] font-bold uppercase text-slate-400">CNPJ</span>
                <span className="block text-xs font-bold text-slate-800 tabular-nums">{cnpj}</span>
              </div>
              <div className="col-span-2">
                <span className="block text-[9px] font-bold uppercase text-slate-400">Pr. Presidente</span>
                <span className="block text-xs font-bold text-slate-900 uppercase">{president}</span>
              </div>
              {data.dateRangeLabel && (
                <div className="col-span-2">
                  <span className="block text-[9px] font-bold uppercase text-slate-400">Período</span>
                  <span className="block text-xs font-bold text-slate-800">{data.dateRangeLabel}</span>
                </div>
              )}
            </div>

            {/* Desktop & Print metadata */}
            <div className="hidden sm:block print:block space-y-0.5">
              <p className="text-[11px] font-bold text-slate-700 uppercase leading-snug">
                CNPJ: <span className="font-black text-slate-900">{cnpj}</span>
              </p>
              <p className="text-[11px] font-bold text-slate-700 uppercase leading-snug">
                PR. PRESIDENTE:{' '}
                <span className="font-black text-slate-900">{president}</span>
              </p>
              <p className="text-[11px] font-black text-[#1d4ed8] uppercase leading-snug pt-0.5 flex flex-wrap gap-x-2">
                <span>COMPETÊNCIA: {data.competence}</span>
                {data.dateRangeLabel && (
                  <span className="font-bold text-slate-600">• PERÍODO: {data.dateRangeLabel}</span>
                )}
              </p>
            </div>
          </div>
        </div>

        {/* Resumo Rápido Mobile (Consolidado) */}
        <div className="grid grid-cols-3 divide-x divide-slate-200 bg-white border-b border-slate-200 sm:hidden print:hidden">
          <div className="px-2 py-2.5 text-center min-w-0">
            <span className="block text-[9px] font-black uppercase text-slate-400">Receita</span>
            <span className="block text-xs font-black text-emerald-700 tabular-nums truncate mt-0.5">
              {formatBRL(data.totalRevenue)}
            </span>
          </div>
          <div className="px-2 py-2.5 text-center min-w-0">
            <span className="block text-[9px] font-black uppercase text-slate-400">Despesa</span>
            <span className="block text-xs font-black text-rose-600 tabular-nums truncate mt-0.5">
              {formatBRL(data.totalExpense)}
            </span>
          </div>
          <div className="px-2 py-2.5 text-center min-w-0">
            <span className="block text-[9px] font-black uppercase text-slate-400">Resultado</span>
            <span
              className={`block text-xs font-black tabular-nums truncate mt-0.5 ${
                data.surplusOrDeficit < 0 ? 'text-rose-700' : 'text-[#1d4ed8]'
              }`}
            >
              {formatBRL(data.surplusOrDeficit)}
            </span>
          </div>
        </div>

        {/* Corpo do Relatório Geral */}
        <div className="px-4 py-4 sm:px-8 sm:py-6 space-y-5 sm:space-y-6 print:px-4 print:py-4 print:space-y-4">
          {/* RECEITA */}
          <div>
            <div className="bg-[#1d4ed8] text-white px-3.5 py-1.5 rounded-lg mb-2.5">
              <h3 className="text-xs font-black uppercase tracking-widest">RECEITA</h3>
            </div>
            <div className="divide-y divide-slate-100/80 px-1">
              {data.revenueItems.map((item) => (
                <DottedRow key={item.label} label={item.label} value={item.value} />
              ))}
            </div>
          </div>

          {/* DESPESAS */}
          <div>
            <div className="bg-[#1d4ed8] text-white px-3.5 py-1.5 rounded-lg mb-2.5">
              <h3 className="text-xs font-black uppercase tracking-widest">DESPESAS</h3>
            </div>
            <div className="divide-y divide-slate-100/80 px-1">
              {data.expenseItems.map((item) => (
                <DottedRow key={item.label} label={item.label} value={item.value} />
              ))}
            </div>
          </div>

          {/* RESUMO DO ADM */}
          <div>
            <div className="bg-[#1d4ed8] text-white px-3.5 py-1.5 rounded-lg mb-2.5">
              <h3 className="text-xs font-black uppercase tracking-widest">RESUMO FINANCEIRO GERAL</h3>
            </div>
            <div className="bg-blue-50/50 border border-blue-100 rounded-xl px-3.5 py-2.5 sm:px-4 sm:py-3 divide-y divide-blue-100/70 sm:divide-y-0 sm:space-y-1.5 print:bg-transparent print:border-slate-300">
              <DottedRow
                label="RECEITA TOTAL"
                value={data.totalRevenue}
                bold
                highlight="blue"
              />
              <DottedRow
                label="DESPESA TOTAL"
                value={data.totalExpense}
                bold
                highlight="default"
              />
              <DottedRow
                label="SUPERÁVIT OU DÉFICIT"
                value={data.surplusOrDeficit}
                bold
                highlight={data.surplusOrDeficit < 0 ? 'negative' : 'blue'}
              />
            </div>
          </div>

          {/* DEMONSTRATIVO POR UNIDADE / REGRA MINISTERIAL ADGU DE ZERAMENTO */}
          {data.congregationSummaries && data.congregationSummaries.length > 0 && (
            <div>
              <div className="bg-[#1d4ed8] text-white px-3.5 py-2 rounded-lg mb-2 flex flex-wrap justify-between items-center gap-1.5">
                <h3 className="text-[11px] sm:text-xs font-black uppercase tracking-widest">
                  DEMONSTRATIVO POR UNIDADE (REGRA DE ZERAMENTO)
                </h3>
                <span className="text-[8.5px] sm:text-[9px] bg-blue-900/80 text-blue-100 px-2 py-0.5 rounded font-black uppercase tracking-wider">
                  Sede Define o Resultado
                </span>
              </div>
              <p className="text-[10px] text-slate-500 italic mb-2.5 px-1">
                Todas as congregações encerram com saldo zerado (diferença positiva transferida para Outras Despesas). A Sede não zera e define o resultado final do Ministério.
              </p>

              {/* Mobile Stacked Cards (< 640px, hidden on print) */}
              <div className="sm:hidden print:hidden space-y-2.5">
                {data.congregationSummaries.map((c) => (
                  <div
                    key={c.institutionName}
                    className={`rounded-xl border p-3 space-y-2 ${
                      c.isSede
                        ? 'bg-blue-50/80 border-blue-300'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black text-slate-900 uppercase truncate">
                        {c.institutionName}
                      </span>
                      {c.isSede ? (
                        <span className="text-[8px] bg-blue-600 text-white px-2 py-0.5 rounded font-black uppercase shrink-0">
                          SEDE
                        </span>
                      ) : c.finalBalance === 0 ? (
                        <span className="text-[8px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded font-bold uppercase shrink-0">
                          ZERADO
                        </span>
                      ) : (
                        <span className="text-[8px] bg-rose-100 text-rose-700 px-2 py-0.5 rounded font-bold uppercase shrink-0">
                          DÉFICIT
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] pt-1 border-t border-slate-200/70">
                      <div className="flex justify-between gap-1">
                        <span className="text-slate-500 font-semibold">Entradas</span>
                        <span className="font-mono font-bold text-slate-800 tabular-nums">{formatBRL(c.totalRevenue)}</span>
                      </div>
                      <div className="flex justify-between gap-1">
                        <span className="text-slate-500 font-semibold">Saídas</span>
                        <span className="font-mono font-bold text-slate-800 tabular-nums">{formatBRL(c.totalExpense)}</span>
                      </div>
                      <div className="flex justify-between gap-1">
                        <span className="text-slate-500 font-semibold">Zeram.</span>
                        <span className="font-mono font-bold text-amber-700 tabular-nums">
                          {c.zeroingAdjustment > 0 ? formatBRL(c.zeroingAdjustment) : '—'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-1">
                        <span className="text-slate-600 font-bold">Saldo</span>
                        <span
                          className={`font-mono font-black tabular-nums ${
                            c.finalBalance < 0
                              ? 'text-rose-700'
                              : c.isSede
                              ? 'text-blue-700'
                              : 'text-slate-900'
                          }`}
                        >
                          {formatBRL(c.finalBalance)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop & Print Table (>= 640px or print) */}
              <div className="hidden sm:block print:block border border-slate-200 rounded-xl overflow-hidden text-xs">
                <div className="bg-slate-100 font-black text-slate-700 grid grid-cols-12 px-3 py-2 text-[10px] uppercase">
                  <div className="col-span-4 sm:col-span-5">Unidade / Congregação</div>
                  <div className="col-span-2 text-right">Entradas</div>
                  <div className="col-span-2 text-right">Saídas</div>
                  <div className="col-span-2 text-right">Zeramento</div>
                  <div className="col-span-2 sm:col-span-1 text-right">Saldo Final</div>
                </div>
                <div className="divide-y divide-slate-100">
                  {data.congregationSummaries.map((c) => (
                    <div
                      key={c.institutionName}
                      className={`grid grid-cols-12 px-3 py-2 items-center text-[11px] ${
                        c.isSede ? 'bg-blue-50/80 font-bold ring-1 ring-inset ring-blue-200' : ''
                      }`}
                    >
                      <div className="col-span-4 sm:col-span-5 flex items-center gap-1.5 truncate">
                        <span className="font-bold text-slate-900 truncate">{c.institutionName}</span>
                        {c.isSede ? (
                          <span className="text-[8px] bg-blue-600 text-white px-1.5 py-0.5 rounded font-black uppercase shrink-0">
                            SEDE (DEFINE RESULTADO)
                          </span>
                        ) : c.finalBalance === 0 ? (
                          <span className="text-[8px] bg-slate-100 text-slate-600 px-1 py-0.5 rounded font-bold uppercase shrink-0">
                            ZERADO
                          </span>
                        ) : (
                          <span className="text-[8px] bg-rose-100 text-rose-700 px-1 py-0.5 rounded font-bold uppercase shrink-0">
                            DÉFICIT
                          </span>
                        )}
                      </div>
                      <div className="col-span-2 text-right font-mono tabular-nums text-slate-700">
                        {formatBRL(c.totalRevenue)}
                      </div>
                      <div className="col-span-2 text-right font-mono tabular-nums text-slate-700">
                        {formatBRL(c.totalExpense)}
                      </div>
                      <div className="col-span-2 text-right font-mono tabular-nums text-amber-700">
                        {c.zeroingAdjustment > 0 ? formatBRL(c.zeroingAdjustment) : '—'}
                      </div>
                      <div
                        className={`col-span-2 sm:col-span-1 text-right font-mono tabular-nums font-black ${
                          c.finalBalance < 0
                            ? 'text-rose-700'
                            : c.isSede
                            ? 'text-blue-700'
                            : 'text-slate-800'
                        }`}
                      >
                        {formatBRL(c.finalBalance)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              {data.totalZeroingAdjustment && data.totalZeroingAdjustment > 0 ? (
                <p className="text-[10px] text-amber-800 font-medium italic mt-1.5 px-2 bg-amber-50/60 py-1.5 rounded-lg">
                  * Total de {formatBRL(data.totalZeroingAdjustment)} em diferenças positivas de congregações incorporado em "Outras Despesas Ministeriais" para zeramento contábil.
                </p>
              ) : null}
            </div>
          )}

          {/* Assinaturas */}
          <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-6 sm:gap-10 pt-5 sm:pt-6 px-2 sm:px-4 print:pt-5">
            <div className="text-center">
              <div className="h-14 flex items-center justify-center">
                {treasurerSig ? (
                  <img src={treasurerSig} className="max-h-full object-contain" alt="Assinatura Tesoureiro" />
                ) : null}
              </div>
              <div className="border-t border-slate-400 pt-1.5">
                <p className="text-[10px] font-black text-[#0f172a] uppercase leading-tight">
                  {(settings?.treasurerName || 'TESOUREIRO GERAL').toUpperCase()}
                </p>
                <p className="text-[9px] text-slate-500 leading-tight">
                  {settings?.treasurerRole || 'Tesouraria Geral'}
                </p>
              </div>
            </div>
            <div className="text-center">
              <div className="h-14 flex items-center justify-center">
                {pastorSig ? (
                  <img src={pastorSig} className="max-h-full object-contain" alt="Assinatura Pastor" />
                ) : null}
              </div>
              <div className="border-t border-slate-400 pt-1.5">
                <p className="text-[10px] font-black text-[#0f172a] uppercase leading-tight">
                  {president.toUpperCase()}
                </p>
                <p className="text-[9px] text-slate-500 leading-tight">{pastorRole}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // MODO 2: RELATÓRIO NORMAL (INDIVIDUAL DAS CONGREGAÇÕES)
  // Modelo padrão da igreja com ENTRADAS, SAÍDAS, SALDO ANTERIOR,
  // SALDO GU e SALDO ATUAL (SOBRA PARA O PRÓXIMO MÊS)
  // -------------------------------------------------------------
  const normData = report as OfficialReportPDFData;
  const unitName = (normData.institutionName || 'CONGREGAÇÃO LOCAL').toUpperCase();
  const rawDate = normData.reportDate || normData.dateLabel || '';
  const dateFormatted = formatDateBR(rawDate) || 'N/D';
  const competence = normData.competence || getCompetenceFromDate(rawDate) || normData.dateLabel || 'COMPETÊNCIA ATUAL';
  const totalSaidas =
    (normData.sedeExpense || 0) +
    (normData.prebendaExpense || 0) +
    (normData.totalFixedExpenses || 0);

  return (
    <div
      className={`bg-white text-[#0f172a] font-sans border border-slate-200 rounded-2xl shadow-sm overflow-hidden max-w-[210mm] mx-auto print:border-0 print:shadow-none print:rounded-none print:max-w-none print:w-full ${className}`}
    >
      {/* Cabeçalho do Relatório Normal */}
      <div className="bg-[#f8fafc] border-b border-slate-200 px-4 py-4 sm:px-8 sm:py-5 print:px-4 print:py-3 space-y-3 sm:space-y-0 sm:flex sm:items-center sm:gap-5 print:flex print:items-center print:gap-5">
        <div className="flex items-center gap-3 sm:contents print:contents">
          {settings?.logo ? (
            <img
              src={settings.logo}
              alt="Logo"
              className="w-11 h-11 sm:w-14 sm:h-14 object-contain shrink-0"
            />
          ) : (
            <Logo size="sm" className="w-11 h-11 sm:w-14 sm:h-14 shrink-0" />
          )}
          <div className="min-w-0 flex-1 sm:hidden print:hidden">
            <p className="text-[10px] font-black text-[#1d4ed8] uppercase tracking-wider">
              {normData.isMonthlyConsolidated
                ? 'Consolidado da Congregação'
                : isReportExemptFromDiscount(report as any) || report.noDiscount
                ? 'Relatório Financeiro Mensal'
                : 'Relatório Financeiro Semanal'}
              {normData.isMonthlyConsolidated && normData.weeklyCount !== undefined
                ? ` · ${normData.weeklyCount} sem.`
                : ''}
            </p>
            <h2 className="text-sm font-black text-[#0f172a] uppercase tracking-tight leading-snug">
              {unitName}
            </h2>
            <p className="text-[10px] font-bold text-slate-500 uppercase truncate">
              {institutionTitle}
            </p>
          </div>
        </div>

        {/* Mobile unboxed 2-col metadata */}
        <div className="grid grid-cols-2 gap-x-3 gap-y-2 pt-2.5 border-t border-slate-200/80 sm:hidden print:hidden">
          <div>
            <span className="block text-[9px] font-bold uppercase text-slate-400">Data</span>
            <span className="block text-xs font-black text-slate-900 tabular-nums">{dateFormatted}</span>
          </div>
          <div>
            <span className="block text-[9px] font-bold uppercase text-slate-400">Competência</span>
            <span className="block text-xs font-black text-[#1d4ed8] tabular-nums">{competence}</span>
          </div>
          <div>
            <span className="block text-[9px] font-bold uppercase text-slate-400">Tesoureiro</span>
            <span className="block text-xs font-bold text-slate-800 uppercase truncate">{treasurerName}</span>
          </div>
          <div>
            <span className="block text-[9px] font-bold uppercase text-slate-400">CNPJ</span>
            <span className="block text-xs font-bold text-slate-800 tabular-nums">{cnpj}</span>
          </div>
          <div className="col-span-2">
            <span className="block text-[9px] font-bold uppercase text-slate-400">Pr. Presidente</span>
            <span className="block text-xs font-bold text-slate-800 uppercase">{president}</span>
          </div>
          {normData.isMonthlyConsolidated && normData.weeklyDates && normData.weeklyDates.length > 0 && (
            <div className="col-span-2">
              <span className="block text-[9px] font-bold uppercase text-slate-400">Semanas Incluídas</span>
              <span className="block text-[11px] font-bold text-slate-700">{normData.weeklyDates.join(' • ')}</span>
            </div>
          )}
        </div>

        {/* Desktop & Print Header */}
        <div className="hidden sm:block print:block space-y-1 flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded bg-blue-100 text-[#1d4ed8] border border-blue-200">
              {normData.isMonthlyConsolidated
                ? 'RELATÓRIO CONSOLIDADO DA CONGREGAÇÃO'
                : isReportExemptFromDiscount(report as any) || report.noDiscount
                ? 'RELATÓRIO FINANCEIRO MENSAL'
                : 'RELATÓRIO FINANCEIRO SEMANAL'}
            </span>
            <span className="text-[10px] font-black text-slate-700 bg-white px-2 py-0.5 rounded border border-slate-200">
              {normData.isMonthlyConsolidated ? 'COMPETÊNCIA: ' : 'DATA: '}
              <span className="text-[#1d4ed8] font-black">
                {normData.isMonthlyConsolidated ? competence : dateFormatted}
              </span>
            </span>
            {normData.isMonthlyConsolidated && normData.weeklyCount !== undefined && (
              <span className="text-[9px] font-black text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                {normData.weeklyCount} SEMANA{normData.weeklyCount !== 1 ? 'S' : ''}
              </span>
            )}
          </div>
          <h2 className="text-base font-black text-[#0f172a] uppercase tracking-tight leading-snug">
            {institutionTitle}
          </h2>
          <p className="text-xs font-black text-[#1d4ed8] uppercase tracking-wide leading-snug">
            CONGREGAÇÃO: {unitName}
          </p>
          {normData.isMonthlyConsolidated && normData.weeklyDates && normData.weeklyDates.length > 0 && (
            <p className="text-[10px] text-slate-500 font-bold">
              Semanas incluídas: <span className="text-slate-800 font-black">{normData.weeklyDates.join(' • ')}</span>
            </p>
          )}
          <div className="flex flex-wrap gap-x-4 text-[11px] font-bold text-slate-700 uppercase leading-snug pt-0.5">
            <span>
              CNPJ: <span className="font-black text-slate-900">{cnpj}</span>
            </span>
            <span>
              PR. PRESIDENTE: <span className="font-black text-slate-900">{president}</span>
            </span>
          </div>
          <div className="flex flex-wrap gap-x-4 text-[11px] font-bold text-slate-700 uppercase leading-snug">
            <span>
              TESOUREIRO:{' '}
              <span className="font-black text-slate-900">{treasurerName}</span>
            </span>
            <span>
              DATA:{' '}
              <span className="font-black text-slate-900">{dateFormatted}</span>
            </span>
            <span className="text-[#1d4ed8] font-black">
              COMPETÊNCIA: {competence}
            </span>
          </div>
        </div>
      </div>

      {/* Resumo Rápido Mobile (Normal) */}
      <div className="grid grid-cols-3 divide-x divide-slate-200 bg-white border-b border-slate-200 sm:hidden print:hidden">
        <div className="px-2 py-2.5 text-center min-w-0">
          <span className="block text-[9px] font-black uppercase text-slate-400">Entradas</span>
          <span className="block text-xs font-black text-emerald-700 tabular-nums truncate mt-0.5">
            {formatBRL(normData.totalRevenue || 0)}
          </span>
        </div>
        <div className="px-2 py-2.5 text-center min-w-0">
          <span className="block text-[9px] font-black uppercase text-slate-400">Saídas</span>
          <span className="block text-xs font-black text-rose-600 tabular-nums truncate mt-0.5">
            {formatBRL(totalSaidas)}
          </span>
        </div>
        <div className="px-2 py-2.5 text-center min-w-0">
          <span className="block text-[9px] font-black uppercase text-slate-400">Saldo Atual</span>
          <span
            className={`block text-xs font-black tabular-nums truncate mt-0.5 ${
              (normData.currentBalance || 0) < 0 ? 'text-rose-700' : 'text-[#1d4ed8]'
            }`}
          >
            {formatBRL(normData.currentBalance || 0)}
          </span>
        </div>
      </div>

      {/* Corpo do Relatório Normal */}
      <div className="px-4 py-4 sm:px-8 sm:py-6 space-y-5 sm:space-y-6 print:px-4 print:py-4 print:space-y-4">
        {/* ENTRADAS / RECEITAS */}
        <div>
          <div className="bg-[#1d4ed8] text-white px-3.5 py-1.5 rounded-lg mb-2.5">
            <h3 className="text-xs font-black uppercase tracking-widest">
              ENTRADAS / RECEITAS
            </h3>
          </div>
          <div className="divide-y divide-slate-100/80 px-1">
            <DottedRow label="DÍZIMOS" value={normData.tithes || 0} />
            <DottedRow label="OFERTAS" value={normData.offers || 0} />
            <DottedRow label="OFERTAS ESPECIAIS" value={normData.specialOffers || 0} />

            {(normData.financialRevenue || 0) > 0 && (
              <DottedRow
                label="RECEITA FINANCEIRA"
                value={normData.financialRevenue || 0}
              />
            )}

            {(normData.otherRevenues || []).map((item, idx) => {
              if (!item || !item.value) return null;
              const isSede = isSedeTransferRevenue(item.description || '');
              return (
                <DottedRow
                  key={`other-rev-${idx}`}
                  label={item.description || 'OUTRAS RECEITAS'}
                  value={item.value}
                  badge={isSede ? '100% LÍQUIDO (ISENTO DE RETENÇÃO)' : undefined}
                />
              );
            })}
          </div>
          <div className="mt-2 pt-2 border-t border-slate-200">
            <DottedRow
              label="TOTAL DE ENTRADAS"
              value={normData.totalRevenue || 0}
              bold
              highlight="blue"
            />
          </div>
        </div>

        {/* SAÍDAS / DESPESAS */}
        <div>
          <div className="bg-[#1d4ed8] text-white px-3.5 py-1.5 rounded-lg mb-2.5">
            <h3 className="text-xs font-black uppercase tracking-widest">
              SAÍDAS / DESPESAS
            </h3>
          </div>
          <div className="divide-y divide-slate-100/80 px-1">
            {!normData.noDiscount && !normData.isCamposBelos && (
              <>
                <DottedRow
                  label="REPASSE SEDE (20%)"
                  value={normData.sedeExpense || 0}
                />
                <DottedRow
                  label="PREBENDA MINISTERIAL (20%)"
                  value={normData.prebendaExpense || 0}
                />
              </>
            )}
            {(normData.missions || 0) > 0 && (
              <DottedRow label="AJUDA MISSIONÁRIA" value={normData.missions || 0} />
            )}
            {(normData.rent || 0) > 0 && (
              <DottedRow label="ALUGUEL" value={normData.rent || 0} />
            )}
            {(normData.water || 0) > 0 && (
              <DottedRow label="ÁGUA" value={normData.water || 0} />
            )}
            {(normData.energy || 0) > 0 && (
              <DottedRow label="ENERGIA" value={normData.energy || 0} />
            )}
            {(normData.internet || 0) > 0 && (
              <DottedRow label="INTERNET" value={normData.internet || 0} />
            )}
            {(normData.cleaning || 0) > 0 && (
              <DottedRow label="MATERIAL DE LIMPEZA" value={normData.cleaning || 0} />
            )}
            {(normData.maintenance || 0) > 0 && (
              <DottedRow label="MANUTENÇÃO" value={normData.maintenance || 0} />
            )}
            {(normData.social || 0) > 0 && (
              <DottedRow label="ASSISTÊNCIA SOCIAL" value={normData.social || 0} />
            )}

            {(normData.otherExpenses || []).map((item, idx) => {
              if (!item || !item.value) return null;
              return (
                <DottedRow
                  key={`other-exp-${idx}`}
                  label={item.description || 'OUTRAS DESPESAS'}
                  value={item.value}
                />
              );
            })}
          </div>
          <div className="mt-2 pt-2 border-t border-slate-200">
            <DottedRow
              label="TOTAL DE SAÍDAS"
              value={totalSaidas}
              bold
              highlight="negative"
            />
          </div>
        </div>

        {/* RESUMO FINANCEIRO NORMAL (BALANÇO) */}
        <div>
          <div className="bg-[#1d4ed8] text-white px-3.5 py-1.5 rounded-lg mb-2.5">
            <h3 className="text-xs font-black uppercase tracking-widest">
              RESUMO FINANCEIRO (BALANÇO)
            </h3>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 sm:px-4 sm:py-3 divide-y divide-slate-200/70 sm:divide-y-0 sm:space-y-1.5 print:bg-transparent print:border-slate-300">
            <DottedRow
              label="SALDO ANTERIOR"
              value={normData.previousBalance || 0}
              bold
            />
            <DottedRow
              label="(+) TOTAL DE ENTRADAS"
              value={normData.totalRevenue || 0}
              bold
              highlight="blue"
            />
            <DottedRow
              label="(-) TOTAL DE SAÍDAS"
              value={totalSaidas}
              bold
              highlight="negative"
            />
            <DottedRow
              label="(=) SALDO GU (RESULTADO DO MÊS)"
              value={normData.saldoGU || 0}
              bold
              highlight={normData.saldoGU < 0 ? 'negative' : 'positive'}
            />
            <div className="pt-1.5 border-t border-slate-200">
              <DottedRow
                label="(=) SALDO ATUAL (SOBRA PARA O PRÓXIMO MÊS)"
                value={normData.currentBalance || 0}
                bold
                highlight={normData.currentBalance < 0 ? 'negative' : 'blue'}
              />
            </div>
            {normData.isMonthlyConsolidated && normData.zeroingAdjustment && normData.zeroingAdjustment > 0 ? (
              <div className="text-[10px] bg-amber-50 text-amber-900 border border-amber-200 p-2 rounded-lg font-bold">
                * REGRA MINISTERIAL DE ZERAMENTO: Diferença positiva de {formatBRL(normData.zeroingAdjustment)} lançada em "Outras Despesas Ministeriais (Zeramento / Repasse Sede)", deixando o saldo da congregação devidamente zerado (R$ 0,00).
              </div>
            ) : null}
          </div>
        </div>

        {/* Assinaturas */}
        <div className="pt-5 sm:pt-6 px-1 sm:px-4 print:pt-5 space-y-4">
          <p className="text-[9.5px] sm:text-[10px] font-black text-slate-500 uppercase tracking-widest text-center">
            Fechamento do Relatório Financeiro {isReportExemptFromDiscount(report as any) || report.noDiscount ? 'Mensal' : 'Semanal'} — Data: <span className="text-[#1d4ed8] font-black">{dateFormatted}</span>
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-6 sm:gap-10">
            <div className="text-center">
              <div className="h-16 flex items-center justify-center">
                {treasurerSig ? (
                  <img src={treasurerSig} className="max-h-full object-contain" alt="Assinatura Tesoureiro" />
                ) : null}
              </div>
              <div className="border-t border-slate-400 pt-1.5">
                <p className="text-[10px] font-black text-[#0f172a] uppercase leading-tight">
                  {treasurerName.toUpperCase()}
                </p>
                <p className="text-[9px] text-slate-500 leading-tight">{treasurerRole}</p>
              </div>
            </div>
            <div className="text-center">
              <div className="h-16 flex items-center justify-center">
                {pastorSig ? (
                  <img src={pastorSig} className="max-h-full object-contain" alt="Assinatura Pastor" />
                ) : null}
              </div>
              <div className="border-t border-slate-400 pt-1.5">
                <p className="text-[10px] font-black text-[#0f172a] uppercase leading-tight">
                  {pastorNameDisplay.toUpperCase()}
                </p>
                <p className="text-[9px] text-slate-500 leading-tight">{pastorRoleDisplay}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
