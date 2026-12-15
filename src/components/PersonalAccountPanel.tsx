import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  LogOut,
  MonitorSmartphone,
  RefreshCw,
  Send,
  ShieldAlert,
  Smartphone,
  UserCheck,
} from 'lucide-react';
import { api } from '../api';
import type {
  PublicAppState,
  TelegramDialogSummary,
  TelegramSessionInfo,
  UserbotReplyMode,
  UserbotSettings,
} from '../types';

interface PersonalAccountPanelProps {
  state: PublicAppState;
  onRefreshState: () => Promise<void>;
}

const REPLY_MODES: { value: UserbotReplyMode; label: string; desc: string }[] = [
  {
    value: 'all-private',
    label: 'Barcha shaxsiy chatlar',
    desc: 'Qora ro‘yxatdagilardan tashqari barcha shaxsiy yozishmalarga avtomatik javob beradi.',
  },
  {
    value: 'whitelist-only',
    label: 'Faqat ruxsat etilganlar',
    desc: 'Faqat pastdagi Oq ro‘yxatga qo‘shilgan chatlar bilan muloqot qiladi.',
  },
  {
    value: 'mentions-and-private',
    label: 'Shaxsiy + guruhdagi murojaatlar',
    desc: 'Shaxsiy chatlarda va guruhlarda sizni @belgilashganda javob beradi.',
  },
];

