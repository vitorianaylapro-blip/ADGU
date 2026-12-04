
import React, { useState, useEffect } from 'react';
import { UserSession } from '../types';
import { Logo } from './Logo';
import { LogOut, Receipt, FileText, FilePlus, Users, BarChart3, Settings as SettingsIcon, Menu, ChevronRight, Trash2, X, PenTool } from 'lucide-react';
import { getReports } from '../services/storageService';
import { validateFinancialReport } from '../services/reportValidator';

interface LayoutProps {
  children: React.ReactNode;
  session: UserSession;
  currentView: string;
  onViewChange: (view: any) => void;
  onLogout: () => void;
}

const navItems = [
  { id: 'HISTORY', label: 'Relatório', shortLabel: 'Relatórios', icon: FileText, adminOnly: false },
  { id: 'REPORT_NEW', label: 'Novo Relatório', shortLabel: 'Novo', icon: FilePlus, adminOnly: false },
  { id: 'RECEIPTS', label: 'Recibos', shortLabel: 'Recibos', icon: Receipt, adminOnly: false },
  { id: 'SIGNATURES', label: 'Cadastrar Assinatura', shortLabel: 'Assinatura', icon: PenTool, adminOnly: false },
  { id: 'DASHBOARD', label: 'Painel Geral', shortLabel: 'Painel', icon: BarChart3, adminOnly: true },
  { id: 'USERS', label: 'Equipe', shortLabel: 'Equipe', icon: Users, adminOnly: true },
  { id: 'TRASH', label: 'Lixeira', shortLabel: 'Lixeira', icon: Trash2, adminOnly: true },
  { id: 'SETTINGS', label: 'Ajustes', shortLabel: 'Ajustes', icon: SettingsIcon, adminOnly: true },
];

