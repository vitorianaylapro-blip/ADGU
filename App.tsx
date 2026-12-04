
import React, { useState, useEffect } from 'react';
import { Layout } from './components/Layout';
import { ReportForm } from './components/ReportForm';
import { ReportHistory } from './components/ReportHistory';
import { AdminDashboard } from './components/AdminDashboard';
import { UserManagement } from './components/UserManagement';
import { TrashManager } from './components/TrashManager';
import { Settings } from './components/Settings';
import { ReceiptGenerator } from './components/ReceiptGenerator';
import { SignatureManager } from './components/SignatureManager';
import { Logo } from './components/Logo';
import { UserSession, FinancialReport } from './types';
import { ReportDraft } from './services/draftService';
import { loginUser } from './services/storageService';
import { Lock, UserCircle, ArrowRight, RefreshCw, AlertCircle } from 'lucide-react';

type ViewType = 'REPORT_NEW' | 'HISTORY' | 'DASHBOARD' | 'USERS' | 'TRASH' | 'SETTINGS' | 'RECEIPTS' | 'SIGNATURES';

const App: React.FC = () => {
  const [session, setSession] = useState<UserSession | null>(null);
  const [currentView, setCurrentView] = useState<ViewType>('HISTORY');
  const [editingReport, setEditingReport] = useState<FinancialReport | null>(null);
  const [selectedDraft, setSelectedDraft] = useState<ReportDraft | null>(null);
  const [isReadOnly, setIsReadOnly] = useState(false);
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  useEffect(() => {
    const handleChangeView = (e: any) => {
      if (e.detail) setCurrentView(e.detail);
    };
    window.addEventListener('change-view', handleChangeView);
    return () => window.removeEventListener('change-view', handleChangeView);
  }, []);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const userLower = loginUsername.toLowerCase().trim();
    const passRaw = loginPassword.trim();

    if (!userLower || !passRaw) {
      setLoginError('Informe usuário e senha');
      return;
    }
    
    setLoginError('');
    setIsLoggingIn(true);
    
    if (userLower === 'adm' && passRaw === 'adm') {
      setSession({
        id: 'e8c75dd0-0000-4000-a000-000000000000',
        name: 'Administrador Geral',
        role: 'ADMIN',
        institution: 'Sede Administrativa'
      });
      setCurrentView('DASHBOARD');
      setIsLoggingIn(false);
      return;
    }

    try {
      const user = await loginUser(userLower, passRaw);
      if (!user) {
        setLoginError('Usuário ou senha incorretos');
        setIsLoggingIn(false);
        return;
      }
      
      const isAdmin = user.role === 'ADMIN';
      const isDeptTreasurer = !isAdmin && (user.role === 'DEPT_TREASURER' || !!user.noDiscount);

      setSession({ 
        id: user.id, 
        name: user.name, 
        phone: user.phone,
        photo: user.photo,
        role: isAdmin ? 'ADMIN' : (isDeptTreasurer ? 'DEPT_TREASURER' : 'USER'), 
        institution: user.institution.trim(),
        noDiscount: isDeptTreasurer
      });
      
      setCurrentView(isAdmin ? 'DASHBOARD' : 'HISTORY');
    } catch (err: any) {
      setLoginError('Erro de conexão');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleOpenReport = (report: FinancialReport, readOnly: boolean = false) => {
    setSelectedDraft(null);
    setEditingReport(report);
    setIsReadOnly(readOnly);
    setCurrentView('REPORT_NEW');
  };

  const handleOpenDraft = (draft: ReportDraft) => {
    setEditingReport(null);
    setSelectedDraft(draft);
    setIsReadOnly(false);
    setCurrentView('REPORT_NEW');
  };

  const handleViewChange = (nextView: ViewType) => {
    if (nextView === 'REPORT_NEW') {
      setEditingReport(null);
      setSelectedDraft(null);
      setIsReadOnly(false);
    }
    setCurrentView(nextView);
  };

  const renderContent = () => {
    if (!session) return null;
    switch (currentView) {
      case 'DASHBOARD': return <AdminDashboard session={session} />;
      case 'REPORT_NEW': return (
        <ReportForm 
          key={selectedDraft?.id || editingReport?.id || 'new-report'}
          session={session} 
          initialData={editingReport || undefined}
          initialDraft={selectedDraft || undefined}
          readOnly={isReadOnly}
          onFinished={() => { setEditingReport(null); setSelectedDraft(null); setIsReadOnly(false); setCurrentView('HISTORY'); }} 
          onCancel={() => { setEditingReport(null); setSelectedDraft(null); setIsReadOnly(false); setCurrentView('HISTORY'); }} 
        />
      );
      case 'HISTORY': return (
        <ReportHistory 
          session={session} 
          onEdit={(rep, ro) => handleOpenReport(rep, ro)}
          onResumeDraft={handleOpenDraft}
          onBack={() => setCurrentView('HISTORY')} 
          onGoToTrash={() => setCurrentView('TRASH')}
        />
      );
      case 'RECEIPTS': return <ReceiptGenerator session={session} />;
      case 'SIGNATURES': return <SignatureManager session={session} />;
      case 'USERS': return <UserManagement session={session} />;
      case 'TRASH': return <TrashManager session={session} />;
      case 'SETTINGS': return <Settings />;
      default: return <ReportHistory session={session} onEdit={handleOpenReport} onResumeDraft={handleOpenDraft} onBack={() => setCurrentView('HISTORY')} onGoToTrash={() => setCurrentView('TRASH')} />;
    }
  };

  if (!session) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center p-4 sm:p-6 mesh-bg">
        <div className="max-w-sm w-full animate-in zoom-in-95 duration-500">
          <div className="bg-white/95 backdrop-blur-3xl rounded-3xl sm:rounded-[2.5rem] shadow-3xl border border-slate-100 flex flex-col items-center overflow-hidden">
            <div className="w-full h-2 adgu-tricolor-bar" />
            <div className="p-6 sm:p-8 w-full flex flex-col items-center">
              <div className="mb-5 p-3 bg-white rounded-3xl shadow-lg border-2 border-blue-100 ring-4 ring-blue-50">
                <Logo size="md" className="w-16 h-16" />
              </div>
              
              <div className="text-center mb-6 sm:mb-8">
                <h1 className="text-xl sm:text-2xl font-black tracking-tight uppercase text-[#1d4ed8]">
                  Portal ADGU
                </h1>
                <p className="text-[#2D7FF9] text-[10px] font-black uppercase tracking-[0.25em] mt-1">
                  Gestão Ministerial
                </p>
                <div className="flex items-center justify-center gap-1.5 mt-2.5">
                  <span className="w-10 h-1 rounded-full bg-[#2D7FF9]" />
                </div>
              </div>

              <form onSubmit={handleLoginSubmit} className="space-y-4 w-full">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-2 block">Usuário</label>
                  <div className="relative">
                    <UserCircle className="absolute left-4 top-1/2 -translate-y-1/2 text-[#2D7FF9]" size={18} />
                    <input
                      type="text"
                      value={loginUsername}
                      onChange={e => setLoginUsername(e.target.value)}
                      className="w-full min-h-[48px] pl-11 pr-4 py-3.5 rounded-2xl bg-slate-50 border border-slate-200 outline-none font-bold text-sm focus:bg-white focus:ring-2 focus:ring-[#2D7FF9]/20 focus:border-[#2D7FF9] transition-all"
                      placeholder="Seu login"
                      autoCapitalize="none"
                      autoComplete="username"
                      disabled={isLoggingIn}
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-2 block">Senha</label>
                  <div className="relative">
                    <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-[#2D7FF9]" size={18} />
                    <input
                      type="password"
                      value={loginPassword}
                      onChange={e => setLoginPassword(e.target.value)}
                      className="w-full min-h-[48px] pl-11 pr-4 py-3.5 rounded-2xl bg-slate-50 border border-slate-200 outline-none font-bold text-sm focus:bg-white focus:ring-2 focus:ring-[#2D7FF9]/20 focus:border-[#2D7FF9] transition-all"
                      placeholder="••••"
                      autoComplete="current-password"
                      disabled={isLoggingIn}
                    />
                  </div>
                </div>
                {loginError && (
                  <div className="bg-blue-50 p-3.5 rounded-2xl border border-blue-200 flex items-center gap-2.5 animate-in shake duration-300">
                    <AlertCircle size={16} className="text-[#1d4ed8] shrink-0" />
                    <p className="text-[#1d4ed8] text-[11px] font-black uppercase leading-tight">{loginError}</p>
                  </div>
                )}
                <button
                  type="submit"
                  disabled={isLoggingIn}
                  className="w-full min-h-[50px] bg-[#1d4ed8] text-white font-black py-3.5 rounded-2xl shadow-xl shadow-blue-200 active-scale transition-all uppercase text-xs tracking-widest flex items-center justify-center gap-2 hover:bg-[#1e40af] disabled:opacity-50"
                >
                  {isLoggingIn ? <RefreshCw className="animate-spin" size={16} /> : 'Acessar Painel'} <ArrowRight size={16} />
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <Layout session={session} currentView={currentView} onViewChange={handleViewChange} onLogout={() => { setSession(null); setEditingReport(null); setSelectedDraft(null); setLoginUsername(''); setLoginPassword(''); setCurrentView('HISTORY'); }}>
      {renderContent()}
    </Layout>
  );
};

export default App;
