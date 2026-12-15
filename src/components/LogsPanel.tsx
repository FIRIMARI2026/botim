import React, { useMemo, useState } from 'react';
import { Search, Trash2 } from 'lucide-react';
import { api } from '../api';
import type { LogAction, LogEntry, LogSource } from '../types';

interface LogsPanelProps {
  logs: LogEntry[];
  onCleared: () => void;
}

const ACTION_TEXT: Record<LogAction, { label: string; cls: string }> = {
  replied: { label: 'Javob berildi', cls: 'text-emerald-700' },
  ignored: { label: 'Eʼtiborsiz', cls: 'text-slate-500' },
  deleted_spam: { label: 'Spam o‘chirildi', cls: 'text-red-700' },
  warned: { label: 'Ogohlantirildi', cls: 'text-amber-700' },
  muted: { label: 'Cheklandi', cls: 'text-red-700' },
  welcomed: { label: 'Kutib olindi', cls: 'text-blue-700' },
  command: { label: 'Buyruq', cls: 'text-slate-700' },
  error: { label: 'Xatolik', cls: 'text-red-700' },
};

const SOURCE_TEXT: Record<LogSource, string> = {
  userbot: 'Shaxsiy akkaunt',
  bot: 'Bot',
  simulator: 'Sinov',
};

export const LogsPanel: React.FC<LogsPanelProps> = ({ logs, onCleared }) => {
  const [query, setQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'all' | LogSource>('all');
  const [clearing, setClearing] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((item) => {
      if (sourceFilter !== 'all' && item.source !== sourceFilter) return false;
      if (!q) return true;
      return (
        item.chatTitle.toLowerCase().includes(q) ||
        item.senderName.toLowerCase().includes(q) ||
        item.incomingText.toLowerCase().includes(q) ||
        (item.replyText ?? '').toLowerCase().includes(q)
      );
    });
  }, [logs, query, sourceFilter]);

  const handleClear = async () => {
    setClearing(true);
    try {
      await api.clearLogs();
      onCleared();
    } finally {
      setClearing(false);
    }
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[240px]">
          <div className="relative flex-1 max-w-xs min-w-[180px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Chat, ism yoki matn bo‘yicha qidirish..."
              className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                ['all', 'Barchasi'],
                ['userbot', 'Akkaunt'],
                ['bot', 'Bot'],
                ['simulator', 'Sinov'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setSourceFilter(val)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  sourceFilter === val
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={handleClear}
          disabled={clearing || logs.length === 0}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 disabled:opacity-40 transition-colors whitespace-nowrap"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Jurnalni tozalash
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="p-10 text-center text-xs text-slate-500">
          {logs.length === 0
            ? 'Hozircha yozuvlar mavjud emas.'
            : 'Qidiruv shartiga mos yozuv topilmadi.'}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-3 px-6">Vaqt</th>
                <th className="py-3 px-4">Manba</th>
                <th className="py-3 px-4">Chat / Yuboruvchi</th>
                <th className="py-3 px-4">Kelgan xabar</th>
                <th className="py-3 px-4">AI javobi / Izoh</th>
                <th className="py-3 px-6 text-right">Natija</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs align-top">
              {filtered.map((item) => {
                const act = ACTION_TEXT[item.action];
                return (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="py-3 px-6 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {new Date(item.timestamp).toLocaleString('uz-UZ', {
                        month: '2-digit',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                      {SOURCE_TEXT[item.source]}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{item.chatTitle}</div>
                      <div className="text-slate-500">{item.senderName}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-700 max-w-xs break-words">
                      {item.incomingText}
                    </td>
                    <td className="py-3 px-4 text-slate-700 max-w-sm break-words">
                      {item.replyText || item.reason || '—'}
                    </td>
                    <td className={`py-3 px-6 text-right font-medium whitespace-nowrap ${act.cls}`}>
                      {act.label}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
