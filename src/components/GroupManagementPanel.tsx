import React, { useEffect, useState } from 'react';
import { Bot, Check, LogOut, Megaphone, ShieldAlert, Users } from 'lucide-react';
import { api } from '../api';
import type { GroupModerationConfig, PublicAppState } from '../types';

interface GroupManagementPanelProps {
  state: PublicAppState;
  onRefreshState: () => Promise<void>;
}

export const GroupManagementPanel: React.FC<GroupManagementPanelProps> = ({
  state,
  onRefreshState,
}) => {
  const [token, setToken] = useState('');
  const [botLoading, setBotLoading] = useState(false);
  const [botError, setBotError] = useState('');

  const [mod, setMod] = useState<GroupModerationConfig>(state.groupModeration);
  const [savingMod, setSavingMod] = useState(false);
  const [modSaved, setModSaved] = useState(false);

  const [bannedWordInput, setBannedWordInput] = useState('');

  const [announceChatId, setAnnounceChatId] = useState('');
  const [announceText, setAnnounceText] = useState('');
  const [announceSending, setAnnounceSending] = useState(false);
  const [announceNotice, setAnnounceNotice] = useState('');

  useEffect(() => {
    setMod(state.groupModeration);
  }, [state.groupModeration]);

  const handleConnectBot = async (e: React.FormEvent) => {
    e.preventDefault();
    setBotError('');
    setBotLoading(true);
    try {
      await api.connectBot(token.trim());
      setToken('');
      await onRefreshState();
    } catch (err) {
      setBotError(err instanceof Error ? err.message : 'Bot ulanmadi');
    } finally {
      setBotLoading(false);
    }
  };

  const handleDisconnectBot = async (clearCredentials: boolean) => {
    setBotLoading(true);
    try {
      await api.disconnectBot(clearCredentials);
      await onRefreshState();
    } finally {
      setBotLoading(false);
    }
  };

  const handleSaveMod = async (nextMod?: GroupModerationConfig) => {
    const payload = nextMod ?? mod;
    setSavingMod(true);
    setModSaved(false);
    try {
      await api.updateGroupModeration(payload);
      setModSaved(true);
      setTimeout(() => setModSaved(false), 2000);
    } finally {
      setSavingMod(false);
    }
  };

  const addBannedWord = () => {
    const clean = bannedWordInput.trim().toLowerCase();
    if (!clean || mod.bannedWords.includes(clean)) return;
    const next = { ...mod, bannedWords: [...mod.bannedWords, clean] };
    setMod(next);
    setBannedWordInput('');
    void handleSaveMod(next);
  };

  const handleToggleGroup = async (chatId: string, active: boolean) => {
    await api.toggleGroupModeration(chatId, active);
    await onRefreshState();
  };

  const handleSendAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!announceChatId || !announceText.trim()) return;
    setAnnounceSending(true);
    setAnnounceNotice('');
    try {
      await api.announceInGroup(announceChatId, announceText.trim());
      setAnnounceText('');
      setAnnounceChatId('');
      setAnnounceNotice('Eʼlon guruhga muvaffaqiyatli yuborildi.');
    } catch (err) {
      setBotError(err instanceof Error ? err.message : 'Eʼlon yuborilmadi');
    } finally {
      setAnnounceSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Bot Connection (5 cols) */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Telegram Bot ulanishi</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Guruhlarni boshqarish va buyruqlarga javob berish uchun bot tokenini ulang
              </p>
            </div>
            <span
              className={`text-xs font-medium whitespace-nowrap ${
                state.botStatus === 'connected'
                  ? 'text-emerald-700'
                  : state.botStatus === 'error'
                    ? 'text-red-700'
                    : 'text-slate-500'
              }`}
            >
              {state.botStatus === 'connected'
                ? 'Faol'
                : state.botStatus === 'connecting'
                  ? 'Ulanmoqda...'
                  : state.botStatus === 'error'
                    ? 'Xatolik'
                    : 'Uzilgan'}
            </span>
          </div>

          {(botError || state.botError) && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{botError || state.botError}</span>
            </div>
          )}

          {announceNotice && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
              {announceNotice}
            </div>
          )}

          {state.botStatus === 'connected' && state.botAccount ? (
            <div className="space-y-4">
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Bot className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>{state.botAccount.firstName}</span>
                </div>
                <div className="text-xs text-slate-600 font-mono tabular-nums">
                  @{state.botAccount.username} · ID: {state.botAccount.id}
                </div>
                <p className="text-xs text-slate-500 pt-1">
                  Botni guruhingizga admin sifatida qo‘shing — xabar o‘chirish va foydalanuvchini
                  cheklash huquqlarini bering.
                </p>
              </div>

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => void handleDisconnectBot(false)}
                  disabled={botLoading}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap"
                >
                  To‘xtatish
                </button>
                <button
                  type="button"
                  onClick={() => void handleDisconnectBot(true)}
                  disabled={botLoading}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-red-700 bg-red-50 rounded-lg hover:bg-red-100 transition-colors whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Tokenni o‘chirish
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleConnectBot} className="space-y-4">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600 leading-relaxed">
                Telegramda <span className="font-mono text-slate-900">@BotFather</span> ga kiring,{' '}
                <span className="font-mono text-slate-900">/newbot</span> buyrug‘i bilan bot
                yarating va berilgan HTTP API tokenini shu yerga kiriting.
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Bot Token</label>
                <input
                  type="password"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="123456789:AAH..."
                  required
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <button
                type="submit"
                disabled={botLoading}
                className="w-full px-4 py-2.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                {botLoading ? 'Ulanmoqda...' : 'Botni ishga tushirish'}
              </button>
            </form>
          )}
        </section>

        {/* Right: Moderation Policy (7 cols) */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Guruh moderatsiyasi va tartib qoidalari
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Bot va admin bo‘lgan guruhlaringizda avtomatik nazorat
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleSaveMod()}
              disabled={savingMod}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {modSaved ? <Check className="w-3.5 h-3.5" /> : null}
              {modSaved ? 'Saqlandi' : savingMod ? 'Saqlanmoqda...' : 'Saqlash'}
            </button>
          </div>

          <div className="divide-y divide-slate-200 border-t border-b border-slate-200">
            <label className="py-3 flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-sm font-medium text-slate-900">
                  Anti-havola (reklama va t.me linklarni to‘sish)
                </div>
                <div className="text-xs text-slate-500">
                  Oddiy aʼzolar yuborgan havolalarni avtomatik o‘chiradi
                </div>
              </div>
              <input
                type="checkbox"
                checked={mod.antiLink}
                onChange={(e) => setMod({ ...mod, antiLink: e.target.checked })}
                className="h-4 w-4 accent-blue-600 rounded"
              />
            </label>

            <label className="py-3 flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-sm font-medium text-slate-900">
                  AI aqlli nazorat (firibgarlik, haqorat, yashirin spam)
                </div>
                <div className="text-xs text-slate-500">
                  Xabar mazmunini Gemini AI orqali tahlil qilib qoidabuzarlarni aniqlaydi
                </div>
              </div>
              <input
                type="checkbox"
                checked={mod.aiSmartModeration}
                onChange={(e) => setMod({ ...mod, aiSmartModeration: e.target.checked })}
                className="h-4 w-4 accent-blue-600 rounded"
              />
            </label>

            <label className="py-3 flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-sm font-medium text-slate-900">
                  Flood nazorati (ketma-ket spamni cheklash)
                </div>
                <div className="text-xs text-slate-500">
                  10 soniyada 6 tadan ko‘p xabar yozganlarni to‘xtatadi
                </div>
              </div>
              <input
                type="checkbox"
                checked={mod.antiSpamFlood}
                onChange={(e) => setMod({ ...mod, antiSpamFlood: e.target.checked })}
                className="h-4 w-4 accent-blue-600 rounded"
              />
            </label>

            <label className="py-3 flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-sm font-medium text-slate-900">
                  Yangi aʼzolarni kutib olish
                </div>
                <div className="text-xs text-slate-500">
                  Guruhga qo‘shilganlarga salomlashuv xabari yuboradi
                </div>
              </div>
              <input
                type="checkbox"
                checked={mod.welcomeEnabled}
                onChange={(e) => setMod({ ...mod, welcomeEnabled: e.target.checked })}
                className="h-4 w-4 accent-blue-600 rounded"
              />
            </label>

            <label className="py-3 flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-sm font-medium text-slate-900">
                  Guruhda @bot belgilanganda yoki /savol yozilganda javob berish
                </div>
                <div className="text-xs text-slate-500">
                  Aʼzolar botga murojaat qilganda Gemini Search orqali maʼlumot topib javob beradi
                </div>
              </div>
              <input
                type="checkbox"
                checked={mod.botAutoReplyInGroups}
                onChange={(e) => setMod({ ...mod, botAutoReplyInGroups: e.target.checked })}
                className="h-4 w-4 accent-blue-600 rounded"
              />
            </label>

            <label className="py-3 flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-sm font-medium text-slate-900">
                  Guruhdagi har qanday savolga avtomatik javob berish
                </div>
                <div className="text-xs text-slate-500">
                  Guruh aʼzolari so‘roq (?) bilan savol berganda bot @mention siz ham javob qaytaradi
                </div>
              </div>
              <input
                type="checkbox"
                checked={mod.botAnswerAllGroupQuestions}
                onChange={(e) =>
                  setMod({ ...mod, botAnswerAllGroupQuestions: e.target.checked })
                }
                className="h-4 w-4 accent-blue-600 rounded"
              />
            </label>

            <label className="py-3 flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-sm font-medium text-slate-900">
                  Bot shaxsiy chatida xuddi sizdek va Gemini sifatida javob berishi
                </div>
                <div className="text-xs text-slate-500">
                  Botga shaxsan yozilgan har qanday savolga Google Search orqali javob beradi
                </div>
              </div>
              <input
                type="checkbox"
                checked={mod.botAutoReplyInPrivate}
                onChange={(e) => setMod({ ...mod, botAutoReplyInPrivate: e.target.checked })}
                className="h-4 w-4 accent-blue-600 rounded"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Necha ogohlantirishdan keyin 24s mute?
              </label>
              <input
                type="number"
                min={1}
                max={10}
                value={mod.warnBeforeMute}
                onChange={(e) => setMod({ ...mod, warnBeforeMute: Number(e.target.value) || 3 })}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Taqiqlangan so‘z qo‘shish
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={bannedWordInput}
                  onChange={(e) => setBannedWordInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addBannedWord();
                    }
                  }}
                  placeholder="Masalan: kazino"
                  className="flex-1 min-w-0 px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
                <button
                  type="button"
                  onClick={addBannedWord}
                  className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 whitespace-nowrap"
                >
                  Qo‘shish
                </button>
              </div>
            </div>
          </div>

          {mod.bannedWords.length > 0 && (
            <div className="flex flex-wrap gap-2 text-xs text-slate-600">
              {mod.bannedWords.map((w) => (
                <span key={w} className="inline-flex items-center gap-1.5 bg-slate-100 px-2.5 py-1 rounded">
                  <span>{w}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setMod({ ...mod, bannedWords: mod.bannedWords.filter((x) => x !== w) })
                    }
                    className="text-slate-400 hover:text-red-600"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Salomlashuv shabloni ({'{name}'}, {'{group}'})
              </label>
              <textarea
                rows={3}
                value={mod.welcomeTemplate}
                onChange={(e) => setMod({ ...mod, welcomeTemplate: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Guruh qoidalari (/qoida buyrug‘i)
              </label>
              <textarea
                rows={3}
                value={mod.groupRulesText}
                onChange={(e) => setMod({ ...mod, groupRulesText: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>
          </div>
        </section>
      </div>

      {/* Managed Groups Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Boshqarilayotgan guruhlar</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Bot yoki Shaxsiy Akkaunt faol bo‘lgan guruhlar avtomatik ro‘yxatga olinadi
            </p>
          </div>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            {state.groups.length} ta guruh
          </span>
        </div>

        {announceChatId && (
          <form
            onSubmit={handleSendAnnouncement}
            className="px-6 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-3"
          >
            <Megaphone className="w-4 h-4 text-blue-600 shrink-0" />
            <input
              type="text"
              value={announceText}
              onChange={(e) => setAnnounceText(e.target.value)}
              placeholder="Guruhga yuboriladigan eʼlon matni..."
              className="flex-1 min-w-[220px] px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            />
            <button
              type="submit"
              disabled={announceSending}
              className="px-4 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 whitespace-nowrap"
            >
              {announceSending ? 'Yuborilmoqda...' : 'Eʼlon yuborish'}
            </button>
            <button
              type="button"
              onClick={() => setAnnounceChatId('')}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              Bekor qilish
            </button>
          </form>
        )}

        {state.groups.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Users className="w-8 h-8 text-slate-300 mx-auto" />
            <div className="text-sm font-medium text-slate-900">Hozircha guruhlar aniqlanmadi</div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Telegram Botingizni biror guruhga qo‘shing va biror xabar yozing — guruh shu yerda
              avtomatik paydo bo‘ladi.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-3 px-6">Guruh nomi</th>
                  <th className="py-3 px-4">Manba</th>
                  <th className="py-3 px-4 text-right">Aʼzolar</th>
                  <th className="py-3 px-4 text-right">O‘chirilgan</th>
                  <th className="py-3 px-4 text-right">Ogohlantirish</th>
                  <th className="py-3 px-4">Holati</th>
                  <th className="py-3 px-6 text-right">Amallar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {state.groups.map((grp) => (
                  <tr key={grp.chatId} className="hover:bg-slate-50">
                    <td className="py-3 px-6">
                      <div className="font-medium text-slate-900">{grp.title}</div>
                      <div className="text-slate-500 font-mono tabular-nums">{grp.chatId}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      {grp.source === 'bot' ? 'Telegram Bot' : 'Shaxsiy akkaunt'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {grp.memberCount ?? '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {grp.deletedCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {grp.warningsCount}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`font-medium ${
                          grp.moderationActive ? 'text-emerald-700' : 'text-slate-500'
                        }`}
                      >
                        {grp.moderationActive ? 'Nazoratda' : 'To‘xtatilgan'}
                      </span>
                    </td>
                    <td className="py-3 px-6 text-right whitespace-nowrap space-x-3">
                      <button
                        type="button"
                        onClick={() => void handleToggleGroup(grp.chatId, !grp.moderationActive)}
                        className="text-blue-600 hover:text-blue-800 font-medium"
                      >
                        {grp.moderationActive ? 'To‘xtatish' : 'Yoqish'}
                      </button>
                      {grp.source === 'bot' && state.botStatus === 'connected' && (
                        <button
                          type="button"
                          onClick={() => setAnnounceChatId(grp.chatId)}
                          className="text-slate-700 hover:text-slate-900 font-medium"
                        >
                          Eʼlon yozish
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
