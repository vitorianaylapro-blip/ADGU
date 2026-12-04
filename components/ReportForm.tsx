import React, { useState, useEffect, useRef } from 'react';
import { FinancialReport, MiscItem, UserSession } from '../types';
import {
  CheckCircle,
  Lock,
  Info,
  Plus,
  Trash2,
  ArrowRight,
  ArrowLeft,
  UploadCloud,
  RefreshCw,
  FileText,
  AlertCircle,
  TrendingUp,
  Wallet,
  Calendar,
  Download,
  Printer,
  Cloud,
  ExternalLink,
  Eye,
  X,
  Sparkles,
} from 'lucide-react';
import { downloadAttachment, downloadAllAttachments } from '../services/attachmentDownloadService';
import { saveReport, getSettings, getTransactions, getUsers, getReports } from '../services/storageService';
import { sendReportEmailToAdmin } from '../services/emailService';
import {
  isGoogleDriveConfigured,
  requestGoogleAccessToken,
  uploadFileToDrive,
} from '../services/googleDriveService';
import {
  buildOfficialReportPDF,
  classifyExpenseCategory,
  isSedeTransferRevenue,
  formatBRL,
  formatDateBR,
  OfficialReportPDFData,
  getDefaultLogoDataUrl,
} from '../services/reportPdfService';
import { PrintableReportView } from './PrintableReportView';

interface ReportFormProps {
  session: UserSession;
  initialData?: FinancialReport;
  readOnly?: boolean;
  onFinished: () => void;
  onCancel: () => void;
}

type FormTab = 'RECEITAS' | 'DESPESAS' | 'ANEXOS' | 'RESUMO';

const SPECIAL_EXPENSE_KEYS = [
  'ÁGUA E COPOS',
  'SANTA CEIA',
  'GASOLINA',
  'MATERIAL SECRETARIA/TESOURARIA',
  'OUTRAS DESPESAS MINISTERIAIS',
] as const;

export const getCompetenceFromDate = (dateStr: string): string => {
  const parts = (dateStr || '').split('-');
  if (parts.length >= 2) {
    return `${parts[1]}/${parts[0]}`;
  }
  return dateStr;
};

