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
  Save,
  Clock,
  FolderOpen,
  RotateCcw,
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
import {
  ReportDraft,
  getAutoDraftId,
  getDraftById,
  getDraftsForSession,
  upsertReportDraft,
  deleteReportDraft,
  hasDraftMeaningfulData,
  formatDraftTime,
} from '../services/draftService';
import { PrintableReportView } from './PrintableReportView';

interface ReportFormProps {
  session: UserSession;
  initialData?: FinancialReport;
  initialDraft?: ReportDraft;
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

const MONTH_NAMES_PT = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

const getCurrentCompetence = (): string => {
  const now = new Date();
  return `${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
};

const getPreviousCompetence = (): string => {
  const now = new Date();
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${String(prev.getMonth() + 1).padStart(2, '0')}/${prev.getFullYear()}`;
};

const formatCompetenceShortLabel = (comp: string): string => {
  const [mStr, yStr] = (comp || '').split('/');
  const mIdx = Number(mStr) - 1;
  const monthName = MONTH_NAMES_PT[mIdx] || mStr;
  return `${monthName}/${yStr}`;
};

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
  initialDraft,
  readOnly = false,
  onFinished,
  onCancel,
}) => {
  const unitNameForDraft = initialDraft?.institutionName || initialData?.institutionName || session.institution;
  const autoDraftId = getAutoDraftId(session.id, unitNameForDraft, initialData?.id);

  // Resolve initial draft (explicitly opened draft OR automatically recovered unsaved draft on new report)
  const [resolvedInitialDraft] = useState<ReportDraft | null>(() => {
    if (readOnly) return null;
    if (initialDraft) return initialDraft;
    if (!initialData) {
      const autoSaved = getDraftById(autoDraftId);
      if (autoSaved && hasDraftMeaningfulData(autoSaved)) {
        return autoSaved;
      }
    }
    return null;
  });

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

  const currentComp = getCurrentCompetence();
  const previousComp = getPreviousCompetence();
  const currentYearNum = new Date().getFullYear();

  const [activeDraftId, setActiveDraftId] = useState<string>(
    resolvedInitialDraft?.id || autoDraftId
  );
  const [activeDraftKind, setActiveDraftKind] = useState<'AUTO' | 'MANUAL'>(
    resolvedInitialDraft?.kind || 'AUTO'
  );
  const [restoredDraftNotice, setRestoredDraftNotice] = useState<string | null>(
    resolvedInitialDraft
      ? resolvedInitialDraft.kind === 'MANUAL'
        ? `Rascunho aberto (${formatDraftTime(resolvedInitialDraft.updatedAt)})`
        : `Rascunho recuperado automaticamente (${formatDraftTime(resolvedInitialDraft.updatedAt)})`
      : null
  );
  const [draftFeedback, setDraftFeedback] = useState<string | null>(null);
  const [lastDraftSavedAt, setLastDraftSavedAt] = useState<string | null>(
    resolvedInitialDraft?.updatedAt || null
  );
  const [savedDrafts, setSavedDrafts] = useState<ReportDraft[]>(() =>
    getDraftsForSession(session.id, session.institution, session.role === 'ADMIN')
  );
  const [showDraftsPanel, setShowDraftsPanel] = useState<boolean>(false);

  const [activeTab, setActiveTab] = useState<FormTab>(
    readOnly ? 'RESUMO' : resolvedInitialDraft?.activeTab || 'RECEITAS'
  );
  const [date, setDate] = useState(
    resolvedInitialDraft?.date || initialData?.date || new Date().toISOString().split('T')[0]
  );
  const [competence, setCompetence] = useState<string>(
    resolvedInitialDraft?.competence ||
      initialData?.competence ||
      (initialData?.date ? getCompetenceFromDate(initialData.date) : currentComp)
  );

  const [tithes, setTithes] = useState(resolvedInitialDraft?.tithes ?? initialData?.tithes ?? 0);
  const [offers, setOffers] = useState(resolvedInitialDraft?.offers ?? initialData?.offers ?? 0);
  const [specialOffers, setSpecialOffers] = useState(
    resolvedInitialDraft?.specialOffers ?? initialData?.specialOffers ?? 0
  );
  const [interestRevenue, setInterestRevenue] = useState(
    resolvedInitialDraft?.interestRevenue ??
      initialData?.interestRevenue ??
      initialData?.financialRevenue ??
      0
  );
  const [rentRevenue, setRentRevenue] = useState(
    resolvedInitialDraft?.rentRevenue ?? initialData?.rentRevenue ?? 0
  );
  const [otherRevenues, setOtherRevenues] = useState<MiscItem[]>(
    resolvedInitialDraft?.otherRevenues || initialData?.otherRevenues || []
  );

  const [rent, setRent] = useState(resolvedInitialDraft?.rent ?? initialData?.rent ?? 0);
  const [water, setWater] = useState(resolvedInitialDraft?.water ?? initialData?.water ?? 0);
  const [energy, setEnergy] = useState(resolvedInitialDraft?.energy ?? initialData?.energy ?? 0);
  const [internet, setInternet] = useState(resolvedInitialDraft?.internet ?? initialData?.internet ?? 0);
  const [cleaning, setCleaning] = useState(resolvedInitialDraft?.cleaning ?? initialData?.cleaning ?? 0);
  const [maintenance, setMaintenance] = useState(
    resolvedInitialDraft?.maintenance ?? initialData?.maintenance ?? 0
  );
  const [missions, setMissions] = useState(resolvedInitialDraft?.missions ?? initialData?.missions ?? 0);
  const [social, setSocial] = useState(resolvedInitialDraft?.social ?? initialData?.social ?? 0);

  // Standard consolidated model expense categories stored in otherExpenses JSONB
  const [aguaECopos, setAguaECopos] = useState<number>(() =>
    resolvedInitialDraft ? resolvedInitialDraft.aguaECopos || 0 : extractInitialSpecialExpense('ÁGUA E COPOS')
  );
  const [santaCeia, setSantaCeia] = useState<number>(() =>
    resolvedInitialDraft ? resolvedInitialDraft.santaCeia || 0 : extractInitialSpecialExpense('SANTA CEIA')
  );
  const [gasolina, setGasolina] = useState<number>(() =>
    resolvedInitialDraft ? resolvedInitialDraft.gasolina || 0 : extractInitialSpecialExpense('GASOLINA')
  );
  const [materialSecretaria, setMaterialSecretaria] = useState<number>(() =>
    resolvedInitialDraft
      ? resolvedInitialDraft.materialSecretaria || 0
      : extractInitialSpecialExpense('MATERIAL SECRETARIA/TESOURARIA')
  );
  const [outrasDespesasMinisteriais, setOutrasDespesasMinisteriais] = useState<number>(() =>
    resolvedInitialDraft
      ? resolvedInitialDraft.outrasDespesasMinisteriais || 0
      : extractInitialSpecialExpense('OUTRAS DESPESAS MINISTERIAIS')
  );

  const [otherExpenses, setOtherExpenses] = useState<MiscItem[]>(() =>
    resolvedInitialDraft ? resolvedInitialDraft.otherExpenses || [] : extractInitialCustomOtherExpenses()
  );

  const [attachments, setAttachments] = useState<
    { name: string; type: string; data: string; driveId?: string; viewLink?: string }[]
  >(resolvedInitialDraft?.attachments || initialData?.attachments || []);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isCompressing, setIsCompressing] = useState(false);
  const [previousBalance, setPreviousBalance] = useState(
    resolvedInitialDraft?.previousBalance ?? initialData?.previousBalance ?? 0
  );
  const cashBalance = initialData?.cashBalance || 0;
  const pixBalance = initialData?.pixBalance || 0;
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
    const refreshDrafts = () => {
      setSavedDrafts(getDraftsForSession(session.id, session.institution, session.role === 'ADMIN'));
    };
    window.addEventListener('drafts-updated', refreshDrafts);
    return () => window.removeEventListener('drafts-updated', refreshDrafts);
  }, [session.id, session.institution, session.role]);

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
    } else if (!resolvedInitialDraft) {
      getReports(session.institution).then((reports) => {
        if (reports && reports.length > 0) {
          const sorted = [...reports].sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());
          if (sorted[0] && typeof sorted[0].currentBalance === 'number') {
            setPreviousBalance(sorted[0].currentBalance);
          }
        }
      }).catch(() => {});
    }
  }, [initialData, session.institution, resolvedInitialDraft]);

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
      cashBalance,
      pixBalance,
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

  const buildDraftPayload = (id: string, kind: 'AUTO' | 'MANUAL'): ReportDraft => ({
    id,
    kind,
    institutionName: unitNameForDraft,
    userId: initialData?.userId || session.id,
    reporterName: initialData?.reporterName || session.name,
    sourceReportId: initialData?.id,
    activeTab,
    date,
    competence: competence || getCompetenceFromDate(date),
    previousBalance,
    tithes,
    offers,
    specialOffers,
    interestRevenue,
    rentRevenue,
    otherRevenues,
    rent,
    water,
    energy,
    internet,
    cleaning,
    maintenance,
    missions,
    social,
    aguaECopos,
    santaCeia,
    gasolina,
    materialSecretaria,
    outrasDespesasMinisteriais,
    otherExpenses,
    attachments,
    totalRevenue,
    totalExpenses,
    currentBalance,
    updatedAt: new Date().toISOString(),
  });

  // Auto-save safety draft whenever the user edits any field (so accidental exit never loses data)
  useEffect(() => {
    if (readOnly || submittedReport) return;
    const timer = window.setTimeout(() => {
      const payload = buildDraftPayload(activeDraftId, activeDraftKind);
      if (hasDraftMeaningfulData(payload)) {
        const ok = upsertReportDraft(payload);
        if (ok) {
          setLastDraftSavedAt(payload.updatedAt);
        }
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [
    readOnly,
    submittedReport,
    activeDraftId,
    activeDraftKind,
    activeTab,
    date,
    competence,
    previousBalance,
    tithes,
    offers,
    specialOffers,
    interestRevenue,
    rentRevenue,
    otherRevenues,
    rent,
    water,
    energy,
    internet,
    cleaning,
    maintenance,
    missions,
    social,
    aguaECopos,
    santaCeia,
    gasolina,
    materialSecretaria,
    outrasDespesasMinisteriais,
    otherExpenses,
    attachments,
  ]);

  const handleSaveManualDraft = () => {
    if (readOnly) return;
    const manualId =
      activeDraftKind === 'MANUAL' ? activeDraftId : `draft:${crypto.randomUUID()}`;
    const payload = buildDraftPayload(manualId, 'MANUAL');
    const ok = upsertReportDraft(payload);
    if (ok) {
      if (activeDraftId !== manualId && activeDraftId.startsWith('auto:')) {
        deleteReportDraft(activeDraftId);
      }
      setActiveDraftId(manualId);
      setActiveDraftKind('MANUAL');
      setLastDraftSavedAt(payload.updatedAt);
      setRestoredDraftNotice(null);
      setDraftFeedback('Rascunho salvo! Se você sair, poderá continuar depois sem perder nada.');
      window.setTimeout(() => setDraftFeedback(null), 4000);
    }
  };

  const handleApplyDraft = (draft: ReportDraft) => {
    setActiveDraftId(draft.id);
    setActiveDraftKind(draft.kind);
    setActiveTab(draft.activeTab || 'RECEITAS');
    setDate(draft.date || new Date().toISOString().split('T')[0]);
    setCompetence(draft.competence || currentComp);
    setPreviousBalance(draft.previousBalance || 0);
    setTithes(draft.tithes || 0);
    setOffers(draft.offers || 0);
    setSpecialOffers(draft.specialOffers || 0);
    setInterestRevenue(draft.interestRevenue || 0);
    setRentRevenue(draft.rentRevenue || 0);
    setOtherRevenues(draft.otherRevenues || []);
    setRent(draft.rent || 0);
    setWater(draft.water || 0);
    setEnergy(draft.energy || 0);
    setInternet(draft.internet || 0);
    setCleaning(draft.cleaning || 0);
    setMaintenance(draft.maintenance || 0);
    setMissions(draft.missions || 0);
    setSocial(draft.social || 0);
    setAguaECopos(draft.aguaECopos || 0);
    setSantaCeia(draft.santaCeia || 0);
    setGasolina(draft.gasolina || 0);
    setMaterialSecretaria(draft.materialSecretaria || 0);
    setOutrasDespesasMinisteriais(draft.outrasDespesasMinisteriais || 0);
    setOtherExpenses(draft.otherExpenses || []);
    setAttachments(draft.attachments || []);
    setLastDraftSavedAt(draft.updatedAt);
    setRestoredDraftNotice(`Rascunho carregado (${formatDraftTime(draft.updatedAt)})`);
    setShowDraftsPanel(false);
  };

  const handleDiscardCurrentDraft = () => {
    deleteReportDraft(activeDraftId);
    deleteReportDraft(autoDraftId);
    setActiveDraftId(autoDraftId);
    setActiveDraftKind('AUTO');
    setRestoredDraftNotice(null);
    setLastDraftSavedAt(null);
    setDate(new Date().toISOString().split('T')[0]);
    setCompetence(currentComp);
    setTithes(0);
    setOffers(0);
    setSpecialOffers(0);
    setInterestRevenue(0);
    setRentRevenue(0);
    setOtherRevenues([]);
    setRent(0);
    setWater(0);
    setEnergy(0);
    setInternet(0);
    setCleaning(0);
    setMaintenance(0);
    setMissions(0);
    setSocial(0);
    setAguaECopos(0);
    setSantaCeia(0);
    setGasolina(0);
    setMaterialSecretaria(0);
    setOutrasDespesasMinisteriais(0);
    setOtherExpenses([]);
    setAttachments([]);
    setActiveTab('RECEITAS');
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
      cashBalance,
      pixBalance,
      attachments,
      createdAt: initialData?.createdAt || new Date().toISOString(),
      noDiscount,
    };
    try {
      await saveReport(report);
      // Clear draft once report is officially submitted
      deleteReportDraft(activeDraftId);
      deleteReportDraft(autoDraftId);
      setRestoredDraftNotice(null);
      setLastDraftSavedAt(null);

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
        <div className="bg-white p-2.5 sm:p-6 rounded-2xl sm:rounded-3xl border border-slate-200 shadow-sm print:hidden">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3 mb-3 sm:mb-4 px-1">
            <span className="text-xs font-black text-slate-800 uppercase flex items-center gap-2">
              <FileText size={16} className="text-emerald-600 shrink-0" /> Folha Oficial do Relatório Enviado
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSubmittedReport(null);
                  setActiveTab('RECEITAS');
                }}
                className="text-xs font-black uppercase text-[#1d4ed8] hover:underline"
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

      {/* Header — Mobile-First Clean Layout */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-5 print:hidden">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onCancel}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center gap-2 px-3 sm:px-4 py-2 bg-white text-slate-700 border border-slate-200 rounded-xl shadow-xs hover:text-[#1d4ed8] hover:border-blue-200 transition-all active-scale text-xs font-bold shrink-0"
            title="Voltar"
          >
            <ArrowLeft size={18} /> <span className="hidden sm:inline">Voltar</span>
          </button>
          <div className="min-w-0 flex-1">
            <h2 className="text-base sm:text-xl font-black text-slate-900 tracking-tight leading-tight truncate">
              {readOnly
                ? 'Visualizar Relatório'
                : initialData
                ? 'Editar Relatório'
                : 'Novo Relatório'}
            </h2>
            <p className="text-xs font-medium text-slate-500 mt-0.5 truncate">
              <span className="text-[#1d4ed8] font-bold">{dateInput}</span>
              <span aria-hidden="true"> · </span>
              <span>Comp. {competence || getCompetenceFromDate(date)}</span>
              {noDiscount && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className="text-amber-700 font-semibold">Sem 20%</span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {!readOnly && (
            <>
              <button
                type="button"
                onClick={handleSaveManualDraft}
                className="flex-1 sm:flex-none min-h-[44px] bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 px-3.5 py-2 rounded-xl flex items-center justify-center gap-1.5 transition-all active-scale text-xs font-bold whitespace-nowrap"
              >
                <Save size={15} />
                <span>Salvar Rascunho</span>
              </button>
              {savedDrafts.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowDraftsPanel((v) => !v)}
                  className="min-h-[44px] bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 px-3.5 py-2 rounded-xl flex items-center justify-center gap-1.5 transition-all active-scale text-xs font-bold whitespace-nowrap"
                >
                  <FolderOpen size={15} className="text-[#1d4ed8]" />
                  <span>Rascunhos ({savedDrafts.length})</span>
                </button>
              )}
            </>
          )}
          <button
            type="button"
            onClick={generatePDF}
            className="min-h-[44px] bg-blue-50 text-[#1d4ed8] px-3.5 py-2 rounded-xl border border-blue-200/80 flex items-center justify-center gap-1.5 hover:bg-[#1d4ed8] hover:text-white transition-all active-scale text-xs font-bold whitespace-nowrap"
          >
            <Download size={15} />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={handlePrintReport}
            className="hidden sm:flex min-h-[44px] bg-slate-900 text-white px-3.5 py-2 rounded-xl items-center justify-center gap-1.5 hover:bg-slate-800 transition-all active-scale text-xs font-bold whitespace-nowrap"
          >
            <Printer size={15} />
            <span>Imprimir</span>
          </button>
          {initialData?.locked && (
            <div className="min-h-[40px] bg-blue-50 text-[#1d4ed8] px-3 py-2 rounded-xl border border-blue-100 flex items-center justify-center gap-1.5 text-xs font-bold">
              <Lock size={14} />
              <span>Apenas Leitura</span>
            </div>
          )}
        </div>
      </div>

      {/* Draft Auto-Save & Recovery Banner */}
      {!readOnly && (restoredDraftNotice || draftFeedback || lastDraftSavedAt) && (
        <div className="print:hidden space-y-2">
          {draftFeedback && (
            <div className="px-4 py-3 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-2xl flex items-center gap-2.5 text-xs font-semibold">
              <CheckCircle size={16} className="text-emerald-600 shrink-0" />
              <span>{draftFeedback}</span>
            </div>
          )}

          {restoredDraftNotice && (
            <div className="px-4 py-3 bg-amber-50 border border-amber-200 text-amber-950 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <Clock size={16} className="text-amber-700 shrink-0" />
                <span>{restoredDraftNotice}</span>
              </div>
              <button
                type="button"
                onClick={handleDiscardCurrentDraft}
                className="min-h-[38px] px-3 py-1.5 bg-white hover:bg-rose-50 text-rose-700 border border-amber-200 hover:border-rose-200 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 self-start sm:self-auto"
              >
                <RotateCcw size={13} /> Começar do zero
              </button>
            </div>
          )}

          {!restoredDraftNotice && !draftFeedback && lastDraftSavedAt && (
            <div className="px-1 flex items-center justify-between text-[11px] text-slate-500 font-medium">
              <span className="inline-flex items-center gap-1.5">
                <Clock size={12} className="text-slate-400" />
                Rascunho salvo automaticamente ({formatDraftTime(lastDraftSavedAt)})
              </span>
            </div>
          )}
        </div>
      )}

      {/* Drawer / Lista de Rascunhos Salvos */}
      {!readOnly && showDraftsPanel && savedDrafts.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 print:hidden">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FolderOpen size={16} className="text-[#1d4ed8]" />
              Rascunhos Salvos ({savedDrafts.length})
            </h3>
            <button
              type="button"
              onClick={() => setShowDraftsPanel(false)}
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
              aria-label="Fechar rascunhos"
            >
              <X size={16} />
            </button>
          </div>
          <div className="space-y-2.5">
            {savedDrafts.map((d) => {
              const isCurrent = d.id === activeDraftId;
              return (
                <div
                  key={d.id}
                  className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                    isCurrent ? 'bg-blue-50/60 border-blue-200' : 'bg-slate-50 border-slate-200/80'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">
                      {d.institutionName} · Comp. {d.competence}
                      {isCurrent && <span className="text-[#1d4ed8] ml-1.5">(Aberto agora)</span>}
                    </p>
                    <p className="text-[11px] text-slate-500 font-medium mt-0.5 tabular-nums">
                      Data {formatDateBR(d.date)} · Entradas {formatBRL(d.totalRevenue)} · Salvo {formatDraftTime(d.updatedAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {!isCurrent && (
                      <button
                        type="button"
                        onClick={() => handleApplyDraft(d)}
                        className="min-h-[40px] px-3.5 py-1.5 bg-[#1d4ed8] hover:bg-blue-800 text-white rounded-xl text-xs font-bold"
                      >
                        Continuar
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        deleteReportDraft(d.id);
                        if (d.id === activeDraftId) {
                          setActiveDraftId(autoDraftId);
                          setActiveDraftKind('AUTO');
                          setRestoredDraftNotice(null);
                        }
                      }}
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center bg-white text-rose-600 border border-slate-200 hover:bg-rose-50 rounded-xl"
                      title="Excluir rascunho"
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

      {/* Faixa de Totais em Tempo Real (facilita conferência no celular) */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3 print:hidden">
        <div className="bg-white rounded-xl sm:rounded-2xl border border-slate-200/90 px-3 py-2.5 sm:px-4 sm:py-3">
          <span className="text-[11px] font-semibold text-slate-500 block">Entradas</span>
          <span className="text-xs sm:text-base font-black text-[#1d4ed8] font-mono tabular-nums block truncate mt-0.5">
            {formatBRL(totalRevenue)}
          </span>
        </div>
        <div className="bg-white rounded-xl sm:rounded-2xl border border-slate-200/90 px-3 py-2.5 sm:px-4 sm:py-3">
          <span className="text-[11px] font-semibold text-slate-500 block">Saídas</span>
          <span className="text-xs sm:text-base font-black text-rose-700 font-mono tabular-nums block truncate mt-0.5">
            {formatBRL(totalExpenses)}
          </span>
        </div>
        <div className="bg-white rounded-xl sm:rounded-2xl border border-slate-200/90 px-3 py-2.5 sm:px-4 sm:py-3">
          <span className="text-[11px] font-semibold text-slate-500 block">Saldo Atual</span>
          <span
            className={`text-xs sm:text-base font-black font-mono tabular-nums block truncate mt-0.5 ${
              currentBalance < 0 ? 'text-rose-700' : 'text-emerald-700'
            }`}
          >
            {formatBRL(currentBalance)}
          </span>
        </div>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-4 bg-slate-100 p-1 rounded-2xl border border-slate-200/80 print:hidden gap-1">
        {(
          [
            { id: 'RECEITAS', label: 'Receitas' },
            { id: 'DESPESAS', label: 'Despesas' },
            { id: 'ANEXOS', label: attachments.length > 0 ? `Fotos (${attachments.length})` : 'Fotos' },
            { id: 'RESUMO', label: 'Resumo' },
          ] as { id: FormTab; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`min-h-[44px] py-2 px-1.5 sm:px-4 rounded-xl text-xs font-bold transition-all whitespace-nowrap truncate ${
              activeTab === tab.id
                ? 'bg-[#1d4ed8] text-white shadow-sm'
                : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200/90 p-3.5 sm:p-8 shadow-sm min-h-[400px] relative overflow-hidden print:hidden">
        {saveError && (
          <div className="mb-5 p-4 bg-rose-50 border border-rose-200 rounded-2xl flex items-center gap-3 text-rose-700 animate-in shake duration-300">
            <AlertCircle size={20} className="shrink-0" />
            <p className="text-xs font-bold">{saveError}</p>
          </div>
        )}

        {activeTab === 'RECEITAS' && (
          <div className="space-y-5 sm:space-y-8 animate-in fade-in duration-200 relative z-10">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5 sm:gap-4">
              {/* Card 1: Data do Relatório */}
              <div className="bg-slate-50/90 p-3.5 sm:p-4 rounded-2xl border border-slate-200/80 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <Calendar size={14} className="text-[#1d4ed8]" /> Data do Relatório
                    </label>
                    {!readOnly && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            const today = new Date().toISOString().split('T')[0];
                            setDate(today);
                          }}
                          className="min-h-[32px] text-[11px] font-bold px-2.5 py-1 rounded-lg bg-white text-slate-700 border border-slate-200 hover:text-[#1d4ed8] hover:border-blue-300 transition-all"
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
                          className="min-h-[32px] text-[11px] font-bold px-2.5 py-1 rounded-lg bg-white text-slate-700 border border-slate-200 hover:text-[#1d4ed8] hover:border-blue-300 transition-all"
                        >
                          Domingo
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="date"
                      disabled={readOnly}
                      value={date}
                      onChange={(e) => {
                        if (e.target.value) setDate(e.target.value);
                      }}
                      className="w-full min-h-[48px] px-3.5 py-2.5 bg-white rounded-xl border border-slate-200 font-bold text-base sm:text-sm text-slate-900 outline-none focus:border-[#1d4ed8] cursor-pointer"
                    />
                    <input
                      type="text"
                      disabled={readOnly}
                      value={dateInput}
                      onChange={(e) => handleDateInputChange(e.target.value)}
                      placeholder="DD/MM/AAAA"
                      className="hidden sm:block w-32 min-h-[48px] px-3 py-2.5 bg-white rounded-xl border border-slate-200 font-bold text-sm text-[#0f172a] focus:border-[#1d4ed8] outline-none text-center"
                    />
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 mt-2">
                  Dia do culto ou domingo deste fechamento semanal.
                </p>
              </div>

              {/* Card 2: Mês de Competência (Padrão: Mês Atual, editável) */}
              <div className="bg-indigo-50/70 p-4 rounded-3xl border border-indigo-200/80 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-[10px] font-black text-indigo-900 uppercase tracking-wider flex items-center gap-1.5">
                      <Sparkles size={14} className="text-indigo-600" /> Mês de Competência
                    </label>
                    <span className="text-[9px] font-black text-indigo-800 bg-white px-2 py-0.5 rounded-lg border border-indigo-200 uppercase">
                      {competence}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      disabled={readOnly}
                      value={competence.split('/')[0] || currentComp.split('/')[0]}
                      onChange={(e) => {
                        const m = e.target.value;
                        const y = competence.split('/')[1] || String(currentYearNum);
                        setCompetence(`${m}/${y}`);
                      }}
                      className="min-h-[48px] bg-white border border-indigo-200 rounded-xl px-3 py-2.5 text-base sm:text-xs font-black text-slate-900 focus:outline-hidden focus:border-indigo-600"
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
                      value={competence.split('/')[1] || String(currentYearNum)}
                      onChange={(e) => {
                        const y = e.target.value;
                        const m = competence.split('/')[0] || currentComp.split('/')[0];
                        setCompetence(`${m}/${y}`);
                      }}
                      className="min-h-[48px] bg-white border border-indigo-200 rounded-xl px-3 py-2.5 text-base sm:text-xs font-black text-slate-900 focus:outline-hidden focus:border-indigo-600"
                    >
                      {Array.from(
                        new Set([
                          String(currentYearNum - 1),
                          String(currentYearNum),
                          String(currentYearNum + 1),
                          competence.split('/')[1] || String(currentYearNum),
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
                  {!readOnly && (
                    <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setCompetence(currentComp)}
                        className={`text-[8px] font-black uppercase px-2 py-0.5 rounded-lg border transition-all ${
                          competence === currentComp
                            ? 'bg-indigo-600 text-white border-indigo-700 shadow-2xs'
                            : 'bg-white text-slate-700 border-indigo-200 hover:border-indigo-400'
                        }`}
                      >
                        {formatCompetenceShortLabel(currentComp)} (Mês Atual)
                      </button>
                      <button
                        type="button"
                        onClick={() => setCompetence(previousComp)}
                        className={`text-[8px] font-black uppercase px-2 py-0.5 rounded-lg border transition-all ${
                          competence === previousComp
                            ? 'bg-indigo-600 text-white border-indigo-700 shadow-2xs'
                            : 'bg-white text-slate-700 border-indigo-200 hover:border-indigo-400'
                        }`}
                      >
                        {formatCompetenceShortLabel(previousComp)} (Anterior)
                      </button>
                    </div>
                  )}
                </div>
                <p className="text-[8.5px] text-indigo-700 font-bold mt-2">
                  Preenchido automaticamente com o mês atual, mas você pode alterar livremente.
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
                    className="w-full min-h-[48px] p-3 bg-white rounded-xl font-black text-base sm:text-sm outline-none border border-emerald-200 text-emerald-950 focus:border-emerald-500 transition-all tabular-nums"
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
                        className="w-full min-h-[48px] p-3.5 sm:p-4 bg-slate-50 rounded-2xl font-black text-base sm:text-sm outline-none border-2 border-transparent focus:bg-white focus:border-blue-200 transition-all tabular-nums"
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
                          className="w-full sm:flex-1 min-h-[46px] p-3.5 bg-white sm:bg-slate-50 rounded-xl text-base sm:text-xs font-bold outline-none focus:bg-white border border-slate-200 sm:border-transparent focus:border-blue-200 uppercase"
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
                            className="flex-1 sm:w-32 min-h-[46px] p-3.5 bg-white sm:bg-slate-50 rounded-xl text-base sm:text-xs font-black outline-none focus:bg-white border border-slate-200 sm:border-transparent focus:border-blue-200 tabular-nums"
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
                        className="w-full min-h-[48px] p-3.5 bg-slate-50 rounded-2xl font-black text-base sm:text-sm outline-none border-2 border-transparent focus:bg-white focus:border-blue-200 transition-all tabular-nums"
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
                        className="w-full sm:flex-1 min-h-[46px] p-3.5 bg-white sm:bg-slate-50 rounded-xl text-base sm:text-xs font-bold outline-none focus:bg-white border border-slate-200 sm:border-transparent focus:border-blue-200 uppercase"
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
                          className="flex-1 sm:w-32 min-h-[46px] p-3.5 bg-white sm:bg-slate-50 rounded-xl text-base sm:text-xs font-black outline-none focus:bg-white border border-slate-200 sm:border-transparent focus:border-blue-200 tabular-nums"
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
          <div className="space-y-5 animate-in fade-in duration-200 relative z-10">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 print:hidden">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 bg-blue-50 rounded-xl flex items-center justify-center text-[#1d4ed8] shrink-0">
                  <FileText size={17} />
                </div>
                <div className="min-w-0">
                  <h4 className="text-sm font-black text-slate-900 truncate">
                    Conferência do Relatório
                  </h4>
                  <p className="text-xs text-slate-500 truncate">
                    Confira os valores antes de salvar e enviar.
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={handlePrintReport}
                  className="min-h-[44px] px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all active-scale whitespace-nowrap"
                >
                  <Printer size={15} /> Imprimir
                </button>
                <button
                  type="button"
                  onClick={generatePDF}
                  className="min-h-[44px] px-4 py-2.5 bg-[#1d4ed8] hover:bg-blue-800 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all active-scale whitespace-nowrap"
                >
                  <Download size={15} /> Baixar PDF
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

      <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3 px-0 print:hidden">
        <div className="flex gap-2.5">
          {activeTab !== 'RECEITAS' && (
            <button
              type="button"
              onClick={() => {
                const tabs: FormTab[] = ['RECEITAS', 'DESPESAS', 'ANEXOS', 'RESUMO'];
                const idx = tabs.indexOf(activeTab);
                setActiveTab(tabs[Math.max(0, idx - 1)]);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="flex-1 sm:flex-none min-h-[48px] px-5 py-3 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-2xl font-bold text-xs flex items-center justify-center gap-2 active-scale transition-all whitespace-nowrap"
            >
              <ArrowLeft size={16} /> Anterior
            </button>
          )}
          {!readOnly && (
            <button
              type="button"
              onClick={handleSaveManualDraft}
              className="flex-1 sm:flex-none min-h-[48px] px-5 py-3 bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 rounded-2xl font-bold text-xs flex items-center justify-center gap-2 active-scale transition-all whitespace-nowrap"
            >
              <Save size={16} /> Rascunho
            </button>
          )}
        </div>
        {activeTab !== 'RESUMO' ? (
          <button
            type="button"
            onClick={() => {
              const tabs: FormTab[] = ['RECEITAS', 'DESPESAS', 'ANEXOS', 'RESUMO'];
              const idx = tabs.indexOf(activeTab);
              setActiveTab(tabs[idx + 1]);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="flex-1 min-h-[50px] py-3.5 bg-[#1d4ed8] hover:bg-blue-800 text-white rounded-2xl font-bold text-sm flex items-center justify-center gap-2 active-scale shadow-md transition-all"
          >
            Próxima Etapa <ArrowRight size={18} />
          </button>
        ) : (
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isSaving || (readOnly && session.role !== 'ADMIN')}
            className={`flex-1 min-h-[50px] py-3.5 text-white rounded-2xl font-bold text-sm flex items-center justify-center gap-2 active-scale shadow-md transition-all ${
              readOnly && session.role !== 'ADMIN'
                ? 'bg-slate-300 shadow-none cursor-not-allowed'
                : 'bg-[#1d4ed8] hover:bg-blue-800'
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
