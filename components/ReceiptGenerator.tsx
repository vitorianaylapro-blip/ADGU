import React, { useState, useEffect, useRef } from 'react';
import { UserSession, ReceiptRecord } from '../types';
import { getReceipts, saveReceipt, deleteReceipt, getSettings, saveSettings, saveCongregationSignature, SystemSettings, saveUser, getUsers } from '../services/storageService';
import { valorPorExtenso } from '../services/extensoService';
import { removeSignatureBackground, calcContainedSignatureBox } from '../services/signatureService';
import { getPastorForInstitution, getDefaultLogoDataUrl, getSignaturesForInstitution, normalizeInstitutionKey } from '../services/reportPdfService';
import { renderReceiptToPngBlob, triggerBlobDownload } from '../services/receiptImageService';
import { jsPDF } from 'jspdf';
import { 
  Receipt, Plus, Search, Printer, Trash2, CheckCircle2, FileText, User, Building, 
  DollarSign, Calendar, AlertCircle, Coins, Sparkles, TrendingUp, HandCoins, Share2, 
  Copy, Check, Settings2, Scissors, ArrowDownToLine, Eye, RefreshCw, X, ShieldCheck,
  MessageCircle, CheckSquare, Square, Maximize2, Minimize2, Layers, ChevronDown, Camera, Download, PenTool
} from 'lucide-react';

interface ReceiptGeneratorProps {
  session: UserSession;
}