export const ReportForm: React.FC<ReportFormProps> = ({
  session,
  initialData,
  readOnly = false,
  onFinished,
  onCancel,
}) => {
  const extractInitialSpecialExpense = (targetCanonical: string): number => {
    if (!initialData?.otherExpenses) return 0;
    return initialData.otherExpenses
      .filter((item) => classifyExpenseCategory(item.description || '') === targetCanonical)
      .reduce((sum, item) => sum + (Number(item.value) || 0), 0);
  };

  const extractInitialCustomOtherExpenses = (): MiscItem[] => {
    if (!initialData?.otherExpenses) return [];
    return initialData.otherExpenses.filter((item) => {
      const cat = classifyExpenseCategory(item.description || '');
      return !SPECIAL_EXPENSE_KEYS.includes(cat as any);
    });
  };

  const [activeTab, setActiveTab] = useState<FormTab>(readOnly ? 'RESUMO' : 'RECEITAS');
  const [date, setDate] = useState(initialData?.date || new Date().toISOString().split('T')[0]);
  const [competence, setCompetence] = useState<string>(
    initialData?.competence || (initialData?.date ? getCompetenceFromDate(initialData.date) : '10/2026')
  );

  const [tithes, setTithes] = useState(initialData?.tithes || 0);
  const [offers, setOffers] = useState(initialData?.offers || 0);
  const [specialOffers, setSpecialOffers] = useState(initialData?.specialOffers || 0);
  const [interestRevenue, setInterestRevenue] = useState(
    initialData?.interestRevenue || initialData?.financialRevenue || 0
  );
  const [rentRevenue, setRentRevenue] = useState(initialData?.rentRevenue || 0);
  const [otherRevenues, setOtherRevenues] = useState<MiscItem[]>(
    initialData?.otherRevenues || []
  );

  const [rent, setRent] = useState(initialData?.rent || 0);
  const [water, setWater] = useState(initialData?.water || 0);
  const [energy, setEnergy] = useState(initialData?.energy || 0);
  const [internet, setInternet] = useState(initialData?.internet || 0);
  const [cleaning, setCleaning] = useState(initialData?.cleaning || 0);
  const [maintenance, setMaintenance] = useState(initialData?.maintenance || 0);
  const [missions, setMissions] = useState(initialData?.missions || 0);
  const [social, setSocial] = useState(initialData?.social || 0);

  // Standard consolidated model expense categories stored in otherExpenses JSONB
  const [aguaECopos, setAguaECopos] = useState<number>(() =>
    extractInitialSpecialExpense('ÁGUA E COPOS')
  );
  const [santaCeia, setSantaCeia] = useState<number>(() =>
    extractInitialSpecialExpense('SANTA CEIA')
  );
  const [gasolina, setGasolina] = useState<number>(() =>
    extractInitialSpecialExpense('GASOLINA')
  );
  const [materialSecretaria, setMaterialSecretaria] = useState<number>(() =>
    extractInitialSpecialExpense('MATERIAL SECRETARIA/TESOURARIA')
  );
  const [outrasDespesasMinisteriais, setOutrasDespesasMinisteriais] = useState<number>(() =>
    extractInitialSpecialExpense('OUTRAS DESPESAS MINISTERIAIS')
  );

  const [otherExpenses, setOtherExpenses] = useState<MiscItem[]>(() =>
    extractInitialCustomOtherExpenses()
  );

  const [attachments, setAttachments] = useState<
    { name: string; type: string; data: string; driveId?: string; viewLink?: string }[]
  >(initialData?.attachments || []);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isCompressing, setIsCompressing] = useState(false);
  const [previousBalance, setPreviousBalance] = useState(initialData?.previousBalance || 0);
  const [entryMethod, setEntryMethod] = useState<'PIX' | 'DINHEIRO' | 'AMBOS'>(() => {
    const c = Number(initialData?.cashBalance) || 0;
    const p = Number(initialData?.pixBalance) || 0;
    if (c > 0 && p > 0) return 'AMBOS';
    if (p > 0) return 'PIX';
    if (c > 0) return 'DINHEIRO';
    return 'PIX';
  });
  const [cashBalance, setCashBalance] = useState(initialData?.cashBalance || 0);
  const [pixBalance, setPixBalance] = useState(initialData?.pixBalance || 0);
  const [churchSettings, setChurchSettings] = useState<any>(null);
  const [dateInput, setDateInput] = useState(date.split('-').reverse().join('/'));
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [googleToken, setGoogleToken] = useState<string | null>(null);
  const [skipGoogleDrive, setSkipGoogleDrive] = useState(false);
  const [isDriveConfigured] = useState(isGoogleDriveConfigured());
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [isUploadingToDrive, setIsUploadingToDrive] = useState(false);
  const [authorIsDept, setAuthorIsDept] = useState(false);
  const [selectedPhotoPreview, setSelectedPhotoPreview] = useState<{ name: string; data: string; viewLink?: string } | null>(null);
  const [isDownloadingAll, setIsDownloadingAll] = useState(false);
  const [submittedReport, setSubmittedReport] = useState<FinancialReport | null>(null);

  useEffect(() => {
    getSettings().then((s) => {
      setChurchSettings(s);
    });
    if (initialData) {
      getUsers()
        .then((users) => {
          const matched = users.find(
            (u) =>
              (initialData.userId && u.id === initialData.userId) ||
              (initialData.institutionName &&
                u.institution.toLowerCase().trim() ===
                  initialData.institutionName.toLowerCase().trim())
          );
          if (matched && (matched.role === 'DEPT_TREASURER' || matched.noDiscount)) {
            setAuthorIsDept(true);
          }
        })
        .catch(() => {});
    } else {
      getReports(session.institution).then((reports) => {
        if (reports && reports.length > 0) {
          const sorted = [...reports].sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());
          if (sorted[0] && typeof sorted[0].currentBalance === 'number') {
            setPreviousBalance(sorted[0].currentBalance);
          }
        }
      }).catch(() => {});
    }
  }, [initialData, session.institution]);

  useEffect(() => {
    if (date) {
      const parts = date.split('-');
      if (parts.length === 3) {
        const formatted = `${parts[2]}/${parts[1]}/${parts[0]}`;
        if (dateInput !== formatted) setDateInput(formatted);
      }
    }
  }, [date]);

  const handleConnectGoogle = async () => {
    setIsGoogleLoading(true);
    setGoogleError(null);
    try {
      const token = await requestGoogleAccessToken();
      setGoogleToken(token);
    } catch (err: any) {
      console.error(err);
      setGoogleError(err.message || 'Erro ao conectar conta Google.');
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const handleDateInputChange = (val: string) => {
    if (readOnly) return;
    const clean = val.replace(/\D/g, '').slice(0, 8);
    let formatted = clean;
    if (clean.length > 2) formatted = clean.slice(0, 2) + '/' + clean.slice(2);
    if (clean.length > 4) formatted = formatted.slice(0, 5) + '/' + formatted.slice(5);

    setDateInput(formatted);

    if (clean.length === 8) {
      const d = clean.slice(0, 2);
      const m = clean.slice(2, 4);
      const y = clean.slice(4, 8);
      setDate(`${y}-${m}-${d}`);
    }
  };

  const isUserDeptTreasurer = session.role === 'DEPT_TREASURER' || !!session.noDiscount;
  const isCamposBelos = (initialData?.institutionName || session.institution)
    .toLowerCase()
    .replace(/\s+/g, '')
    .includes('camposbelos');
  const initialHasNoDiscount = !!(
    initialData?.noDiscount ||
    (initialData &&
      initialData.totalRevenue > 0 &&
      (initialData.sedeExpense || 0) === 0 &&
      (initialData.prebendaExpense || 0) === 0)
  );
  const noDiscount =
    isUserDeptTreasurer || isCamposBelos || initialHasNoDiscount || authorIsDept;

  const buildCombinedOtherExpenses = (): MiscItem[] => {
    const combined: MiscItem[] = [];
    if (Number(aguaECopos) > 0) {
      combined.push({ id: 'exp-agua-copos', description: 'ÁGUA E COPOS', value: Number(aguaECopos) });
    }
    if (Number(santaCeia) > 0) {
      combined.push({ id: 'exp-santa-ceia', description: 'SANTA CEIA', value: Number(santaCeia) });
    }
    if (Number(gasolina) > 0) {
      combined.push({ id: 'exp-gasolina', description: 'GASOLINA', value: Number(gasolina) });
    }
    if (Number(materialSecretaria) > 0) {
      combined.push({
        id: 'exp-mat-sec-tes',
        description: 'MATERIAL SECRETARIA/TESOURARIA',
        value: Number(materialSecretaria),
      });
    }
    if (Number(outrasDespesasMinisteriais) > 0) {
      combined.push({
        id: 'exp-outras-min',
        description: 'OUTRAS DESPESAS MINISTERIAIS',
        value: Number(outrasDespesasMinisteriais),
      });
    }
    for (const item of otherExpenses) {
      if ((item.description && item.description.trim()) || Number(item.value) > 0) {
        combined.push(item);
      }
    }
    return combined;
  };

  const combinedOtherExpenses = buildCombinedOtherExpenses();
  const sumOtherRevenues = otherRevenues.reduce((acc, curr) => acc + (curr.value || 0), 0);
  const financialRevenueTotal = (Number(interestRevenue) || 0) + (Number(rentRevenue) || 0);
  const totalRevenue =
    (Number(tithes) || 0) +
    (Number(offers) || 0) +
    (Number(specialOffers) || 0) +
    financialRevenueTotal +
    sumOtherRevenues;

  // Repasse Sede revenue is 100% integral and EXEMPT from 20% Sede and 20% Prebenda deduction!
  const sedeTransferRevenue = otherRevenues
    .filter((item) => isSedeTransferRevenue(item.description || ''))
    .reduce((acc, curr) => acc + (Number(curr.value) || 0), 0);

  const discountableRevenue = Math.max(0, totalRevenue - sedeTransferRevenue);

  const sedeExpense = noDiscount ? 0 : discountableRevenue * 0.2;
  const prebendaExpense = noDiscount ? 0 : discountableRevenue * 0.2;
  const revenueNetAvailable = noDiscount
    ? totalRevenue
    : discountableRevenue * 0.6 + sedeTransferRevenue;

  const sumOtherExpenses = combinedOtherExpenses.reduce(
    (acc, curr) => acc + (curr.value || 0),
    0
  );
  const totalFixedExpenses =
    (Number(rent) || 0) +
    (Number(water) || 0) +
    (Number(energy) || 0) +
    (Number(internet) || 0) +
    (Number(cleaning) || 0) +
    (Number(maintenance) || 0) +
    (Number(missions) || 0) +
    (Number(social) || 0) +
    sumOtherExpenses;

  const totalExpenses = sedeExpense + prebendaExpense + totalFixedExpenses;
  const saldoGU = revenueNetAvailable - totalFixedExpenses;
  const currentBalance = previousBalance + saldoGU;

  const effectiveCashBalance =
    entryMethod === 'DINHEIRO' ? totalRevenue : entryMethod === 'PIX' ? 0 : Number(cashBalance) || 0;
  const effectivePixBalance =
    entryMethod === 'PIX' ? totalRevenue : entryMethod === 'DINHEIRO' ? 0 : Number(pixBalance) || 0;

  const getReportPDFData = (): OfficialReportPDFData => {
    const unitName = initialData?.institutionName || session.institution;
    const reporter = initialData?.reporterName || session.name;
    const refDate = date || initialData?.date || new Date().toISOString().split('T')[0];
    const resolvedComp = competence || getCompetenceFromDate(refDate);
    return {
      institutionName: unitName,
      dateLabel: resolvedComp,
      reportDate: refDate,
      competence: resolvedComp,
      reporterName: reporter,
      tithes,
      offers,
      specialOffers,
      financialRevenue: financialRevenueTotal,
      otherRevenues,
      totalRevenue,
      sedeExpense,
      prebendaExpense,
      rent,
      energy,
      water,
      internet,
      cleaning,
      maintenance,
      missions,
      social,
      otherExpenses: combinedOtherExpenses,
      totalFixedExpenses,
      previousBalance,
      saldoGU,
      currentBalance,
      cashBalance: effectiveCashBalance,
      pixBalance: effectivePixBalance,
      isCamposBelos: noDiscount,
      noDiscount,
    };
  };

  const generatePDF = async () => {
    const [settings] = await Promise.all([getSettings(), getDefaultLogoDataUrl()]);
    const refDate = date || initialData?.date || new Date().toISOString().split('T')[0];
    const unitName = (initialData?.institutionName || session.institution || 'Congregacao').replace(/[^a-zA-Z0-9_-]/g, '_');
    const doc = buildOfficialReportPDF(getReportPDFData(), settings);
    doc.save(`ADGU_Relatorio_Semanal_${unitName}_${refDate}.pdf`);
  };

  const handlePrintReport = () => {
    window.print();
  };

  const compressImage = (base64Str: string): Promise<string> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.src = base64Str;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 1200;
        let width = img.width;
        let height = img.height;
        if (width > MAX_WIDTH) {
          height *= MAX_WIDTH / width;
          width = MAX_WIDTH;
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.6));
      };
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (readOnly) return;
    const files = e.target.files;
    if (!files) return;
    setIsCompressing(true);
    for (const file of Array.from(files) as File[]) {
      try {
        const base64: string = await new Promise((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.readAsDataURL(file);
        });
        const compressed = await compressImage(base64);

        if (isDriveConfigured && googleToken) {
          setIsUploadingToDrive(true);
          try {
            const driveFile = await uploadFileToDrive(
              compressed,
              file.name,
              'image/jpeg',
              googleToken
            );
            setAttachments((prev) => [
              ...prev,
              {
                name: file.name,
                type: 'image/jpeg',
                data: driveFile.thumbnailLink,
                driveId: driveFile.fileId,
                viewLink: driveFile.viewLink,
              },
            ]);
          } catch (err: any) {
            console.error('Erro Google Drive:', err);
            setAttachments((prev) => [
              ...prev,
              { name: file.name, type: 'image/jpeg', data: compressed },
            ]);
          } finally {
            setIsUploadingToDrive(false);
          }
        } else {
          setAttachments((prev) => [
            ...prev,
            { name: file.name, type: 'image/jpeg', data: compressed },
          ]);
        }
      } catch (err) {
        console.error(err);
      }
    }
    setIsCompressing(false);
  };

  const handleDeleteAttachment = async (idx: number) => {
    const at = attachments[idx];
    setAttachments((prev) => prev.filter((_, i) => i !== idx));
    if (at?.driveId && googleToken) {
      try {
        await fetch(`https://www.googleapis.com/drive/v3/files/${at.driveId}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${googleToken}` },
        });
      } catch (err) {
        console.warn('Não foi possível excluir o arquivo no Google Drive:', err);
      }
    }
  };

  const handleDownloadSinglePhoto = async (
    item: { name: string; data: string; viewLink?: string; type?: string },
    index: number
  ) => {
    const ext = item.type?.includes('png') ? 'png' : item.type?.includes('pdf') ? 'pdf' : 'jpg';
    const fallbackName = `comprovante_${index + 1}.${ext}`;
    await downloadAttachment(item, fallbackName);
  };

  const handleDownloadAllPhotos = async () => {
    if (attachments.length === 0 || isDownloadingAll) return;
    setIsDownloadingAll(true);
    try {
      const refDate = date || 'relatorio';
      const prefix = `comprovante_${refDate}`;
      await downloadAllAttachments(attachments, prefix);
    } catch (e) {
      console.error('Erro ao baixar fotos:', e);
    } finally {
      setIsDownloadingAll(false);
    }
  };

  const handleSubmit = async () => {
    if (readOnly && session.role !== 'ADMIN') {
      onFinished();
      return;
    }
    setIsSaving(true);
    setSaveError(null);
    const report: FinancialReport = {
      id: initialData?.id || crypto.randomUUID(),
      date,
      competence: competence || getCompetenceFromDate(date),
      institutionName: initialData?.institutionName || session.institution,
      reporterName: initialData?.reporterName || session.name,
      userId: initialData?.userId || session.id,
      locked: initialData?.locked || false,

      tithes,
      offers,
      specialOffers,
      interestRevenue,
      rentRevenue,
      financialRevenue: financialRevenueTotal,
      otherRevenues,

      rent,
      water,
      energy,
      internet,
      cleaning,
      maintenance,
      missions,
      social,
      otherExpenses: combinedOtherExpenses,

      totalRevenue,
      totalFixedExpenses,
      sedeExpense,
      prebendaExpense,
      totalExpenses,
      saldoGU,
      currentBalance,
      previousBalance,
      cashBalance: effectiveCashBalance,
      pixBalance: effectivePixBalance,
      attachments,
      createdAt: initialData?.createdAt || new Date().toISOString(),
      noDiscount,
    };
    try {
      await saveReport(report);
      sendReportEmailToAdmin(report).catch((e) =>
        console.warn('Aviso no envio de e-mail:', e)
      );
      try {
        const comp = report.competence || getCompetenceFromDate(report.date);
        sessionStorage.setItem('adgu_last_competence', comp);
      } catch (e) {}
      setSubmittedReport(report);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: any) {
      console.error(err);
      setSaveError(`Falha ao salvar: ${err.message || 'Erro de conexão'}`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setIsSaving(false);
    }
  };

  // Se o relatório acabou de ser enviado com sucesso, exibe a tela de confirmação e a folha oficial gerada
  if (submittedReport) {
    const refDateFormatted = formatDateBR(submittedReport.date);
    const compLabel = submittedReport.competence || getCompetenceFromDate(submittedReport.date);
    return (
      <div className="space-y-6 max-w-4xl mx-auto animate-in fade-in duration-500 pb-10">
        {/* Printable Area */}
        <div id="printable-report-area" className="hidden print:block w-full">
          <PrintableReportView report={getReportPDFData()} settings={churchSettings} forceMode="NORMAL" />
        </div>

        {/* Faixa Superior de Confirmação de Sucesso */}
        <div className="bg-gradient-to-r from-emerald-600 to-teal-700 text-white p-6 sm:p-8 rounded-3xl shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-5 print:hidden">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center shrink-0 shadow-inner">
              <CheckCircle size={32} className="text-white" />
            </div>
            <div>
              <span className="text-[9px] font-black uppercase tracking-widest bg-white/20 px-2.5 py-0.5 rounded-full inline-block mb-1">
                Relatório Gravado no Sistema
              </span>
              <h2 className="text-xl sm:text-2xl font-black uppercase tracking-tight">
                Relatório Enviado com Sucesso!
              </h2>
              <p className="text-xs text-white/90 font-medium">
                Congregação: <strong className="underline">{submittedReport.institutionName}</strong> • Data: <strong>{refDateFormatted}</strong> • Competência: <strong className="underline">{compLabel}</strong>
              </p>
            </div>
          </div>

          {/* Botões Rápidos */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={generatePDF}
              className="px-4 py-2.5 bg-white text-emerald-900 rounded-xl font-black text-xs uppercase tracking-wider flex items-center gap-1.5 hover:bg-emerald-50 transition-all shadow-md active-scale"
            >
              <Download size={15} /> Baixar PDF
            </button>
            <button
              type="button"
              onClick={handlePrintReport}
              className="px-4 py-2.5 bg-slate-900 text-white rounded-xl font-black text-xs uppercase tracking-wider flex items-center gap-1.5 hover:bg-slate-800 transition-all shadow-md active-scale"
            >
              <Printer size={15} /> Imprimir
            </button>
            <button
              type="button"
              onClick={() => onFinished()}
              className="px-4 py-2.5 bg-white/20 hover:bg-white/30 text-white rounded-xl font-black text-xs uppercase tracking-wider flex items-center gap-1.5 transition-all active-scale"
            >
              Ver no Histórico →
            </button>
          </div>
        </div>

        {/* Exibição da Folha Oficial Formatada na Tela */}
        <div className="bg-white p-4 sm:p-6 rounded-3xl border border-slate-200 shadow-sm print:hidden">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
            <span className="text-xs font-black text-slate-800 uppercase flex items-center gap-2">
              <FileText size={16} className="text-emerald-600" /> Folha Oficial do Relatório Financeiro Enviado
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSubmittedReport(null);
                  setActiveTab('RECEITAS');
                }}
                className="text-[10px] font-black uppercase text-[#1d4ed8] hover:underline"
              >
                + Enviar Outro Relatório
              </button>
            </div>
          </div>

          <PrintableReportView report={getReportPDFData()} settings={churchSettings} forceMode="NORMAL" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-8 max-w-5xl mx-auto animate-in fade-in duration-500 pb-6 sm:pb-10 print:space-y-0 print:max-w-none print:pb-0">
      {/* Printable Report Area for Native Browser Print */}
      <div id="printable-report-area" className="hidden print:block w-full">
        <PrintableReportView report={getReportPDFData()} settings={churchSettings} forceMode="NORMAL" />
      </div>

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3.5 sm:gap-6 px-0 sm:px-4 print:hidden">
        <div className="flex items-start sm:items-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center gap-2 px-3 sm:px-4 py-2.5 bg-white text-slate-700 border border-slate-200 rounded-2xl shadow-xs hover:text-[#1d4ed8] hover:border-blue-200 transition-all active-scale text-[10px] font-black uppercase tracking-widest shrink-0"
            title="Voltar"
          >
            <ArrowLeft size={17} /> <span className="hidden sm:inline">Voltar</span>
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
              <h2 className="text-base sm:text-xl font-black text-slate-900 uppercase tracking-tight leading-snug">
                {readOnly
                  ? 'Visualização do Relatório'
                  : initialData
                  ? 'Ajustar Relatório'
                  : 'Novo Relatório Semanal'}
              </h2>
              <span className="px-2.5 py-0.5 bg-blue-100 text-[#1d4ed8] border border-blue-200 rounded-full text-[9px] font-black uppercase tracking-wider">
                Semanal
              </span>
              {noDiscount && (
                <span className="px-2.5 py-0.5 bg-amber-50 text-amber-700 border border-amber-200 rounded-full text-[9px] font-black uppercase tracking-wider">
                  Sem 20%
                </span>
              )}
            </div>
            <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wide mt-1">
              Data: <span className="text-[#1d4ed8] font-black">{dateInput}</span> • Comp.: {competence || getCompetenceFromDate(date)}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:flex items-center gap-2">
          <button
            type="button"
            onClick={handlePrintReport}
            className="min-h-[44px] bg-slate-900 text-white px-4 py-2.5 rounded-2xl flex items-center justify-center gap-2 hover:bg-slate-800 transition-all active-scale shadow-sm"
          >
            <Printer size={16} />
            <span className="text-[10px] font-black uppercase tracking-wider">Imprimir</span>
          </button>
          <button
            type="button"
            onClick={generatePDF}
            className="min-h-[44px] bg-blue-50 text-[#1d4ed8] px-4 py-2.5 rounded-2xl border border-blue-100 flex items-center justify-center gap-2 hover:bg-[#1d4ed8] hover:text-white transition-all active-scale shadow-sm"
          >
            <Download size={16} />
            <span className="text-[10px] font-black uppercase tracking-wider">PDF</span>
          </button>
          {initialData?.locked && (
            <div className="col-span-2 sm:col-span-1 min-h-[40px] bg-blue-50 text-[#1d4ed8] px-4 py-2 rounded-2xl border border-blue-100 flex items-center justify-center gap-2">
              <Lock size={14} />
              <span className="text-[9px] font-black uppercase tracking-widest">
                Apenas Leitura
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-4 bg-white p-1.5 sm:p-2 rounded-2xl sm:rounded-[1.5rem] shadow-soft border border-slate-100 print:hidden gap-1 sm:gap-1.5">
        {(['RECEITAS', 'DESPESAS', 'ANEXOS', 'RESUMO'] as FormTab[]).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveTab(tab)}
            className={`min-h-[44px] py-2.5 sm:py-3.5 px-1 sm:px-4 rounded-xl sm:rounded-2xl text-[9.5px] sm:text-[10px] font-black uppercase tracking-wider transition-all truncate ${
              activeTab === tab
                ? 'bg-[#1d4ed8] text-white shadow-md shadow-blue-100'
                : 'text-slate-500 hover:bg-blue-50/50 hover:text-[#1d4ed8]'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="bg-white rounded-2xl sm:rounded-[3rem] border border-slate-100 p-4 sm:p-8 md:p-12 shadow-xl shadow-slate-100/50 min-h-[420px] relative overflow-hidden print:hidden">
        {saveError && (
          <div className="mb-5 p-4 bg-rose-50 border border-rose-100 rounded-2xl flex items-center gap-3 text-rose-600 animate-in shake duration-300">
            <AlertCircle size={20} className="shrink-0" />
            <p className="text-[11px] font-black uppercase">{saveError}</p>
          </div>
        )}

        {activeTab === 'RECEITAS' && (
          <div className="space-y-6 sm:space-y-10 animate-in slide-in-from-right-8 duration-300 relative z-10">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Card 1: Data do Relatório */}
              <div className="bg-blue-50/50 p-4 rounded-3xl border border-blue-100/80 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-[10px] font-black text-[#1d4ed8] uppercase tracking-wider flex items-center gap-1.5">
                      <Calendar size={14} /> Data do Relatório Semanal
                    </label>
                    {!readOnly && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            const today = new Date().toISOString().split('T')[0];
                            setDate(today);
                          }}
                          className="text-[9px] font-black uppercase px-2 py-0.5 rounded-lg bg-white text-slate-700 border border-slate-200 hover:text-[#1d4ed8] hover:border-blue-300 transition-all shadow-2xs"
                        >
                          Hoje
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const d = new Date();
                            const day = d.getDay();
                            d.setDate(d.getDate() - day);
                            const sun = d.toISOString().split('T')[0];
                            setDate(sun);
                          }}
                          className="text-[9px] font-black uppercase px-2 py-0.5 rounded-lg bg-white text-slate-700 border border-slate-200 hover:text-[#1d4ed8] hover:border-blue-300 transition-all shadow-2xs"
                        >
                          Domingo
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <input
                      type="date"
                      disabled={readOnly}
                      value={date}
                      onChange={(e) => {
                        if (e.target.value) setDate(e.target.value);
                      }}
                      className="w-full sm:w-auto min-h-[46px] px-3 py-2.5 bg-white rounded-2xl border border-slate-200 font-bold text-xs text-slate-800 outline-none focus:border-[#1d4ed8] cursor-pointer"
                    />
                    <div className="relative flex-1">
                      <input
                        type="text"
                        disabled={readOnly}
                        value={dateInput}
                        onChange={(e) => handleDateInputChange(e.target.value)}
                        placeholder="DD/MM/AAAA"
                        className="w-full min-h-[46px] px-4 py-2.5 bg-white rounded-2xl border border-slate-200 font-black text-sm text-[#0f172a] focus:border-[#1d4ed8] outline-none tracking-wide text-center"
                      />
                    </div>
                  </div>
                </div>
                <p className="text-[8.5px] text-slate-500 font-semibold mt-2">
                  Informe o dia do culto ou domingo deste fechamento semanal.
                </p>
              </div>

              {/* Card 2: Mês de Competência (Manual - Escolha do Usuário) */}
              <div className="bg-indigo-50/70 p-4 rounded-3xl border border-indigo-200/80 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-[10px] font-black text-indigo-900 uppercase tracking-wider flex items-center gap-1.5">
                      <Sparkles size={14} className="text-indigo-600" /> Mês de Competência (Manual)
                    </label>
                    <span className="text-[9px] font-black text-indigo-800 bg-white px-2 py-0.5 rounded-lg border border-indigo-200 uppercase">
                      {competence}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      disabled={readOnly}
                      value={competence.split('/')[0] || '10'}
                      onChange={(e) => {
                        const m = e.target.value;
                        const y = competence.split('/')[1] || String(new Date().getFullYear());
                        setCompetence(`${m}/${y}`);
                      }}
                      className="bg-white border border-indigo-200 rounded-2xl p-2.5 text-xs font-black text-slate-900 focus:outline-hidden focus:border-indigo-600"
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
                      disabled={readOnly}
                      value={competence.split('/')[1] || String(new Date().getFullYear())}
                      onChange={(e) => {
                        const y = e.target.value;
                        const m = competence.split('/')[0] || '10';
                        setCompetence(`${m}/${y}`);
                      }}
                      className="bg-white border border-indigo-200 rounded-2xl p-2.5 text-xs font-black text-slate-900 focus:outline-hidden focus:border-indigo-600"
                    >
                      <option value="2025">2025</option>
                      <option value="2026">2026</option>
                      <option value="2027">2027</option>
                    </select>
                  </div>
                  {!readOnly && (
                    <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setCompetence('10/2026')}
                        className={`text-[8px] font-black uppercase px-2 py-0.5 rounded-lg border transition-all ${
                          competence === '10/2026'
                            ? 'bg-indigo-600 text-white border-indigo-700 shadow-2xs'
                            : 'bg-white text-slate-700 border-indigo-200 hover:border-indigo-400'
                        }`}
                      >
                        Outubro/2026 (Semana Passada)
                      </button>
                      <button
                        type="button"
                        onClick={() => setCompetence('11/2026')}
                        className={`text-[8px] font-black uppercase px-2 py-0.5 rounded-lg border transition-all ${
                          competence === '11/2026'
                            ? 'bg-indigo-600 text-white border-indigo-700 shadow-2xs'
                            : 'bg-white text-slate-700 border-indigo-200 hover:border-indigo-400'
                        }`}
                      >
                        Novembro/2026
                      </button>
                    </div>
                  )}
                </div>
                <p className="text-[8.5px] text-indigo-700 font-bold mt-2">
                  Você determina a competência livremente, independente da data em que está preenchendo.
                </p>
              </div>

              {/* Card 3: Saldo Anterior */}
              <div className="bg-emerald-50/50 p-4 rounded-3xl border border-emerald-100/80 flex flex-col justify-between">
                <div>
                  <label className="text-[10px] font-black text-emerald-800 uppercase tracking-wider flex items-center gap-1.5 mb-2">
                    <Wallet size={14} /> Saldo Anterior (Caixa Inicial)
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    disabled={readOnly}
                    value={previousBalance || ''}
                    onChange={(e) => setPreviousBalance(Number(e.target.value))}
                    className="w-full min-h-[48px] p-3 bg-white rounded-2xl font-black text-sm outline-none border border-emerald-200 text-emerald-950 focus:border-emerald-500 transition-all"
                    placeholder="0,00"
                  />
                </div>
                <p className="text-[8.5px] text-emerald-700 font-semibold mt-2">
                  Valor herdado do relatório anterior. Ajuste se necessário para bater o caixa.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-10">
              <div className="space-y-4 sm:space-y-6">
                <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
                  <div className="w-8 h-8 bg-blue-50 rounded-xl flex items-center justify-center text-[#1d4ed8]">
                    <TrendingUp size={16} />
                  </div>
                  <h4 className="text-[10px] font-black uppercase text-slate-900 tracking-widest">
                    Categorias Principais de Receita
                  </h4>
                </div>
                <div className="space-y-3.5">
                  {[
                    { label: 'RECEITA (Geral / Financeira)', val: interestRevenue, set: setInterestRevenue },
                    { label: 'DÍZIMOS', val: tithes, set: setTithes },
                    { label: 'OFERTAS', val: offers, set: setOffers },
                    { label: 'OFERTAS ESPECIAIS', val: specialOffers, set: setSpecialOffers },
                  ].map((item) => (
                    <div key={item.label}>
                      <label className="text-[9px] font-black text-slate-500 uppercase tracking-widest ml-2 mb-1 block">
                        {item.label}
                      </label>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        disabled={readOnly}
                        value={item.val || ''}
                        onChange={(e) => item.set(Number(e.target.value))}
                        className="w-full min-h-[48px] p-3.5 sm:p-4 bg-slate-50 rounded-2xl font-black text-sm outline-none border-2 border-transparent focus:bg-white focus:border-blue-200 transition-all"
                        placeholder="0,00"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-4 sm:space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 bg-blue-50 rounded-xl flex items-center justify-center text-[#1d4ed8] shrink-0">
                      <Wallet size={16} />
                    </div>
                    <h4 className="text-[10px] font-black uppercase text-slate-900 tracking-widest">
                      Novas Categorias de Receita
                    </h4>
                  </div>
                  {!readOnly && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setOtherRevenues([
                            ...otherRevenues,
                            { id: crypto.randomUUID(), description: 'REPASSE SEDE', value: 0 },
                          ])
                        }
                        className="min-h-[40px] flex items-center gap-1.5 px-3 py-2 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl hover:bg-emerald-600 hover:text-white transition-all text-[9px] font-black uppercase tracking-wider shadow-sm active-scale"
                        title="Incluir Repasse Sede (Isento de 20% Sede e 20% Prebenda)"
                      >
                        <Plus size={13} /> Repasse Sede
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setOtherRevenues([
                            ...otherRevenues,
                            { id: crypto.randomUUID(), description: '', value: 0 },
                          ])
                        }
                        className="min-h-[40px] flex items-center gap-1.5 px-3 py-2 bg-blue-50 text-[#1d4ed8] rounded-xl hover:bg-[#1d4ed8] hover:text-white transition-all text-[9px] font-black uppercase tracking-wider active-scale"
                      >
                        <Plus size={13} /> Nova Categoria
                      </button>
                    </div>
                  )}
                </div>

                <div className="space-y-3">
                  {otherRevenues.length === 0 && (
                    <p className="text-[11px] text-slate-400 font-medium py-3 leading-relaxed">
                      Caso haja novas categorias de receita, toque em &ldquo;Nova Categoria&rdquo; ou &ldquo;Repasse Sede&rdquo; para incluí-las automaticamente.
                    </p>
                  )}
                  {otherRevenues.map((item) => (
                    <div key={item.id} className="space-y-1.5 p-2.5 sm:p-0 bg-slate-50/70 sm:bg-transparent rounded-2xl sm:rounded-none border border-slate-100 sm:border-0">
                      <div className="flex flex-col sm:flex-row gap-2 sm:gap-3 sm:items-center">
                        <input
                          type="text"
                          disabled={readOnly}
                          value={item.description}
                          onChange={(e) =>
                            setOtherRevenues(
                              otherRevenues.map((i) =>
                                i.id === item.id ? { ...i, description: e.target.value } : i
                              )
                            )
                          }
                          className="w-full sm:flex-1 min-h-[46px] p-3.5 bg-white sm:bg-slate-50 rounded-xl text-xs font-bold outline-none focus:bg-white border border-slate-200 sm:border-transparent focus:border-blue-200 uppercase"
                          placeholder="Nome da Categoria (ex: REPASSE SEDE)"
                        />
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            inputMode="decimal"
                            step="0.01"
                            disabled={readOnly}
                            value={item.value || ''}
                            onChange={(e) =>
                              setOtherRevenues(
                                otherRevenues.map((i) =>
                                  i.id === item.id ? { ...i, value: Number(e.target.value) } : i
                                )
                              )
                            }
                            className="flex-1 sm:w-32 min-h-[46px] p-3.5 bg-white sm:bg-slate-50 rounded-xl text-xs font-black outline-none focus:bg-white border border-slate-200 sm:border-transparent focus:border-blue-200"
                            placeholder="0,00"
                          />
                          {!readOnly && (
                            <button
                              type="button"
                              onClick={() =>
                                setOtherRevenues(otherRevenues.filter((i) => i.id !== item.id))
                              }
                              title="Excluir categoria"
                              className="min-w-[46px] min-h-[46px] flex items-center justify-center bg-rose-50 text-rose-600 hover:bg-rose-600 hover:text-white rounded-xl transition-colors shrink-0 active-scale"
                            >
                              <Trash2 size={16} />
                            </button>
                          )}
                        </div>
                      </div>
                      {isSedeTransferRevenue(item.description) && (
                        <div className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-[9.5px] font-bold animate-in fade-in duration-200">
                          <CheckCircle size={12} className="text-emerald-600 shrink-0" />
                          <span>Repasse Sede: Isento de porcentagem de 20% (100% do valor retido).</span>
                        </div>
                      )}
                    </div>
                  ))}

                  {sedeTransferRevenue > 0 && (
                    <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center gap-2.5 text-emerald-800 text-[10px] font-bold">
                      <CheckCircle size={16} className="text-emerald-600 shrink-0" />
                      <span>
                        <strong>Repasse Sede ({formatBRL(sedeTransferRevenue)}):</strong> Não é tirada nenhuma porcentagem de 20% (Repasse Sede ou Prebenda) sobre este valor. O valor integral permanece com a congregação.
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Forma de Entrada: PIX ou Dinheiro */}
            <div className="pt-5 border-t border-slate-100 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-black uppercase text-slate-900 tracking-wider">
                    Forma de Entrada (PIX ou Dinheiro)
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Informe como as entradas deste relatório foram recebidas.
                  </p>
                </div>
                {totalRevenue > 0 && (
                  <span className="text-xs font-bold text-slate-600 tabular-nums">
                    Total de entradas: <strong className="text-[#1d4ed8]">{formatBRL(totalRevenue)}</strong>
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                {(
                  [
                    { id: 'PIX', label: 'PIX' },
                    { id: 'DINHEIRO', label: 'Dinheiro' },
                    { id: 'AMBOS', label: 'PIX e Dinheiro' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={readOnly}
                    onClick={() => {
                      setEntryMethod(opt.id);
                      if (opt.id === 'AMBOS' && cashBalance === 0 && pixBalance === 0 && totalRevenue > 0) {
                        setPixBalance(totalRevenue);
                        setCashBalance(0);
                      }
                    }}
                    className={`min-h-[48px] px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-bold transition-all ${
                      entryMethod === opt.id
                        ? 'bg-[#1d4ed8] text-white border-[#1d4ed8] shadow-sm'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-white hover:border-blue-300'
                    } disabled:opacity-60`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {entryMethod === 'AMBOS' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
                  <div>
                    <label className="text-[10px] font-black text-slate-500 uppercase tracking-wider ml-1 mb-1 block">
                      Valor no PIX (R$)
                    </label>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      disabled={readOnly}
                      value={pixBalance || ''}
                      onChange={(e) => {
                        const val = Number(e.target.value) || 0;
                        setPixBalance(val);
                        if (totalRevenue > 0 && val <= totalRevenue) {
                          setCashBalance(Math.round((totalRevenue - val) * 100) / 100);
                        }
                      }}
                      className="w-full min-h-[48px] p-3.5 bg-slate-50 rounded-2xl font-black text-sm outline-none border-2 border-transparent focus:bg-white focus:border-blue-200 transition-all"
                      placeholder="0,00"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-black text-slate-500 uppercase tracking-wider ml-1 mb-1 block">
                      Valor em Dinheiro (R$)
                    </label>
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      disabled={readOnly}
                      value={cashBalance || ''}
                      onChange={(e) => {
                        const val = Number(e.target.value) || 0;
                        setCashBalance(val);
                        if (totalRevenue > 0 && val <= totalRevenue) {
                          setPixBalance(Math.round((totalRevenue - val) * 100) / 100);
                        }
                      }}
                      className="w-full min-h-[48px] p-3.5 bg-slate-50 rounded-2xl font-black text-sm outline-none border-2 border-transparent focus:bg-white focus:border-blue-200 transition-all"
                      placeholder="0,00"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'DESPESAS' && (
          <div className="space-y-6 sm:space-y-10 animate-in slide-in-from-right-8 duration-300 relative z-10">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-10">
              <div className="space-y-4 sm:space-y-6">
                <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
                  <div className="w-8 h-8 bg-blue-50 rounded-xl flex items-center justify-center text-[#1d4ed8]">
                    <Wallet size={16} />
                  </div>
                  <h4 className="text-[10px] font-black uppercase text-slate-900 tracking-widest">
                    Categorias de Despesas (Modelo Oficial)
                  </h4>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
                  {[
                    { label: 'AJUDA MISSIONÁRIA', val: missions, set: setMissions },
                    { label: 'ALUGUEL', val: rent, set: setRent },
                    { label: 'ÁGUA', val: water, set: setWater },
                    { label: 'ENERGIA', val: energy, set: setEnergy },
                    { label: 'ÁGUA E COPOS', val: aguaECopos, set: setAguaECopos },
                    { label: 'MATERIAL DE LIMPEZA', val: cleaning, set: setCleaning },
                    { label: 'SANTA CEIA', val: santaCeia, set: setSantaCeia },
                    { label: 'GASOLINA', val: gasolina, set: setGasolina },
                    {
                      label: 'MATERIAL SECRETARIA/TESOURARIA',
                      val: materialSecretaria,
                      set: setMaterialSecretaria,
                    },
                    {
                      label: 'OUTRAS DESPESAS MINISTERIAIS',
                      val: outrasDespesasMinisteriais,
                      set: setOutrasDespesasMinisteriais,
                    },
                  ].map((item) => (
                    <div key={item.label}>
                      <label className="text-[9px] font-black text-slate-500 uppercase tracking-widest ml-2 mb-1 block">
                        {item.label}
                      </label>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        disabled={readOnly}
                        value={item.val || ''}
                        onChange={(e) => item.set(Number(e.target.value))}
                        className="w-full min-h-[48px] p-3.5 bg-slate-50 rounded-2xl font-black text-sm outline-none border-2 border-transparent focus:bg-white focus:border-blue-200 transition-all"
                        placeholder="0,00"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-4 sm:space-y-6">
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 bg-blue-50 rounded-xl flex items-center justify-center text-[#1d4ed8] shrink-0">
                      <Info size={16} />
                    </div>
                    <h4 className="text-[10px] font-black uppercase text-slate-900 tracking-widest truncate">
                      Outras Despesas
                    </h4>
                  </div>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() =>
                        setOtherExpenses([
                          ...otherExpenses,
                          { id: crypto.randomUUID(), description: '', value: 0 },
                        ])
                      }
                      className="min-h-[40px] flex items-center gap-1.5 px-3 py-2 bg-blue-50 text-[#1d4ed8] rounded-xl hover:bg-[#1d4ed8] hover:text-white transition-all text-[9px] font-black uppercase tracking-wider shrink-0 active-scale"
                    >
                      <Plus size={13} /> Nova Despesa
                    </button>
                  )}
                </div>

                <div className="space-y-3">
                  {otherExpenses.length === 0 && (
                    <p className="text-[11px] text-slate-400 font-medium py-2 leading-relaxed">
                      Os repasses de 20% (Repasse Sede e Prebenda Ministerial) são calculados automaticamente. Toque em &ldquo;Nova Despesa&rdquo; para adicionar outras.
                    </p>
                  )}
                  {otherExpenses.map((item) => (
                    <div key={item.id} className="flex flex-col sm:flex-row gap-2 sm:gap-3 sm:items-center p-2.5 sm:p-0 bg-slate-50/70 sm:bg-transparent rounded-2xl sm:rounded-none border border-slate-100 sm:border-0">
                      <input
                        type="text"
                        disabled={readOnly}
                        value={item.description}
                        onChange={(e) =>
                          setOtherExpenses(
                            otherExpenses.map((i) =>
                              i.id === item.id ? { ...i, description: e.target.value } : i
                            )
                          )
                        }
                        className="w-full sm:flex-1 min-h-[46px] p-3.5 bg-white sm:bg-slate-50 rounded-xl text-xs font-bold outline-none focus:bg-white border border-slate-200 sm:border-transparent focus:border-blue-200 uppercase"
                        placeholder="Nome da Despesa"
                      />
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.01"
                          disabled={readOnly}
                          value={item.value || ''}
                          onChange={(e) =>
                            setOtherExpenses(
                              otherExpenses.map((i) =>
                                i.id === item.id ? { ...i, value: Number(e.target.value) } : i
                              )
                            )
                          }
                          className="flex-1 sm:w-32 min-h-[46px] p-3.5 bg-white sm:bg-slate-50 rounded-xl text-xs font-black outline-none focus:bg-white border border-slate-200 sm:border-transparent focus:border-blue-200"
                          placeholder="0,00"
                        />
                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() =>
                              setOtherExpenses(otherExpenses.filter((i) => i.id !== item.id))
                            }
                            title="Excluir despesa"
                            className="min-w-[46px] min-h-[46px] flex items-center justify-center bg-rose-50 text-rose-600 hover:bg-rose-600 hover:text-white rounded-xl transition-colors shrink-0 active-scale"
                          >
                            <Trash2 size={16} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'ANEXOS' && (
          <div className="space-y-6 animate-in slide-in-from-right-4">
            {isDriveConfigured && !googleToken && !skipGoogleDrive ? (
              <div className="bg-slate-50 border border-slate-100 rounded-[2rem] p-8 text-center flex flex-col items-center justify-center space-y-5 shadow-sm max-w-xl mx-auto my-6">
                <div className="w-12 h-12 bg-blue-50 rounded-2xl flex items-center justify-center text-[#1d4ed8]">
                  <Cloud size={24} className="animate-pulse" />
                </div>
                <div>
                  <h4 className="text-xs font-black uppercase text-slate-800 tracking-tight">
                    Armazenamento em Nuvem Ativo
                  </h4>
                  <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wide mt-2 max-w-sm mx-auto leading-relaxed">
                    Conecte sua conta Google Drive ou utilize o armazenamento local:
                  </p>
                </div>
                {googleError && (
                  <p className="text-[8px] font-black text-rose-500 uppercase bg-rose-50 px-4 py-2 rounded-xl border border-rose-100 max-w-sm">
                    {googleError}
                  </p>
                )}
                <div className="flex flex-col sm:flex-row gap-3 w-full justify-center">
                  <button
                    type="button"
                    disabled={isGoogleLoading}
                    onClick={handleConnectGoogle}
                    className="px-6 py-4 bg-[#1d4ed8] text-white rounded-2xl font-black text-[9px] uppercase tracking-widest shadow-lg shadow-blue-100 active-scale hover:bg-blue-800 transition-all flex items-center justify-center gap-2"
                  >
                    {isGoogleLoading ? (
                      <RefreshCw className="animate-spin" size={14} />
                    ) : (
                      <Cloud size={14} />
                    )}
                    Conectar Google Drive
                  </button>
                  <button
                    type="button"
                    onClick={() => setSkipGoogleDrive(true)}
                    className="px-6 py-4 bg-slate-200/60 text-slate-600 rounded-2xl font-black text-[9px] uppercase tracking-widest active-scale hover:bg-slate-200 transition-all text-center"
                  >
                    Usar Envio Local
                  </button>
                </div>
              </div>
            ) : (
              <>
                {!readOnly && (
                  <div
                    onClick={() => !isUploadingToDrive && fileInputRef.current?.click()}
                    className={`border-2 border-dashed ${
                      isUploadingToDrive
                        ? 'border-blue-100 bg-blue-50/10 cursor-not-allowed'
                        : 'border-slate-200 hover:border-blue-300 cursor-pointer'
                    } rounded-[2rem] p-12 text-center group transition-all`}
                  >
                    {isUploadingToDrive ? (
                      <RefreshCw
                        size={48}
                        className="mx-auto text-[#1d4ed8] animate-spin mb-4"
                      />
                    ) : (
                      <UploadCloud
                        size={48}
                        className="mx-auto text-slate-300 group-hover:text-[#1d4ed8] mb-4 transition-colors"
                      />
                    )}
                    <h4 className="text-[10px] font-black uppercase text-slate-500 group-hover:text-[#1d4ed8]">
                      {isUploadingToDrive
                        ? 'Enviando ao Google Drive...'
                        : 'Comprovantes / Fotos'}
                    </h4>
                    <input
                      type="file"
                      ref={fileInputRef}
                      className="hidden"
                      multiple
                      accept="image/*"
                      onChange={handleFileChange}
                      disabled={isUploadingToDrive}
                    />
                  </div>
                )}
              </>
            )}

            {(isCompressing || isUploadingToDrive) && (
              <div className="flex items-center justify-center gap-2 text-[#1d4ed8] font-black text-[9px] uppercase">
                <RefreshCw size={14} className="animate-spin" />
                Processando comprovantes...
              </div>
            )}

            {attachments.length > 0 && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-blue-50/70 border border-blue-200/80 p-3.5 sm:p-4 rounded-2xl">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-black text-slate-800 uppercase tracking-wider">
                    Fotos e Comprovantes Anexados ({attachments.length})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadAllPhotos}
                  disabled={isDownloadingAll}
                  className="min-h-[42px] flex items-center justify-center gap-2 px-4 py-2.5 bg-[#1d4ed8] hover:bg-blue-800 text-white rounded-xl text-[10px] font-black uppercase tracking-wider shadow-sm active-scale transition-all disabled:opacity-50"
                  title="Baixar todas as fotos anexadas"
                >
                  {isDownloadingAll ? (
                    <RefreshCw size={14} className="animate-spin" />
                  ) : (
                    <Download size={14} />
                  )}
                  {isDownloadingAll ? 'Baixando Fotos...' : 'Baixar Todas as Fotos'}
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {attachments.map((at, idx) => (
                <div
                  key={idx}
                  className="relative rounded-2xl overflow-hidden aspect-square border border-slate-200 group shadow-sm hover:shadow-md transition-all bg-slate-100"
                >
                  <img
                    src={at.data}
                    alt={at.name || `Foto ${idx + 1}`}
                    onClick={() => setSelectedPhotoPreview(at)}
                    className="w-full h-full object-cover cursor-pointer hover:scale-105 transition-transform duration-300"
                  />

                  {/* Botão de Download fixo no card (fácil acesso no celular) */}
                  <button
                    type="button"
                    onClick={() => handleDownloadSinglePhoto(at, idx)}
                    title="Baixar foto anexada"
                    className="absolute top-2 left-2 z-10 p-2 bg-slate-900/80 hover:bg-[#1d4ed8] text-white rounded-xl transition-all shadow-md active-scale"
                  >
                    <Download size={13} />
                  </button>

                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => handleDeleteAttachment(idx)}
                      title="Excluir comprovante"
                      className="absolute top-2 right-2 z-10 p-2 bg-rose-600/90 text-white rounded-xl hover:bg-rose-700 transition-all shadow-md active-scale"
                    >
                      <Trash2 size={13} />
                    </button>
                  )}

                  {/* Overlay em desktop/hover */}
                  <div className="absolute inset-0 bg-slate-900/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2 p-2 pointer-events-none group-hover:pointer-events-auto">
                    <button
                      type="button"
                      onClick={() => setSelectedPhotoPreview(at)}
                      className="p-2 bg-white text-slate-800 rounded-lg hover:bg-slate-100 transition-all shadow-md"
                      title="Visualizar em tamanho real"
                    >
                      <Eye size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadSinglePhoto(at, idx)}
                      className="px-2.5 py-1.5 bg-[#1d4ed8] text-white rounded-lg hover:bg-blue-800 transition-all shadow-md flex items-center gap-1 text-[9px] font-black uppercase"
                      title="Baixar Foto"
                    >
                      <Download size={12} /> Baixar
                    </button>
                    {(at.viewLink || at.data.startsWith('http')) && (
                      <a
                        href={at.viewLink || at.data}
                        target="_blank"
                        rel="noreferrer"
                        className="p-2 bg-white text-slate-800 rounded-lg hover:bg-slate-100 transition-all shadow-md"
                        title="Abrir link original"
                      >
                        <ExternalLink size={14} />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'RESUMO' && (
          <div className="space-y-6 animate-in slide-in-from-right-8 duration-500 relative z-10">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100 print:hidden">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 bg-blue-50 rounded-xl flex items-center justify-center text-[#1d4ed8]">
                  <FileText size={16} />
                </div>
                <div>
                  <h4 className="text-[10px] font-black uppercase text-slate-900 tracking-widest">
                    Relatório Financeiro da Congregação
                  </h4>
                  <p className="text-[8px] font-bold text-slate-400 uppercase tracking-wider">
                    Conferência Matemática e Visualização Oficial da Unidade
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handlePrintReport}
                  className="px-5 py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-2xl text-[9px] font-black uppercase tracking-widest flex items-center justify-center gap-2 shadow-md transition-all active-scale"
                >
                  <Printer size={14} /> Imprimir Relatório
                </button>
                <button
                  type="button"
                  onClick={generatePDF}
                  className="px-5 py-3 bg-[#1d4ed8] hover:bg-blue-800 text-white rounded-2xl text-[9px] font-black uppercase tracking-widest flex items-center justify-center gap-2 shadow-md transition-all active-scale"
                >
                  <Download size={14} /> Baixar Relatório em PDF
                </button>
              </div>
            </div>

            {/* Assistente de Zeramento de Congregação (Regra Ministerial ADGU) */}
            {!(initialData?.institutionName || session.institution || '').toUpperCase().includes('SEDE') && currentBalance > 0 && !readOnly && (
              <div className="bg-amber-50/80 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0 mt-0.5">
                    <Sparkles size={16} />
                  </div>
                  <div>
                    <h5 className="text-[10px] font-black uppercase text-amber-900 tracking-wide">
                      Regra Ministerial ADGU: Saldo Zerado da Congregação
                    </h5>
                    <p className="text-[9px] text-amber-800 font-semibold mt-0.5">
                      Todas as congregações encerram com saldo zerado. Há uma sobra positiva de{' '}
                      <span className="font-black font-mono">{formatBRL(currentBalance)}</span>.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const surplus = currentBalance;
                    setOtherExpenses((prev) => [
                      ...prev,
                      {
                        id: crypto.randomUUID(),
                        description: 'ZERAMENTO DE SALDO (REPASSE SEDE)',
                        value: surplus,
                      },
                    ]);
                  }}
                  className="px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-[8.5px] font-black uppercase tracking-wider transition-all shadow-xs shrink-0 active-scale"
                >
                  Zerar Saldo (Lançar em Outras Despesas)
                </button>
              </div>
            )}

            <PrintableReportView report={getReportPDFData()} settings={churchSettings} forceMode="NORMAL" />
          </div>
        )}
      </div>

      {saveError && activeTab === 'RESUMO' && (
        <div className="mx-4 sm:mx-0 p-4 bg-rose-50 border border-rose-100 rounded-2xl flex items-center gap-3 text-rose-600 animate-in shake duration-300">
          <AlertCircle size={20} className="shrink-0" />
          <p className="text-[10px] font-black uppercase">{saveError}</p>
        </div>
      )}

      <div className="flex gap-2.5 sm:gap-4 px-0 print:hidden">
        {activeTab !== 'RECEITAS' && (
          <button
            type="button"
            onClick={() => {
              const tabs: FormTab[] = ['RECEITAS', 'DESPESAS', 'ANEXOS', 'RESUMO'];
              const idx = tabs.indexOf(activeTab);
              setActiveTab(tabs[Math.max(0, idx - 1)]);
            }}
            className="min-h-[52px] px-5 sm:px-7 py-3.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-2xl sm:rounded-[2rem] font-black text-[11px] uppercase tracking-wider flex items-center justify-center gap-2 active-scale shadow-sm transition-all shrink-0"
          >
            <ArrowLeft size={16} /> Anterior
          </button>
        )}
        {activeTab !== 'RESUMO' ? (
          <button
            type="button"
            onClick={() => {
              const tabs: FormTab[] = ['RECEITAS', 'DESPESAS', 'ANEXOS', 'RESUMO'];
              const idx = tabs.indexOf(activeTab);
              setActiveTab(tabs[idx + 1]);
            }}
            className="flex-1 min-h-[52px] py-3.5 sm:py-5 bg-[#1d4ed8] hover:bg-blue-800 text-white rounded-2xl sm:rounded-[2rem] font-black text-[11px] uppercase tracking-widest flex items-center justify-center gap-2 active-scale shadow-xl shadow-blue-200 transition-all"
          >
            Próxima Etapa <ArrowRight size={18} />
          </button>
        ) : (
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isSaving || (readOnly && session.role !== 'ADMIN')}
            className={`flex-1 min-h-[52px] py-3.5 sm:py-5 text-white rounded-2xl sm:rounded-[2rem] font-black text-[11px] uppercase tracking-widest flex items-center justify-center gap-2 active-scale shadow-xl transition-all ${
              readOnly && session.role !== 'ADMIN'
                ? 'bg-slate-300 shadow-none cursor-not-allowed'
                : 'bg-[#1d4ed8] hover:bg-blue-800 shadow-blue-200'
            }`}
          >
            {isSaving ? (
              <RefreshCw className="animate-spin" size={20} />
            ) : readOnly && session.role !== 'ADMIN' ? (
              'Apenas Visualização'
            ) : (
              <>
                <CheckCircle size={18} /> Salvar Relatório
              </>
            )}
          </button>
        )}
      </div>

      {/* Modal de Pré-visualização da Foto em Alta Resolução */}
      {selectedPhotoPreview && (
        <div className="fixed inset-0 z-[100] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-3xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl animate-in zoom-in-95">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2 truncate">
                <FileText size={16} className="text-[#1d4ed8] shrink-0" />
                <span className="text-xs font-black text-slate-800 uppercase truncate">
                  {selectedPhotoPreview.name || 'Foto do Comprovante'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadSinglePhoto(selectedPhotoPreview, 0)}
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
    </div>
  );
};
