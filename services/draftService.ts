import { MiscItem } from '../types';
import { normalizeInstitutionKey } from './reportPdfService';

export interface ReportDraftAttachment {
  name: string;
  type: string;
  data: string;
  driveId?: string;
  viewLink?: string;
}

export interface ReportDraft {
  id: string;
  /** 'AUTO' = automatic safety draft while typing; 'MANUAL' = explicitly saved by clicking Salvar Rascunho */
  kind: 'AUTO' | 'MANUAL';
  institutionName: string;
  userId: string;
  reporterName: string;
  sourceReportId?: string; // If editing an existing report
  activeTab: 'RECEITAS' | 'DESPESAS' | 'ANEXOS' | 'RESUMO';
  date: string;
  competence: string;
  previousBalance: number;
  tithes: number;
  offers: number;
  specialOffers: number;
  interestRevenue: number;
  rentRevenue: number;
  otherRevenues: MiscItem[];
  rent: number;
  water: number;
  energy: number;
  internet: number;
  cleaning: number;
  maintenance: number;
  missions: number;
  social: number;
  aguaECopos: number;
  santaCeia: number;
  gasolina: number;
  materialSecretaria: number;
  outrasDespesasMinisteriais: number;
  otherExpenses: MiscItem[];
  attachments: ReportDraftAttachment[];
  attachmentsOmitted?: boolean;
  totalRevenue: number;
  totalExpenses: number;
  currentBalance: number;
  updatedAt: string;
}

const DRAFTS_STORAGE_KEY = 'adgu_report_drafts_v1';

const notifyDraftsChanged = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('drafts-updated'));
  }
};

export const getAutoDraftId = (userId: string, institutionName: string, sourceReportId?: string): string => {
  const instKey = normalizeInstitutionKey(institutionName);
  return sourceReportId
    ? `auto:${userId}:${instKey}:edit:${sourceReportId}`
    : `auto:${userId}:${instKey}:new`;
};

const readAllDrafts = (): ReportDraft[] => {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(DRAFTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const writeAllDrafts = (drafts: ReportDraft[]): boolean => {
  if (typeof localStorage === 'undefined') return false;
  try {
    localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(drafts));
    notifyDraftsChanged();
    return true;
  } catch {
    // QuotaExceededError fallback: strip heavy base64 data from attachments while keeping all numeric values intact
    try {
      const stripped = drafts.map((d) => ({
        ...d,
        attachments: (d.attachments || []).filter((a) => a.data && a.data.startsWith('http')),
        attachmentsOmitted:
          d.attachmentsOmitted || (d.attachments || []).some((a) => a.data && !a.data.startsWith('http')),
      }));
      localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(stripped));
      notifyDraftsChanged();
      return true;
    } catch {
      return false;
    }
  }
};

export const hasDraftMeaningfulData = (draft: Partial<ReportDraft>): boolean => {
  const nums = [
    draft.tithes,
    draft.offers,
    draft.specialOffers,
    draft.interestRevenue,
    draft.rentRevenue,
    draft.rent,
    draft.water,
    draft.energy,
    draft.internet,
    draft.cleaning,
    draft.maintenance,
    draft.missions,
    draft.social,
    draft.aguaECopos,
    draft.santaCeia,
    draft.gasolina,
    draft.materialSecretaria,
    draft.outrasDespesasMinisteriais,
  ];
  if (nums.some((n) => Number(n) > 0)) return true;
  if ((draft.otherRevenues || []).some((i) => i.description?.trim() || Number(i.value) > 0)) return true;
  if ((draft.otherExpenses || []).some((i) => i.description?.trim() || Number(i.value) > 0)) return true;
  if ((draft.attachments || []).length > 0) return true;
  return false;
};

export const getDraftsForSession = (
  userId: string,
  institutionName: string,
  isAdmin: boolean
): ReportDraft[] => {
  const all = readAllDrafts();
  const targetInst = normalizeInstitutionKey(institutionName);
  return all
    .filter((d) => {
      if (isAdmin) return true;
      return d.userId === userId || normalizeInstitutionKey(d.institutionName) === targetInst;
    })
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
};

export const getDraftById = (id: string): ReportDraft | null => {
  return readAllDrafts().find((d) => d.id === id) || null;
};

export const upsertReportDraft = (draft: ReportDraft): boolean => {
  const all = readAllDrafts();
  const idx = all.findIndex((d) => d.id === draft.id);
  const next = [...all];
  if (idx > -1) {
    next[idx] = draft;
  } else {
    next.unshift(draft);
  }
  // Keep at most 20 drafts to stay well within localStorage quota
  return writeAllDrafts(next.slice(0, 20));
};

export const deleteReportDraft = (id: string): void => {
  const all = readAllDrafts().filter((d) => d.id !== id);
  writeAllDrafts(all);
};

export const formatDraftTime = (iso?: string): string => {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    const today = new Date();
    const isToday =
      d.getDate() === today.getDate() &&
      d.getMonth() === today.getMonth() &&
      d.getFullYear() === today.getFullYear();
    const timeStr = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    if (isToday) return `Hoje às ${timeStr}`;
    const dateStr = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
    return `${dateStr} às ${timeStr}`;
  } catch {
    return '';
  }
};