export const PersonalAccountPanel: React.FC<PersonalAccountPanelProps> = ({
  state,
  onRefreshState,
}) => {
  const [apiId, setApiId] = useState('');
  const [apiHash, setApiHash] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('+998');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [loginMethod, setLoginMethod] = useState<'phone' | 'session'>('phone');
  const [sessionInput, setSessionInput] = useState('');

  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [exportedSecrets, setExportedSecrets] = useState<Record<string, string> | null>(null);
  const [copiedKey, setCopiedKey] = useState('');

  const [settings, setSettings] = useState<UserbotSettings>(state.userbotSettings);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsSaved, setSettingsSaved] = useState(false);

  const [whitelistInput, setWhitelistInput] = useState('');
  const [blacklistInput, setBlacklistInput] = useState('');

  const [dialogs, setDialogs] = useState<TelegramDialogSummary[]>([]);
  const [dialogsLoading, setDialogsLoading] = useState(false);
  const [sessions, setSessions] = useState<TelegramSessionInfo[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [terminatingHash, setTerminatingHash] = useState('');
  const [confirmTerminateAll, setConfirmTerminateAll] = useState(false);
  const [quickChatId, setQuickChatId] = useState('');
  const [quickMessage, setQuickMessage] = useState('');
  const [sendingQuick, setSendingQuick] = useState(false);

  useEffect(() => {
    setSettings(state.userbotSettings);
  }, [state.userbotSettings]);

  const loadDialogs = async () => {
    if (state.userbotStatus !== 'connected') return;
    setDialogsLoading(true);
    try {
      const res = await api.getUserbotDialogs();
      setDialogs(res.dialogs);
    } catch {
      // ignore if disconnected
    } finally {
      setDialogsLoading(false);
    }
  };

  const loadSessions = async () => {
    if (state.userbotStatus !== 'connected') return;
    setSessionsLoading(true);
    try {
      const res = await api.getUserbotSessions();
      setSessions(res.sessions);
    } catch {
      // ignore if disconnected
    } finally {
      setSessionsLoading(false);
    }
  };

  useEffect(() => {
    if (state.userbotStatus === 'connected') {
      void loadDialogs();
      void loadSessions();
    } else {
      setDialogs([]);
      setSessions([]);
      setConfirmTerminateAll(false);
    }
  }, [state.userbotStatus]);

  const handleStartLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthNotice('');

    const parsedId = Number(apiId.trim());
    if (!Number.isInteger(parsedId) || parsedId <= 0 || parsedId > 2147483647) {
      setAuthError(
        "API ID noto'g'ri: my.telegram.org saytidagi 'App api_id' 1 dan 2147483647 gacha bo'lgan 7–9 xonali son bo'lishi kerak. Kiritilgan raqamni tekshiring.",
      );
      return;
    }

    setAuthLoading(true);
    try {
      await api.startUserbotLogin({
        apiId: parsedId,
        apiHash: apiHash.trim(),
        phoneNumber: phoneNumber.trim(),
      });
      setAuthNotice('Telegram ilovangizga yoki SMS orqali tasdiqlash kodi yuborildi.');
      await onRefreshState();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Kirishda xatolik yuz berdi');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      await api.verifyUserbotCode(code.trim());
      setCode('');
      await onRefreshState();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Kod noto‘g‘ri');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleVerifyPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      await api.verifyUserbotPassword(password);
      setPassword('');
      await onRefreshState();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : '2FA parol noto‘g‘ri');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleDisconnect = async (clearSession: boolean, revokeRemote = false) => {
    setAuthLoading(true);
    try {
      await api.disconnectUserbot(clearSession, revokeRemote);
      setExportedSecrets(null);
      await onRefreshState();
    } finally {
      setAuthLoading(false);
    }
  };

  const handleTerminateSession = async (hash: string) => {
    setAuthError('');
    setTerminatingHash(hash);
    try {
      const res = await api.terminateUserbotSession(hash);
      setSessions(res.sessions);
      setAuthNotice('Tanlangan eski sessiya Telegramdan chiqarib yuborildi.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sessiyani chiqarib bo‘lmadi');
    } finally {
      setTerminatingHash('');
    }
  };

  const handleTerminateAllOthers = async () => {
    setAuthError('');
    setTerminatingHash('__ALL__');
    try {
      const res = await api.terminateOtherUserbotSessions();
      setSessions(res.sessions);
      setConfirmTerminateAll(false);
      setAuthNotice('Joriy sessiyadan tashqari barcha oldingi ulanishlar chiqarib yuborildi.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sessiyalarni chiqarib bo‘lmadi');
    } finally {
      setTerminatingHash('');
    }
  };

  const handleConnectWithSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthNotice('');
    const parsedId = Number(apiId.trim());
    if (!Number.isInteger(parsedId) || parsedId <= 0 || parsedId > 2147483647) {
      setAuthError(
        "API ID noto'g'ri: 1 dan 2147483647 gacha bo'lgan son bo'lishi kerak.",
      );
      return;
    }
    setAuthLoading(true);
    try {
      await api.connectUserbotSession({
        apiId: parsedId,
        apiHash: apiHash.trim(),
        sessionString: sessionInput.trim(),
      });
      setSessionInput('');
      await onRefreshState();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Session ulanmadi');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRevealSecrets = async () => {
    setAuthError('');
    try {
      const data = await api.exportUserbotSecrets();
      setExportedSecrets(data);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Kalitlarni olishda xatolik');
    }
  };

  const copySecretValue = async (key: string, val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(''), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleSaveSettings = async (nextSettings?: UserbotSettings) => {
    const payload = nextSettings ?? settings;
    setSavingSettings(true);
    setSettingsSaved(false);
    try {
      await api.updateUserbotSettings(payload);
      setSettingsSaved(true);
      setTimeout(() => setSettingsSaved(false), 2000);
    } finally {
      setSavingSettings(false);
    }
  };

  const addWhitelist = (value: string) => {
    const clean = value.trim();
    if (!clean || settings.whitelistedChats.includes(clean)) return;
    const next = { ...settings, whitelistedChats: [...settings.whitelistedChats, clean] };
    setSettings(next);
    setWhitelistInput('');
    void handleSaveSettings(next);
  };

  const removeWhitelist = (value: string) => {
    const next = {
      ...settings,
      whitelistedChats: settings.whitelistedChats.filter((x) => x !== value),
    };
    setSettings(next);
    void handleSaveSettings(next);
  };

  const addBlacklist = (value: string) => {
    const clean = value.trim();
    if (!clean || settings.blacklistedChats.includes(clean)) return;
    const next = { ...settings, blacklistedChats: [...settings.blacklistedChats, clean] };
    setSettings(next);
    setBlacklistInput('');
    void handleSaveSettings(next);
  };

  const removeBlacklist = (value: string) => {
    const next = {
      ...settings,
      blacklistedChats: settings.blacklistedChats.filter((x) => x !== value),
    };
    setSettings(next);
    void handleSaveSettings(next);
  };

  const handleQuickSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickChatId || !quickMessage.trim()) return;
    setSendingQuick(true);
    try {
      await api.sendUserbotMessage(quickChatId, quickMessage.trim());
      setQuickMessage('');
      setAuthNotice('Xabar shaxsiy akkauntingizdan yuborildi.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Xabar yuborilmadi');
    } finally {
      setSendingQuick(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Telegram Account Auth & Connection (5 cols) */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Shaxsiy Telegram ulanishi</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Akkauntingizni doimiy boshqarish uchun MTProto sessiyasini ulang
              </p>
            </div>
            <span
              className={`text-xs font-medium whitespace-nowrap ${
                state.userbotStatus === 'connected'
                  ? 'text-emerald-700'
                  : state.userbotStatus === 'error'
                    ? 'text-red-700'
                    : state.userbotStatus === 'awaiting_code' ||
                        state.userbotStatus === 'awaiting_password'
                      ? 'text-amber-700'
                      : 'text-slate-500'
              }`}
            >
              {state.userbotStatus === 'connected'
                ? 'Ulangan'
                : state.userbotStatus === 'awaiting_code'
                  ? 'Kod kutilmoqda'
                  : state.userbotStatus === 'awaiting_password'
                    ? '2FA parol'
                    : state.userbotStatus === 'connecting'
                      ? 'Ulanmoqda...'
                      : state.userbotStatus === 'error'
                        ? 'Xatolik'
                        : 'Uzilgan'}
            </span>
          </div>

          {(authError || state.userbotError) && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{authError || state.userbotError}</span>
            </div>
          )}

          {authNotice && (
            <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-800">
              {authNotice}
            </div>
          )}

          {state.userbotStatus === 'connected' && state.userbotAccount ? (
            <div className="space-y-4">
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <UserCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span>
                    {state.userbotAccount.firstName} {state.userbotAccount.lastName || ''}
                  </span>
                </div>
                <div className="text-xs text-slate-600 font-mono tabular-nums">
                  {state.userbotAccount.username ? `@${state.userbotAccount.username} · ` : ''}
                  {state.userbotAccount.maskedPhone} · ID: {state.userbotAccount.id}
                </div>
                <p className="text-xs text-slate-500 pt-1">
                  Jonli kuzatuv va avtomatik qayta ulanish yoqilgan.
                </p>
              </div>

              <div className="p-4 bg-blue-50/60 border border-blue-200 rounded-lg space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900">
                    Server o‘chib yonsa ham chiqib ketmaslik
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      exportedSecrets ? setExportedSecrets(null) : void handleRevealSecrets()
                    }
                    className="text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap"
                  >
                    {exportedSecrets ? 'Yashirish' : 'Secrets uchun olish'}
                  </button>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Preview server uzoq tanaffusdan so‘ng qayta ishga tushganda vaqtinchalik fayllar
                  o‘chadi. Quyidagi 3 ta qiymatni AI Studio <b>Settings &gt; Secrets</b> bo‘limiga
                  bir marta qo‘shsangiz, tizim har safar SMS kodsiz avtomatik ulanadi.
                </p>

                {exportedSecrets && (
                  <div className="space-y-2 pt-1">
                    {(['TELEGRAM_API_ID', 'TELEGRAM_API_HASH', 'TELEGRAM_SESSION'] as const).map(
                      (k) => (
                        <div
                          key={k}
                          className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-md px-2.5 py-1.5"
                        >
                          <div className="min-w-0">
                            <div className="text-[11px] font-semibold font-mono text-slate-800">
                              {k}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 truncate">
                              {exportedSecrets[k]}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void copySecretValue(k, exportedSecrets[k])}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded whitespace-nowrap shrink-0"
                          >
                            {copiedKey === k ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-700" />
                                Nusxalandi
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                Nusxalash
                              </>
                            )}
                          </button>
                        </div>
                      ),
                    )}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => void handleDisconnect(false, false)}
                  disabled={authLoading}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap"
                >
                  Vaqtincha to‘xtatish
                </button>
                <button
                  type="button"
                  onClick={() => void handleDisconnect(true, true)}
                  disabled={authLoading}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-red-700 bg-red-50 rounded-lg hover:bg-red-100 transition-colors whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Akkauntdan chiqish (Log out)
                </button>
              </div>
            </div>
          ) : state.userbotStatus === 'awaiting_code' ? (
            <form onSubmit={handleVerifyCode} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Telegram tasdiqlash kodi
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="12345"
                    required
                    className="w-full pl-9 pr-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>
                <p className="text-xs text-slate-500 mt-1.5">
                  Telegram ilovangizdagi rasmiy «Telegram» chatiga kelgan 5 xonali kodni kiriting.
                </p>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  disabled={authLoading}
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  {authLoading ? 'Tekshirilmoqda...' : 'Kodni tasdiqlash'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleDisconnect(false)}
                  className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                >
                  Bekor qilish
                </button>
              </div>
            </form>
          ) : state.userbotStatus === 'awaiting_password' ? (
            <form onSubmit={handleVerifyPassword} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Ikki bosqichli himoya (2FA) paroli
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Bulutli parolingiz"
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  disabled={authLoading}
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  {authLoading ? 'Kirilmoqda...' : 'Parol bilan kirish'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleDisconnect(false)}
                  className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                >
                  Bekor qilish
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => setLoginMethod('phone')}
                  className={`flex-1 py-1.5 px-3 rounded-md font-medium transition-colors ${
                    loginMethod === 'phone'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Telefon + SMS kod
                </button>
                <button
                  type="button"
                  onClick={() => setLoginMethod('session')}
                  className={`flex-1 py-1.5 px-3 rounded-md font-medium transition-colors ${
                    loginMethod === 'session'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Tayyor Session String
                </button>
              </div>

              {loginMethod === 'phone' ? (
                <form onSubmit={handleStartLogin} className="space-y-4">
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600 leading-relaxed">
                    API ID va API Hash ni olish uchun{' '}
                    <span className="font-mono text-slate-900">my.telegram.org</span> saytiga
                    kirib, «API development tools» bo‘limidan ilova yarating. Maʼlumotlar faqat
                    serverda saqlanadi.
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        API ID (App api_id)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={apiId}
                        onChange={(e) => setApiId(e.target.value.replace(/\D/g, ''))}
                        placeholder="Masalan: 24918201"
                        required
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                      />
                      <p className="mt-1 text-[11px] text-slate-500">
                        Odatda 7–9 xonali son (2147483647 dan kichik)
                      </p>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Telefon raqam
                      </label>
                      <div className="relative">
                        <Smartphone className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                        <input
                          type="tel"
                          value={phoneNumber}
                          onChange={(e) => setPhoneNumber(e.target.value)}
                          placeholder="+998901234567"
                          required
                          className="w-full pl-9 pr-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">API Hash</label>
                    <input
                      type="password"
                      value={apiHash}
                      onChange={(e) => setApiHash(e.target.value)}
                      placeholder="32 belgili maxfiy hash"
                      required
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={authLoading}
                    className="w-full px-4 py-2.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap"
                  >
                    {authLoading ? 'Kod yuborilmoqda...' : 'Tasdiqlash kodini yuborish'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleConnectWithSession} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        API ID
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={apiId}
                        onChange={(e) => setApiId(e.target.value.replace(/\D/g, ''))}
                        placeholder="24918201"
                        required
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        API Hash
                      </label>
                      <input
                        type="password"
                        value={apiHash}
                        onChange={(e) => setApiHash(e.target.value)}
                        placeholder="32 belgili hash"
                        required
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      TELEGRAM_SESSION (Session String)
                    </label>
                    <textarea
                      rows={3}
                      value={sessionInput}
                      onChange={(e) => setSessionInput(e.target.value)}
                      placeholder="1BVtsOH..."
                      required
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={authLoading}
                    className="w-full px-4 py-2.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap"
                  >
                    {authLoading ? 'Ulanmoqda...' : 'Sessiya bilan darhol ulanish'}
                  </button>
                </form>
              )}

              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 leading-relaxed">
                <b>«Tokyo, Japan» xabari haqida:</b> Ushbu tizim serveri Tokioda joylashgani uchun
                Telegramda «Tokyo, Japan» bo‘lib ko‘rinadi. Eski ulanishlarni paneldan chiqarib
                yuborish uchun avval bu yerdan shaxsiy akkauntingizni ulang — shundan so‘ng pastda
                faol qurilmalar ro‘yxati ochiladi. (Eslatma: Telegram xavfsizlik qoidasiga ko‘ra,
                yangi kirilgan sessiya 24 soat ichida eski qurilmalarni o‘chirishiga cheklov qo‘yishi
                mumkin — shunday holatda Telegram ilovasidagi «Sozlamalar &gt; Qurilmalar»dan yopib
                turish kifoya.)
              </div>
            </div>
          )}
        </section>

        {/* Right: Auto-reply Rules (7 cols) */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Doimiy boshqaruv va avto-javob qoidalari
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                AI qachon va kimlarga sizning nomingizdan javob berishini belgilang
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleSaveSettings()}
              disabled={savingSettings}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {settingsSaved ? <Check className="w-3.5 h-3.5" /> : null}
              {settingsSaved ? 'Saqlandi' : savingSettings ? 'Saqlanmoqda...' : 'Saqlash'}
            </button>
          </div>

          {/* Reply Mode */}
          <div className="space-y-2.5">
            <label className="block text-xs font-medium text-slate-700">Javob berish rejimi</label>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {REPLY_MODES.map((m) => {
                const active = settings.replyMode === m.value;
                return (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => setSettings({ ...settings, replyMode: m.value })}
                    className={`p-3.5 text-left rounded-lg border transition-colors ${
                      active
                        ? 'border-blue-600 bg-blue-50/50'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className="text-xs font-semibold text-slate-900">{m.label}</div>
                    <p className="mt-1 text-xs text-slate-500 leading-relaxed">{m.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Smart Human Safeguards */}
          <div className="divide-y divide-slate-200 border-t border-b border-slate-200">
            <label className="py-3.5 flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-sm font-medium text-slate-900">
                  Faqat band/offline bo‘lsam javob berish
                </div>
                <div className="text-xs text-slate-500">
                  Agar o‘zingiz oxirgi {settings.offlineMinutesThreshold} daqiqada yozgan bo‘lsangiz,
                  AI aralashmaydi
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.offlineOnlyMode}
                onChange={(e) => setSettings({ ...settings, offlineOnlyMode: e.target.checked })}
                className="h-4 w-4 accent-blue-600 rounded"
              />
            </label>

            <label className="py-3.5 flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-sm font-medium text-slate-900">
                  Guruhlarda @mention yoki reply bo‘lganda javob berish
                </div>
                <div className="text-xs text-slate-500">
                  Sizning ismingiz/username belgilanganda tabiiy javob qaytaradi
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.replyInGroupsWhenMentioned}
                onChange={(e) =>
                  setSettings({ ...settings, replyInGroupsWhenMentioned: e.target.checked })
                }
                className="h-4 w-4 accent-blue-600 rounded"
              />
            </label>

            <label className="py-3.5 flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-sm font-medium text-slate-900">
                  «Yozmoqda...» (typing) indikatorini ko‘rsatish
                </div>
                <div className="text-xs text-slate-500">
                  Javob yuborishdan oldin xuddi odam yozayotgandek belgi ko‘rsatadi
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.showTypingIndicator}
                onChange={(e) =>
                  setSettings({ ...settings, showTypingIndicator: e.target.checked })
                }
                className="h-4 w-4 accent-blue-600 rounded"
              />
            </label>

            <label className="py-3.5 flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <div className="text-sm font-medium text-slate-900">
                  Xabarlarni o‘qilgan deb belgilash
                </div>
                <div className="text-xs text-slate-500">
                  Javob berilgan chatdagi o‘qilmagan xabarlarni avtomatik o‘qiydi
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.markAsRead}
                onChange={(e) => setSettings({ ...settings, markAsRead: e.target.checked })}
                className="h-4 w-4 accent-blue-600 rounded"
              />
            </label>
          </div>

          {/* Whitelist & Blacklist */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Oq ro‘yxat (Whitelist @username yoki ID)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={whitelistInput}
                  onChange={(e) => setWhitelistInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addWhitelist(whitelistInput);
                    }
                  }}
                  placeholder="@ali_uz"
                  className="flex-1 min-w-0 px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
                <button
                  type="button"
                  onClick={() => addWhitelist(whitelistInput)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 whitespace-nowrap"
                >
                  Qo‘shish
                </button>
              </div>
              <div className="mt-2 space-y-1">
                {settings.whitelistedChats.length === 0 ? (
                  <p className="text-xs text-slate-400">Hozircha bo‘sh</p>
                ) : (
                  settings.whitelistedChats.map((item) => (
                    <div
                      key={item}
                      className="flex items-center justify-between text-xs py-1 px-2 bg-slate-50 rounded"
                    >
                      <span className="font-mono text-slate-700 truncate">{item}</span>
                      <button
                        type="button"
                        onClick={() => removeWhitelist(item)}
                        className="text-slate-400 hover:text-red-600 ml-2"
                      >
                        O‘chirish
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Qora ro‘yxat (AI javob bermaydiganlar)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={blacklistInput}
                  onChange={(e) => setBlacklistInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addBlacklist(blacklistInput);
                    }
                  }}
                  placeholder="@boss yoki ID"
                  className="flex-1 min-w-0 px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
                <button
                  type="button"
                  onClick={() => addBlacklist(blacklistInput)}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 whitespace-nowrap"
                >
                  Qo‘shish
                </button>
              </div>
              <div className="mt-2 space-y-1">
                {settings.blacklistedChats.length === 0 ? (
                  <p className="text-xs text-slate-400">Hozircha bo‘sh</p>
                ) : (
                  settings.blacklistedChats.map((item) => (
                    <div
                      key={item}
                      className="flex items-center justify-between text-xs py-1 px-2 bg-slate-50 rounded"
                    >
                      <span className="font-mono text-slate-700 truncate">{item}</span>
                      <button
                        type="button"
                        onClick={() => removeBlacklist(item)}
                        className="text-slate-400 hover:text-red-600 ml-2"
                      >
                        O‘chirish
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Connected Dialogs & Quick Manual Send */}
      {state.userbotStatus === 'connected' && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Akkauntingizdagi so‘nggi chatlar
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Chatlarni oq/qora ro‘yxatga qo‘shing yoki to‘g‘ridan-to‘g‘ri xabar yuboring
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadDialogs()}
              disabled={dialogsLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${dialogsLoading ? 'animate-spin' : ''}`} />
              Yangilash
            </button>
          </div>

          {quickChatId && (
            <form
              onSubmit={handleQuickSend}
              className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-3"
            >
              <span className="text-xs font-medium text-slate-700 font-mono">
                Chat: {quickChatId}
              </span>
              <input
                type="text"
                value={quickMessage}
                onChange={(e) => setQuickMessage(e.target.value)}
                placeholder="Akkauntingiz nomidan yuboriladigan xabar..."
                className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
              <button
                type="submit"
                disabled={sendingQuick}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                Yuborish
              </button>
              <button
                type="button"
                onClick={() => setQuickChatId('')}
                className="text-xs text-slate-500 hover:text-slate-800"
              >
                Yopish
              </button>
            </form>
          )}

          {dialogs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              {dialogsLoading ? 'Chatlar yuklanmoqda...' : 'Chatlar topilmadi.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="py-3 px-6">Chat nomi</th>
                    <th className="py-3 px-4">Turi</th>
                    <th className="py-3 px-4">Oxirgi xabar</th>
                    <th className="py-3 px-6 text-right">Boshqaruv</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {dialogs.map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50">
                      <td className="py-3 px-6">
                        <div className="font-medium text-slate-900">{d.title}</div>
                        <div className="text-slate-500 font-mono tabular-nums">
                          {d.username ? `@${d.username} · ` : ''}
                          {d.id}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {d.type === 'private' ? 'Shaxsiy' : d.type === 'group' ? 'Guruh' : 'Kanal'}
                      </td>
                      <td className="py-3 px-4 text-slate-600 max-w-xs truncate">
                        {d.lastMessage || '—'}
                      </td>
                      <td className="py-3 px-6 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => addWhitelist(d.username ? `@${d.username}` : d.id)}
                          className="text-blue-600 hover:text-blue-800 font-medium"
                        >
                          + Ruxsat
                        </button>
                        <button
                          type="button"
                          onClick={() => addBlacklist(d.username ? `@${d.username}` : d.id)}
                          className="text-slate-600 hover:text-red-700 font-medium"
                        >
                          Bloklash
                        </button>
                        <button
                          type="button"
                          onClick={() => setQuickChatId(d.id)}
                          className="text-slate-800 hover:text-blue-600 font-medium"
                        >
                          Yozish
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
      {/* Active & Previously Connected Telegram Sessions */}
      {state.userbotStatus === 'connected' && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <MonitorSmartphone className="w-5 h-5 text-slate-500 mt-0.5 shrink-0" />
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Oldin ulangan qurilmalar va faol sessiyalar
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Akkauntingizga ulangan eski serverlar yoki boshqa qurilmalarni shu yerdan chiqarib
                  yuboring
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void loadSessions()}
                disabled={sessionsLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${sessionsLoading ? 'animate-spin' : ''}`} />
                Yangilash
              </button>
              {sessions.some((s) => !s.current) &&
                (!confirmTerminateAll ? (
                  <button
                    type="button"
                    onClick={() => setConfirmTerminateAll(true)}
                    disabled={terminatingHash !== ''}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 rounded-lg hover:bg-red-100 transition-colors whitespace-nowrap"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Boshqa barchasini chiqarish
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleTerminateAllOthers()}
                      disabled={terminatingHash !== ''}
                      className="px-3 py-1.5 text-xs font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-50 whitespace-nowrap"
                    >
                      {terminatingHash === '__ALL__' ? 'Chiqarilmoqda...' : 'Ha, barchasini chiqarish'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmTerminateAll(false)}
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap"
                    >
                      Bekor qilish
                    </button>
                  </div>
                ))}
            </div>
          </div>

          {sessions.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              {sessionsLoading ? 'Faol sessiyalar yuklanmoqda...' : 'Sessiyalar topilmadi.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {sessions.map((s) => (
                <div
                  key={s.hash}
                  className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-slate-900">
                        {s.appName} {s.appVersion}
                      </span>
                      <span className="text-xs text-slate-500">· {s.deviceModel}</span>
                      {s.current && (
                        <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                          Joriy sessiya
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 font-mono tabular-nums">
                      {[s.platform, s.systemVersion].filter(Boolean).join(' ')}
                      {s.country ? ` · ${s.country}` : ''}
                      {s.ip ? ` (${s.ip})` : ''}
                      {s.dateActive
                        ? ` · Oxirgi faollik: ${new Date(s.dateActive).toLocaleString('uz-UZ')}`
                        : ''}
                    </div>
                  </div>
                  {!s.current && (
                    <button
                      type="button"
                      onClick={() => void handleTerminateSession(s.hash)}
                      disabled={terminatingHash !== ''}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 rounded-lg hover:bg-red-100 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      {terminatingHash === s.hash ? 'Chiqarilmoqda...' : 'Chiqarish'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