export const Layout: React.FC<LayoutProps> = ({ children, session, currentView, onViewChange, onLogout }) => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const filteredNav = navItems.filter(item => !item.adminOnly || session.role === 'ADMIN');

  const activeNavItem = filteredNav.find(item => item.id === currentView);

  const mobileBottomTabs = session.role === 'ADMIN'
    ? [
        navItems.find(i => i.id === 'DASHBOARD')!,
        navItems.find(i => i.id === 'HISTORY')!,
        navItems.find(i => i.id === 'REPORT_NEW')!,
        navItems.find(i => i.id === 'RECEIPTS')!,
      ]
    : [
        navItems.find(i => i.id === 'HISTORY')!,
        navItems.find(i => i.id === 'REPORT_NEW')!,
        navItems.find(i => i.id === 'RECEIPTS')!,
        navItems.find(i => i.id === 'SIGNATURES')!,
      ];

  const isDrawerItemActive = session.role === 'ADMIN'
    ? ['SIGNATURES', 'USERS', 'TRASH', 'SETTINGS'].includes(currentView)
    : ['USERS', 'TRASH', 'SETTINGS'].includes(currentView);

  useEffect(() => {
    const updatePendingCount = async () => {
      try {
        const allReports = await getReports();
        const userReports = allReports.filter(r =>
          (session.role === 'ADMIN' || r.institutionName.toLowerCase() === session.institution.toLowerCase())
        );

        const count = userReports.filter(r => validateFinancialReport(r).isPending).length;
        setPendingCount(count);
      } catch (err) {
        console.error("Erro ao calcular relatórios pendentes:", err);
      }
    };

    updatePendingCount();
    window.addEventListener('reports-updated', updatePendingCount);
    return () => window.removeEventListener('reports-updated', updatePendingCount);
  }, [session]);

  return (
    <div className="h-[100dvh] w-full flex overflow-hidden bg-[#f8fafc] print:h-auto print:overflow-visible print:block print:bg-white">
      {isSidebarOpen && (
        <div
          className="fixed inset-0 bg-slate-900/45 backdrop-blur-sm z-[60] lg:hidden animate-in fade-in duration-200 print:hidden"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      <aside className={`fixed inset-y-0 left-0 z-[70] w-[82vw] max-w-[300px] lg:w-72 bg-white border-r border-slate-200/80 flex flex-col transition-transform duration-300 ease-out lg:relative lg:translate-x-0 print:hidden ${isSidebarOpen ? 'translate-x-0 shadow-3xl' : '-translate-x-full'}`}>
        <div className="w-full h-1.5 adgu-tricolor-bar shrink-0" />
        <div className="p-5 lg:p-6 flex-1 flex flex-col min-h-0">
          <div className="flex items-center justify-between gap-3 mb-6 lg:mb-10 px-1 pb-4 border-b border-slate-100">
            <div className="flex items-center gap-3 min-w-0">
              <div className="p-1.5 bg-white rounded-2xl border-2 border-[#2D7FF9]/30 shadow-md shrink-0">
                <Logo size="sm" className="w-9 h-9 lg:w-10 lg:h-10" />
              </div>
              <div className="min-w-0">
                <h1 className="text-sm font-black tracking-tight uppercase text-[#1d4ed8] truncate">
                  ADGU FINANÇAS
                </h1>
                <p className="text-[8px] font-black text-[#2D7FF9] uppercase tracking-widest leading-none mt-1 truncate">
                  {session.institution || 'Gestão Ministerial'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsSidebarOpen(false)}
              className="lg:hidden min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-slate-100 text-slate-500 hover:text-slate-900 active-scale"
              aria-label="Fechar menu"
            >
              <X size={18} />
            </button>
          </div>

          <nav className="flex-1 space-y-1.5 overflow-y-auto custom-scrollbar pr-1">
            <p className="text-[9px] font-black text-slate-400 uppercase tracking-[0.2em] mb-3 px-3">Menu Principal</p>
            {filteredNav.map(item => {
              const isActive = currentView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => { onViewChange(item.id); setIsSidebarOpen(false); }}
                  className={`w-full min-h-[48px] flex items-center gap-3.5 px-3.5 py-3 rounded-2xl transition-all duration-200 group active-scale ${
                    isActive
                      ? 'bg-[#1d4ed8] text-white shadow-lg shadow-blue-200'
                      : 'text-slate-600 hover:bg-blue-50/60 hover:text-[#1d4ed8]'
                  }`}
                >
                  <div className={`p-2 rounded-xl transition-colors shrink-0 ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : 'bg-blue-50 text-[#2D7FF9] group-hover:bg-white'
                  }`}>
                    <item.icon size={18} />
                  </div>
                  <span className="text-[11px] font-black uppercase tracking-wider flex-1 text-left flex items-center justify-between gap-2 min-w-0">
                    <span className="truncate">{item.label}</span>
                    {item.id === 'HISTORY' && pendingCount > 0 && (
                      <span className={`text-[9px] font-black px-2 py-0.5 rounded-full shrink-0 ${isActive ? 'bg-white text-[#1d4ed8]' : 'bg-[#2D7FF9] text-white'}`}>
                        {pendingCount}
                      </span>
                    )}
                  </span>
                  {isActive && <ChevronRight size={14} className="opacity-70 shrink-0" />}
                </button>
              );
            })}
          </nav>

          <div className="mt-auto pt-4 border-t border-slate-100 space-y-3 pb-safe">
            <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-100 lg:hidden">
              <p className="text-[9px] font-black text-slate-400 uppercase tracking-wider">Usuário Conectado</p>
              <p className="text-xs font-black text-slate-800 truncate mt-0.5">{session.name}</p>
            </div>
            <button
              type="button"
              onClick={onLogout}
              className="w-full min-h-[48px] flex items-center justify-center gap-2.5 py-3 rounded-2xl bg-blue-50 text-[#1d4ed8] font-black text-[10px] uppercase tracking-widest active-scale border border-blue-200 hover:bg-[#1d4ed8] hover:text-white transition-all"
            >
              <LogOut size={16} /> Sair do Sistema
            </button>
          </div>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden relative print:block print:overflow-visible">
        <div className="w-full h-1 adgu-tricolor-bar shrink-0 print:hidden" />

        {/* Compact Mobile Top Bar (56px) */}
        <header className="shrink-0 h-14 px-3.5 flex items-center justify-between lg:hidden z-40 bg-white/95 backdrop-blur-xl border-b border-slate-200/80 pt-safe print:hidden">
          <div className="flex items-center gap-2.5 min-w-0">
            <Logo size="sm" className="w-8 h-8 shrink-0" />
            <div className="min-w-0">
              <span className="text-xs font-black uppercase tracking-wider text-[#1d4ed8] block leading-none truncate">
                {activeNavItem?.label || 'ADGU Finanças'}
              </span>
              <span className="text-[9px] font-bold text-slate-500 uppercase tracking-wide block truncate mt-0.5">
                {session.institution || session.name}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsSidebarOpen(true)}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-blue-50 text-[#1d4ed8] border border-blue-200/70 rounded-xl active-scale"
            aria-label="Abrir menu"
          >
            <Menu size={20} />
          </button>
        </header>

        <main className="flex-1 overflow-y-auto scroll-container px-3 py-4 sm:p-6 lg:p-10 print:overflow-visible print:p-0 print:m-0">
          <div className="max-w-5xl mx-auto pb-24 lg:pb-10 print:max-w-none print:pb-0 print:m-0">{children}</div>
        </main>

        {/* Mobile Bottom Tab Bar (Thumb-Zone Ergonomics) */}
        <nav
          aria-label="Navegação principal móvel"
          className="lg:hidden print:hidden fixed bottom-0 inset-x-0 z-50 bg-white/95 backdrop-blur-xl border-t border-slate-200/90 shadow-[0_-4px_20px_rgba(15,23,42,0.06)] pb-safe"
        >
          <div className="grid grid-cols-5 h-16 px-1">
            {mobileBottomTabs.map((item) => {
              const isActive = currentView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setIsSidebarOpen(false);
                    onViewChange(item.id);
                  }}
                  className={`relative flex flex-col items-center justify-center gap-1 min-h-[48px] rounded-xl transition-colors active-scale ${
                    isActive ? 'text-[#1d4ed8]' : 'text-slate-500'
                  }`}
                >
                  {isActive && (
                    <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-full bg-[#1d4ed8]" />
                  )}
                  <div className="relative">
                    <item.icon size={20} strokeWidth={isActive ? 2.4 : 2} />
                    {item.id === 'HISTORY' && pendingCount > 0 && (
                      <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#1d4ed8] text-white text-[9px] font-black flex items-center justify-center leading-none">
                        {pendingCount > 9 ? '9+' : pendingCount}
                      </span>
                    )}
                  </div>
                  <span className={`text-[10px] leading-none truncate max-w-full px-0.5 ${isActive ? 'font-black' : 'font-semibold'}`}>
                    {item.shortLabel}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setIsSidebarOpen(true)}
              className={`relative flex flex-col items-center justify-center gap-1 min-h-[48px] rounded-xl transition-colors active-scale ${
                isDrawerItemActive || isSidebarOpen ? 'text-[#1d4ed8]' : 'text-slate-500'
              }`}
            >
              {isDrawerItemActive && (
                <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-full bg-[#1d4ed8]" />
              )}
              <Menu size={20} strokeWidth={isDrawerItemActive ? 2.4 : 2} />
              <span className={`text-[10px] leading-none ${isDrawerItemActive ? 'font-black' : 'font-semibold'}`}>
                {session.role === 'ADMIN' ? 'Mais' : 'Menu'}
              </span>
            </button>
          </div>
        </nav>
      </div>
    </div>
  );
};
