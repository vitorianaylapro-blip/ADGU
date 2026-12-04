import React, { useState, useEffect, useRef } from 'react';
import { UserSession, UserAccount } from '../types';
import {
  getSettings,
  saveSettings,
  getUsers,
  saveUser,
  SystemSettings,
} from '../services/storageService';
import {
  fileToDataUrl,
  removeSignatureBackground,
} from '../services/signatureService';
import {
  Camera,
  ImagePlus,
  CheckCircle2,
  AlertCircle,
  Trash2,
  RefreshCw,
  SlidersHorizontal,
  PenTool,
  RotateCcw,
} from 'lucide-react';

interface SignatureManagerProps {
  session: UserSession;
}

type SignerRole = 'TREASURER' | 'PASTOR';
type InkColor = 'BLUE' | 'BLACK' | 'ORIGINAL';

export const SignatureManager: React.FC<SignatureManagerProps> = ({ session }) => {
  const [activeRole, setActiveRole] = useState<SignerRole>('TREASURER');
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [loading, setLoading] = useState(true);

  // Saved signatures
  const [treasurerSig, setTreasurerSig] = useState<string>('');
  const [pastorSig, setPastorSig] = useState<string>('');

  // Editable names shown on document preview
  const [treasurerName, setTreasurerName] = useState<string>(session.name || 'Tesoureiro Local');
  const [treasurerRole, setTreasurerRole] = useState<string>('Tesoureiro Geral');
  const [pastorName, setPastorName] = useState<string>('Pr. Antônio Chaves Crus');
  const [pastorRole, setPastorRole] = useState<string>('Pastor Presidente / Dirigente');

  // Interactive background-removal workbench state
  const [rawPhotoUrl, setRawPhotoUrl] = useState<string | null>(null);
  const [processedUrl, setProcessedUrl] = useState<string | null>(null);
  const [cleanupLevel, setCleanupLevel] = useState<number>(48);
  const [inkMode, setInkMode] = useState<InkColor>('BLUE');
  const [isProcessing, setIsProcessing] = useState(false);

  // Feedback states
  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const processTokenRef = useRef(0);

  useEffect(() => {
    loadInitialData();
  }, [session]);

  const loadInitialData = async () => {
    setLoading(true);
    try {
      const [loadedSettings, allUsers] = await Promise.all([
        getSettings(),
        getUsers().catch(() => [] as UserAccount[]),
      ]);
      setSettings(loadedSettings);

      const userMatch = allUsers.find((u) => u.id === session.id) || null;
      setCurrentUser(userMatch);

      const localTreasurer =
        typeof localStorage !== 'undefined'
          ? localStorage.getItem('adgu_treasurer_signature') || ''
          : '';
      const localPastor =
        typeof localStorage !== 'undefined'
          ? localStorage.getItem('adgu_pastor_signature') || ''
          : '';

      setTreasurerSig(
        loadedSettings.treasurerSignature || userMatch?.signature || localTreasurer || ''
      );
      setPastorSig(loadedSettings.pastorSignature || localPastor || '');

      if (loadedSettings.treasurerName) setTreasurerName(loadedSettings.treasurerName);
      if (loadedSettings.treasurerRole) setTreasurerRole(loadedSettings.treasurerRole);
      if (loadedSettings.pastorName || loadedSettings.president) {
        setPastorName(loadedSettings.pastorName || loadedSettings.president);
      }
      if (loadedSettings.pastorRole) setPastorRole(loadedSettings.pastorRole);
    } catch (err) {
      console.error('Erro ao carregar assinaturas:', err);
    } finally {
      setLoading(false);
    }
  };

  // Reprocess raw photo whenever cleanup slider or ink color changes
  useEffect(() => {
    if (!rawPhotoUrl) return;
    const token = ++processTokenRef.current;
    setIsProcessing(true);

    const timer = window.setTimeout(async () => {
      try {
        const cleaned = await removeSignatureBackground(rawPhotoUrl, {
          cleanup: cleanupLevel,
          inkMode,
        });
        if (processTokenRef.current === token) {
          setProcessedUrl(cleaned);
        }
      } catch (err) {
        if (processTokenRef.current === token) {
          showError('Não foi possível processar esta imagem. Tente outra foto.');
        }
      } finally {
        if (processTokenRef.current === token) {
          setIsProcessing(false);
        }
      }
    }, 110);

    return () => window.clearTimeout(timer);
  }, [rawPhotoUrl, cleanupLevel, inkMode]);

  const showError = (msg: string) => {
    setErrorMsg(msg);
    setTimeout(() => setErrorMsg(null), 4000);
  };

  const showSuccess = (msg: string) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(null), 4000);
  };

  const handleRoleSwitch = (nextRole: SignerRole) => {
    if (nextRole === activeRole) return;
    setActiveRole(nextRole);
    setRawPhotoUrl(null);
    setProcessedUrl(null);
    setConfirmRemove(false);
    setCleanupLevel(48);
    setInkMode('BLUE');
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showError('Escolha um arquivo de imagem (JPG, PNG ou foto da câmera).');
      return;
    }

    try {
      setErrorMsg(null);
      setConfirmRemove(false);
      const dataUrl = await fileToDataUrl(file);
      setCleanupLevel(48);
      setInkMode('BLUE');
      setRawPhotoUrl(dataUrl);
    } catch {
      showError('Erro ao ler a imagem selecionada.');
    }
  };

  const handleSaveSignature = async () => {
    if (!processedUrl) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const baseSettings = settings || (await getSettings());
      const updatedSettings: SystemSettings =
        activeRole === 'TREASURER'
          ? {
              ...baseSettings,
              treasurerSignature: processedUrl,
              treasurerName: treasurerName.trim() || baseSettings.treasurerName,
              treasurerRole: treasurerRole.trim() || baseSettings.treasurerRole,
            }
          : {
              ...baseSettings,
              pastorSignature: processedUrl,
              pastorName: pastorName.trim() || baseSettings.pastorName,
              pastorRole: pastorRole.trim() || baseSettings.pastorRole,
            };

      await saveSettings(updatedSettings);
      setSettings(updatedSettings);

      if (activeRole === 'TREASURER') {
        setTreasurerSig(processedUrl);
        if (currentUser) {
          const updatedUser: UserAccount = {
            ...currentUser,
            signature: processedUrl,
            signatureType: 'UPLOADED',
          };
          setCurrentUser(updatedUser);
          try {
            await saveUser(updatedUser);
          } catch {}
        }
      } else {
        setPastorSig(processedUrl);
      }

      setRawPhotoUrl(null);
      setProcessedUrl(null);
      showSuccess(
        activeRole === 'TREASURER'
          ? 'Assinatura do tesoureiro salva. Ela já aparece automaticamente nos recibos e relatórios.'
          : 'Assinatura do pastor salva. Ela já aparece automaticamente nos recibos e relatórios.'
      );
    } catch (err) {
      console.error('Erro ao salvar assinatura:', err);
      showError('Não foi possível salvar a assinatura. Tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveSavedSignature = async () => {
    setSaving(true);
    setConfirmRemove(false);
    try {
      const baseSettings = settings || (await getSettings());
      const updatedSettings: SystemSettings =
        activeRole === 'TREASURER'
          ? { ...baseSettings, treasurerSignature: '' }
          : { ...baseSettings, pastorSignature: '' };

      await saveSettings(updatedSettings);
      setSettings(updatedSettings);

      if (activeRole === 'TREASURER') {
        setTreasurerSig('');
        if (currentUser) {
          const updatedUser: UserAccount = { ...currentUser, signature: '' };
          setCurrentUser(updatedUser);
          try {
            await saveUser(updatedUser);
          } catch {}
        }
      } else {
        setPastorSig('');
      }

      showSuccess('Assinatura removida com sucesso.');
    } catch {
      showError('Erro ao remover a assinatura.');
    } finally {
      setSaving(false);
    }
  };

  const activeSavedSig = activeRole === 'TREASURER' ? treasurerSig : pastorSig;
  const activeDisplayName = activeRole === 'TREASURER' ? treasurerName : pastorName;
  const activeDisplayRole = activeRole === 'TREASURER' ? treasurerRole : pastorRole;

  return (
    <div className="max-w-4xl mx-auto space-y-5 sm:space-y-6">
      {/* Hidden native inputs for Camera and Gallery */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileSelected}
        className="hidden"
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileSelected}
        className="hidden"
      />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
            Cadastrar Assinatura
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Envie uma foto da assinatura no papel branco. O fundo é removido automaticamente para assinar recibos e relatórios.
          </p>
        </div>

        {/* Role Selector */}
        <div className="grid grid-cols-2 sm:inline-flex bg-slate-100 p-1 rounded-xl border border-slate-200/80 w-full sm:w-auto shrink-0">
          <button
            type="button"
            onClick={() => handleRoleSwitch('TREASURER')}
            className={`min-h-[42px] px-4 py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
              activeRole === 'TREASURER'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>Tesoureiro</span>
            {treasurerSig && <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />}
          </button>

          <button
            type="button"
            onClick={() => handleRoleSwitch('PASTOR')}
            className={`min-h-[42px] px-4 py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
              activeRole === 'PASTOR'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>Pastor / Dirigente</span>
            {pastorSig && <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />}
          </button>
        </div>
      </div>

      {/* Feedback Alerts */}
      {successMsg && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl flex items-center gap-2.5">
          <CheckCircle2 size={18} className="shrink-0" />
          <span className="text-xs sm:text-sm font-semibold">{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl flex items-center gap-2.5">
          <AlertCircle size={18} className="shrink-0" />
          <span className="text-xs sm:text-sm font-semibold">{errorMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-sm text-slate-500">
          Carregando assinaturas...
        </div>
      ) : rawPhotoUrl ? (
        /* MODO EDITOR: ANTES E DEPOIS + AJUSTE DE LIMPEZA DO FUNDO */
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Ajustar assinatura ({activeRole === 'TREASURER' ? 'Tesoureiro' : 'Pastor / Dirigente'})
              </h2>
              <p className="text-xs text-slate-500">
                Confira o resultado sem fundo. Se sobrar sombra do papel, aumente a limpeza abaixo.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setRawPhotoUrl(null);
                setProcessedUrl(null);
              }}
              className="min-h-[40px] px-3 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 self-start sm:self-auto"
            >
              Cancelar
            </button>
          </div>

          {/* Comparação Antes x Depois */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-slate-500 block">Foto original</span>
              <div className="h-44 sm:h-52 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center p-3 overflow-hidden">
                <img
                  src={rawPhotoUrl}
                  alt="Foto original da assinatura"
                  className="max-h-full max-w-full object-contain rounded"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900">
                  Assinatura pronta (sem fundo)
                </span>
                {isProcessing && (
                  <span className="text-[11px] font-semibold text-[#1d4ed8] inline-flex items-center gap-1">
                    <RefreshCw size={12} className="animate-spin" /> Limpando...
                  </span>
                )}
              </div>
              <div
                className="h-44 sm:h-52 rounded-xl border border-slate-200 flex items-center justify-center p-4 overflow-hidden bg-[image:linear-gradient(45deg,#f1f5f9_25%,transparent_25%),linear-gradient(-45deg,#f1f5f9_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#f1f5f9_75%),linear-gradient(-45deg,transparent_75%,#f1f5f9_75%)] bg-[length:16px_16px] bg-[position:0_0,0_8px,8px_-8px,-8px_0] bg-white"
              >
                {processedUrl ? (
                  <img
                    src={processedUrl}
                    alt="Assinatura com fundo removido"
                    className="max-h-full max-w-full object-contain"
                  />
                ) : (
                  <RefreshCw size={22} className="animate-spin text-slate-400" />
                )}
              </div>
            </div>
          </div>

          {/* Controles de Ajuste */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-2 border-t border-slate-100">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="cleanup-range"
                  className="text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
                >
                  <SlidersHorizontal size={14} className="text-slate-500" />
                  Limpeza do fundo
                </label>
                <span className="text-xs font-bold text-slate-900 tabular-nums">{cleanupLevel}%</span>
              </div>
              <input
                id="cleanup-range"
                type="range"
                min={10}
                max={90}
                step={2}
                value={cleanupLevel}
                onChange={(e) => setCleanupLevel(Number(e.target.value))}
                className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-[#1d4ed8]"
              />
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span>Mais traço</span>
                <button
                  type="button"
                  onClick={() => setCleanupLevel(48)}
                  className="text-[#1d4ed8] font-semibold hover:underline inline-flex items-center gap-1"
                >
                  <RotateCcw size={11} /> Padrão
                </button>
                <span>Mais limpo</span>
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-semibold text-slate-700 block">Cor da caneta</span>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'BLUE', label: 'Azul' },
                    { id: 'BLACK', label: 'Preta' },
                    { id: 'ORIGINAL', label: 'Original' },
                  ] as { id: InkColor; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setInkMode(opt.id)}
                    className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-semibold border transition-all ${
                      inkMode === opt.id
                        ? 'bg-[#1d4ed8] text-white border-[#1d4ed8]'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Prévia Real no Documento */}
          <div className="pt-2 border-t border-slate-100 space-y-2">
            <span className="text-xs font-semibold text-slate-500 block">
              Como ficará nos recibos e relatórios
            </span>
            <div className="rounded-xl border border-slate-200 bg-white py-5 px-4 flex flex-col items-center justify-center">
              <div className="h-16 w-full max-w-[260px] flex items-end justify-center pb-1">
                {processedUrl && (
                  <img
                    src={processedUrl}
                    alt="Prévia no documento"
                    className="max-h-full max-w-full object-contain"
                  />
                )}
              </div>
              <div className="w-full max-w-[260px] border-t border-slate-400 pt-1.5 text-center">
                <p className="text-xs font-bold text-slate-900 uppercase leading-tight truncate">
                  {activeDisplayName}
                </p>
                <p className="text-[11px] text-slate-500 leading-tight truncate">
                  {activeDisplayRole}
                </p>
              </div>
            </div>
          </div>

          {/* Botões Finais */}
          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 pt-2">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="min-h-[44px] flex-1 sm:flex-none px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Camera size={15} /> Tirar outra
              </button>
              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                className="min-h-[44px] flex-1 sm:flex-none px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <ImagePlus size={15} /> Outra foto
              </button>
            </div>

            <button
              type="button"
              onClick={handleSaveSignature}
              disabled={saving || isProcessing || !processedUrl}
              className="min-h-[46px] px-6 py-2.5 rounded-xl bg-[#1d4ed8] hover:bg-blue-800 text-white text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {saving ? (
                <RefreshCw size={16} className="animate-spin" />
              ) : (
                <CheckCircle2 size={16} />
              )}
              <span>{saving ? 'Salvando...' : 'Salvar Assinatura'}</span>
            </button>
          </div>
        </div>
      ) : (
        /* MODO PRINCIPAL: ASSINATURA ATUAL + BOTÕES PARA CADASTRAR/ALTERAR */
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-8 space-y-6">
          {activeSavedSig ? (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Assinatura cadastrada ({activeRole === 'TREASURER' ? 'Tesoureiro' : 'Pastor / Dirigente'})
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Aplicada automaticamente em recibos (foto, PDF e impressão) e relatórios financeiros.
                  </p>
                </div>
              </div>

              {/* Cartão de prévia no documento */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/50 py-7 px-4 flex flex-col items-center justify-center">
                <div className="h-20 w-full max-w-[280px] flex items-end justify-center pb-1">
                  <img
                    src={activeSavedSig}
                    alt="Assinatura cadastrada"
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
                <div className="w-full max-w-[280px] border-t border-slate-400 pt-2 text-center">
                  <p className="text-xs font-bold text-slate-900 uppercase leading-tight truncate">
                    {activeDisplayName}
                  </p>
                  <p className="text-[11px] text-slate-500 leading-tight truncate">
                    {activeDisplayRole}
                  </p>
                </div>
              </div>

              {/* Ações */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                <div className="grid grid-cols-1 sm:flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="min-h-[46px] px-5 py-2.5 rounded-xl bg-[#1d4ed8] hover:bg-blue-800 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2"
                  >
                    <Camera size={16} /> Tirar nova foto
                  </button>
                  <button
                    type="button"
                    onClick={() => galleryInputRef.current?.click()}
                    className="min-h-[46px] px-5 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2"
                  >
                    <ImagePlus size={16} /> Escolher da galeria
                  </button>
                </div>

                {confirmRemove ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmRemove(false)}
                      className="min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={handleRemoveSavedSignature}
                      disabled={saving}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
                    >
                      Confirmar remoção
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmRemove(true)}
                    className="min-h-[44px] px-4 py-2 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <Trash2 size={15} /> Remover assinatura
                  </button>
                )}
              </div>
            </div>
          ) : (
            /* Nenhuma assinatura cadastrada ainda */
            <div className="py-6 sm:py-10 text-center space-y-5">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-blue-50 text-[#1d4ed8] flex items-center justify-center">
                <PenTool size={26} />
              </div>

              <div className="max-w-md mx-auto space-y-1.5">
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  Cadastrar assinatura do {activeRole === 'TREASURER' ? 'Tesoureiro' : 'Pastor / Dirigente'}
                </h2>
                <p className="text-xs sm:text-sm text-slate-500">
                  Assine em uma folha branca com caneta azul ou preta e tire uma foto. O sistema remove o papel e deixa apenas o traço da assinatura.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 max-w-md mx-auto pt-1">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="min-h-[48px] flex-1 px-5 py-3 rounded-xl bg-[#1d4ed8] hover:bg-blue-800 text-white text-sm font-bold inline-flex items-center justify-center gap-2"
                >
                  <Camera size={18} /> Tirar Foto
                </button>
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="min-h-[48px] flex-1 px-5 py-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-2"
                >
                  <ImagePlus size={18} /> Escolher da Galeria
                </button>
              </div>
            </div>
          )}

          {/* Dicas rápidas para foto perfeita */}
          <div className="pt-5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-slate-600">
            <div className="space-y-0.5">
              <p className="font-bold text-slate-800">1. Papel branco</p>
              <p className="text-slate-500">Use uma folha limpa, sem linhas se possível.</p>
            </div>
            <div className="space-y-0.5">
              <p className="font-bold text-slate-800">2. Caneta forte</p>
              <p className="text-slate-500">Prefira caneta azul ou preta bem legível.</p>
            </div>
            <div className="space-y-0.5">
              <p className="font-bold text-slate-800">3. Boa iluminação</p>
              <p className="text-slate-500">Fotografe de cima, evitando sombra forte da mão.</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
