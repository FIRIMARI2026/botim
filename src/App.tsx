import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Bot,
  LayoutDashboard,
  Menu,
  MessageSquareText,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { api } from './api';
import { OverviewPanel, type NavTab } from './components/OverviewPanel';
import { PersonalAccountPanel } from './components/PersonalAccountPanel';
import { PersonaTwinPanel } from './components/PersonaTwinPanel';
import { GroupManagementPanel } from './components/GroupManagementPanel';
import { LogsPanel } from './components/LogsPanel';
import type {
  GroupModerationConfig,
  LogEntry,
  PersonaConfig,
  PublicAppState,
  UserbotSettings,
} from './types';

const CONFIG_BACKUP_KEY = 'teletwin_config_backup_v1';

const NAV_ITEMS: { id: NavTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Boshqaruv paneli', icon: LayoutDashboard },
  { id: 'account', label: 'Shaxsiy akkaunt', icon: UserCheck },
  { id: 'persona', label: 'AI qiyofa va uslub', icon: Sparkles },
  { id: 'groups', label: 'Guruhlar va bot', icon: Bot },
  { id: 'logs', label: 'Xabarlar jurnali', icon: MessageSquareText },
];

const TAB_TITLES: Record<NavTab, { breadcrumb: string; subtitle: string }> = {
  overview: {
    breadcrumb: 'TeleTwin AI / Boshqaruv paneli',
    subtitle: 'Akkaunt va guruhlardagi avtomatik boshqaruv holati',
  },
  account: {
    breadcrumb: 'TeleTwin AI / Shaxsiy akkaunt',
    subtitle: 'Telegram akkauntingizni ulash va doimiy avto-javobni sozlash',
  },
  persona: {
    breadcrumb: 'TeleTwin AI / AI qiyofa va uslub',
    subtitle: 'Xuddi o‘zingizdek muloqot qilish uslubini moslash va sinash',
  },
  groups: {
    breadcrumb: 'TeleTwin AI / Guruhlar va bot',
    subtitle: 'Telegram botni ulash va guruhlarda tartibni saqlash',
  },
  logs: {
    breadcrumb: 'TeleTwin AI / Xabarlar jurnali',
    subtitle: 'Barcha kiruvchi xabarlar, javoblar va moderatsiya harakatlari',
  },
};

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [state, setState] = useState<PublicAppState | null>(null);
  const [loadError, setLoadError] = useState('');
  const restoredFromLocalRef = useRef(false);

  const restoreConfigIfFreshServer = useCallback(async (serverState: PublicAppState) => {
    if (restoredFromLocalRef.current) return;
    restoredFromLocalRef.current = true;

    const looksFresh =
      serverState.logs.length === 0 &&
      serverState.userbotStatus === 'disconnected' &&
      serverState.persona.displayName === 'Akkaunt Egasi';

    if (!looksFresh) return;

    try {
      const raw = localStorage.getItem(CONFIG_BACKUP_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as {
        persona?: PersonaConfig;
        userbotSettings?: UserbotSettings;
        groupModeration?: GroupModerationConfig;
      };
      const tasks: Promise<unknown>[] = [];
      if (saved.persona) tasks.push(api.updatePersona(saved.persona));
      if (saved.userbotSettings) tasks.push(api.updateUserbotSettings(saved.userbotSettings));
      if (saved.groupModeration) tasks.push(api.updateGroupModeration(saved.groupModeration));
      if (tasks.length > 0) {
        await Promise.all(tasks);
        const updated = await api.getState();
        setState(updated);
      }
    } catch {
      // ignore invalid local backup
    }
  }, []);

  const refreshState = useCallback(async () => {
    try {
      const next = await api.getState();
      setState(next);
      setLoadError('');
      void restoreConfigIfFreshServer(next);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Server bilan bog‘lanib bo‘lmadi');
    }
  }, [restoreConfigIfFreshServer]);

  useEffect(() => {
    if (!state) return;
    const isFreshDefault =
      state.logs.length === 0 &&
      state.userbotStatus === 'disconnected' &&
      state.persona.displayName === 'Akkaunt Egasi';
    if (isFreshDefault && !restoredFromLocalRef.current) return;

    try {
      localStorage.setItem(
        CONFIG_BACKUP_KEY,
        JSON.stringify({
          persona: state.persona,
          userbotSettings: state.userbotSettings,
          groupModeration: state.groupModeration,
        }),
      );
    } catch {
      // ignore storage quota error
    }
  }, [state]);

  useEffect(() => {
    void refreshState();

    const evtSource = new EventSource('/api/events');
    evtSource.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data) as
          | { type: 'state'; state: PublicAppState }
          | { type: 'log'; entry: LogEntry; stats: PublicAppState['stats'] };

        if (parsed.type === 'state') {
          setState(parsed.state);
        } else if (parsed.type === 'log') {
          setState((prev) => {
            if (!prev) return prev;
            const exists = prev.logs.some((l) => l.id === parsed.entry.id);
            const logs = exists ? prev.logs : [parsed.entry, ...prev.logs].slice(0, 200);
            return { ...prev, logs, stats: parsed.stats };
          });
        }
      } catch {
        // ignore malformed SSE packet
      }
    };

    const heartbeat = setInterval(() => {
      void api.pingHealth().catch(() => {});
    }, 45_000);

    return () => {
      clearInterval(heartbeat);
      evtSource.close();
    };
  }, [refreshState]);

  const handleToggleUserbot = async (enabled: boolean) => {
    await api.updateUserbotSettings({ enabled });
    await refreshState();
  };

  const handleToggleGroupMod = async (enabled: boolean) => {
    await api.updateGroupModeration({ enabled });
    await refreshState();
  };

  const currentTabInfo = TAB_TITLES[activeTab];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-r border-slate-200">
        <div className="h-16 px-6 flex items-center border-b border-slate-200">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className="text-lg font-bold tracking-tight text-slate-900 font-display whitespace-nowrap shrink-0"
          >
            TeleTwin AI
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Connection Summary Footer inside Sidebar */}
        {state && (
          <div className="p-4 border-t border-slate-200 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">Shaxsiy akkaunt</span>
              <span
                className={`font-medium ${
                  state.userbotStatus === 'connected' ? 'text-emerald-700' : 'text-slate-600'
                }`}
              >
                {state.userbotStatus === 'connected' ? 'Ulangan' : 'Uzilgan'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500">Telegram Bot</span>
              <span
                className={`font-medium ${
                  state.botStatus === 'connected' ? 'text-emerald-700' : 'text-slate-600'
                }`}
              >
                {state.botStatus === 'connected' ? 'Faol' : 'Uzilgan'}
              </span>
            </div>
          </div>
        )}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[80vw] bg-white h-full border-r border-slate-200 flex flex-col">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <span className="text-lg font-bold tracking-tight text-slate-900 font-display">
                TeleTwin AI
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Menyuni yopish"
                className="p-2 text-slate-500 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Header */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Menyuni ochish"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-900 truncate font-display">
                {currentTabInfo.breadcrumb}
              </div>
              <div className="hidden sm:block text-xs text-slate-500 truncate">
                {currentTabInfo.subtitle}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('persona')}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
            >
              Muloqotni sinash
            </button>
          </div>
        </header>

        {/* Viewport */}
        <main className="flex-1 p-4 sm:p-8">
          <div className="max-w-6xl mx-auto">
            {loadError ? (
              <div className="bg-white border border-red-200 rounded-xl p-6 text-sm text-red-800 flex items-center justify-between gap-4">
                <span>{loadError}</span>
                <button
                  type="button"
                  onClick={() => void refreshState()}
                  className="px-4 py-2 text-xs font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 whitespace-nowrap"
                >
                  Qayta urinish
                </button>
              </div>
            ) : !state ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
                <Activity className="w-6 h-6 text-slate-400 mx-auto animate-pulse" />
                <div className="text-sm font-medium text-slate-700">
                  Boshqaruv paneli yuklanmoqda...
                </div>
              </div>
            ) : activeTab === 'overview' ? (
              <OverviewPanel
                state={state}
                onNavigate={setActiveTab}
                onToggleUserbot={handleToggleUserbot}
                onToggleGroupMod={handleToggleGroupMod}
              />
            ) : activeTab === 'account' ? (
              <PersonalAccountPanel state={state} onRefreshState={refreshState} />
            ) : activeTab === 'persona' ? (
              <PersonaTwinPanel
                persona={state.persona}
                onSaved={(persona) =>
                  setState((prev) => (prev ? { ...prev, persona } : prev))
                }
              />
            ) : activeTab === 'groups' ? (
              <GroupManagementPanel state={state} onRefreshState={refreshState} />
            ) : (
              <LogsPanel
                logs={state.logs}
                onCleared={() => setState((prev) => (prev ? { ...prev, logs: [] } : prev))}
              />
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