export const ReceiptGenerator: React.FC<ReceiptGeneratorProps> = ({ session }) => {
  const [receipts, setReceipts] = useState<ReceiptRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<'TODOS' | 'RECEITA' | 'DESPESA' | 'MEMBRO'>('TODOS');
  
  // Navigation tabs
  const [activeTab, setActiveTab] = useState<'CREATE' | 'HISTORY' | 'SETTINGS'>('CREATE');

  // Mode: RECEITA = Receita Diária / DESPESA = Recibo de Despesa / MEMBRO = Recibo ao Membro
  const [type, setType] = useState<'RECEITA' | 'DESPESA' | 'MEMBRO'>('RECEITA');
  
  // Receita Diária specific inputs
  const [tithes, setTithes] = useState<string>('');
  const [offerings, setOfferings] = useState<string>('');
  const [specialOfferings, setSpecialOfferings] = useState<string>('');
  
  // Common / Despesa / Membro inputs
  const [amount, setAmount] = useState<string>('');
  const [personName, setPersonName] = useState<string>('');
  const [docNumber, setDocNumber] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<string>('PIX');
  const [date, setDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [city, setCity] = useState<string>('Maracanaú - CE');
  const [treasurerName, setTreasurerName] = useState<string>(session.name || '');
  const [treasurerRole, setTreasurerRole] = useState<string>('Tesoureiro Geral');
  const [pastorName, setPastorName] = useState<string>('');
  const [pastorRole, setPastorRole] = useState<string>('Pastor Presidente / Dirigente');
  const [institutionName, setInstitutionName] = useState<string>(session.institution);
  
  // Signature layout: DUAL or SINGLE (pastor/treasurer)
  const [signatureLayout, setSignatureLayout] = useState<'DUAL' | 'SINGLE_PASTOR' | 'SINGLE_TREASURER'>('DUAL');
  
  // Settings copy for quick config
  const [churchSettings, setChurchSettings] = useState<SystemSettings | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  // UI helpers
  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<import('../types').UserAccount | null>(null);
  const [copiedWhatsApp, setCopiedWhatsApp] = useState(false);
  const [previewVia, setPreviewVia] = useState<'1' | '2'>('1');
  const [selectedReceiptForPreview, setSelectedReceiptForPreview] = useState<ReceiptRecord | null>(null);

  // New features: Dedicated Eye modal ("Olhinho"), preview size, and multi-receipt print
  const [viewingReceiptModal, setViewingReceiptModal] = useState<ReceiptRecord | null>(null);
  const [modalMode, setModalMode] = useState<'SINGLE' | '2VIAS' | 'MULTI' | 'SMALL'>('SMALL');
  const [previewSize, setPreviewSize] = useState<'NORMAL' | 'LARGE' | 'SMALL'>('SMALL');
  const [printMode, setPrintMode] = useState<'SINGLE' | '2VIAS' | 'MULTI' | 'SMALL'>('2VIAS');
  const [multiPrintLayout, setMultiPrintLayout] = useState<'2' | '3' | '4'>('3');
  const [multiPrintList, setMultiPrintList] = useState<ReceiptRecord[]>([]);
  const [selectedHistoryIds, setSelectedHistoryIds] = useState<string[]>([]);
  const [isExportingImage, setIsExportingImage] = useState<boolean>(false);
  const [receiptToExportImage, setReceiptToExportImage] = useState<ReceiptRecord | null>(null);
  const [showSignatureOptions, setShowSignatureOptions] = useState<boolean>(false);

  const showError = (msg: string) => {
    setErrorMsg(msg);
    setTimeout(() => setErrorMsg(null), 4000);
  };

  useEffect(() => {
    loadData();
    initDefaults();
    const onSettingsUpdated = () => {
      initDefaults();
    };
    window.addEventListener('settings-updated', onSettingsUpdated);
    return () => window.removeEventListener('settings-updated', onSettingsUpdated);
  }, [session]);

  // Recalculate total amount for Receita Diária whenever tithes, offerings, specialOfferings change
  useEffect(() => {
    if (type === 'RECEITA') {
      const t = parseFloat(tithes.replace(',', '.')) || 0;
      const o = parseFloat(offerings.replace(',', '.')) || 0;
      const s = parseFloat(specialOfferings.replace(',', '.')) || 0;
      const total = t + o + s;
      setAmount(total > 0 ? total.toFixed(2).replace('.', ',') : '');
    }
  }, [tithes, offerings, specialOfferings, type]);

  // Set intelligent defaults on type switch
  useEffect(() => {
    if (type === 'RECEITA') {
      if (!description) setDescription('Fechamento de Receita Diária do Culto');
      if (treasurerRole === 'Tesoureiro Responsável') setTreasurerRole('Tesoureiro Geral');
    } else if (type === 'MEMBRO') {
      if (!description) setDescription('Dízimos e Ofertas Eclesiásticas');
    } else if (type === 'DESPESA') {
      if (description === 'Fechamento de Receita Diária do Culto' || description === 'Dízimos e Ofertas Eclesiásticas') {
        setDescription('');
      }
    }
  }, [type]);

  const loadData = async () => {
    setLoading(true);
    try {
      const data = await getReceipts(session.role === 'ADMIN' ? 'ALL' : session.institution);
      setReceipts(data);
      const allUsers = await getUsers();
      setCurrentUser(allUsers.find(u => u.id === session.id) || null);
    } catch (e) {
      console.error("Erro ao carregar dados:", e);
    } finally {
      setLoading(false);
    }
  };

  const initDefaults = async () => {
    try {
      const settings = await getSettings();
      setChurchSettings(settings);

      const activeInst = institutionName || session.institution || 'ADGU SEDE';
      const congSigs = getSignaturesForInstitution(activeInst, settings);
      const pastorInfo = getPastorForInstitution(activeInst, settings);

      if (congSigs.treasurerName) {
        setTreasurerName(congSigs.treasurerName);
      } else if (congSigs.isSede && settings.treasurerName) {
        setTreasurerName(settings.treasurerName);
      } else if (session.name) {
        setTreasurerName(session.name);
      }

      if (congSigs.treasurerRole) {
        setTreasurerRole(congSigs.treasurerRole);
      } else if (congSigs.isSede && settings.treasurerRole) {
        setTreasurerRole(settings.treasurerRole);
      } else {
        setTreasurerRole(congSigs.isSede ? 'Tesoureiro Geral' : 'Tesoureiro Local');
      }

      setPastorName(pastorInfo.pastorName);
      setPastorRole(pastorInfo.pastorRole);

      if (settings.address && settings.address.includes('Maracanaú')) {
        setCity('Maracanaú - CE');
      }
    } catch (e) {
      console.error("Erro ao inicializar configurações padrão do recibo:", e);
    }
  };

  // Atualizar automaticamente Pastor Dirigente e dados da tesouraria ao mudar de congregação
  useEffect(() => {
    if (churchSettings && institutionName) {
      const congSigs = getSignaturesForInstitution(institutionName, churchSettings);
      const pastorInfo = getPastorForInstitution(institutionName, churchSettings);
      setPastorName(pastorInfo.pastorName);
      setPastorRole(pastorInfo.pastorRole);
      if (congSigs.treasurerName) {
        setTreasurerName(congSigs.treasurerName);
      } else if (normalizeInstitutionKey(institutionName) === normalizeInstitutionKey(session.institution) && session.name) {
        setTreasurerName(session.name);
      }
      if (congSigs.treasurerRole) {
        setTreasurerRole(congSigs.treasurerRole);
      }
    }
  }, [institutionName, churchSettings]);

  const parseVal = (str: string): number => {
    if (!str) return 0;
    let clean = str.replace(/[^\d.,]/g, '');
    if (clean.includes(',') && clean.includes('.')) {
      clean = clean.replace(/\./g, '').replace(',', '.');
    } else if (clean.includes(',')) {
      clean = clean.replace(',', '.');
    }
    const v = parseFloat(clean);
    return isNaN(v) ? 0 : v;
  };

  const formatBRL = (val: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val || 0);
  };

  const resolveActiveSignatures = (targetInst?: string | null, receipt?: ReceiptRecord | null, overrideSettings?: Partial<SystemSettings> | null) => {
    const effectiveSettings = overrideSettings || churchSettings;
    const inst = targetInst || receipt?.institutionName || institutionName || session.institution;
    const congSigs = getSignaturesForInstitution(inst, effectiveSettings);
    const sameUserCong =
      currentUser &&
      normalizeInstitutionKey(currentUser.institution) === normalizeInstitutionKey(inst);
    const userFallbackSig = !congSigs.hasEntry && sameUserCong ? currentUser?.signature || '' : '';

    const treasurerSig = congSigs.hasEntry
      ? congSigs.treasurerSignature || ''
      : receipt?.treasurerSignature || congSigs.treasurerSignature || userFallbackSig || '';
    const pastorSig = congSigs.hasEntry
      ? congSigs.pastorSignature || ''
      : receipt?.pastorSignature || congSigs.pastorSignature || '';

    return { treasurerSig: treasurerSig || null, pastorSig: pastorSig || null };
  };

  const handleSignatureUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setSaving(true);
      const targetInst = institutionName.trim() || session.institution;
      // Remove o fundo da folha automaticamente deixando apenas o traço da assinatura nítido
      const cleanSig = await removeSignatureBackground(file, { inkMode: 'BLUE' });

      const updatedSettings = await saveCongregationSignature(targetInst, {
        treasurerSignature: cleanSig,
        treasurerName: treasurerName.trim() || session.name,
        treasurerRole: treasurerRole.trim() || 'Tesoureiro Local',
      });
      setChurchSettings(updatedSettings);

      const isOwnCong =
        normalizeInstitutionKey(targetInst) === normalizeInstitutionKey(session.institution);
      if (currentUser && isOwnCong) {
        const updatedUser = { ...currentUser, signature: cleanSig, signatureType: 'UPLOADED' as const };
        setCurrentUser(updatedUser);
        try { await saveUser(updatedUser); } catch {}
      }

      setSuccessMsg(`Assinatura salva para ${targetInst}! O fundo foi removido automaticamente.`);
      setTimeout(() => setSuccessMsg(null), 3500);
    } catch (err) {
      console.error("Erro ao processar assinatura:", err);
      showError("Erro ao processar a foto da assinatura.");
    } finally {
      setSaving(false);
    }
  };

  const handleSignatureRemove = async () => {
    const targetInst = institutionName.trim() || session.institution;
    const updatedSettings = await saveCongregationSignature(targetInst, { treasurerSignature: '' });
    setChurchSettings(updatedSettings);

    const isOwnCong =
      normalizeInstitutionKey(targetInst) === normalizeInstitutionKey(session.institution);
    if (currentUser && isOwnCong) {
      const updatedUser = { ...currentUser, signature: '' };
      setCurrentUser(updatedUser);
      try { await saveUser(updatedUser); } catch {}
    }
    setSuccessMsg(`Assinatura removida de ${targetInst}.`);
    setTimeout(() => setSuccessMsg(null), 3000);
  };

  const totalCalculated = type === 'RECEITA' 
    ? (parseVal(tithes) + parseVal(offerings) + parseVal(specialOfferings)) 
    : parseVal(amount);

  const extensoAtual = valorPorExtenso(totalCalculated);

  const handleSaveQuickSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const targetInst = institutionName.trim() || session.institution;
      const updated = await saveCongregationSignature(targetInst, {
        treasurerName: treasurerName.trim(),
        treasurerRole: treasurerRole.trim(),
        pastorName: pastorName.trim(),
        pastorRole: pastorRole.trim(),
      });
      setChurchSettings(updated);
      setSuccessMsg("Configurações do recibo salvas como padrão!");
      setTimeout(() => setSuccessMsg(null), 3500);
      setActiveTab('CREATE');
    } catch (err) {
      showError("Erro ao salvar configurações do recibo.");
    } finally {
      setSavingSettings(false);
    }
  };

  const handleGenerateAndSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    
    let totalVal = totalCalculated;
    const tithesVal = parseVal(tithes);
    const offeringsVal = parseVal(offerings);
    const specialVal = parseVal(specialOfferings);

    if (type === 'RECEITA') {
      if (totalVal <= 0) {
        showError("Por favor, preencha pelo menos um dos valores de Dízimo, Oferta ou Especial.");
        return;
      }
    } else if (type === 'MEMBRO') {
      if (totalVal <= 0) {
        showError("Por favor, insira o valor da contribuição do membro.");
        return;
      }
      if (!personName.trim()) {
        showError("Por favor, informe o nome do membro / dizimista.");
        return;
      }
    } else {
      if (totalVal <= 0) {
        showError("Por favor, insira um valor válido para a despesa.");
        return;
      }
      if (!personName.trim()) {
        showError("Por favor, informe o nome do favorecido / prestador de serviço.");
        return;
      }
      if (!description.trim()) {
        showError("Por favor, descreva a finalidade do pagamento.");
        return;
      }
    }

    setSaving(true);
    try {
      const count = receipts.length + 1;
      const year = new Date().getFullYear();
      let prefix = 'REC-DIARIA';
      if (type === 'DESPESA') prefix = 'REC-DESP';
      if (type === 'MEMBRO') prefix = 'REC-MEMBRO';
      const numStr = `${prefix}-${year}/${count.toString().padStart(4, '0')}`;

      const finalPersonName = type === 'RECEITA' 
        ? (personName.trim() || `Congregação ${institutionName}`)
        : personName.trim();

      const finalDescription = type === 'RECEITA'
        ? (description.trim() || `Fechamento de Receita Diária - Culto / Arrecadação`)
        : type === 'MEMBRO'
        ? (description.trim() || `Dízimos e Ofertas Eclesiásticas`)
        : description.trim();

      const targetInst = institutionName.trim() || session.institution;
      const activeSigs = resolveActiveSignatures(targetInst);

      const newReceipt: ReceiptRecord = {
        id: crypto.randomUUID(),
        number: numStr,
        type,
        amount: totalVal,
        personName: finalPersonName,
        docNumber: docNumber.trim(),
        description: finalDescription,
        date,
        city: city.trim() || 'Maracanaú - CE',
        treasurerName: treasurerName.trim() || session.name,
        treasurerRole: treasurerRole.trim() || 'Tesoureiro Geral',
        treasurerSignature: activeSigs.treasurerSig || undefined,
        treasurerSignatureType: 'UPLOADED',
        pastorName: pastorName.trim() || 'Pr. Antônio Chaves Crus',
        pastorRole: pastorRole.trim() || 'Pastor Presidente / Dirigente',
        pastorSignature: activeSigs.pastorSig || undefined,
        institutionName: targetInst,
        tithes: tithesVal,
        offerings: offeringsVal,
        specialOfferings: specialVal,
        paymentMethod: paymentMethod.trim() || 'PIX / Transferência',
        issuerName: session.name,
        issuerRole: session.role === 'ADMIN' ? 'Administrador Geral' : 'Tesoureiro Local',
        createdAt: new Date().toISOString()
      };

      await saveReceipt(newReceipt);
      setSelectedReceiptForPreview(newReceipt);
      setViewingReceiptModal(newReceipt);

      setSuccessMsg(`Documento ${numStr} gerado com sucesso!`);
      setTimeout(() => setSuccessMsg(null), 4000);

      // Reset specific fields
      setAmount('');
      setTithes('');
      setOfferings('');
      setSpecialOfferings('');
      setPersonName('');
      setDocNumber('');
      setDescription('');
      
      loadData();
    } catch (err) {
      console.error(err);
      showError("Erro ao salvar o documento.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (id: string) => {
    setConfirmDeleteId(id);
  };

  const confirmDeleteReceipt = async () => {
    if (!confirmDeleteId) return;
    const id = confirmDeleteId;
    setConfirmDeleteId(null);
    try {
      setReceipts(prev => prev.filter(r => r.id !== id));
      if (selectedReceiptForPreview?.id === id) {
        setSelectedReceiptForPreview(null);
      }
      await deleteReceipt(id);
      setSuccessMsg("Recibo excluído com sucesso!");
      setTimeout(() => setSuccessMsg(null), 3500);
      loadData();
    } catch (err) {
      showError("Erro ao excluir recibo.");
      loadData();
    }
  };

  // Helper to get active receipt for rendering/printing
  const getCurrentReceiptData = (): ReceiptRecord => {
    if (selectedReceiptForPreview) return selectedReceiptForPreview;

    const count = receipts.length + 1;
    const year = new Date().getFullYear();
    let prefix = 'REC-DIARIA';
    if (type === 'DESPESA') prefix = 'REC-DESP';
    if (type === 'MEMBRO') prefix = 'REC-MEMBRO';

    const previewInst = institutionName.trim() || session.institution || 'Sede Administrativa';
    const previewSigs = resolveActiveSignatures(previewInst);

    return {
      id: 'preview',
      number: `${prefix}-${year}/${count.toString().padStart(4, '0')}`,
      type,
      amount: totalCalculated,
      personName: type === 'RECEITA' ? (personName.trim() || `Congregação ${institutionName}`) : (personName.trim() || 'Nome do Favorecido / Membro'),
      docNumber: docNumber.trim(),
      description: description.trim() || (type === 'RECEITA' ? 'Fechamento de Receita Diária - Culto' : type === 'MEMBRO' ? 'Dízimo e Oferta' : 'Prestação de serviços / Despesa'),
      date,
      city: city.trim() || 'Maracanaú - CE',
      treasurerName: treasurerName.trim() || 'Tesoureiro Geral',
      treasurerRole: treasurerRole.trim() || 'Tesoureiro Geral',
      treasurerSignature: previewSigs.treasurerSig || undefined,
      pastorName: pastorName.trim() || 'Pr. Antônio Chaves Crus',
      pastorRole: pastorRole.trim() || 'Pastor Presidente / Dirigente',
      pastorSignature: previewSigs.pastorSig || undefined,
      institutionName: previewInst,
      tithes: parseVal(tithes),
      offerings: parseVal(offerings),
      specialOfferings: parseVal(specialOfferings),
      paymentMethod: paymentMethod.trim() || 'PIX / Transferência',
      issuerName: session.name,
      issuerRole: session.role === 'ADMIN' ? 'Administrador Geral' : 'Tesoureiro Local',
      createdAt: new Date().toISOString()
    };
  };

  // ----------------------------------------------------
  // NATIVE BROWSER PRINT (PERFECTION ON A4 & ANY PRINTER)
  // ----------------------------------------------------
  const handleNativePrint = () => {
    window.print();
  };

  // ----------------------------------------------------
  // JSPDF DRAWING ENGINE (CONFIGURED & MILLIMETER-PERFECT)
  // ----------------------------------------------------
  const drawSingleVia = (
    doc: any, 
    receipt: ReceiptRecord, 
    startX: number, 
    startY: number, 
    cardWidth: number, 
    cardHeight: number,
    viaLabel: string,
    settings: SystemSettings,
    layout: 'DUAL' | 'SINGLE_PASTOR' | 'SINGLE_TREASURER' = signatureLayout
  ) => {
    const tealDark = [23, 147, 145]; // #179391
    const tealLight = [230, 246, 245]; // #e6f6f5
    const borderSlate = [203, 213, 225]; // #cbd5e1
    const textDark = [15, 23, 42]; // #0f172a
    const textMuted = [100, 116, 139]; // #64748b

    // 1. Outer Card Box with soft rounded corners
    doc.setDrawColor(borderSlate[0], borderSlate[1], borderSlate[2]);
    doc.setLineWidth(0.35);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(startX, startY, cardWidth, cardHeight, 2.5, 2.5, 'FD');

    // 2. Top Color Stripe
    doc.setFillColor(tealDark[0], tealDark[1], tealDark[2]);
    doc.roundedRect(startX, startY, cardWidth, 2.5, 2.5, 2.5, 'F');
    doc.rect(startX, startY + 1.2, cardWidth, 1.3, 'F');

    // 3. Church Logo
    const logoX = startX + 4;
    const logoY = startY + 5.5;
    const logoSize = 16;
    if (settings.logo) {
      try {
        doc.addImage(settings.logo, 'PNG', logoX, logoY, logoSize, logoSize);
      } catch (e) {
        // Fallback text if image fails
      }
    }

    // 4. Header Texts (positioned safely next to logo, without colliding)
    const textX = settings.logo ? (logoX + logoSize + 4) : (startX + 6);
    
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(textDark[0], textDark[1], textDark[2]);
    doc.text(settings.institutionName || "Assembléia de Deus Geração Unida", textX, startY + 9.5);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(textMuted[0], textMuted[1], textMuted[2]);
    doc.text(`CNPJ: ${settings.cnpj || '49.386.673/0001-10'}  |  Ministério ADGU`, textX, startY + 13.5);
    doc.text(settings.address || "Rua 12 de Outubro, 779 - Parque Tijuca - Maracanaú - CE", textX, startY + 17.5);
    doc.text(`Contato: ${settings.email || 'guparquetijuca@gmail.com'}`, textX, startY + 21);

    // 5. Top Right Badges (Nº & VALOR TOTAL)
    const badgeW = 48;
    const badgeX = startX + cardWidth - badgeW - 4;

    // Badge Nº & Via
    doc.setFillColor(tealLight[0], tealLight[1], tealLight[2]);
    doc.setDrawColor(tealDark[0], tealDark[1], tealDark[2]);
    doc.setLineWidth(0.25);
    doc.roundedRect(badgeX, startY + 5, badgeW, 8.5, 1.5, 1.5, 'FD');

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
    doc.text(receipt.number, badgeX + badgeW / 2, startY + 8.8, { align: 'center' });

    doc.setFont("helvetica", "bold");
    doc.setFontSize(6);
    doc.setTextColor(textMuted[0], textMuted[1], textMuted[2]);
    doc.text(viaLabel.toUpperCase(), badgeX + badgeW / 2, startY + 12.2, { align: 'center' });

    // Badge VALOR TOTAL
    doc.setFillColor(tealDark[0], tealDark[1], tealDark[2]);
    doc.roundedRect(badgeX, startY + 15, badgeW, 8.5, 1.5, 1.5, 'F');
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(255, 255, 255);
    doc.text(`TOTAL: ${formatBRL(receipt.amount)}`, badgeX + badgeW / 2, startY + 20.5, { align: 'center' });

    // Decorative Horizontal Divider
    doc.setDrawColor(borderSlate[0], borderSlate[1], borderSlate[2]);
    doc.setLineWidth(0.2);
    doc.line(startX + 4, startY + 24.5, startX + cardWidth - 4, startY + 24.5);

    // 6. Body Content
    let curY = startY + 27;
    const bodyW = cardWidth - 8;
    const bodyX = startX + 4;
    const dateFormatted = new Date(receipt.date + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
    const extenso = valorPorExtenso(receipt.amount);

    if (receipt.type === 'RECEITA') {
      // Line A: Congregação & Data / Local
      const halfW = (bodyW - 3) / 2;
      doc.setFillColor(255, 255, 255);
      doc.rect(bodyX, curY, halfW, 7.5, 'FD');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      doc.text(`CONGREGAÇÃO: ${receipt.institutionName.toUpperCase()}`, bodyX + 2.5, curY + 4.8);

      doc.setFillColor(tealLight[0], tealLight[1], tealLight[2]);
      doc.rect(bodyX + halfW + 3, curY, halfW, 7.5, 'F');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
      doc.text(`DATA DO CULTO: ${receipt.city || 'Maracanaú - CE'}, ${dateFormatted}`, bodyX + halfW + 5.5, curY + 4.8);

      curY += 9.5;

      // Line B: Quadro de Entradas (Dízimo, Oferta, Especial)
      const colW = (bodyW - 4) / 3;
      const colH = 15;

      // Col 1: Dízimos
      doc.setFillColor(255, 255, 255);
      doc.rect(bodyX, curY, colW, colH, 'FD');
      doc.setFillColor(tealLight[0], tealLight[1], tealLight[2]);
      doc.rect(bodyX, curY, colW, 4.5, 'F');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7);
      doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
      doc.text("DÍZIMOS", bodyX + colW / 2, curY + 3.3, { align: 'center' });
      doc.setFontSize(10.5);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      doc.text(formatBRL(receipt.tithes || 0), bodyX + colW / 2, curY + 11.5, { align: 'center' });

      // Col 2: Ofertas
      const col2X = bodyX + colW + 2;
      doc.setFillColor(255, 255, 255);
      doc.rect(col2X, curY, colW, colH, 'FD');
      doc.setFillColor(tealLight[0], tealLight[1], tealLight[2]);
      doc.rect(col2X, curY, colW, 4.5, 'F');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7);
      doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
      doc.text("OFERTAS", col2X + colW / 2, curY + 3.3, { align: 'center' });
      doc.setFontSize(10.5);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      doc.text(formatBRL(receipt.offerings || 0), col2X + colW / 2, curY + 11.5, { align: 'center' });

      // Col 3: Oferta Especial
      const col3X = bodyX + (colW * 2) + 4;
      doc.setFillColor(255, 255, 255);
      doc.rect(col3X, curY, colW, colH, 'FD');
      doc.setFillColor(tealLight[0], tealLight[1], tealLight[2]);
      doc.rect(col3X, curY, colW, 4.5, 'F');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7);
      doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
      doc.text("OFERTA ESPECIAL", col3X + colW / 2, curY + 3.3, { align: 'center' });
      doc.setFontSize(10.5);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      doc.text(formatBRL(receipt.specialOfferings || 0), col3X + colW / 2, curY + 11.5, { align: 'center' });

      curY += colH + 2;

      // Line C: Total e Extenso
      doc.setFillColor(tealLight[0], tealLight[1], tealLight[2]);
      doc.rect(bodyX, curY, bodyW, 9.5, 'F');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
      doc.text("VALOR TOTAL DA RECEITA:", bodyX + 2.5, curY + 6);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      const extensoLines = doc.splitTextToSize(`${formatBRL(receipt.amount)} (${extenso})`, bodyW - 48);
      doc.text(extensoLines, bodyX + 46, curY + 6);

      curY += 12;
    } else {
      // DESPESA ou MEMBRO
      const label1 = receipt.type === 'MEMBRO' ? "Recebemos do(a) irmão(ã)" : "Paguei(amos) a";
      
      // Line 1: Pessoa / Favorecido
      doc.setFillColor(255, 255, 255);
      doc.rect(bodyX, curY, bodyW, 8.5, 'FD');
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(textMuted[0], textMuted[1], textMuted[2]);
      doc.text(label1, bodyX + 2.5, curY + 5.2);
      
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      const nameWithDoc = `${receipt.personName.toUpperCase()} ${receipt.docNumber ? `(CPF/CNPJ: ${receipt.docNumber})` : ''}`;
      const nameLines = doc.splitTextToSize(nameWithDoc, bodyW - 35);
      doc.text(nameLines, bodyX + 34, curY + 5.2);

      curY += 10.5;

      // Line 2: A importância de (Extenso)
      doc.setFillColor(tealLight[0], tealLight[1], tealLight[2]);
      doc.rect(bodyX, curY, bodyW, 8.5, 'F');
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
      doc.text("a importância de", bodyX + 2.5, curY + 5.2);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      const valorExtensoLines = doc.splitTextToSize(`${formatBRL(receipt.amount)} (${extenso})`, bodyW - 35);
      doc.text(valorExtensoLines, bodyX + 28, curY + 5.2);

      curY += 10.5;

      // Line 3: Referente a
      doc.setFillColor(255, 255, 255);
      doc.rect(bodyX, curY, bodyW, 8.5, 'FD');
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(textMuted[0], textMuted[1], textMuted[2]);
      doc.text("referente a", bodyX + 2.5, curY + 5.2);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      const descLines = doc.splitTextToSize(receipt.description, bodyW - 25);
      doc.text(descLines, bodyX + 22, curY + 5.2);

      curY += 10.5;

      // Line 4: Congregação & Data
      const halfW = (bodyW - 3) / 2;
      doc.setFillColor(255, 255, 255);
      doc.rect(bodyX, curY, halfW, 7, 'FD');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      doc.text(`Congregação: ${receipt.institutionName.toUpperCase()}`, bodyX + 2.5, curY + 4.5);

      doc.setFillColor(tealLight[0], tealLight[1], tealLight[2]);
      doc.rect(bodyX + halfW + 3, curY, halfW, 7, 'F');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7);
      doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
      doc.text(`${receipt.city || 'Maracanaú - CE'}, ${dateFormatted}`, bodyX + halfW + 5.5, curY + 4.5);

      curY += 9;
    }

    // 7. Signature Boxes
    const sigBoxH = 46;
    const sigY = curY + 2;
    const viaSigs = resolveActiveSignatures(receipt.institutionName, receipt, settings);
    const tSigVia = viaSigs.treasurerSig;
    const pSigVia = viaSigs.pastorSig;

    if (layout === 'SINGLE_PASTOR' || layout === 'SINGLE_TREASURER') {
      const isTreasurer = layout === 'SINGLE_TREASURER';
      const sigBoxW = 124;
      const singleX = bodyX + (bodyW - sigBoxW) / 2;
      const title = isTreasurer ? "TESOURARIA GERAL" : "DIRETORIA / DIRIGENTE RESPONSÁVEL";
      const signerName = isTreasurer ? (receipt.treasurerName || 'Tesoureiro Geral') : (receipt.pastorName || 'Pr. Antônio Chaves Crus');
      const signerRole = isTreasurer ? (receipt.treasurerRole || 'Tesoureiro Geral') : (receipt.pastorRole || 'Pastor Presidente / Dirigente');
      const activeSigImg = isTreasurer ? tSigVia : pSigVia;

      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(borderSlate[0], borderSlate[1], borderSlate[2]);
      doc.setLineWidth(0.35);
      doc.roundedRect(singleX, sigY, sigBoxW, sigBoxH, 2, 2, 'FD');

      doc.setFillColor(tealLight[0], tealLight[1], tealLight[2]);
      doc.roundedRect(singleX, sigY, sigBoxW, 5.5, 2, 2, 'F');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7);
      doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
      doc.text(title, singleX + sigBoxW / 2, sigY + 3.8, { align: 'center' });

      if (activeSigImg) {
        try {
          const box = calcContainedSignatureBox(activeSigImg, singleX + 18, sigY + 8, sigBoxW - 36, 22);
          doc.addImage(activeSigImg, 'PNG', box.x, box.y, box.w, box.h);
        } catch (e) {}
      }

      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.25);
      doc.line(singleX + 14, sigY + 33, singleX + sigBoxW - 14, sigY + 33);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      doc.text(signerName.toUpperCase(), singleX + sigBoxW / 2, sigY + 37.5, { align: 'center' });

      doc.setFont("helvetica", "normal");
      doc.setFontSize(6.5);
      doc.setTextColor(textMuted[0], textMuted[1], textMuted[2]);
      doc.text(signerRole, singleX + sigBoxW / 2, sigY + 41.5, { align: 'center' });
    } else {
      const sigBoxW = (bodyW - 4) / 2;

      // Sig 1: Tesouraria
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(borderSlate[0], borderSlate[1], borderSlate[2]);
      doc.setLineWidth(0.35);
      doc.roundedRect(bodyX, sigY, sigBoxW, sigBoxH, 2, 2, 'FD');

      doc.setFillColor(tealLight[0], tealLight[1], tealLight[2]);
      doc.roundedRect(bodyX, sigY, sigBoxW, 5.5, 2, 2, 'F');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.5);
      doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
      doc.text("TESOURARIA GERAL", bodyX + sigBoxW / 2, sigY + 3.8, { align: 'center' });

      if (tSigVia) {
        try {
          const box = calcContainedSignatureBox(tSigVia, bodyX + 10, sigY + 8, sigBoxW - 20, 22);
          doc.addImage(tSigVia, 'PNG', box.x, box.y, box.w, box.h);
        } catch (e) {}
      }

      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.25);
      doc.line(bodyX + 7, sigY + 33, bodyX + sigBoxW - 7, sigY + 33);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      doc.text((receipt.treasurerName || 'Tesoureiro Geral').toUpperCase(), bodyX + sigBoxW / 2, sigY + 37.5, { align: 'center' });

      doc.setFont("helvetica", "normal");
      doc.setFontSize(6.2);
      doc.setTextColor(textMuted[0], textMuted[1], textMuted[2]);
      doc.text(receipt.treasurerRole || 'Tesoureiro Geral', bodyX + sigBoxW / 2, sigY + 41.5, { align: 'center' });

      // Sig 2: Diretoria / Pastor
      const sig2X = bodyX + sigBoxW + 4;
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(borderSlate[0], borderSlate[1], borderSlate[2]);
      doc.setLineWidth(0.35);
      doc.roundedRect(sig2X, sigY, sigBoxW, sigBoxH, 2, 2, 'FD');

      doc.setFillColor(tealLight[0], tealLight[1], tealLight[2]);
      doc.roundedRect(sig2X, sigY, sigBoxW, 5.5, 2, 2, 'F');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.5);
      doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
      doc.text("DIRETORIA / DIRIGENTE RESPONSÁVEL", sig2X + sigBoxW / 2, sigY + 3.8, { align: 'center' });

      if (pSigVia) {
        try {
          const box = calcContainedSignatureBox(pSigVia, sig2X + 10, sigY + 8, sigBoxW - 20, 22);
          doc.addImage(pSigVia, 'PNG', box.x, box.y, box.w, box.h);
        } catch (e) {}
      }

      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.25);
      doc.line(sig2X + 7, sigY + 33, sig2X + sigBoxW - 7, sigY + 33);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      doc.text((receipt.pastorName || 'Pr. Antônio Chaves Crus').toUpperCase(), sig2X + sigBoxW / 2, sigY + 37.5, { align: 'center' });

      doc.setFont("helvetica", "normal");
      doc.setFontSize(6.2);
      doc.setTextColor(textMuted[0], textMuted[1], textMuted[2]);
      doc.text(receipt.pastorRole || 'Pastor Presidente / Dirigente', sig2X + sigBoxW / 2, sigY + 41.5, { align: 'center' });
    }

    // 8. Footer Watermark Slogan
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7);
    doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
    doc.text("ADGU - Gerando Vidas para o Reino!", startX + cardWidth / 2, startY + cardHeight - 2.5, { align: 'center' });
  };

  // ----------------------------------------------------
  // DRAW SINGLE VIA LARGE (A4 ÚNICO - GRANDE E LIMPO)
  // ----------------------------------------------------
  const drawSingleViaLarge = (
    doc: any,
    receipt: ReceiptRecord,
    settings: SystemSettings,
    layout: 'DUAL' | 'SINGLE_PASTOR' | 'SINGLE_TREASURER' = signatureLayout
  ) => {
    const pageWidth = doc.internal.pageSize.getWidth(); // 210 mm
    const startX = 12;
    const startY = 12;
    const cardWidth = pageWidth - 24; // 186 mm
    const cardHeight = 273; // Folha A4 completa com margens de 12mm

    const tealDark = [23, 147, 145]; // #179391
    const tealLight = [230, 246, 245]; // #e6f6f5
    const borderSlate = [203, 213, 225]; // #cbd5e1
    const textDark = [15, 23, 42]; // #0f172a
    const textMuted = [100, 116, 139]; // #64748b

    // Borda Externa do Recibo
    doc.setDrawColor(borderSlate[0], borderSlate[1], borderSlate[2]);
    doc.setLineWidth(0.45);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(startX, startY, cardWidth, cardHeight, 3.5, 3.5, 'FD');

    // Faixa Superior
    doc.setFillColor(tealDark[0], tealDark[1], tealDark[2]);
    doc.roundedRect(startX, startY, cardWidth, 4.5, 3.5, 3.5, 'F');
    doc.rect(startX, startY + 2.5, cardWidth, 2, 'F');

    // Logo Oficial
    const logoX = startX + 6;
    const logoY = startY + 8;
    const logoSize = 22;
    if (settings.logo) {
      try {
        doc.addImage(settings.logo, 'PNG', logoX, logoY, logoSize, logoSize);
      } catch (e) {}
    }

    // Cabeçalho da Instituição
    const textX = settings.logo ? (logoX + logoSize + 6) : (startX + 8);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.setTextColor(textDark[0], textDark[1], textDark[2]);
    doc.text((settings.institutionName || "Assembléia de Deus Geração Unida").toUpperCase(), textX, startY + 14);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
    doc.text(`CNPJ: ${settings.cnpj || '49.386.673/0001-10'}   |   MINISTÉRIO ECLESIÁSTICO ADGU`, textX, startY + 20);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(textMuted[0], textMuted[1], textMuted[2]);
    doc.text(settings.address || "Rua 12 de Outubro, 779 - Parque Tijuca - Maracanaú - CE", textX, startY + 25);
    doc.text(`Contato: ${settings.email || 'guparquetijuca@gmail.com'}`, textX, startY + 29.5);

    // Badges à Direita (Nº, Título Oficial e Valor)
    const badgeW = 60;
    const badgeX = startX + cardWidth - badgeW - 6;

    // Badge Nº & Identificação
    doc.setFillColor(tealLight[0], tealLight[1], tealLight[2]);
    doc.setDrawColor(tealDark[0], tealDark[1], tealDark[2]);
    doc.setLineWidth(0.3);
    doc.roundedRect(badgeX, startY + 8, badgeW, 11, 2, 2, 'FD');

    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
    doc.text(receipt.number, badgeX + badgeW / 2, startY + 13.5, { align: 'center' });

    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.8);
    doc.setTextColor(textMuted[0], textMuted[1], textMuted[2]);
    const docTitle = receipt.type === 'DESPESA' 
      ? 'RECIBO OFICIAL DE DESPESA'
      : receipt.type === 'MEMBRO'
      ? 'RECIBO DE CONTRIBUIÇÃO'
      : 'RECIBO OFICIAL DE RECEITA';
    doc.text(docTitle, badgeX + badgeW / 2, startY + 17.2, { align: 'center' });

    // Badge VALOR TOTAL
    doc.setFillColor(tealDark[0], tealDark[1], tealDark[2]);
    doc.roundedRect(badgeX, startY + 21, badgeW, 11, 2, 2, 'F');
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.setTextColor(255, 255, 255);
    doc.text(`VALOR: ${formatBRL(receipt.amount)}`, badgeX + badgeW / 2, startY + 28.5, { align: 'center' });

    // Divisor
    doc.setDrawColor(borderSlate[0], borderSlate[1], borderSlate[2]);
    doc.setLineWidth(0.35);
    doc.line(startX + 6, startY + 35, startX + cardWidth - 6, startY + 35);

    // Corpo
    let curY = startY + 41;
    const bodyW = cardWidth - 12; // 174 mm
    const bodyX = startX + 6;
    const dateFormatted = new Date(receipt.date + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
    const extenso = valorPorExtenso(receipt.amount);

    if (receipt.type === 'RECEITA') {
      // 1. Recebemos de
      doc.setFillColor(255, 255, 255);
      doc.rect(bodyX, curY, bodyW, 9.5, 'FD');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(textMuted[0], textMuted[1], textMuted[2]);
      doc.text("RECEBEMOS DE:", bodyX + 3.5, curY + 6);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      const personLabel = `${receipt.personName.toUpperCase()}${receipt.docNumber ? ` (CPF/CNPJ: ${receipt.docNumber})` : ''}`;
      doc.text(doc.splitTextToSize(personLabel, bodyW - 42), bodyX + 38, curY + 6);

      curY += 12;

      // 2. A quantia de
      doc.setFillColor(tealLight[0], tealLight[1], tealLight[2]);
      doc.rect(bodyX, curY, bodyW, 10, 'F');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
      doc.text("A QUANTIA DE:", bodyX + 3.5, curY + 6.5);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      const extensoText = `${formatBRL(receipt.amount)} (${extenso})`;
      doc.text(doc.splitTextToSize(extensoText, bodyW - 42), bodyX + 38, curY + 6.5);

      curY += 13;

      // 3. Quadro de Entradas (Dízimo, Oferta, Especial)
      const colW = (bodyW - 6) / 3;
      const colH = 17;

      // Col 1 Dízimos
      doc.setFillColor(255, 255, 255);
      doc.rect(bodyX, curY, colW, colH, 'FD');
      doc.setFillColor(tealLight[0], tealLight[1], tealLight[2]);
      doc.rect(bodyX, curY, colW, 5.5, 'F');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
      doc.text("1. DÍZIMOS", bodyX + colW / 2, curY + 4, { align: 'center' });
      doc.setFontSize(11);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      doc.text(formatBRL(receipt.tithes || 0), bodyX + colW / 2, curY + 13, { align: 'center' });

      // Col 2 Ofertas
      const col2X = bodyX + colW + 3;
      doc.setFillColor(255, 255, 255);
      doc.rect(col2X, curY, colW, colH, 'FD');
      doc.setFillColor(tealLight[0], tealLight[1], tealLight[2]);
      doc.rect(col2X, curY, colW, 5.5, 'F');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
      doc.text("2. OFERTAS", col2X + colW / 2, curY + 4, { align: 'center' });
      doc.setFontSize(11);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      doc.text(formatBRL(receipt.offerings || 0), col2X + colW / 2, curY + 13, { align: 'center' });

      // Col 3 Especial
      const col3X = bodyX + (colW * 2) + 6;
      doc.setFillColor(255, 255, 255);
      doc.rect(col3X, curY, colW, colH, 'FD');
      doc.setFillColor(tealLight[0], tealLight[1], tealLight[2]);
      doc.rect(col3X, curY, colW, 5.5, 'F');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
      doc.text("3. OFERTA ESPECIAL", col3X + colW / 2, curY + 4, { align: 'center' });
      doc.setFontSize(11);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      doc.text(formatBRL(receipt.specialOfferings || 0), col3X + colW / 2, curY + 13, { align: 'center' });

      curY += colH + 3.5;

      // 4. Referente a
      doc.setFillColor(255, 255, 255);
      doc.rect(bodyX, curY, bodyW, 10, 'FD');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(textMuted[0], textMuted[1], textMuted[2]);
      doc.text("REFERENTE A:", bodyX + 3.5, curY + 6.5);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      doc.text(doc.splitTextToSize(receipt.description, bodyW - 38), bodyX + 35, curY + 6.5);

      curY += 12.5;

      // 5. Congregação, Forma de Pagamento e Data
      const col3W = (bodyW - 4) / 3;
      doc.setFillColor(255, 255, 255);
      doc.rect(bodyX, curY, col3W, 9, 'FD');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      doc.text(`Congregação: ${receipt.institutionName.toUpperCase()}`, bodyX + 3, curY + 5.8);

      doc.setFillColor(tealLight[0], tealLight[1], tealLight[2]);
      doc.rect(bodyX + col3W + 2, curY, col3W, 9, 'F');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
      doc.text(`Forma: ${receipt.paymentMethod || 'Espécie / PIX'}`, bodyX + col3W + 5, curY + 5.8);

      doc.setFillColor(255, 255, 255);
      doc.rect(bodyX + (col3W * 2) + 4, curY, col3W, 9, 'FD');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      doc.text(`${receipt.city || 'Maracanaú - CE'}, ${dateFormatted}`, bodyX + (col3W * 2) + 6, curY + 5.8);

      curY += 12;

      // 6. Declaração Legal e Eclesiástica
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(borderSlate[0], borderSlate[1], borderSlate[2]);
      doc.roundedRect(bodyX, curY, bodyW, 14, 1.5, 1.5, 'FD');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7);
      doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
      doc.text("DECLARAÇÃO DE ARRECADAÇÃO E DESTINAÇÃO ECLESIÁSTICA (VALIDADE ESTATUTÁRIA):", bodyX + 3, curY + 4.5);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(6.8);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      const legalTextRec = "Atestamos para os devidos fins de direito e comprovação eclesiástica que a quantia acima especificada foi recebida com fidelidade e devidamente escriturada na Tesouraria desta Instituição Religiosa, sendo destinada integralmente aos seus fins estatutários e ministeriais do Reino de Deus.";
      doc.text(doc.splitTextToSize(legalTextRec, bodyW - 6), bodyX + 3, curY + 8.5);

      curY += 18;
    } else {
      // DESPESA ou MEMBRO
      const isDespesa = receipt.type === 'DESPESA';
      const labelMain = isDespesa ? "PAGAMOS A:" : "RECEBEMOS DE:";

      // 1. Favorecido
      doc.setFillColor(255, 255, 255);
      doc.rect(bodyX, curY, bodyW, 10, 'FD');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(textMuted[0], textMuted[1], textMuted[2]);
      doc.text(labelMain, bodyX + 3.5, curY + 6.5);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      const personLabel = `${receipt.personName.toUpperCase()}${receipt.docNumber ? ` (CPF/CNPJ: ${receipt.docNumber})` : ''}`;
      doc.text(doc.splitTextToSize(personLabel, bodyW - 40), bodyX + 35, curY + 6.5);

      curY += 13;

      // 2. A quantia de
      doc.setFillColor(tealLight[0], tealLight[1], tealLight[2]);
      doc.rect(bodyX, curY, bodyW, 11, 'F');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
      doc.text("A QUANTIA DE:", bodyX + 3.5, curY + 7);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      const extensoText = `${formatBRL(receipt.amount)} (${extenso})`;
      doc.text(doc.splitTextToSize(extensoText, bodyW - 40), bodyX + 35, curY + 7);

      curY += 14;

      // 3. Referente a
      doc.setFillColor(255, 255, 255);
      doc.rect(bodyX, curY, bodyW, 14, 'FD');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(textMuted[0], textMuted[1], textMuted[2]);
      doc.text("REFERENTE A:", bodyX + 3.5, curY + 6.5);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      doc.text(doc.splitTextToSize(receipt.description, bodyW - 35), bodyX + 32, curY + 6.5);

      curY += 17;

      // 4. Congregação, Forma de Pagamento e Data
      const col3W = (bodyW - 4) / 3;
      doc.setFillColor(255, 255, 255);
      doc.rect(bodyX, curY, col3W, 9.5, 'FD');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      doc.text(`Congregação: ${receipt.institutionName.toUpperCase()}`, bodyX + 3, curY + 6.2);

      doc.setFillColor(tealLight[0], tealLight[1], tealLight[2]);
      doc.rect(bodyX + col3W + 2, curY, col3W, 9.5, 'F');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
      doc.text(`Forma: ${receipt.paymentMethod || 'Espécie / PIX'}`, bodyX + col3W + 5, curY + 6.2);

      doc.setFillColor(255, 255, 255);
      doc.rect(bodyX + (col3W * 2) + 4, curY, col3W, 9.5, 'FD');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      doc.text(`${receipt.city || 'Maracanaú - CE'}, ${dateFormatted}`, bodyX + (col3W * 2) + 6, curY + 6.2);

      curY += 13;

      // 5. Cláusula de Quitação Plena e Irrevogável (Validade Jurídica)
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(borderSlate[0], borderSlate[1], borderSlate[2]);
      doc.roundedRect(bodyX, curY, bodyW, 16, 1.5, 1.5, 'FD');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.2);
      doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
      doc.text("DECLARAÇÃO DE QUITAÇÃO PLENA E IRREVOGÁVEL (VALIDADE JURÍDICA):", bodyX + 3.5, curY + 5);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(6.8);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      const legalTextDesp = "Declaro(amos) para os devidos fins de direito ter recebido da Igreja supra nominada a importância líquida e certa acima descrita, referente ao pagamento integral do objeto e serviços discriminados, pela qual dou(damos) plena, geral e irrevogável quitação de pago e satisfeito, para nada mais reclamar a qualquer tempo ou título, em juízo ou fora dele.";
      doc.text(doc.splitTextToSize(legalTextDesp, bodyW - 7), bodyX + 3.5, curY + 9);

      curY += 20;
    }

    // Assinaturas Formais (3 Caixas alinhadas no rodapé)
    const sigBoxW = (bodyW - 8) / 3; // ~55mm cada
    const sigBoxH = 48;
    const sigY = startY + cardHeight - sigBoxH - 22;
    const largeSigs = resolveActiveSignatures(receipt.institutionName, receipt, settings);
    const tSigLarge = largeSigs.treasurerSig;
    const pSigLarge = largeSigs.pastorSig;

    const drawSigBlock = (
      boxX: number,
      title: string,
      signerName: string,
      signerSubtitle: string,
      signatureDataUrl?: string | null
    ) => {
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(borderSlate[0], borderSlate[1], borderSlate[2]);
      doc.setLineWidth(0.35);
      doc.roundedRect(boxX, sigY, sigBoxW, sigBoxH, 2, 2, 'FD');

      doc.setFillColor(tealLight[0], tealLight[1], tealLight[2]);
      doc.roundedRect(boxX, sigY, sigBoxW, 5.5, 2, 2, 'F');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.5);
      doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
      doc.text(title, boxX + sigBoxW / 2, sigY + 3.8, { align: 'center' });

      if (signatureDataUrl) {
        try {
          const box = calcContainedSignatureBox(signatureDataUrl, boxX + 6, sigY + 8, sigBoxW - 12, 20);
          doc.addImage(signatureDataUrl, 'PNG', box.x, box.y, box.w, box.h);
        } catch (e) {}
      }

      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.25);
      doc.line(boxX + 6, sigY + 31, boxX + sigBoxW - 6, sigY + 31);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      doc.text(doc.splitTextToSize(signerName.toUpperCase(), sigBoxW - 4), boxX + sigBoxW / 2, sigY + 36, { align: 'center' });

      doc.setFont("helvetica", "normal");
      doc.setFontSize(6.2);
      doc.setTextColor(textMuted[0], textMuted[1], textMuted[2]);
      doc.text(signerSubtitle, boxX + sigBoxW / 2, sigY + 41.5, { align: 'center' });
    };

    if (receipt.type === 'DESPESA') {
      drawSigBlock(
        bodyX,
        "FAVORECIDO / RECEBEDOR",
        receipt.personName || "Nome do Favorecido",
        receipt.docNumber ? `CPF/CNPJ: ${receipt.docNumber}` : "Recebedor do Pagamento",
        null
      );

      drawSigBlock(
        bodyX + sigBoxW + 4,
        "TESOURARIA / PAGADOR",
        receipt.treasurerName || "Tesoureiro Geral",
        receipt.treasurerRole || "Tesouraria Responsável",
        tSigLarge
      );

      drawSigBlock(
        bodyX + (sigBoxW * 2) + 8,
        "DIRETORIA / PASTOR",
        receipt.pastorName || "Pr. Antônio Chaves Crus",
        receipt.pastorRole || "Pastor Dirigente / Presidente",
        pSigLarge
      );
    } else {
      drawSigBlock(
        bodyX,
        "TESOURARIA / RECEBEDOR",
        receipt.treasurerName || "Tesoureiro Geral",
        receipt.treasurerRole || "Tesouraria Responsável",
        tSigLarge
      );

      drawSigBlock(
        bodyX + sigBoxW + 4,
        "DIRETORIA / PASTOR",
        receipt.pastorName || "Pr. Antônio Chaves Crus",
        receipt.pastorRole || "Pastor Dirigente / Presidente",
        pSigLarge
      );

      drawSigBlock(
        bodyX + (sigBoxW * 2) + 8,
        "CONTRIBUINTE / ENTREGADOR",
        receipt.personName || "Entregador dos Valores",
        "Visto de Entrega / Conferência",
        null
      );
    }

    // Caixa de Auditoria e Emissão ("Quem emitiu esse recibo")
    const auditY = startY + cardHeight - 17.5;
    const auditH = 10;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(borderSlate[0], borderSlate[1], borderSlate[2]);
    doc.setLineWidth(0.2);
    doc.roundedRect(bodyX, auditY, bodyW, auditH, 1.5, 1.5, 'FD');

    const emitterName = (receipt.issuerName || receipt.treasurerName || 'Tesoureiro Local').toUpperCase();
    const emitterRole = receipt.issuerRole || 'Tesouraria Local / Geral';
    const emissionDateStr = new Date(receipt.createdAt || receipt.date).toLocaleDateString('pt-BR');
    const emissionTimeStr = new Date(receipt.createdAt || receipt.date).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.8);
    doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
    doc.text(`DOCUMENTO EMITIDO POR: ${emitterName} (${emitterRole})  |  EMISSÃO: ${emissionDateStr} às ${emissionTimeStr}`, bodyX + bodyW / 2, auditY + 4.2, { align: 'center' });

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6);
    doc.setTextColor(textMuted[0], textMuted[1], textMuted[2]);
    doc.text(`Sistema de Gestão Financeira Eclesiástica ADGU  •  Autenticação e Controle Interno Nº ${receipt.number}`, bodyX + bodyW / 2, auditY + 7.8, { align: 'center' });

    // Slogan Oficial na Base
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
    doc.text("ADGU - Gerando Vidas para o Reino!", startX + cardWidth / 2, startY + cardHeight - 3, { align: 'center' });
  };

  // ----------------------------------------------------
  // DRAW SINGLE VIA COMPACT (A4 PREENCHIDA COM VÁRIOS - 3 POR PÁGINA)
  // ----------------------------------------------------
  const drawSingleViaCompact = (
    doc: any,
    receipt: ReceiptRecord,
    startX: number,
    startY: number,
    cardWidth: number,
    cardHeight: number,
    viaLabel: string,
    settings: SystemSettings,
    layout: 'DUAL' | 'SINGLE_PASTOR' | 'SINGLE_TREASURER' = signatureLayout
  ) => {
    const tealDark = [23, 147, 145];
    const tealLight = [230, 246, 245];
    const borderSlate = [203, 213, 225];
    const textDark = [15, 23, 42];
    const textMuted = [100, 116, 139];

    // Card Box
    doc.setDrawColor(borderSlate[0], borderSlate[1], borderSlate[2]);
    doc.setLineWidth(0.3);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(startX, startY, cardWidth, cardHeight, 2, 2, 'FD');

    // Faixa Superior
    doc.setFillColor(tealDark[0], tealDark[1], tealDark[2]);
    doc.roundedRect(startX, startY, cardWidth, 2, 2, 2, 'F');
    doc.rect(startX, startY + 1, cardWidth, 1, 'F');

    // Logo
    const logoX = startX + 3.5;
    const logoY = startY + 4;
    const logoSize = 12;
    if (settings.logo) {
      try {
        doc.addImage(settings.logo, 'PNG', logoX, logoY, logoSize, logoSize);
      } catch (e) {}
    }

    // Header Texts
    const textX = settings.logo ? (logoX + logoSize + 3.5) : (startX + 5);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(textDark[0], textDark[1], textDark[2]);
    doc.text(settings.institutionName || "Assembléia de Deus Geração Unida", textX, startY + 7);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.5);
    doc.setTextColor(textMuted[0], textMuted[1], textMuted[2]);
    doc.text(`CNPJ: ${settings.cnpj || '49.386.673/0001-10'} | Ministério ADGU`, textX, startY + 10.5);
    doc.text(settings.address || "Rua 12 de Outubro, 779 - Parque Tijuca - Maracanaú - CE", textX, startY + 13.8);

    // Badges right
    const badgeW = 44;
    const badgeX = startX + cardWidth - badgeW - 3.5;

    // Badge Nº & Via
    doc.setFillColor(tealLight[0], tealLight[1], tealLight[2]);
    doc.setDrawColor(tealDark[0], tealDark[1], tealDark[2]);
    doc.setLineWidth(0.2);
    doc.roundedRect(badgeX, startY + 3.5, badgeW, 6.5, 1, 1, 'FD');

    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.8);
    doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
    doc.text(receipt.number, badgeX + badgeW / 2, startY + 6.5, { align: 'center' });

    doc.setFont("helvetica", "bold");
    doc.setFontSize(5.5);
    doc.setTextColor(textMuted[0], textMuted[1], textMuted[2]);
    doc.text(viaLabel.toUpperCase(), badgeX + badgeW / 2, startY + 9, { align: 'center' });

    // Badge Total
    doc.setFillColor(tealDark[0], tealDark[1], tealDark[2]);
    doc.roundedRect(badgeX, startY + 11, badgeW, 6.5, 1, 1, 'F');
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);
    doc.text(`TOTAL: ${formatBRL(receipt.amount)}`, badgeX + badgeW / 2, startY + 15.5, { align: 'center' });

    // Horizontal Line
    doc.setDrawColor(borderSlate[0], borderSlate[1], borderSlate[2]);
    doc.setLineWidth(0.2);
    doc.line(startX + 3.5, startY + 18.5, startX + cardWidth - 3.5, startY + 18.5);

    // Body
    let curY = startY + 21;
    const bodyW = cardWidth - 7;
    const bodyX = startX + 3.5;
    const dateFormatted = new Date(receipt.date + 'T12:00:00').toLocaleDateString('pt-BR');
    const extenso = valorPorExtenso(receipt.amount);

    if (receipt.type === 'RECEITA') {
      const halfW = (bodyW - 2) / 2;
      doc.setFillColor(255, 255, 255);
      doc.rect(bodyX, curY, halfW, 5.5, 'FD');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.5);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      doc.text(`CONGREGAÇÃO: ${receipt.institutionName.toUpperCase()}`, bodyX + 2, curY + 3.8);

      doc.setFillColor(tealLight[0], tealLight[1], tealLight[2]);
      doc.rect(bodyX + halfW + 2, curY, halfW, 5.5, 'F');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.5);
      doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
      doc.text(`DATA: ${receipt.city || 'Maracanaú - CE'}, ${dateFormatted}`, bodyX + halfW + 4, curY + 3.8);

      curY += 7.5;

      const colW = (bodyW - 3) / 3;
      const colH = 10;

      // Col 1
      doc.setFillColor(255, 255, 255);
      doc.rect(bodyX, curY, colW, colH, 'FD');
      doc.setFillColor(tealLight[0], tealLight[1], tealLight[2]);
      doc.rect(bodyX, curY, colW, 3.5, 'F');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(5.8);
      doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
      doc.text("DÍZIMOS", bodyX + colW / 2, curY + 2.5, { align: 'center' });
      doc.setFontSize(8);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      doc.text(formatBRL(receipt.tithes || 0), bodyX + colW / 2, curY + 7.8, { align: 'center' });

      // Col 2
      const col2X = bodyX + colW + 1.5;
      doc.setFillColor(255, 255, 255);
      doc.rect(col2X, curY, colW, colH, 'FD');
      doc.setFillColor(tealLight[0], tealLight[1], tealLight[2]);
      doc.rect(col2X, curY, colW, 3.5, 'F');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(5.8);
      doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
      doc.text("OFERTAS", col2X + colW / 2, curY + 2.5, { align: 'center' });
      doc.setFontSize(8);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      doc.text(formatBRL(receipt.offerings || 0), col2X + colW / 2, curY + 7.8, { align: 'center' });

      // Col 3
      const col3X = bodyX + (colW * 2) + 3;
      doc.setFillColor(255, 255, 255);
      doc.rect(col3X, curY, colW, colH, 'FD');
      doc.setFillColor(tealLight[0], tealLight[1], tealLight[2]);
      doc.rect(col3X, curY, colW, 3.5, 'F');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(5.8);
      doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
      doc.text("ESPECIAL", col3X + colW / 2, curY + 2.5, { align: 'center' });
      doc.setFontSize(8);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      doc.text(formatBRL(receipt.specialOfferings || 0), col3X + colW / 2, curY + 7.8, { align: 'center' });

      curY += colH + 2;

      // Extenso
      doc.setFillColor(tealLight[0], tealLight[1], tealLight[2]);
      doc.rect(bodyX, curY, bodyW, 6.5, 'F');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.5);
      doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
      doc.text("TOTAL RECEITA:", bodyX + 2, curY + 4.2);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      const extensoLines = doc.splitTextToSize(`${formatBRL(receipt.amount)} (${extenso})`, bodyW - 30);
      doc.text(extensoLines, bodyX + 26, curY + 4.2);

      curY += 8.5;
    } else {
      // DESPESA / MEMBRO
      const label1 = receipt.type === 'MEMBRO' ? "Recebemos de" : "Paguei a";
      doc.setFillColor(255, 255, 255);
      doc.rect(bodyX, curY, bodyW, 6, 'FD');
      doc.setFont("helvetica", "normal");
      doc.setFontSize(6.5);
      doc.setTextColor(textMuted[0], textMuted[1], textMuted[2]);
      doc.text(label1, bodyX + 2, curY + 4);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      const nameWithDoc = `${receipt.personName.toUpperCase()} ${receipt.docNumber ? `(CPF/CNPJ: ${receipt.docNumber})` : ''}`;
      const nameLines = doc.splitTextToSize(nameWithDoc, bodyW - 28);
      doc.text(nameLines, bodyX + 26, curY + 4);

      curY += 7.5;

      doc.setFillColor(tealLight[0], tealLight[1], tealLight[2]);
      doc.rect(bodyX, curY, bodyW, 6, 'F');
      doc.setFont("helvetica", "normal");
      doc.setFontSize(6.5);
      doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
      doc.text("A quantia de", bodyX + 2, curY + 4);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(7);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      const valorExtensoLines = doc.splitTextToSize(`${formatBRL(receipt.amount)} (${extenso})`, bodyW - 26);
      doc.text(valorExtensoLines, bodyX + 22, curY + 4);

      curY += 7.5;

      doc.setFillColor(255, 255, 255);
      doc.rect(bodyX, curY, bodyW, 6, 'FD');
      doc.setFont("helvetica", "normal");
      doc.setFontSize(6.5);
      doc.setTextColor(textMuted[0], textMuted[1], textMuted[2]);
      doc.text("Referente a", bodyX + 2, curY + 4);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(7);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      const descLines = doc.splitTextToSize(receipt.description, bodyW - 22);
      doc.text(descLines, bodyX + 20, curY + 4);

      curY += 7.5;

      const halfW = (bodyW - 2) / 2;
      doc.setFillColor(255, 255, 255);
      doc.rect(bodyX, curY, halfW, 5, 'FD');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      doc.text(`Congregação: ${receipt.institutionName.toUpperCase()}`, bodyX + 2, curY + 3.5);

      doc.setFillColor(tealLight[0], tealLight[1], tealLight[2]);
      doc.rect(bodyX + halfW + 2, curY, halfW, 5, 'F');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6);
      doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
      doc.text(`${receipt.city || 'Maracanaú - CE'}, ${dateFormatted}`, bodyX + halfW + 4, curY + 3.5);

      curY += 7;
    }

    // Assinaturas compactas
    const sigBoxH = 21;
    const sigY = startY + cardHeight - sigBoxH - 3;
    const compactSigs = resolveActiveSignatures(receipt.institutionName, receipt, settings);
    const tSigCompact = compactSigs.treasurerSig;
    const pSigCompact = compactSigs.pastorSig;

    if (layout === 'SINGLE_PASTOR' || layout === 'SINGLE_TREASURER') {
      const isTreasurer = layout === 'SINGLE_TREASURER';
      const sigBoxW = 90;
      const singleX = bodyX + (bodyW - sigBoxW) / 2;
      const title = isTreasurer ? "TESOURARIA GERAL" : "DIRETORIA / DIRIGENTE";
      const signerName = isTreasurer ? (receipt.treasurerName || 'Tesoureiro Geral') : (receipt.pastorName || 'Pr. Antônio Chaves Crus');
      const activeCompactSig = isTreasurer ? tSigCompact : pSigCompact;

      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(borderSlate[0], borderSlate[1], borderSlate[2]);
      doc.setLineWidth(0.25);
      doc.roundedRect(singleX, sigY, sigBoxW, sigBoxH, 1.5, 1.5, 'FD');

      doc.setFillColor(tealLight[0], tealLight[1], tealLight[2]);
      doc.roundedRect(singleX, sigY, sigBoxW, 3.8, 1.5, 1.5, 'F');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(5.5);
      doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
      doc.text(title, singleX + sigBoxW / 2, sigY + 2.7, { align: 'center' });

      if (activeCompactSig) {
        try {
          const box = calcContainedSignatureBox(activeCompactSig, singleX + 12, sigY + 4.4, sigBoxW - 24, 9);
          doc.addImage(activeCompactSig, 'PNG', box.x, box.y, box.w, box.h);
        } catch (e) {}
      }

      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.2);
      doc.line(singleX + 8, sigY + 14, singleX + sigBoxW - 8, sigY + 14);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.5);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      doc.text(signerName.toUpperCase(), singleX + sigBoxW / 2, sigY + 18, { align: 'center' });
    } else {
      const sigBoxW = (bodyW - 3) / 2;

      // Tesouraria
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(borderSlate[0], borderSlate[1], borderSlate[2]);
      doc.setLineWidth(0.25);
      doc.roundedRect(bodyX, sigY, sigBoxW, sigBoxH, 1.5, 1.5, 'FD');

      doc.setFillColor(tealLight[0], tealLight[1], tealLight[2]);
      doc.roundedRect(bodyX, sigY, sigBoxW, 3.8, 1.5, 1.5, 'F');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(5.5);
      doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
      doc.text("TESOURARIA GERAL", bodyX + sigBoxW / 2, sigY + 2.7, { align: 'center' });

      if (tSigCompact) {
        try {
          const box = calcContainedSignatureBox(tSigCompact, bodyX + 8, sigY + 4.4, sigBoxW - 16, 9);
          doc.addImage(tSigCompact, 'PNG', box.x, box.y, box.w, box.h);
        } catch (e) {}
      }

      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.2);
      doc.line(bodyX + 5, sigY + 14, bodyX + sigBoxW - 5, sigY + 14);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.5);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      doc.text((receipt.treasurerName || 'Tesoureiro Geral').toUpperCase(), bodyX + sigBoxW / 2, sigY + 18, { align: 'center' });

      // Diretoria
      const sig2X = bodyX + sigBoxW + 3;
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(borderSlate[0], borderSlate[1], borderSlate[2]);
      doc.setLineWidth(0.25);
      doc.roundedRect(sig2X, sigY, sigBoxW, sigBoxH, 1.5, 1.5, 'FD');

      doc.setFillColor(tealLight[0], tealLight[1], tealLight[2]);
      doc.roundedRect(sig2X, sigY, sigBoxW, 3.8, 1.5, 1.5, 'F');
      doc.setFont("helvetica", "bold");
      doc.setFontSize(5.5);
      doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
      doc.text("DIRETORIA / DIRIGENTE", sig2X + sigBoxW / 2, sigY + 2.7, { align: 'center' });

      if (pSigCompact) {
        try {
          const box = calcContainedSignatureBox(pSigCompact, sig2X + 8, sigY + 4.4, sigBoxW - 16, 9);
          doc.addImage(pSigCompact, 'PNG', box.x, box.y, box.w, box.h);
        } catch (e) {}
      }

      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.2);
      doc.line(sig2X + 5, sigY + 14, sig2X + sigBoxW - 5, sigY + 14);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.5);
      doc.setTextColor(textDark[0], textDark[1], textDark[2]);
      doc.text((receipt.pastorName || 'Pr. Antônio Chaves Crus').toUpperCase(), sig2X + sigBoxW / 2, sigY + 18, { align: 'center' });
    }

    // Slogan
    doc.setFont("helvetica", "bold");
    doc.setFontSize(5.5);
    doc.setTextColor(tealDark[0], tealDark[1], tealDark[2]);
    doc.text("ADGU - Gerando Vidas para o Reino!", startX + cardWidth / 2, startY + cardHeight - 1.2, { align: 'center' });
  };

  // ----------------------------------------------------
  // EXPORTADORES PDF (A4 1 VIA GRANDE, A4 2 VIAS, A4 MULTI/3 VIAS, A5)
  // ----------------------------------------------------
  
  // 1) Export PDF A4 - 1 Recibo Único Grande e Limpo
  const exportPDF_A4_Single = async (receipt: ReceiptRecord) => {
    try {
      const [loadedSettings, defaultLogo] = await Promise.all([
        getSettings(),
        getDefaultLogoDataUrl().catch(() => null),
      ]);
      const settings: SystemSettings = {
        ...loadedSettings,
        logo: loadedSettings.logo || defaultLogo || '',
      };
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' }) as any;
      drawSingleViaLarge(doc, receipt, settings, signatureLayout);
      const safeNum = (receipt.number || 'recibo').replace(/[\/\\]/g, '-');
      const pdfBlob = doc.output('blob');
      triggerBlobDownload(pdfBlob, `Recibo_ADGU_${safeNum}.pdf`);
      setSuccessMsg("PDF do recibo baixado com sucesso!");
      setTimeout(() => setSuccessMsg(null), 3500);
    } catch (err) {
      console.error("Erro ao gerar PDF do recibo:", err);
      showError("Erro ao gerar o PDF do recibo.");
    }
  };

  // 2) Export PDF A4 - 2 Vias (Padrão 2 Vias com Serrilhado de Corte)
  const exportPDF_A4_2Vias = async (receipt: ReceiptRecord) => {
    const settings = await getSettings();
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' }) as any;
    const pageWidth = doc.internal.pageSize.getWidth();
    const startX = 12;
    const cardW = pageWidth - 24;
    const cardH = 135;

    // Via 1
    drawSingleVia(doc, receipt, startX, 7, cardW, cardH, '1ª Via - Igreja / Tesouraria', settings, signatureLayout);

    // Linha de Corte
    const lineY = 148.5;
    doc.setDrawColor(180, 190, 205);
    doc.setLineDashPattern([2, 2], 0);
    doc.setLineWidth(0.3);
    doc.line(8, lineY, pageWidth - 8, lineY);
    doc.setLineDashPattern([], 0);

    doc.setFont("helvetica", "italic");
    doc.setFontSize(6.5);
    doc.setTextColor(140, 155, 175);
    doc.text("- - - - - - - - - - - - - - - - - - - - -  ✂  Destaque / Corte Aqui  - - - - - - - - - - - - - - - - - - - - -", pageWidth / 2, lineY - 1, { align: 'center' });

    // Via 2
    drawSingleVia(doc, receipt, startX, 155, cardW, cardH, receipt.type === 'DESPESA' ? '2ª Via - Favorecido' : receipt.type === 'MEMBRO' ? '2ª Via - Membro / Dizimista' : '2ª Via - Arquivo Geral', settings, signatureLayout);

    const safeNum = receipt.number.replace(/[\/\\]/g, '-');
    doc.save(`Recibo_ADGU_${safeNum}_A4_2Vias.pdf`);
  };

  // 3) Export PDF A4 - Folha A4 Preenchida com 3 Recibos (Econômico / Multi)
  const exportPDF_A4_3Vias = async (receipt: ReceiptRecord) => {
    const settings = await getSettings();
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' }) as any;
    const pageWidth = doc.internal.pageSize.getWidth();
    const startX = 12;
    const cardW = pageWidth - 24;
    const cardH = 88;

    const labels = [
      '1ª Via - Igreja / Tesouraria',
      receipt.type === 'DESPESA' ? '2ª Via - Favorecido' : receipt.type === 'MEMBRO' ? '2ª Via - Membro' : '2ª Via - Secretaria',
      '3ª Via - Arquivo Geral / Canhoto'
    ];

    const yOffsets = [7, 103, 199];
    const cutY = [99, 195];

    yOffsets.forEach((y, i) => {
      drawSingleViaCompact(doc, receipt, startX, y, cardW, cardH, labels[i], settings, signatureLayout);
    });

    cutY.forEach(y => {
      doc.setDrawColor(180, 190, 205);
      doc.setLineDashPattern([2, 2], 0);
      doc.setLineWidth(0.3);
      doc.line(8, y, pageWidth - 8, y);
      doc.setLineDashPattern([], 0);
      doc.setFont("helvetica", "italic");
      doc.setFontSize(6);
      doc.setTextColor(140, 155, 175);
      doc.text("- - - - - - - - - - - - - - - - -  ✂  Corte Aqui  - - - - - - - - - - - - - - - -", pageWidth / 2, y - 1, { align: 'center' });
    });

    const safeNum = receipt.number.replace(/[\/\\]/g, '-');
    doc.save(`Recibo_ADGU_${safeNum}_A4_3Vias.pdf`);
  };

  // 4) Export PDF A4 - Vários Recibos Selecionados Preenchendo Folhas A4 (3 por folha)
  const exportPDF_A4_Multi = async (receiptList: ReceiptRecord[]) => {
    if (receiptList.length === 0) return;
    const settings = await getSettings();
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' }) as any;
    const pageWidth = doc.internal.pageSize.getWidth();
    const startX = 12;
    const cardW = pageWidth - 24;
    const cardH = 88;
    const yOffsets = [7, 103, 199];
    const cutY = [99, 195];

    for (let i = 0; i < receiptList.length; i++) {
      const pageIndex = Math.floor(i / 3);
      const slotIndex = i % 3;

      if (slotIndex === 0 && pageIndex > 0) {
        doc.addPage();
      }

      const r = receiptList[i];
      const slotY = yOffsets[slotIndex];
      drawSingleViaCompact(doc, r, startX, slotY, cardW, cardH, 'Via Contábil Oficial', settings, signatureLayout);

      if (slotIndex < 2 && i + 1 < receiptList.length) {
        const cy = cutY[slotIndex];
        doc.setDrawColor(180, 190, 205);
        doc.setLineDashPattern([2, 2], 0);
        doc.setLineWidth(0.3);
        doc.line(8, cy, pageWidth - 8, cy);
        doc.setLineDashPattern([], 0);
        doc.setFont("helvetica", "italic");
        doc.setFontSize(6);
        doc.setTextColor(140, 155, 175);
        doc.text("- - - - - - - - - - - - - - - - -  ✂  Corte Aqui  - - - - - - - - - - - - - - - -", pageWidth / 2, cy - 1, { align: 'center' });
      }
    }

    doc.save(`Recibos_ADGU_Lote_${receiptList.length}_A4.pdf`);
  };

  // 5) Export PDF A5 (1 Via Paisagem)
  const exportPDF_A5 = async (receipt: ReceiptRecord) => {
    const settings = await getSettings();
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a5' }) as any;
    const pageWidth = doc.internal.pageSize.getWidth();
    const startX = 12;
    const cardW = pageWidth - 24;
    const cardH = 135;

    drawSingleVia(doc, receipt, startX, 6.5, cardW, cardH, 'Via Única Oficial', settings, signatureLayout);

    const safeNum = receipt.number.replace(/[\/\\]/g, '-');
    doc.save(`Recibo_ADGU_${safeNum}_A5.pdf`);
  };

  // ----------------------------------------------------
  // INTEGRAÇÃO WHATSAPP (MANDAR PARA WHATSAPP / COPIAR)
  // ----------------------------------------------------
  const buildWhatsAppText = (receipt: ReceiptRecord): string => {
    const formattedDate = new Date(receipt.date + 'T12:00:00').toLocaleDateString('pt-BR');
    
    let text = `🏛️ *ASSEMBLÉIA DE DEUS GERAÇÃO UNIDA*\n`;
    text += `📋 *${receipt.type === 'RECEITA' ? 'RECEITA DIÁRIA' : receipt.type === 'MEMBRO' ? 'RECIBO DE DIZIMISTA / MEMBRO' : 'RECIBO DE PAGAMENTO'}*\n`;
    text += `🔢 *Nº:* ${receipt.number}\n`;
    text += `📍 *Congregação:* ${receipt.institutionName}\n`;
    text += `📅 *Data:* ${formattedDate} (${receipt.city || 'Maracanaú - CE'})\n`;
    text += `💰 *Valor Total:* ${formatBRL(receipt.amount)}\n`;
    text += `📝 *Por Extenso:* ${valorPorExtenso(receipt.amount)}\n`;

    if (receipt.type === 'RECEITA') {
      text += `\n*Detalhamento de Entradas:*\n`;
      text += `• Dízimos: ${formatBRL(receipt.tithes || 0)}\n`;
      text += `• Ofertas: ${formatBRL(receipt.offerings || 0)}\n`;
      text += `• Especial: ${formatBRL(receipt.specialOfferings || 0)}\n`;
    } else {
      text += `👤 *${receipt.type === 'MEMBRO' ? 'Membro / Dizimista' : 'Favorecido'}:* ${receipt.personName}\n`;
      if (receipt.docNumber) text += `📄 *CPF/CNPJ:* ${receipt.docNumber}\n`;
      text += `📌 *Referente a:* ${receipt.description}\n`;
    }

    text += `\n✍️ *Tesouraria:* ${receipt.treasurerName} (${receipt.treasurerRole || 'Tesoureiro Geral'})\n`;
    text += `✍️ *Diretoria:* ${receipt.pastorName} (${receipt.pastorRole || 'Pastor Presidente / Dirigente'})\n`;
    text += `\n_ADGU - Gerando Vidas para o Reino!_`;

    return text;
  };

  const handleSendWhatsApp = (receipt: ReceiptRecord) => {
    const text = buildWhatsAppText(receipt);
    const url = `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank');
    navigator.clipboard.writeText(text);
    setCopiedWhatsApp(true);
    setTimeout(() => setCopiedWhatsApp(false), 3000);
  };

  const handleCopyWhatsApp = (receipt?: ReceiptRecord) => {
    const current = receipt || viewingReceiptModal || getCurrentReceiptData();
    const text = buildWhatsAppText(current);
    navigator.clipboard.writeText(text);
    setCopiedWhatsApp(true);
    setTimeout(() => setCopiedWhatsApp(false), 3000);
  };

  // ----------------------------------------------------
  // BAIXAR RECIBO EM FOTO / IMAGEM (PNG EM ALTA RESOLUÇÃO - CANVAS NATIVO)
  // ----------------------------------------------------
  const downloadReceiptAsImage = async (rec: ReceiptRecord) => {
    setIsExportingImage(true);
    try {
      const settings = churchSettings || (await getSettings().catch(() => null));
      const { blob } = await renderReceiptToPngBlob(rec, settings, signatureLayout);
      const safeNum = (rec.number || 'recibo').replace(/[\/\\]/g, '-');
      triggerBlobDownload(blob, `Recibo_Foto_ADGU_${safeNum}.png`);

      setSuccessMsg("Foto do recibo baixada com sucesso!");
      setTimeout(() => setSuccessMsg(null), 3500);
    } catch (err) {
      console.error("Erro ao gerar foto do recibo:", err);
      showError("Não foi possível gerar a foto do recibo.");
    } finally {
      setIsExportingImage(false);
    }
  };

  // ----------------------------------------------------
  // IMPRESSÃO NATIVA DO NAVEGADOR
  // ----------------------------------------------------
  const handlePrint = (mode: 'SINGLE' | '2VIAS' | 'MULTI' | 'SMALL', target?: ReceiptRecord, multi?: ReceiptRecord[]) => {
    setPrintMode(mode);
    if (target) setSelectedReceiptForPreview(target);
    if (multi && multi.length > 0) setMultiPrintList(multi);
    else if (target) setMultiPrintList([target, target, target]);
    else setMultiPrintList([getCurrentReceiptData(), getCurrentReceiptData(), getCurrentReceiptData()]);

    setTimeout(() => {
      window.print();
    }, 150);
  };

  const handleDownloadCurrentPDF = (rec: ReceiptRecord) => {
    if (modalMode === 'SINGLE') return exportPDF_A4_Single(rec);
    if (modalMode === '2VIAS') return exportPDF_A4_2Vias(rec);
    if (modalMode === 'MULTI') return exportPDF_A4_3Vias(rec);
    return exportPDF_A5(rec);
  };

  const filteredReceipts = receipts
    .filter(r => filterType === 'TODOS' || r.type === filterType)
    .filter(r => r.personName.toLowerCase().includes(searchTerm.toLowerCase()) || 
                 r.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
                 r.number.toLowerCase().includes(searchTerm.toLowerCase()) ||
                 r.institutionName.toLowerCase().includes(searchTerm.toLowerCase()));

  const activeReceipt = getCurrentReceiptData();
  const dateFormattedPreview = new Date(activeReceipt.date + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });

  // Helper to render visual receipt card in print, modal, and live preview
  const renderCard = (
    rec: ReceiptRecord,
    viaLabel: string,
    size: 'LARGE' | 'NORMAL' | 'COMPACT' | 'SMALL' = 'LARGE'
  ) => {
    const formattedDate = new Date(rec.date + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
    const isLarge = size === 'LARGE';
    const isCompact = size === 'COMPACT';
    const isSmall = size === 'SMALL';
    const cardSigs = resolveActiveSignatures(rec.institutionName, rec);
    const sigImg = cardSigs.treasurerSig;
    const pastorSigImg = cardSigs.pastorSig;

    return (
      <div 
        id={rec.id ? `receipt-card-${rec.id}` : 'receipt-card-preview'}
        className={`border-2 border-slate-300 rounded-2xl bg-white relative overflow-hidden ${
          isLarge 
            ? 'p-6 sm:p-8 space-y-5 shadow-sm' 
            : isSmall
            ? 'max-w-md w-full mx-auto p-4 space-y-3 shadow-md'
            : isCompact 
            ? 'p-3 space-y-2' 
            : 'p-4 sm:p-5 space-y-3.5'
        }`}
      >
        {/* Top Teal Stripe */}
        <div className={`bg-teal-700 ${
          isLarge 
            ? 'h-2.5 -mx-8 -mt-8 mb-5' 
            : isSmall
            ? 'h-2 -mx-4 -mt-4 mb-2'
            : isCompact 
            ? 'h-1.5 -mx-4 -mt-4 mb-2' 
            : 'h-2 -mx-6 -mt-6 mb-3'
        }`} />

        {/* Header */}
        <div className="flex justify-between items-start border-b border-slate-200 pb-3 gap-3">
          <div className="flex items-center gap-3">
            {churchSettings?.logo ? (
              <img src={churchSettings.logo} className={`object-contain rounded-lg shrink-0 ${isLarge ? 'w-14 h-14 sm:w-16 sm:h-16' : isSmall ? 'w-11 h-11' : isCompact ? 'w-9 h-9' : 'w-12 h-12'}`} alt="Logo" />
            ) : (
              <div className={`bg-teal-700 text-white rounded-xl flex items-center justify-center font-black shrink-0 ${isLarge ? 'w-14 h-14 text-sm' : isSmall ? 'w-11 h-11 text-xs' : isCompact ? 'w-9 h-9 text-[10px]' : 'w-12 h-12 text-xs'}`}>
                ADGU
              </div>
            )}
            <div>
              <h3 className={`font-black text-slate-900 uppercase tracking-tight leading-tight ${isLarge ? 'text-base sm:text-lg' : isSmall ? 'text-xs sm:text-sm' : isCompact ? 'text-xs' : 'text-sm'}`}>
                {churchSettings?.institutionName || 'Assembléia de Deus Geração Unida'}
              </h3>
              <p className={`text-slate-600 font-bold ${isLarge ? 'text-xs' : isSmall ? 'text-[10px]' : 'text-[10px]'}`}>
                CNPJ: {churchSettings?.cnpj || '49.386.673/0001-10'} | Ministério ADGU
              </p>
              <p className={`text-slate-500 ${isLarge ? 'text-xs' : isSmall ? 'text-[9px]' : isCompact ? 'text-[8px]' : 'text-[9px]'}`}>
                {churchSettings?.address || 'Rua 12 de Outubro, 779 - Parque Tijuca - Maracanaú - CE'}
              </p>
            </div>
          </div>

          <div className="text-right space-y-1.5 shrink-0">
            <div className={`bg-teal-50 border border-teal-200 rounded-lg text-right ${isLarge ? 'px-3.5 py-1.5' : 'px-2 py-1'}`}>
              <span className={`font-black text-teal-900 uppercase block ${isLarge ? 'text-xs' : isSmall ? 'text-[10px]' : 'text-[9px]'}`}>{rec.number}</span>
              <span className={`text-slate-500 font-bold block ${isLarge ? 'text-[10px]' : 'text-[8px]'}`}>{viaLabel.toUpperCase()}</span>
            </div>
            <div className={`bg-teal-700 text-white rounded-lg text-right ${isLarge ? 'px-4 py-2' : isSmall ? 'px-3 py-1.5' : 'px-2.5 py-1'}`}>
              <span className={`font-bold uppercase block text-teal-200 ${isLarge ? 'text-[9px]' : 'text-[8px]'}`}>VALOR TOTAL</span>
              <span className={`font-black block leading-none ${isLarge ? 'text-xl sm:text-2xl text-white' : isSmall ? 'text-base text-white' : 'text-sm text-white'}`}>{formatBRL(rec.amount)}</span>
            </div>
          </div>
        </div>

        {/* Body */}
        {rec.type === 'RECEITA' ? (
          <div className={`space-y-3 ${isCompact ? 'space-y-1.5' : isSmall ? 'space-y-2' : 'space-y-3'}`}>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className={`border border-slate-200 bg-slate-50/70 rounded-xl ${isLarge ? 'p-3' : isCompact ? 'p-1.5' : 'p-2'}`}>
                <span className={`font-bold text-slate-500 uppercase block ${isLarge ? 'text-[10px]' : 'text-[8px]'}`}>Dízimos</span>
                <span className={`font-black text-slate-900 tabular-nums block ${isLarge ? 'text-xl sm:text-2xl mt-1' : isCompact ? 'text-xs' : 'text-sm'}`}>{formatBRL(rec.tithes || 0)}</span>
              </div>
              <div className={`border border-slate-200 bg-slate-50/70 rounded-xl ${isLarge ? 'p-3' : isCompact ? 'p-1.5' : 'p-2'}`}>
                <span className={`font-bold text-slate-500 uppercase block ${isLarge ? 'text-[10px]' : 'text-[8px]'}`}>Ofertas</span>
                <span className={`font-black text-slate-900 tabular-nums block ${isLarge ? 'text-xl sm:text-2xl mt-1' : isCompact ? 'text-xs' : 'text-sm'}`}>{formatBRL(rec.offerings || 0)}</span>
              </div>
              <div className={`border border-slate-200 bg-slate-50/70 rounded-xl ${isLarge ? 'p-3' : isCompact ? 'p-1.5' : 'p-2'}`}>
                <span className={`font-bold text-slate-500 uppercase block ${isLarge ? 'text-[10px]' : 'text-[8px]'}`}>Especial</span>
                <span className={`font-black text-slate-900 tabular-nums block ${isLarge ? 'text-xl sm:text-2xl mt-1' : isCompact ? 'text-xs' : 'text-sm'}`}>{formatBRL(rec.specialOfferings || 0)}</span>
              </div>
            </div>

            <div className={`bg-teal-50/80 border border-teal-200 rounded-xl ${isLarge ? 'p-3.5 space-y-1' : 'p-2.5 space-y-0.5'}`}>
              <div className="flex justify-between items-center gap-2">
                <span className={`font-black text-teal-950 uppercase ${isLarge ? 'text-xs' : 'text-[9px]'}`}>Valor Total da Receita</span>
                <span className={`font-black text-teal-950 tabular-nums ${isLarge ? 'text-lg' : 'text-xs'}`}>{formatBRL(rec.amount)}</span>
              </div>
              <p className={`text-teal-900 font-medium italic leading-tight ${isLarge ? 'text-xs' : 'text-[9px]'}`}>
                ({valorPorExtenso(rec.amount)})
              </p>
            </div>

            {/* Congregação, Forma e Local */}
            <div className={`grid ${isLarge ? 'grid-cols-3 text-xs' : 'grid-cols-2 text-[10px]'} gap-2`}>
              <div className="border border-slate-200 rounded-xl bg-slate-50/50 p-2.5">
                <span className="text-[8px] font-bold text-slate-400 uppercase block">Congregação</span>
                <span className="font-bold text-slate-800">{rec.institutionName}</span>
              </div>
              <div className="bg-teal-50/60 rounded-xl border border-teal-100 p-2.5">
                <span className="text-[8px] font-bold text-teal-700 uppercase block">Forma de Entrada</span>
                <span className="font-bold text-teal-950">{rec.paymentMethod || 'Espécie / PIX'}</span>
              </div>
              <div className={`bg-slate-50 rounded-xl border border-slate-200 p-2.5 ${!isLarge ? 'col-span-2' : ''}`}>
                <span className="text-[8px] font-bold text-slate-400 uppercase block">Local e Data</span>
                <span className="font-bold text-slate-900">{rec.city || 'Maracanaú - CE'}, {formattedDate}</span>
              </div>
            </div>

            {rec.description && (
              <div className={`p-2.5 border border-slate-200 rounded-xl text-slate-700 bg-slate-50/60 ${isLarge ? 'text-xs' : 'text-[10px]'}`}>
                <strong className="text-slate-900 uppercase text-[9px] block">Observações / Histórico:</strong> 
                {rec.description}
              </div>
            )}

            {/* Cláusula Legal Eclesiástica (Folha A4) */}
            {isLarge && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-[10px] text-slate-700 leading-relaxed">
                <strong className="text-teal-900 uppercase font-black text-[9px] block mb-0.5">
                  Declaração de Arrecadação e Destinação Eclesiástica (Validade Estatutária):
                </strong>
                Atestamos para os devidos fins de direito e comprovação eclesiástica que a quantia acima especificada foi recebida com fidelidade e devidamente escriturada na Tesouraria desta Instituição Religiosa, sendo destinada integralmente aos seus fins estatutários e ministeriais do Reino de Deus.
              </div>
            )}
          </div>
        ) : (
          <div className={`space-y-2.5 ${isCompact ? 'space-y-1' : 'space-y-2.5'}`}>
            <div className={`border border-slate-200 rounded-xl bg-white ${isLarge ? 'p-3.5' : 'p-2'}`}>
              <span className={`font-bold text-slate-400 block uppercase ${isLarge ? 'text-[10px]' : 'text-[8px]'}`}>
                {rec.type === 'MEMBRO' ? 'Recebemos do(a) irmão(ã)' : 'Pagamos a (Favorecido / Beneficiário)'}
              </span>
              <span className={`font-black text-slate-900 block ${isLarge ? 'text-base sm:text-lg' : 'text-xs'}`}>
                {rec.personName} {rec.docNumber && `(CPF/CNPJ: ${rec.docNumber})`}
              </span>
            </div>

            <div className={`bg-teal-50/80 border border-teal-100 rounded-xl ${isLarge ? 'p-3.5' : 'p-2'}`}>
              <span className={`font-bold text-teal-700 block uppercase ${isLarge ? 'text-[10px]' : 'text-[8px]'}`}>a importância de</span>
              <span className={`font-black text-teal-950 block ${isLarge ? 'text-base sm:text-lg' : 'text-xs'}`}>
                {formatBRL(rec.amount)} ({valorPorExtenso(rec.amount)})
              </span>
            </div>

            <div className={`border border-slate-200 rounded-xl bg-white ${isLarge ? 'p-3.5' : 'p-2'}`}>
              <span className={`font-bold text-slate-400 block uppercase ${isLarge ? 'text-[10px]' : 'text-[8px]'}`}>referente a</span>
              <span className={`font-bold text-slate-800 block ${isLarge ? 'text-sm' : 'text-[11px]'}`}>{rec.description}</span>
            </div>

            <div className={`grid ${isLarge ? 'grid-cols-3 text-xs' : 'grid-cols-2 text-[10px]'} gap-2`}>
              <div className="border border-slate-200 rounded-xl bg-slate-50/50 p-2.5">
                <span className="text-[8px] font-bold text-slate-400 uppercase block">Congregação Pagadora</span>
                <span className="font-bold text-slate-800">{rec.institutionName}</span>
              </div>
              <div className="bg-teal-50 rounded-xl border border-teal-100 p-2.5">
                <span className="text-[8px] font-bold text-teal-700 uppercase block">Forma de Pagamento</span>
                <span className="font-bold text-teal-950">{rec.paymentMethod || 'PIX / Transferência'}</span>
              </div>
              <div className={`bg-slate-50 rounded-xl border border-slate-200 p-2.5 ${!isLarge ? 'col-span-2' : ''}`}>
                <span className="text-[8px] font-bold text-slate-400 uppercase block">Local e Data</span>
                <span className="font-bold text-slate-900">{rec.city || 'Maracanaú - CE'}, {formattedDate}</span>
              </div>
            </div>

            {/* Cláusula de Quitação Plena e Irrevogável (Validade Jurídica na A4) */}
            {isLarge && (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-[10px] text-slate-700 leading-relaxed">
                <strong className="text-teal-900 uppercase font-black text-[9px] block mb-0.5">
                  Declaração de Quitação Plena e Irrevogável (Validade Jurídica):
                </strong>
                Declaro(amos) para os devidos fins de direito ter recebido da Igreja supra nominada a importância líquida e certa acima descrita, referente ao pagamento integral do objeto e serviços discriminados, pela qual dou(damos) plena, geral e irrevogável quitação de pago e satisfeito, para nada mais reclamar a qualquer tempo ou título, em juízo ou fora dele.
              </div>
            )}
          </div>
        )}

        {/* Assinaturas */}
        {isLarge ? (
          /* Bloco Completo com 3 Assinaturas Formais na Folha A4 */
          <div className="pt-2">
            <div className="grid grid-cols-3 gap-3 text-center">
              {rec.type === 'DESPESA' ? (
                <>
                  {/* 1. Favorecido */}
                  <div className="bg-white rounded-2xl border-2 border-slate-200 flex flex-col justify-between p-3 min-h-[140px]">
                    <span className="text-[8px] font-black text-teal-900 uppercase tracking-wider block">FAVORECIDO / RECEBEDOR</span>
                    <div className="h-14 flex items-center justify-center text-[10px] text-slate-400 italic">
                      (Assinatura de quem recebeu)
                    </div>
                    <div>
                      <div className="w-full border-b border-slate-400 mb-1" />
                      <span className="font-black text-slate-900 text-[10px] uppercase block leading-tight truncate">
                        {rec.personName}
                      </span>
                      <span className="text-[8px] text-slate-500 font-medium block truncate">
                        {rec.docNumber ? `CPF/CNPJ: ${rec.docNumber}` : 'Recebedor do Pagamento'}
                      </span>
                    </div>
                  </div>

                  {/* 2. Tesoureiro */}
                  <div className="bg-white rounded-2xl border-2 border-slate-200 flex flex-col justify-between p-3 min-h-[140px]">
                    <span className="text-[8px] font-black text-teal-900 uppercase tracking-wider block">TESOURARIA / PAGADOR</span>
                    <div className="h-14 flex items-center justify-center">
                      {sigImg ? (
                        <img src={sigImg} className="max-h-full object-contain" alt="Assinatura Tesoureiro" />
                      ) : null}
                    </div>
                    <div>
                      <div className="w-full border-b border-slate-400 mb-1" />
                      <span className="font-black text-slate-900 text-[10px] uppercase block leading-tight truncate">
                        {rec.treasurerName}
                      </span>
                      <span className="text-[8px] text-slate-500 font-medium block truncate">
                        {rec.treasurerRole || 'Tesoureiro Geral'}
                      </span>
                    </div>
                  </div>

                  {/* 3. Pastor Dirigente */}
                  <div className="bg-white rounded-2xl border-2 border-slate-200 flex flex-col justify-between p-3 min-h-[140px]">
                    <span className="text-[8px] font-black text-teal-900 uppercase tracking-wider block">DIRETORIA / PASTOR</span>
                    <div className="h-14 flex items-center justify-center text-[10px] text-slate-400 italic">
                      {pastorSigImg ? (
                        <img src={pastorSigImg} className="max-h-full object-contain" alt="Assinatura Pastor" />
                      ) : (
                        '(Visto Pastoral)'
                      )}
                    </div>
                    <div>
                      <div className="w-full border-b border-slate-400 mb-1" />
                      <span className="font-black text-slate-900 text-[10px] uppercase block leading-tight truncate">
                        {rec.pastorName}
                      </span>
                      <span className="text-[8px] text-slate-500 font-medium block truncate">
                        {rec.pastorRole || 'Pastor Dirigente / Presidente'}
                      </span>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  {/* 1. Tesoureiro */}
                  <div className="bg-white rounded-2xl border-2 border-slate-200 flex flex-col justify-between p-3 min-h-[140px]">
                    <span className="text-[8px] font-black text-teal-900 uppercase tracking-wider block">TESOURARIA / RECEBEDOR</span>
                    <div className="h-14 flex items-center justify-center">
                      {sigImg ? (
                        <img src={sigImg} className="max-h-full object-contain" alt="Assinatura Tesoureiro" />
                      ) : null}
                    </div>
                    <div>
                      <div className="w-full border-b border-slate-400 mb-1" />
                      <span className="font-black text-slate-900 text-[10px] uppercase block leading-tight truncate">
                        {rec.treasurerName}
                      </span>
                      <span className="text-[8px] text-slate-500 font-medium block truncate">
                        {rec.treasurerRole || 'Tesoureiro Geral'}
                      </span>
                    </div>
                  </div>

                  {/* 2. Pastor Dirigente */}
                  <div className="bg-white rounded-2xl border-2 border-slate-200 flex flex-col justify-between p-3 min-h-[140px]">
                    <span className="text-[8px] font-black text-teal-900 uppercase tracking-wider block">DIRETORIA / PASTOR</span>
                    <div className="h-14 flex items-center justify-center text-[10px] text-slate-400 italic">
                      {pastorSigImg ? (
                        <img src={pastorSigImg} className="max-h-full object-contain" alt="Assinatura Pastor" />
                      ) : (
                        '(Visto Pastoral)'
                      )}
                    </div>
                    <div>
                      <div className="w-full border-b border-slate-400 mb-1" />
                      <span className="font-black text-slate-900 text-[10px] uppercase block leading-tight truncate">
                        {rec.pastorName}
                      </span>
                      <span className="text-[8px] text-slate-500 font-medium block truncate">
                        {rec.pastorRole || 'Pastor Dirigente / Presidente'}
                      </span>
                    </div>
                  </div>

                  {/* 3. Contribuinte / Entregador */}
                  <div className="bg-white rounded-2xl border-2 border-slate-200 flex flex-col justify-between p-3 min-h-[140px]">
                    <span className="text-[8px] font-black text-teal-900 uppercase tracking-wider block">CONTRIBUINTE / ENTREGADOR</span>
                    <div className="h-14 flex items-center justify-center text-[10px] text-slate-400 italic">
                      (Visto de Conferência)
                    </div>
                    <div>
                      <div className="w-full border-b border-slate-400 mb-1" />
                      <span className="font-black text-slate-900 text-[10px] uppercase block leading-tight truncate">
                        {rec.personName}
                      </span>
                      <span className="text-[8px] text-slate-500 font-medium block truncate">
                        Entregador dos Valores
                      </span>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Faixa de Auditoria e Emissão ("Quem emitiu esse recibo") */}
            <div className="mt-3.5 bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-center space-y-0.5">
              <p className="text-[10px] font-black uppercase text-teal-950 tracking-wider">
                Documento Emitido por: {(rec.issuerName || rec.treasurerName || session.name).toUpperCase()} ({rec.issuerRole || 'Tesouraria Local / Geral'})
              </p>
              <p className="text-[9px] text-slate-500 font-medium">
                Emissão: {new Date(rec.createdAt || rec.date).toLocaleDateString('pt-BR')} às {new Date(rec.createdAt || rec.date).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} • Sistema de Gestão Financeira Eclesiástica ADGU • Autenticação Contábil Nº {rec.number}
              </p>
            </div>
          </div>
        ) : signatureLayout === 'SINGLE_PASTOR' || signatureLayout === 'SINGLE_TREASURER' ? (
          <div className={`pt-2 max-w-md mx-auto text-center ${isCompact ? 'pt-1' : 'pt-2'}`}>
            <div className={`p-3 bg-white rounded-2xl border-2 border-slate-200 flex flex-col justify-between ${isCompact ? 'min-h-[80px]' : 'min-h-[120px]'}`}>
              <span className="text-[9px] font-black text-teal-800 uppercase tracking-wider block">
                {signatureLayout === 'SINGLE_TREASURER' ? 'TESOURARIA GERAL' : 'DIRETORIA / DIRIGENTE RESPONSÁVEL'}
              </span>
              <div className={`flex items-center justify-center ${isCompact ? 'h-10' : 'h-16'}`}>
                {signatureLayout === 'SINGLE_TREASURER' ? (
                  sigImg ? <img src={sigImg} className="max-h-full object-contain" alt="Assinatura Tesoureiro" /> : null
                ) : (
                  pastorSigImg ? <img src={pastorSigImg} className="max-h-full object-contain" alt="Assinatura Pastor" /> : null
                )}
              </div>
              <div className="w-4/5 mx-auto border-b-2 border-slate-700 mb-1" />
              <span className="font-black text-slate-900 uppercase block text-xs">
                {signatureLayout === 'SINGLE_TREASURER' ? rec.treasurerName : rec.pastorName}
              </span>
              <span className="text-[9px] text-slate-500 font-medium block">
                {signatureLayout === 'SINGLE_TREASURER' ? rec.treasurerRole : rec.pastorRole}
              </span>
            </div>
          </div>
        ) : (
          <div className={`grid grid-cols-2 gap-3 text-center ${isCompact ? 'pt-1 gap-2' : 'pt-2'}`}>
            <div className={`bg-white rounded-2xl border-2 border-slate-200 flex flex-col justify-between ${isCompact ? 'p-1.5 min-h-[80px]' : 'p-2.5 min-h-[120px]'}`}>
              <span className="text-[8px] font-black text-teal-800 uppercase tracking-wider block">TESOURARIA GERAL</span>
              <div className={`flex items-center justify-center ${isCompact ? 'h-10' : 'h-16'}`}>
                {sigImg ? (
                  <img src={sigImg} className="max-h-full object-contain" alt="Assinatura Tesoureiro" />
                ) : null}
              </div>
              <div className="w-full border-b border-slate-500 mb-1" />
              <span className="font-black text-slate-900 leading-tight block text-[10px]">{rec.treasurerName.toUpperCase()}</span>
              <span className="text-[8px] text-slate-500 font-medium block">{rec.treasurerRole}</span>
            </div>

            <div className={`bg-white rounded-2xl border-2 border-slate-200 flex flex-col justify-between ${isCompact ? 'p-1.5 min-h-[80px]' : 'p-2.5 min-h-[120px]'}`}>
              <span className="text-[8px] font-black text-teal-800 uppercase tracking-wider block">DIRETORIA / DIRIGENTE</span>
              <div className={`flex items-center justify-center ${isCompact ? 'h-10' : 'h-16'}`}>
                {pastorSigImg ? (
                  <img src={pastorSigImg} className="max-h-full object-contain" alt="Assinatura Pastor" />
                ) : null}
              </div>
              <div className="w-full border-b border-slate-500 mb-1" />
              <span className="font-black text-slate-900 leading-tight block text-[10px]">{rec.pastorName.toUpperCase()}</span>
              <span className="text-[8px] text-slate-500 font-medium block">{rec.pastorRole}</span>
            </div>
          </div>
        )}

        <p className="text-center text-[9px] font-black text-teal-800 pt-1 tracking-wider uppercase">
          ADGU - Gerando Vidas para o Reino!
        </p>
      </div>
    );
  };

  return (
    <div className="p-0 sm:p-4 lg:p-6 max-w-7xl mx-auto space-y-4 sm:space-y-6">
      
      {/* Printable Area Hook for Native Browser Print (@media print in index.css) */}
      <div id="printable-receipt-area" className="hidden print:block p-2 bg-white text-slate-900 font-sans">
        {printMode === 'SINGLE' && (
          <div>
            {renderCard(activeReceipt, 'VIA ÚNICA OFICIAL', 'LARGE')}
          </div>
        )}

        {printMode === 'SMALL' && (
          <div className="flex justify-center p-4">
            {renderCard(activeReceipt, 'COMPROVANTE OFICIAL', 'SMALL')}
          </div>
        )}

        {printMode === '2VIAS' && (
          <div className="space-y-6">
            {renderCard(activeReceipt, '1ª VIA - IGREJA / TESOURARIA', 'NORMAL')}
            <div className="text-center text-xs text-slate-400 border-b border-dashed border-slate-400 py-1 select-none">
              - - - - - - - - - - - - - - - - - - - - ✂ Destaque / Corte Aqui - - - - - - - - - - - - - - - - - - - -
            </div>
            {renderCard(activeReceipt, activeReceipt.type === 'DESPESA' ? '2ª VIA - FAVORECIDO' : activeReceipt.type === 'MEMBRO' ? '2ª VIA - MEMBRO' : '2ª VIA - ARQUIVO', 'NORMAL')}
          </div>
        )}

        {printMode === 'MULTI' && (
          <div className="space-y-4">
            {multiPrintList.map((rec, index) => {
              const perPage = Number(multiPrintLayout) || 3;
              const isPageBreak = index > 0 && index % perPage === 0;
              return (
                <React.Fragment key={`${rec.id}-${index}`}>
                  {isPageBreak && <div style={{ pageBreakAfter: 'always' }} />}
                  {renderCard(rec, `VIA CONTÁBIL #${index + 1}`, perPage === 2 ? 'NORMAL' : 'COMPACT')}
                  {index % perPage < perPage - 1 && index < multiPrintList.length - 1 && (
                    <div className="text-center text-[10px] text-slate-400 border-b border-dashed border-slate-400 py-0.5 select-none">
                      - - - - - - - - - - - - ✂ Corte Aqui - - - - - - - - - - - -
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        )}
      </div>

      {/* Elemento Oculto para Exportação Nítida de Foto / Imagem PNG */}
      {receiptToExportImage && (
        <div id="receipt-hidden-photo-export" className="fixed -left-[9999px] top-0 pointer-events-none bg-white p-6 w-[480px]">
          {renderCard(receiptToExportImage, 'COMPROVANTE OFICIAL', 'SMALL')}
        </div>
      )}

      {/* Cabeçalho Simples e Claro */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">Recibos</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Preencha os dados para gerar e baixar o recibo em foto ou PDF.
          </p>
        </div>

        <div className="grid grid-cols-3 sm:inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200/70 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setActiveTab('CREATE')}
            className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
              activeTab === 'CREATE'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Novo Recibo
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('HISTORY')}
            className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
              activeTab === 'HISTORY'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Salvos ({receipts.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('SETTINGS')}
            className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
              activeTab === 'SETTINGS'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Assinaturas
          </button>
        </div>
      </div>

      {successMsg && (
        <div className="p-3.5 bg-blue-50 border border-blue-200 text-[#1d4ed8] rounded-xl flex items-center gap-2.5">
          <CheckCircle2 size={18} className="shrink-0" />
          <span className="text-xs font-semibold">{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl flex items-center gap-2.5">
          <AlertCircle size={18} className="shrink-0" />
          <span className="text-xs font-semibold">{errorMsg}</span>
        </div>
      )}

      {/* ABA 1: NOVO RECIBO */}
      {activeTab === 'CREATE' && (
        <form
          onSubmit={handleGenerateAndSave}
          className="max-w-3xl bg-white p-4 sm:p-8 rounded-2xl border border-slate-200 space-y-6"
        >
          {/* Passo 1: Tipo de Recibo */}
          <div className="space-y-2.5">
            <label className="block text-xs font-bold text-slate-700">
              1. Qual tipo de recibo você deseja fazer?
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => setType('RECEITA')}
                className={`min-h-[56px] px-4 py-3 rounded-xl border text-left transition-all ${
                  type === 'RECEITA'
                    ? 'border-[#1d4ed8] bg-blue-50/70 text-slate-900'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                }`}
              >
                <span className={`block text-sm font-bold ${type === 'RECEITA' ? 'text-[#1d4ed8]' : 'text-slate-800'}`}>
                  Receita do Culto
                </span>
                <span className="block text-[11px] text-slate-500 mt-0.5">
                  Dízimos e ofertas recebidos
                </span>
              </button>

              <button
                type="button"
                onClick={() => setType('DESPESA')}
                className={`min-h-[56px] px-4 py-3 rounded-xl border text-left transition-all ${
                  type === 'DESPESA'
                    ? 'border-[#1d4ed8] bg-blue-50/70 text-slate-900'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                }`}
              >
                <span className={`block text-sm font-bold ${type === 'DESPESA' ? 'text-[#1d4ed8]' : 'text-slate-800'}`}>
                  Despesa / Pagamento
                </span>
                <span className="block text-[11px] text-slate-500 mt-0.5">
                  Dinheiro pago a alguém
                </span>
              </button>

              <button
                type="button"
                onClick={() => setType('MEMBRO')}
                className={`min-h-[56px] px-4 py-3 rounded-xl border text-left transition-all ${
                  type === 'MEMBRO'
                    ? 'border-[#1d4ed8] bg-blue-50/70 text-slate-900'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                }`}
              >
                <span className={`block text-sm font-bold ${type === 'MEMBRO' ? 'text-[#1d4ed8]' : 'text-slate-800'}`}>
                  Membro / Dizimista
                </span>
                <span className="block text-[11px] text-slate-500 mt-0.5">
                  Comprovante para um irmão
                </span>
              </button>
            </div>
          </div>

          <hr className="border-slate-100" />

          {/* Passo 2: Campos do Recibo */}
          <div className="space-y-4">
            <label className="block text-xs font-bold text-slate-700">
              2. Preencha as informações
            </label>

            {type === 'RECEITA' ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">Dízimos (R$)</label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-semibold text-xs">R$</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={tithes}
                        onChange={(e) => setTithes(e.target.value)}
                        placeholder="0,00"
                        className="w-full min-h-[46px] pl-10 pr-3 py-2.5 rounded-xl border border-slate-200 font-bold text-slate-900 text-base tabular-nums focus:border-[#1d4ed8] focus:ring-2 focus:ring-blue-100 outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">Ofertas (R$)</label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-semibold text-xs">R$</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={offerings}
                        onChange={(e) => setOfferings(e.target.value)}
                        placeholder="0,00"
                        className="w-full min-h-[46px] pl-10 pr-3 py-2.5 rounded-xl border border-slate-200 font-bold text-slate-900 text-base tabular-nums focus:border-[#1d4ed8] focus:ring-2 focus:ring-blue-100 outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">Oferta Especial (R$)</label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-semibold text-xs">R$</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={specialOfferings}
                        onChange={(e) => setSpecialOfferings(e.target.value)}
                        placeholder="0,00"
                        className="w-full min-h-[46px] pl-10 pr-3 py-2.5 rounded-xl border border-slate-200 font-bold text-slate-900 text-base tabular-nums focus:border-[#1d4ed8] focus:ring-2 focus:ring-blue-100 outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Resumo simples do total */}
                <div className="px-4 py-3.5 bg-slate-50 rounded-xl border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                  <div className="min-w-0">
                    <span className="text-xs font-semibold text-slate-500 block">Total somado</span>
                    <span className="text-xs text-slate-500 block truncate">{extensoAtual}</span>
                  </div>
                  <span className="text-2xl font-black text-slate-900 tabular-nums shrink-0">
                    {formatBRL(totalCalculated)}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">Data do culto</label>
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      required
                      className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-900 text-sm font-medium focus:border-[#1d4ed8] focus:ring-2 focus:ring-blue-100 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">Congregação</label>
                    <input
                      type="text"
                      value={institutionName}
                      onChange={(e) => setInstitutionName(e.target.value)}
                      required
                      className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-900 text-sm font-medium focus:border-[#1d4ed8] focus:ring-2 focus:ring-blue-100 outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">Forma de entrada</label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['PIX', 'Dinheiro', 'PIX e Dinheiro'] as const).map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setPaymentMethod(opt)}
                          className={`min-h-[46px] px-2 py-2 rounded-xl border text-xs font-bold transition-all ${
                            paymentMethod === opt
                              ? 'bg-[#1d4ed8] text-white border-[#1d4ed8]'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">Observação (opcional)</label>
                    <input
                      type="text"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Ex: Culto de Domingo"
                      className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-900 text-sm focus:border-[#1d4ed8] outline-none"
                    />
                  </div>
                </div>
              </div>
            ) : type === 'DESPESA' ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">Valor pago (R$)*</label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-semibold text-xs">R$</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        placeholder="0,00"
                        required
                        className="w-full min-h-[46px] pl-10 pr-3 py-2.5 rounded-xl border border-slate-200 font-bold text-slate-900 text-base tabular-nums focus:border-[#1d4ed8] focus:ring-2 focus:ring-blue-100 outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">Data do pagamento*</label>
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      required
                      className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-900 text-sm font-medium focus:border-[#1d4ed8] outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">Pago para (nome)*</label>
                    <input
                      type="text"
                      value={personName}
                      onChange={(e) => setPersonName(e.target.value)}
                      placeholder="Ex: João da Silva ou Loja Central"
                      required
                      className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-900 text-sm font-medium focus:border-[#1d4ed8] outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">CPF ou CNPJ (opcional)</label>
                    <input
                      type="text"
                      value={docNumber}
                      onChange={(e) => setDocNumber(e.target.value)}
                      placeholder="000.000.000-00"
                      className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-900 text-sm outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">Referente a (o que foi pago)*</label>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Ex: Aluguel do templo, energia elétrica, material de limpeza..."
                    required
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-900 text-sm font-medium focus:border-[#1d4ed8] outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">Forma de pagamento</label>
                    <div className="grid grid-cols-2 gap-2">
                      {(['PIX', 'Dinheiro'] as const).map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setPaymentMethod(opt)}
                          className={`min-h-[46px] px-3 py-2 rounded-xl border text-xs font-bold transition-all ${
                            paymentMethod === opt
                              ? 'bg-[#1d4ed8] text-white border-[#1d4ed8]'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">Congregação</label>
                    <input
                      type="text"
                      value={institutionName}
                      onChange={(e) => setInstitutionName(e.target.value)}
                      required
                      className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-900 text-sm font-medium focus:border-[#1d4ed8] outline-none"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">Valor recebido (R$)*</label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-semibold text-xs">R$</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        placeholder="0,00"
                        required
                        className="w-full min-h-[46px] pl-10 pr-3 py-2.5 rounded-xl border border-slate-200 font-bold text-slate-900 text-base tabular-nums focus:border-[#1d4ed8] focus:ring-2 focus:ring-blue-100 outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">Data*</label>
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      required
                      className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-900 text-sm font-medium focus:border-[#1d4ed8] outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">Nome do membro / dizimista*</label>
                    <input
                      type="text"
                      value={personName}
                      onChange={(e) => setPersonName(e.target.value)}
                      placeholder="Nome completo"
                      required
                      className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-900 text-sm font-medium focus:border-[#1d4ed8] outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">CPF (opcional)</label>
                    <input
                      type="text"
                      value={docNumber}
                      onChange={(e) => setDocNumber(e.target.value)}
                      placeholder="000.000.000-00"
                      className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-900 text-sm outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">Referente a*</label>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Ex: Dízimo do mês e oferta"
                    required
                    className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-900 text-sm font-medium focus:border-[#1d4ed8] outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">Forma de entrada</label>
                    <div className="grid grid-cols-2 gap-2">
                      {(['PIX', 'Dinheiro'] as const).map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setPaymentMethod(opt)}
                          className={`min-h-[46px] px-3 py-2 rounded-xl border text-xs font-bold transition-all ${
                            paymentMethod === opt
                              ? 'bg-[#1d4ed8] text-white border-[#1d4ed8]'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1.5">Congregação</label>
                    <input
                      type="text"
                      value={institutionName}
                      onChange={(e) => setInstitutionName(e.target.value)}
                      required
                      className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-900 text-sm font-medium focus:border-[#1d4ed8] outline-none"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Resumo recolhível de quem assina */}
          <div className="pt-2 border-t border-slate-100">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="text-xs text-slate-500">
                <span className="font-semibold text-slate-700">Assinaturas: </span>
                {signatureLayout === 'DUAL'
                  ? `${treasurerName || 'Tesoureiro'} e ${pastorName || 'Pastor'}`
                  : signatureLayout === 'SINGLE_PASTOR'
                  ? `${pastorName || 'Pastor'} (apenas pastor)`
                  : `${treasurerName || 'Tesoureiro'} (apenas tesoureiro)`}
              </div>
              <button
                type="button"
                onClick={() => setShowSignatureOptions((prev) => !prev)}
                className="text-xs font-bold text-[#1d4ed8] hover:underline inline-flex items-center gap-1 self-start sm:self-auto"
              >
                <span>{showSignatureOptions ? 'Ocultar assinaturas' : 'Alterar quem assina'}</span>
                <ChevronDown size={14} className={`transition-transform ${showSignatureOptions ? 'rotate-180' : ''}`} />
              </button>
            </div>

            {showSignatureOptions && (
              <div className="mt-4 space-y-4 pt-3 border-t border-slate-100">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setSignatureLayout('DUAL')}
                    className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-semibold border transition-all ${
                      signatureLayout === 'DUAL'
                        ? 'bg-[#1d4ed8] text-white border-[#1d4ed8]'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    Tesoureiro e Pastor
                  </button>
                  <button
                    type="button"
                    onClick={() => setSignatureLayout('SINGLE_PASTOR')}
                    className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-semibold border transition-all ${
                      signatureLayout === 'SINGLE_PASTOR'
                        ? 'bg-[#1d4ed8] text-white border-[#1d4ed8]'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    Apenas Pastor
                  </button>
                  <button
                    type="button"
                    onClick={() => setSignatureLayout('SINGLE_TREASURER')}
                    className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-semibold border transition-all ${
                      signatureLayout === 'SINGLE_TREASURER'
                        ? 'bg-[#1d4ed8] text-white border-[#1d4ed8]'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    Apenas Tesoureiro
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {signatureLayout !== 'SINGLE_PASTOR' && (
                    <div className="space-y-2">
                      <label className="block text-xs font-semibold text-slate-600">Tesoureiro</label>
                      <input
                        type="text"
                        value={treasurerName}
                        onChange={(e) => setTreasurerName(e.target.value)}
                        placeholder="Nome do tesoureiro"
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold"
                      />
                      <input
                        type="text"
                        value={treasurerRole}
                        onChange={(e) => setTreasurerRole(e.target.value)}
                        placeholder="Cargo"
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-600"
                      />
                    </div>
                  )}

                  {signatureLayout !== 'SINGLE_TREASURER' && (
                    <div className="space-y-2">
                      <label className="block text-xs font-semibold text-slate-600">Pastor / Dirigente</label>
                      <input
                        type="text"
                        value={pastorName}
                        onChange={(e) => setPastorName(e.target.value)}
                        placeholder="Nome do pastor"
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold"
                      />
                      <input
                        type="text"
                        value={pastorRole}
                        onChange={(e) => setPastorRole(e.target.value)}
                        placeholder="Cargo"
                        className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 text-xs text-slate-600"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Ação Principal Única + Pré-visualização */}
          <div className="pt-2 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setViewingReceiptModal(getCurrentReceiptData())}
              className="min-h-[48px] px-5 py-3 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-bold text-xs rounded-xl transition-all flex items-center justify-center gap-2"
            >
              <Eye size={16} />
              <span>Pré-visualizar</span>
            </button>

            <button
              type="submit"
              disabled={saving}
              className="min-h-[48px] px-7 py-3 bg-[#1d4ed8] hover:bg-blue-800 text-white font-bold text-sm rounded-xl shadow-sm transition-all flex items-center justify-center gap-2 disabled:opacity-60"
            >
              <CheckCircle2 size={17} />
              <span>{saving ? 'Gerando...' : 'Gerar Recibo'}</span>
            </button>
          </div>
        </form>
      )}

      {/* ABA 2: RECIBOS SALVOS */}
      {activeTab === 'HISTORY' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-5">
          {/* Busca e Filtros Simples */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Pesquisar por nome, congregação ou nº..."
                className="w-full min-h-[42px] pl-10 pr-4 py-2 rounded-xl border border-slate-200 text-sm text-slate-800 focus:outline-none focus:border-[#1d4ed8]"
              />
            </div>

            <div className="grid grid-cols-4 sm:inline-flex bg-slate-100 p-1 rounded-xl">
              {([
                { id: 'TODOS', label: 'Todos' },
                { id: 'RECEITA', label: 'Receitas' },
                { id: 'DESPESA', label: 'Despesas' },
                { id: 'MEMBRO', label: 'Membros' }
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterType(tab.id)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                    filterType === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Barra simples para baixar foto dos recibos selecionados */}
          {selectedHistoryIds.length > 0 && (
            <div className="bg-slate-900 text-white p-3.5 sm:p-4 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs sm:text-sm font-semibold">
                {selectedHistoryIds.length} {selectedHistoryIds.length === 1 ? 'recibo selecionado' : 'recibos selecionados'}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isExportingImage}
                  onClick={async () => {
                    const selectedList = filteredReceipts.filter((r) => selectedHistoryIds.includes(r.id));
                    for (const item of selectedList) {
                      await downloadReceiptAsImage(item);
                      await new Promise((res) => setTimeout(res, 250));
                    }
                  }}
                  className="min-h-[40px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 disabled:opacity-60"
                >
                  <Camera size={14} /> {isExportingImage ? 'Baixando...' : 'Baixar Foto'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const selectedList = filteredReceipts.filter((r) => selectedHistoryIds.includes(r.id));
                    exportPDF_A4_Multi(selectedList);
                  }}
                  className="min-h-[40px] px-4 py-2 bg-[#1d4ed8] hover:bg-blue-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5"
                >
                  <Download size={14} /> Baixar PDF
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedHistoryIds([])}
                  className="min-h-[38px] px-3 py-2 text-slate-300 hover:text-white text-xs font-semibold"
                >
                  Limpar
                </button>
              </div>
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-slate-400 text-sm">Carregando recibos...</div>
          ) : filteredReceipts.length === 0 ? (
            <div className="py-14 text-center space-y-3">
              <Receipt size={32} className="mx-auto text-slate-300" />
              <p className="text-sm text-slate-500">Nenhum recibo encontrado.</p>
              <button
                type="button"
                onClick={() => setActiveTab('CREATE')}
                className="px-4 py-2 bg-[#1d4ed8] text-white rounded-xl text-xs font-bold hover:bg-blue-800"
              >
                Criar primeiro recibo
              </button>
            </div>
          ) : (
            <>
              {/* Lista Mobile (< 768px) */}
              <div className="md:hidden space-y-2.5">
                <div className="flex items-center justify-between pb-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedHistoryIds.length === filteredReceipts.length) {
                        setSelectedHistoryIds([]);
                      } else {
                        setSelectedHistoryIds(filteredReceipts.map((r) => r.id));
                      }
                    }}
                    className="min-h-[36px] inline-flex items-center gap-2 text-xs font-semibold text-slate-600"
                  >
                    {selectedHistoryIds.length === filteredReceipts.length && filteredReceipts.length > 0 ? (
                      <CheckSquare size={17} className="text-[#1d4ed8]" />
                    ) : (
                      <Square size={17} />
                    )}
                    <span>{selectedHistoryIds.length === filteredReceipts.length ? 'Desmarcar todos' : 'Selecionar vários'}</span>
                  </button>
                  <span className="text-xs text-slate-400">{filteredReceipts.length} recibos</span>
                </div>

                {filteredReceipts.map((r) => {
                  const isSelected = selectedHistoryIds.includes(r.id);
                  const typeLabel = r.type === 'RECEITA' ? 'Receita' : r.type === 'MEMBRO' ? 'Membro' : 'Despesa';
                  const typeColor = r.type === 'RECEITA' ? 'text-emerald-700' : r.type === 'MEMBRO' ? 'text-indigo-700' : 'text-rose-700';

                  return (
                    <div
                      key={r.id}
                      className={`rounded-xl border p-3.5 space-y-2.5 transition-colors ${
                        isSelected ? 'bg-blue-50/40 border-blue-300' : 'bg-white border-slate-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedHistoryIds((prev) =>
                                prev.includes(r.id) ? prev.filter((id) => id !== r.id) : [...prev, r.id]
                              )
                            }
                            className="min-w-[32px] min-h-[32px] flex items-center justify-center -ml-1 -mt-0.5 text-slate-500 shrink-0"
                            aria-label="Selecionar recibo"
                          >
                            {isSelected ? <CheckSquare size={18} className="text-[#1d4ed8]" /> : <Square size={18} />}
                          </button>
                          <div className="min-w-0">
                            <h4 className="text-sm font-bold text-slate-900 truncate">{r.personName}</h4>
                            <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
                              <span className={`font-semibold ${typeColor}`}>{typeLabel}</span>
                              <span aria-hidden="true">·</span>
                              <span>{new Date(r.date + 'T12:00:00').toLocaleDateString('pt-BR')}</span>
                              <span aria-hidden="true">·</span>
                              <span>{r.number}</span>
                            </p>
                          </div>
                        </div>
                        <span className="text-sm font-bold text-slate-900 tabular-nums shrink-0">
                          {formatBRL(r.amount)}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => setViewingReceiptModal(r)}
                          className="min-h-[40px] flex-1 px-3 py-2 rounded-lg bg-[#1d4ed8] text-white font-semibold text-xs flex items-center justify-center gap-1.5"
                        >
                          <Eye size={14} /> Abrir
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadReceiptAsImage(r)}
                          className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border border-slate-200 text-emerald-700 hover:bg-emerald-50"
                          title="Baixar foto"
                        >
                          <Camera size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => exportPDF_A4_Single(r)}
                          className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border border-slate-200 text-[#1d4ed8] hover:bg-blue-50"
                          title="Baixar PDF"
                        >
                          <Download size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(r.id)}
                          className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border border-slate-200 text-rose-600 hover:bg-rose-50"
                          title="Excluir"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Tabela Desktop (>= 768px) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-sm text-slate-700">
                  <thead className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <tr>
                      <th className="py-3 px-2 w-10 text-center">
                        <button
                          type="button"
                          onClick={() => {
                            if (selectedHistoryIds.length === filteredReceipts.length) {
                              setSelectedHistoryIds([]);
                            } else {
                              setSelectedHistoryIds(filteredReceipts.map((r) => r.id));
                            }
                          }}
                          className="text-slate-500 hover:text-slate-900"
                          title="Selecionar todos para imprimir juntos"
                        >
                          {selectedHistoryIds.length === filteredReceipts.length && filteredReceipts.length > 0 ? (
                            <CheckSquare size={16} className="text-[#1d4ed8]" />
                          ) : (
                            <Square size={16} />
                          )}
                        </button>
                      </th>
                      <th className="py-3 px-3">Nome / Congregação</th>
                      <th className="py-3 px-3">Tipo</th>
                      <th className="py-3 px-3">Data</th>
                      <th className="py-3 px-3 text-right">Valor</th>
                      <th className="py-3 px-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredReceipts.map((r) => {
                      const isSelected = selectedHistoryIds.includes(r.id);
                      const typeLabel = r.type === 'RECEITA' ? 'Receita' : r.type === 'MEMBRO' ? 'Membro' : 'Despesa';
                      const typeColor = r.type === 'RECEITA' ? 'text-emerald-700' : r.type === 'MEMBRO' ? 'text-indigo-700' : 'text-rose-700';

                      return (
                        <tr key={r.id} className={`hover:bg-slate-50/70 transition-colors ${isSelected ? 'bg-blue-50/30' : ''}`}>
                          <td className="py-3 px-2 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedHistoryIds((prev) =>
                                  prev.includes(r.id) ? prev.filter((id) => id !== r.id) : [...prev, r.id]
                                )
                              }
                              className="text-slate-500 hover:text-slate-900"
                            >
                              {isSelected ? <CheckSquare size={16} className="text-[#1d4ed8]" /> : <Square size={16} />}
                            </button>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-semibold text-slate-900">{r.personName}</div>
                            <div className="text-xs text-slate-500 truncate max-w-sm">
                              {r.number} · {r.type === 'RECEITA' ? r.institutionName : r.description}
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <span className={`text-xs font-semibold ${typeColor}`}>{typeLabel}</span>
                          </td>
                          <td className="py-3 px-3 text-xs text-slate-600 tabular-nums">
                            {new Date(r.date + 'T12:00:00').toLocaleDateString('pt-BR')}
                          </td>
                          <td className="py-3 px-3 text-right font-bold text-slate-900 tabular-nums">
                            {formatBRL(r.amount)}
                          </td>
                          <td className="py-3 px-3 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setViewingReceiptModal(r)}
                                className="px-3 py-1.5 rounded-lg bg-[#1d4ed8] hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                              >
                                <Eye size={14} /> Abrir
                              </button>
                              <button
                                type="button"
                                onClick={() => downloadReceiptAsImage(r)}
                                title="Baixar foto do recibo"
                                className="p-2 rounded-lg border border-slate-200 text-emerald-700 hover:bg-emerald-50"
                              >
                                <Camera size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => exportPDF_A4_Single(r)}
                                title="Baixar PDF do recibo"
                                className="p-2 rounded-lg border border-slate-200 text-[#1d4ed8] hover:bg-blue-50"
                              >
                                <Download size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(r.id)}
                                title="Excluir recibo"
                                className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* ABA 3: ASSINATURAS E DADOS PADRÃO */}
      {activeTab === 'SETTINGS' && (
        <form
          onSubmit={handleSaveQuickSettings}
          className="max-w-3xl bg-white rounded-2xl border border-slate-200 p-4 sm:p-8 space-y-6"
        >
          <div>
            <h2 className="text-base font-bold text-slate-900">Dados Padrão e Assinatura</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Estes dados são preenchidos automaticamente em todos os novos recibos.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1.5">Nome do Tesoureiro</label>
              <input
                type="text"
                value={treasurerName}
                onChange={(e) => setTreasurerName(e.target.value)}
                required
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-900 text-sm font-medium focus:border-[#1d4ed8] outline-none"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1.5">Cargo do Tesoureiro</label>
              <input
                type="text"
                value={treasurerRole}
                onChange={(e) => setTreasurerRole(e.target.value)}
                required
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-900 text-sm focus:border-[#1d4ed8] outline-none"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1.5">Nome do Pastor / Dirigente</label>
              <input
                type="text"
                value={pastorName}
                onChange={(e) => setPastorName(e.target.value)}
                required
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-900 text-sm font-medium focus:border-[#1d4ed8] outline-none"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1.5">Cargo do Pastor</label>
              <input
                type="text"
                value={pastorRole}
                onChange={(e) => setPastorRole(e.target.value)}
                required
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-900 text-sm focus:border-[#1d4ed8] outline-none"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1.5">Cidade e Estado</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                required
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-900 text-sm focus:border-[#1d4ed8] outline-none"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1.5">Nome da Igreja</label>
              <input
                type="text"
                value={churchSettings?.institutionName || 'Assembléia de Deus Geração Unida'}
                onChange={(e) => churchSettings && setChurchSettings({ ...churchSettings, institutionName: e.target.value })}
                required
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-900 text-sm focus:border-[#1d4ed8] outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="text-xs font-semibold text-slate-600 block mb-1.5">Endereço da Sede</label>
              <input
                type="text"
                value={churchSettings?.address || 'Rua 12 de Outubro, 779 - Parque Tijuca - Maracanaú - CE'}
                onChange={(e) => churchSettings && setChurchSettings({ ...churchSettings, address: e.target.value })}
                required
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-200 text-slate-900 text-sm focus:border-[#1d4ed8] outline-none"
              />
            </div>

            {/* Assinaturas digitais sem fundo */}
            <div className="sm:col-span-2 pt-3 border-t border-slate-100 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <label className="text-xs font-bold text-slate-800 block">Assinaturas cadastradas (sem fundo)</label>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Use o editor para tirar foto, remover o fundo do papel e ajustar a nitidez.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent('change-view', { detail: 'SIGNATURES' }))}
                  className="min-h-[42px] px-4 py-2 bg-[#1d4ed8] hover:bg-blue-800 text-white rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0"
                >
                  <PenTool size={14} /> Cadastrar / Editar Assinaturas
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(() => {
                  const tabSigs = resolveActiveSignatures(institutionName || session.institution);
                  return (
                    <>
                      <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 flex flex-col items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-600">
                          Tesoureiro ({institutionName || session.institution})
                        </span>
                        <div className="h-14 w-full flex items-center justify-center">
                          {tabSigs.treasurerSig ? (
                            <img
                              src={tabSigs.treasurerSig}
                              className="max-h-full max-w-full object-contain"
                              alt="Assinatura Tesoureiro"
                            />
                          ) : (
                            <span className="text-xs text-slate-400">Não cadastrada</span>
                          )}
                        </div>
                      </div>

                      <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 flex flex-col items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-600">
                          Pastor / Dirigente ({institutionName || session.institution})
                        </span>
                        <div className="h-14 w-full flex items-center justify-center">
                          {tabSigs.pastorSig ? (
                            <img
                              src={tabSigs.pastorSig}
                              className="max-h-full max-w-full object-contain"
                              alt="Assinatura Pastor"
                            />
                          ) : (
                            <span className="text-xs text-slate-400">Não cadastrada</span>
                          )}
                        </div>
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 flex flex-col-reverse sm:flex-row justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setActiveTab('CREATE')}
              className="min-h-[44px] px-5 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Voltar
            </button>
            <button
              type="submit"
              disabled={savingSettings}
              className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#1d4ed8] hover:bg-blue-800 text-white text-xs font-bold"
            >
              {savingSettings ? 'Salvando...' : 'Salvar Padrão'}
            </button>
          </div>
        </form>
      )}

      {/* MODAL SIMPLES DE VISUALIZAÇÃO E DOWNLOAD DA FOTO DO RECIBO */}
      {viewingReceiptModal && (
        <div className="fixed inset-0 z-[250] bg-slate-950/75 backdrop-blur-sm overflow-y-auto p-2 sm:p-6 flex flex-col items-center">
          <div className="w-full max-w-xl bg-white rounded-2xl shadow-2xl overflow-hidden my-auto border border-slate-200">
            {/* Topo Limpo */}
            <div className="p-4 sm:p-5 border-b border-slate-200 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                    {viewingReceiptModal.type === 'RECEITA'
                      ? 'Receita do Culto'
                      : viewingReceiptModal.type === 'MEMBRO'
                      ? 'Recibo de Membro'
                      : 'Recibo de Despesa'}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
                    <span className="font-semibold text-slate-800">{viewingReceiptModal.personName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-bold text-[#1d4ed8] tabular-nums">{formatBRL(viewingReceiptModal.amount)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{viewingReceiptModal.number}</span>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setViewingReceiptModal(null)}
                  className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 shrink-0"
                  title="Fechar"
                >
                  <X size={20} />
                </button>
              </div>

              {/* Opções diretas de download: Baixar Foto e Baixar PDF */}
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={isExportingImage}
                  onClick={() => downloadReceiptAsImage(viewingReceiptModal)}
                  className="min-h-[48px] px-4 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60 shadow-sm"
                >
                  <Camera size={18} />
                  <span>{isExportingImage ? 'Gerando...' : 'Baixar Foto'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => exportPDF_A4_Single(viewingReceiptModal)}
                  className="min-h-[48px] px-4 py-3 bg-[#1d4ed8] hover:bg-blue-800 text-white rounded-xl text-sm font-bold flex items-center justify-center gap-2 shadow-sm"
                >
                  <Download size={18} />
                  <span>Baixar PDF</span>
                </button>
              </div>
            </div>

            {/* Pré-visualização do Recibo */}
            <div className="p-3 sm:p-6 bg-slate-50 overflow-x-auto flex justify-center">
              {renderCard(viewingReceiptModal, 'COMPROVANTE OFICIAL', 'SMALL')}
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE CONFIRMAÇÃO DE EXCLUSÃO DE RECIBO */}
      {confirmDeleteId && (
        <div className="fixed inset-0 z-[300] bg-slate-950/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-5 shadow-2xl border border-slate-200">
            <div>
              <h3 className="text-base font-bold text-slate-900">Excluir recibo?</h3>
              <p className="text-sm text-slate-500 mt-1.5">
                Este recibo será removido do histórico. Essa ação não pode ser desfeita.
              </p>
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="flex-1 min-h-[44px] py-2.5 bg-slate-100 text-slate-700 rounded-xl font-semibold text-xs hover:bg-slate-200"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmDeleteReceipt}
                className="flex-1 min-h-[44px] py-2.5 bg-rose-600 text-white rounded-xl font-bold text-xs hover:bg-rose-700"
              >
                Excluir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
