import React, { useState } from 'react';
import {
  ArrowUpRight,
  Bot,
  FileText,
  MessageSquare,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { api } from '../api';
import type { LogAction, LogEntry, PublicAppState } from '../types';

export type NavTab = 'overview' | 'account' | 'persona' | 'groups' | 'logs';

interface OverviewPanelProps {
  state: PublicAppState;
  onNavigate: (tab: NavTab) => void;
  onToggleUserbot: (enabled: boolean) => Promise<void>;
  onToggleGroupMod: (enabled: boolean) => Promise<void>;
}

const ACTION_LABELS: Record<LogAction, { label: string; toneClass: string }> = {
  replied: { label: 'Javob berildi', toneClass: 'text-emerald-700' },
  ignored: { label: 'Eʼtiborsiz', toneClass: 'text-slate-500' },
  deleted_spam: { label: 'Spam o‘chirildi', toneClass: 'text-red-700' },
  warned: { label: 'Ogohlantirildi', toneClass: 'text-amber-700' },
  muted: { label: 'Cheklandi (24s)', toneClass: 'text-red-700' },
  welcomed: { label: 'Kutib olindi', toneClass: 'text-blue-700' },
  command: { label: 'Buyruq', toneClass: 'text-slate-700' },
  error: { label: 'Xatolik', toneClass: 'text-red-700' },
};

const SOURCE_LABELS: Record<LogEntry['source'], string> = {
  userbot: 'Shaxsiy akkaunt',
  bot: 'Telegram Bot',
  simulator: 'Sinov',
};

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('uz-UZ', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '';
  }
}

