import fs from 'fs';
import path from 'path';
import type { FinancialReport, UserAccount, DailyTransaction, ReceiptRecord } from '../types';

export interface OfflineStoreData {
  settings: {
    institutionName: string;
    cnpj: string;
    address: string;
    email: string;
    president: string;
    treasurerName: string;
    treasurerRole: string;
    treasurerSignature: string;
    pastorName: string;
    pastorRole: string;
    pastorSignature?: string;
    closingDay: number;
    logo: string;
    congregationPastors: Record<string, { pastorName: string; pastorRole?: string }>;
    congregationSignatures?: Record<
      string,
      {
        treasurerSignature?: string;
        pastorSignature?: string;
        treasurerName?: string;
        treasurerRole?: string;
        pastorName?: string;
        pastorRole?: string;
        updatedAt?: string;
      }
    >;
  };
  users: UserAccount[];
  reports: FinancialReport[];
  transactions: (DailyTransaction & { deletedAt?: string })[];
  receipts: ReceiptRecord[];
}

const DATA_DIR = path.join(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'offline-store.json');

const ADMIN_MASTER_UUID = 'e8c75dd0-0000-4000-a000-000000000000';

const DEFAULT_STORE: OfflineStoreData = {
  settings: {
    institutionName: 'Assembleia de Deus Geração Unida',
    cnpj: '49.386.673/0001-10',
    address: 'Rua Doze de Outubro 779, Parque Tijuca, Maracanaú - CE',
    email: 'ADGUgeracaounida@gmail.com',
    president: 'Pr. Antônio Chaves Crus',
    treasurerName: 'Tesoureiro Local',
    treasurerRole: 'Tesoureiro Responsável',
    treasurerSignature: '',
    pastorName: 'Pr. Antônio Chaves Crus',
    pastorRole: 'Pastor Presidente / Dirigente',
    pastorSignature: '',
    closingDay: 1,
    logo: '',
    congregationPastors: {},
    congregationSignatures: {},
  },
  users: [
    {
      id: ADMIN_MASTER_UUID,
      username: 'adm',
      password: 'adm',
      name: 'Administrador Geral',
      email: 'ADGUgeracaounida@gmail.com',
      phone: '(85) 92000-3598',
      photo: '',
      signature: '',
      signatureType: 'UPLOADED',
      role: 'ADMIN',
      institution: 'Sede Administrativa',
      active: true,
      noDiscount: false,
    },
    {
      id: 'a1b2c3d4-0001-4000-a000-000000000001',
      username: 'tesouraria',
      password: '123',
      name: 'Tesoureiro Geral ADGU',
      email: 'tesouraria.adgu@gmail.com',
      phone: '(85) 99999-1001',
      photo: '',
      signature: '',
      signatureType: 'UPLOADED',
      role: 'USER',
      institution: 'Sede Administrativa',
      active: true,
      noDiscount: false,
    },
    {
      id: 'a1b2c3d4-0002-4000-a000-000000000002',
      username: 'umec',
      password: '123',
      name: 'Tesouraria de Jovens (UMEC)',
      email: 'jovens.adgu@gmail.com',
      phone: '(85) 99999-1002',
      photo: '',
      signature: '',
      signatureType: 'UPLOADED',
      role: 'DEPT_TREASURER',
      institution: 'Departamento Jovem',
      active: true,
      noDiscount: true,
    },
    {
      id: 'a1b2c3d4-0003-4000-a000-000000000003',
      username: 'infantil',
      password: '123',
      name: 'Tesouraria Departamento Infantil',
      email: 'infantil.adgu@gmail.com',
      phone: '(85) 99999-1003',
      photo: '',
      signature: '',
      signatureType: 'UPLOADED',
      role: 'DEPT_TREASURER',
      institution: 'Departamento Infantil',
      active: true,
      noDiscount: true,
    },
    {
      id: 'a1b2c3d4-0004-4000-a000-000000000004',
      username: 'senhoras',
      password: '123',
      name: 'Tesouraria de Senhoras',
      email: 'senhoras.adgu@gmail.com',
      phone: '(85) 99999-1004',
      photo: '',
      signature: '',
      signatureType: 'UPLOADED',
      role: 'DEPT_TREASURER',
      institution: 'Departamento de Senhoras',
      active: true,
      noDiscount: true,
    },
    {
      id: 'a1b2c3d4-0005-4000-a000-000000000005',
      username: 'missoes',
      password: '123',
      name: 'Secretaria de Missões ADGU',
      email: 'missoes.adgu@gmail.com',
      phone: '(85) 99999-1005',
      photo: '',
      signature: '',
      signatureType: 'UPLOADED',
      role: 'DEPT_TREASURER',
      institution: 'Secretaria de Missões',
      active: true,
      noDiscount: true,
    },
  ],
  reports: [],
  transactions: [],
  receipts: [],
};

let memoryCache: OfflineStoreData | null = null;

function cloneDefault(): OfflineStoreData {
  return JSON.parse(JSON.stringify(DEFAULT_STORE));
}

export function readOfflineStore(): OfflineStoreData {
  if (memoryCache) return memoryCache;

  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf-8');
      const parsed = JSON.parse(raw);
      memoryCache = {
        settings: { ...DEFAULT_STORE.settings, ...(parsed.settings || {}) },
        users: Array.isArray(parsed.users) && parsed.users.length > 0 ? parsed.users : cloneDefault().users,
        reports: Array.isArray(parsed.reports) ? parsed.reports : [],
        transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
        receipts: Array.isArray(parsed.receipts) ? parsed.receipts : [],
      };
      return memoryCache;
    }
  } catch (err) {
    console.warn('Warning reading offline store:', err);
  }

  memoryCache = cloneDefault();
  writeOfflineStore(memoryCache);
  return memoryCache;
}

export function writeOfflineStore(data: OfflineStoreData): void {
  memoryCache = data;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpPath = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
    fs.renameSync(tmpPath, STORE_PATH);
  } catch (err) {
    // In read-only serverless environments (e.g. Netlify), keep in memory without crashing
    console.warn('Offline store disk write skipped (using memory cache):', (err as any)?.message);
  }
}

export function upsertOfflineReport(report: FinancialReport): FinancialReport {
  const store = readOfflineStore();
  const normalized: FinancialReport = {
    ...report,
    competence:
      report.competence ||
      (report.date && report.date.length >= 7
        ? `${report.date.slice(5, 7)}/${report.date.slice(0, 4)}`
        : undefined),
    createdAt: report.createdAt || new Date().toISOString(),
  };
  const idx = store.reports.findIndex((r) => r.id === normalized.id);
  if (idx > -1) {
    store.reports[idx] = { ...store.reports[idx], ...normalized };
  } else {
    store.reports.unshift(normalized);
  }
  writeOfflineStore(store);
  return normalized;
}

export function mergeReportsLists(primary: FinancialReport[], secondary: FinancialReport[]): FinancialReport[] {
  const byId = new Map<string, FinancialReport>();
  for (const r of secondary) {
    if (r && r.id) byId.set(r.id, r);
  }
  for (const r of primary) {
    if (r && r.id) byId.set(r.id, r);
  }
  return Array.from(byId.values()).sort((a, b) => {
    const dateDiff = (b.date || '').localeCompare(a.date || '');
    if (dateDiff !== 0) return dateDiff;
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  });
}

export function snapshotReportsToOfflineStore(dbReports: FinancialReport[]): FinancialReport[] {
  const store = readOfflineStore();
  const merged = mergeReportsLists(dbReports, store.reports);
  store.reports = merged;
  writeOfflineStore(store);
  return merged;
}

export function snapshotUsersToOfflineStore(dbUsers: UserAccount[]): void {
  if (!Array.isArray(dbUsers) || dbUsers.length === 0) return;
  const store = readOfflineStore();
  const byId = new Map<string, UserAccount>();
  for (const u of store.users) if (u?.id) byId.set(u.id, u);
  for (const u of dbUsers) if (u?.id) byId.set(u.id, u);
  store.users = Array.from(byId.values());
  writeOfflineStore(store);
}

export function snapshotReceiptsToOfflineStore(dbReceipts: ReceiptRecord[]): void {
  if (!Array.isArray(dbReceipts)) return;
  const store = readOfflineStore();
  const byId = new Map<string, ReceiptRecord>();
  for (const rc of store.receipts) if (rc?.id) byId.set(rc.id, rc);
  for (const rc of dbReceipts) if (rc?.id) byId.set(rc.id, rc);
  store.receipts = Array.from(byId.values());
  writeOfflineStore(store);
}

export function snapshotTransactionsToOfflineStore(dbTxs: (DailyTransaction & { deletedAt?: string })[]): void {
  if (!Array.isArray(dbTxs)) return;
  const store = readOfflineStore();
  const byId = new Map<string, DailyTransaction & { deletedAt?: string }>();
  for (const tx of store.transactions) if (tx?.id) byId.set(tx.id, tx);
  for (const tx of dbTxs) if (tx?.id) byId.set(tx.id, tx);
  store.transactions = Array.from(byId.values());
  writeOfflineStore(store);
}

export function snapshotSettingsToOfflineStore(dbSettings: Partial<OfflineStoreData['settings']>): void {
  if (!dbSettings) return;
  const store = readOfflineStore();
  store.settings = { ...store.settings, ...dbSettings };
  writeOfflineStore(store);
}