export const OverviewPanel: React.FC<OverviewPanelProps> = ({
  state,
  onNavigate,
  onToggleUserbot,
  onToggleGroupMod,
}) => {
  const [digest, setDigest] = useState<string>('');
  const [digestLoading, setDigestLoading] = useState(false);
  const [digestError, setDigestError] = useState('');

  const handleGenerateDigest = async () => {
    setDigestLoading(true);
    setDigestError('');
    try {
      const res = await api.generateDigest();
      setDigest(res.digest);
    } catch (err) {
      setDigestError(err instanceof Error ? err.message : 'Hisobot tayyorlanmadi');
    } finally {
      setDigestLoading(false);
    }
  };

  const recentLogs = state.logs.slice(0, 8);

  return (
    <div className="space-y-6">
      {/* 4-Column Metric Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Jami AI javoblar</div>
          <div className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums font-display">
            {state.stats.totalReplies}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Akkaunt: {state.stats.userbotReplies} · Bot: {state.stats.botReplies}
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Guruh moderatsiyasi</div>
          <div className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums font-display">
            {state.stats.moderatedActions}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            O‘chirilgan spam va ogohlantirishlar
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Faol guruhlar</div>
          <div className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums font-display">
            {state.stats.activeGroupsCount}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Jami kuzatilayotgan: {state.groups.length} ta
          </div>
        </div>

        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">AI muloqot qiyofasi</div>
          <div className="mt-2 text-lg font-semibold text-slate-900 truncate font-display">
            {state.persona.displayName}
          </div>
          <div className="mt-1 text-xs text-slate-500 truncate">
            {state.persona.exampleDialogues.length} ta namuna · {state.persona.signaturePhrases.length} ta ibora
          </div>
        </div>
      </div>

      {/* Main 2-column grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Engines & Controls (5 cols) */}
        <div className="lg:col-span-5 space-y-6">
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Tizim boshqaruvi</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Shaxsiy akkaunt va guruh botini tezkor yoqish
                </p>
              </div>
            </div>

            <div className="divide-y divide-slate-200">
              {/* Personal Account Row */}
              <div className="py-4 first:pt-0 flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-slate-700 shrink-0" />
                    <span className="text-sm font-medium text-slate-900">Shaxsiy Akkaunt AI</span>
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {state.userbotStatus === 'connected' && state.userbotAccount ? (
                      <span className="text-emerald-700 font-medium">
                        Ulangan · {state.userbotAccount.firstName} ({state.userbotAccount.maskedPhone})
                      </span>
                    ) : state.userbotStatus === 'awaiting_code' ? (
                      <span className="text-amber-700 font-medium">Tasdiqlash kodi kutilmoqda</span>
                    ) : (
                      <span>Ulanmagan · MTProto sessiyasi talab etiladi</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('account')}
                    className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap"
                  >
                    Akkauntni sozlash
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={state.userbotSettings.enabled}
                  onClick={() => void onToggleUserbot(!state.userbotSettings.enabled)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                    state.userbotSettings.enabled ? 'bg-blue-600' : 'bg-slate-200'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
                      state.userbotSettings.enabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Group Bot Row */}
              <div className="py-4 last:pb-0 flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Bot className="w-4 h-4 text-slate-700 shrink-0" />
                    <span className="text-sm font-medium text-slate-900">Guruh Moderatori Bot</span>
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {state.botStatus === 'connected' && state.botAccount ? (
                      <span className="text-emerald-700 font-medium">
                        Faol · @{state.botAccount.username}
                      </span>
                    ) : (
                      <span>Ulanmagan · @BotFather tokenini kiriting</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('groups')}
                    className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap"
                  >
                    Guruhlar va bot sozlamasi
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={state.groupModeration.enabled}
                  onClick={() => void onToggleGroupMod(!state.groupModeration.enabled)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                    state.groupModeration.enabled ? 'bg-blue-600' : 'bg-slate-200'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
                      state.groupModeration.enabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>
          </section>

          {/* Daily AI Digest */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-slate-700 shrink-0" />
                <h2 className="text-base font-semibold text-slate-900">AI kunlik hisoboti</h2>
              </div>
              <button
                type="button"
                onClick={handleGenerateDigest}
                disabled={digestLoading}
                className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                {digestLoading ? 'Tahlil qilinmoqda...' : 'Hisobot olish'}
              </button>
            </div>

            {digestError && <p className="text-xs text-red-700">{digestError}</p>}

            {digest ? (
              <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">{digest}</p>
            ) : (
              <p className="text-xs text-slate-500 leading-relaxed">
                Akkauntingiz va guruhlardagi so‘nggi yozishmalar asosida qisqa xulosa olish uchun
                tugmani bosing.
              </p>
            )}
          </section>
        </div>

        {/* Right: Real-time Activity Feed (7 cols) */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Jonli harakatlar lentasi</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Kiruvchi xabarlar, AI javoblari va guruh nazorati natijalari
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('logs')}
              className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0"
            >
              Barchasini ko‘rish
            </button>
          </div>

          {recentLogs.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <MessageSquare className="w-8 h-8 text-slate-300 mx-auto" />
              <div className="text-sm font-medium text-slate-900">Hozircha harakatlar yo‘q</div>
              <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                Shaxsiy Telegram akkauntingizni ulang yoki «AI Qiyofa» bo‘limidagi muloqot
                sinovida AI qanday javob berishini tekshirib ko‘ring.
              </p>
              <div className="pt-2 flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('persona')}
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap"
                >
                  Muloqotni sinab ko‘rish
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('account')}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap"
                >
                  Telegramni ulash
                </button>
              </div>
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {recentLogs.map((log) => {
                const actionMeta = ACTION_LABELS[log.action];
                return (
                  <div key={log.id} className="px-6 py-4 hover:bg-slate-50/70 transition-colors">
                    <div className="flex items-center justify-between gap-4 text-xs text-slate-500">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-medium text-slate-800 truncate">{log.chatTitle}</span>
                        <span aria-hidden="true">·</span>
                        <span className="shrink-0">{SOURCE_LABELS[log.source]}</span>
                        <span aria-hidden="true">·</span>
                        <span className={`font-medium shrink-0 ${actionMeta.toneClass}`}>
                          {actionMeta.label}
                        </span>
                      </div>
                      <span className="font-mono tabular-nums shrink-0">{formatTime(log.timestamp)}</span>
                    </div>

                    <div className="mt-2 text-sm text-slate-700">
                      <span className="font-medium text-slate-900">{log.senderName}: </span>
                      <span>{log.incomingText}</span>
                    </div>

                    {log.replyText && (
                      <div className="mt-2 text-sm text-slate-900 bg-slate-50 rounded-lg px-3 py-2 space-y-1.5">
                        <div>
                          <span className="text-xs font-medium text-blue-700 mr-1.5">AI javobi:</span>
                          {log.replyText}
                        </div>
                        {log.sources && log.sources.length > 0 && (
                          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
                            <span>Manbalar:</span>
                            {log.sources
                              .filter(
                                (s) => s.uri.startsWith('https://') || s.uri.startsWith('http://'),
                              )
                              .map((s) => (
                                <a
                                  key={s.uri}
                                  href={s.uri}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="underline hover:text-blue-600 truncate max-w-[180px]"
                                >
                                  {s.title}
                                </a>
                              ))}
                          </div>
                        )}
                      </div>
                    )}

                    {log.reason && (
                      <div className="mt-1 text-xs text-slate-500 flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{log.reason}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
