import React, { useEffect, useState } from 'react';
import { Check, Plus, Send, Trash2 } from 'lucide-react';
import { api } from '../api';
import type {
  ChatTurn,
  EmojiUsage,
  LanguageStyle,
  PersonaConfig,
  ReplyLength,
  ToneStyle,
} from '../types';

interface PersonaTwinPanelProps {
  persona: PersonaConfig;
  onSaved: (updated: PersonaConfig) => void;
}

export const PersonaTwinPanel: React.FC<PersonaTwinPanelProps> = ({ persona, onSaved }) => {
  const [form, setForm] = useState<PersonaConfig>(persona);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const [phraseInput, setPhraseInput] = useState('');
  const [forbiddenInput, setForbiddenInput] = useState('');
  const [newIncoming, setNewIncoming] = useState('');
  const [newMyReply, setNewMyReply] = useState('');

  // Simulator state
  const [simSender, setSimSender] = useState('Do‘stim Sardor');
  const [simIsGroup, setSimIsGroup] = useState(false);
  const [simMode, setSimMode] = useState<'persona' | 'gemini'>('persona');
  const [simInput, setSimInput] = useState('');
  const [simMessages, setSimMessages] = useState<ChatTurn[]>([]);
  const [simLoading, setSimLoading] = useState(false);
  const [simError, setSimError] = useState('');

  useEffect(() => {
    setForm(persona);
  }, [persona]);

  const handleSave = async () => {
    setSaving(true);
    setSaved(false);
    try {
      const res = await api.updatePersona(form);
      onSaved(res.persona);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } finally {
      setSaving(false);
    }
  };

  const addPhrase = () => {
    const clean = phraseInput.trim();
    if (!clean || form.signaturePhrases.includes(clean)) return;
    setForm({ ...form, signaturePhrases: [...form.signaturePhrases, clean] });
    setPhraseInput('');
  };

  const addForbidden = () => {
    const clean = forbiddenInput.trim();
    if (!clean || form.forbiddenTopics.includes(clean)) return;
    setForm({ ...form, forbiddenTopics: [...form.forbiddenTopics, clean] });
    setForbiddenInput('');
  };

  const addDialogue = () => {
    if (!newIncoming.trim() || !newMyReply.trim()) return;
    setForm({
      ...form,
      exampleDialogues: [
        ...form.exampleDialogues,
        {
          id: `ex-${Date.now()}`,
          incoming: newIncoming.trim(),
          myReply: newMyReply.trim(),
        },
      ],
    });
    setNewIncoming('');
    setNewMyReply('');
  };

  const handleSimulateSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = simInput.trim();
    if (!text || simLoading) return;

    setSimError('');
    const nextHistory: ChatTurn[] = [...simMessages, { sender: 'them', name: simSender, text }];
    setSimMessages(nextHistory);
    setSimInput('');
    setSimLoading(true);

    try {
      // Save any pending persona tweaks automatically before simulating
      const savedRes = await api.updatePersona(form);
      onSaved(savedRes.persona);

      const res = await api.simulateChat({
        senderName: simSender,
        incomingText: text,
        isGroup: simIsGroup,
        mode: simMode,
        history: simMessages,
      });

      setSimMessages([
        ...nextHistory,
        {
          sender: 'me',
          name: simMode === 'gemini' ? 'Gemini Qidiruv' : form.displayName,
          text: res.reply,
          sources: res.sources,
        },
      ]);
    } catch (err) {
      setSimError(err instanceof Error ? err.message : 'Sinov xatosi');
    } finally {
      setSimLoading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Persona Calibration (7 cols) */}
      <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              «Xuddi o‘zimdek» muloqot uslubi
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              AI chatlarda sizning o‘rningizga xuddi o‘zingizdek yozishi uchun uslubingizni sozlang
            </p>
          </div>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            {saved ? <Check className="w-3.5 h-3.5" /> : null}
            {saved ? 'Saqlandi' : saving ? 'Saqlanmoqda...' : 'Saqlash'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Ismingiz yoki nikingiz
            </label>
            <input
              type="text"
              value={form.displayName}
              onChange={(e) => setForm({ ...form, displayName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Til va alifbo</label>
            <select
              value={form.languageStyle}
              onChange={(e) =>
                setForm({ ...form, languageStyle: e.target.value as LanguageStyle })
              }
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            >
              <option value="uz-latin">O‘zbekcha (lotin)</option>
              <option value="uz-cyrillic">Ўзбекча (кирилл)</option>
              <option value="uz-ru-mix">O‘zbekcha + Ruscha aralash</option>
              <option value="en-uz-mix">O‘zbekcha + Inglizcha atamalar</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Muloqot ohangi</label>
            <select
              value={form.tone}
              onChange={(e) => setForm({ ...form, tone: e.target.value as ToneStyle })}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            >
              <option value="friendly-casual">Do‘stona va samimiy</option>
              <option value="balanced-natural">Tabiiy va vazmin</option>
              <option value="professional-warm">Ishchan va hurmatli</option>
              <option value="short-direct">Juda qisqa va lo‘nda</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Javob uzunligi
              </label>
              <select
                value={form.replyLength}
                onChange={(e) =>
                  setForm({ ...form, replyLength: e.target.value as ReplyLength })
                }
                className="w-full px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              >
                <option value="adaptive">Moslashuvchan</option>
                <option value="short">Qisqa (1-2 gap)</option>
                <option value="medium">O‘rtacha</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Emojilar</label>
              <select
                value={form.emojiUsage}
                onChange={(e) =>
                  setForm({ ...form, emojiUsage: e.target.value as EmojiUsage })
                }
                className="w-full px-2.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              >
                <option value="none">Umuman yo‘q</option>
                <option value="minimal">Juda kam</option>
                <option value="expressive">Jonli va ko‘p</option>
              </select>
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            O‘zingiz haqingizda kontekst (AI nimalarni bilishi kerak?)
          </label>
          <textarea
            rows={3}
            value={form.bio}
            onChange={(e) => setForm({ ...form, bio: e.target.value })}
            placeholder="Masalan: Toshkentda dasturchiman. Kunning birinchi yarmida band bo‘laman..."
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Yozishdan oldingi tabiiy kutish (soniya)
            </label>
            <input
              type="number"
              min={0}
              max={10}
              value={form.autoReplyDelaySec}
              onChange={(e) => {
                const v = Number(e.target.value);
                setForm({ ...form, autoReplyDelaySec: Number.isFinite(v) ? Math.max(0, Math.min(10, v)) : 0 });
              }}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Kontekst xotirasi (so‘nggi xabarlar soni)
            </label>
            <input
              type="number"
              min={2}
              max={25}
              value={form.contextWindowMessages}
              onChange={(e) =>
                setForm({ ...form, contextWindowMessages: Number(e.target.value) || 10 })
              }
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            />
          </div>
        </div>

        <label className="py-3 px-4 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-4 cursor-pointer">
          <div>
            <div className="text-sm font-medium text-slate-900">
              Google Search orqali jonli maʼlumot topish (Gemini Qidiruv)
            </div>
            <div className="text-xs text-slate-500">
              AI har qanday savolga (valyuta kursi, ob-havo, yangiliklar, kod, faktlar) internetdan
              eng dolzarb maʼlumotni topib javob beradi
            </div>
          </div>
          <input
            type="checkbox"
            checked={form.webSearchEnabled}
            onChange={(e) => setForm({ ...form, webSearchEnabled: e.target.checked })}
            className="h-4 w-4 accent-blue-600 rounded shrink-0"
          />
        </label>

        {/* Signature Phrases & Forbidden Topics */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Ko‘p ishlatadigan so‘zlaringiz
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={phraseInput}
                onChange={(e) => setPhraseInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addPhrase();
                  }
                }}
                placeholder="Masalan: gap yo'q"
                className="flex-1 min-w-0 px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
              <button
                type="button"
                onClick={addPhrase}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 whitespace-nowrap"
              >
                Qo‘shish
              </button>
            </div>
            <div className="mt-2 space-y-1">
              {form.signaturePhrases.map((p) => (
                <div
                  key={p}
                  className="flex items-center justify-between text-xs py-1 px-2.5 bg-slate-50 rounded"
                >
                  <span className="text-slate-700">{p}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        signaturePhrases: form.signaturePhrases.filter((x) => x !== p),
                      })
                    }
                    className="text-slate-400 hover:text-red-600"
                  >
                    O‘chirish
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Nozik mavzular (AI vaʼda bermaydi)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={forbiddenInput}
                onChange={(e) => setForbiddenInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addForbidden();
                  }
                }}
                placeholder="Masalan: qarz berish"
                className="flex-1 min-w-0 px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
              <button
                type="button"
                onClick={addForbidden}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 whitespace-nowrap"
              >
                Qo‘shish
              </button>
            </div>
            <div className="mt-2 space-y-1">
              {form.forbiddenTopics.map((topic) => (
                <div
                  key={topic}
                  className="flex items-center justify-between text-xs py-1 px-2.5 bg-slate-50 rounded"
                >
                  <span className="text-slate-700">{topic}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        forbiddenTopics: form.forbiddenTopics.filter((x) => x !== topic),
                      })
                    }
                    className="text-slate-400 hover:text-red-600"
                  >
                    O‘chirish
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Example Dialogues */}
        <div className="pt-2 border-t border-slate-200 space-y-3">
          <div>
            <h3 className="text-sm font-medium text-slate-900">
              Haqiqiy yozish uslubingizdan namunalar
            </h3>
            <p className="text-xs text-slate-500">
              AI sizning so‘z boyligingiz va javob berish odatingizni aynan shu namunalardan o‘rganadi
            </p>
          </div>

          <div className="space-y-2">
            {form.exampleDialogues.map((ex) => (
              <div
                key={ex.id}
                className="p-3 bg-slate-50 rounded-lg flex items-start justify-between gap-3 text-xs"
              >
                <div className="space-y-1 min-w-0">
                  <div className="text-slate-600">
                    <span className="font-medium text-slate-800">Kelgan xabar:</span> {ex.incoming}
                  </div>
                  <div className="text-slate-900">
                    <span className="font-medium text-blue-700">Sizning javobingiz:</span>{' '}
                    {ex.myReply}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setForm({
                      ...form,
                      exampleDialogues: form.exampleDialogues.filter((item) => item.id !== ex.id),
                    })
                  }
                  aria-label="Namunani o‘chirish"
                  className="text-slate-400 hover:text-red-600 p-1 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={newIncoming}
              onChange={(e) => setNewIncoming(e.target.value)}
              placeholder="Suhbatdosh: Masalan, Qachon ko'rishamiz?"
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            />
            <div className="flex gap-2">
              <input
                type="text"
                value={newMyReply}
                onChange={(e) => setNewMyReply(e.target.value)}
                placeholder="Sizning javobingiz..."
                className="flex-1 min-w-0 px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
              <button
                type="button"
                onClick={addDialogue}
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Qo‘shish
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Right: Live AI Twin Simulator (5 cols) */}
      <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Jonli muloqot sinovi</h2>
              <p className="text-xs text-slate-500">
                Telegramga chiqishdan oldin AI qanday gapirishini sinab ko‘ring
              </p>
            </div>
            {simMessages.length > 0 && (
              <button
                type="button"
                onClick={() => setSimMessages([])}
                className="text-xs text-slate-500 hover:text-slate-800 whitespace-nowrap"
              >
                Tozalash
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setSimMode('persona')}
              className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                simMode === 'persona'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Mening qiyofamda
            </button>
            <button
              type="button"
              onClick={() => setSimMode('gemini')}
              className={`flex-1 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                simMode === 'gemini'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Gemini Qidiruv (Savol-Javob)
            </button>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={simSender}
              onChange={(e) => setSimSender(e.target.value)}
              placeholder="Suhbatdosh ismi"
              className="flex-1 min-w-0 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
            />
            <button
              type="button"
              onClick={() => setSimIsGroup(!simIsGroup)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                simIsGroup
                  ? 'border-blue-600 bg-blue-50 text-blue-700'
                  : 'border-slate-200 text-slate-600 hover:text-slate-900'
              }`}
            >
              {simIsGroup ? 'Guruh chati' : 'Shaxsiy chat'}
            </button>
          </div>
        </div>

        <div className="p-5 space-y-3 min-h-[340px] max-h-[460px] overflow-y-auto bg-slate-50/70">
          {simMessages.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <p className="text-xs font-medium text-slate-700">
                Xabar yoki savol yozing — Gemini internetdan qidirib javob beradi
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-2">
                {[
                  'Bugun Toshkentda ob-havo qanday?',
                  '100 dollar necha so‘m bo‘ladi?',
                  'Kechqurun uchrashamizmi?',
                ].map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => setSimInput(sample)}
                    className="px-2.5 py-1.5 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg hover:border-blue-400 transition-colors"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            simMessages.map((m, idx) => (
              <div
                key={idx}
                className={`flex flex-col ${m.sender === 'me' ? 'items-end' : 'items-start'}`}
              >
                <span className="text-[11px] text-slate-500 mb-1 px-1">{m.name}</span>
                <div
                  className={`max-w-[85%] px-3.5 py-2.5 rounded-xl text-sm leading-relaxed whitespace-pre-line ${
                    m.sender === 'me'
                      ? 'bg-blue-600 text-white'
                      : 'bg-white border border-slate-200 text-slate-800'
                  }`}
                >
                  {m.text}
                </div>
                {m.sources && m.sources.length > 0 && (
                  <div className="mt-1.5 max-w-[85%] flex flex-wrap gap-x-3 gap-y-1 px-1 text-[11px] text-slate-500">
                    {m.sources
                      .filter((s) => s.uri.startsWith('https://') || s.uri.startsWith('http://'))
                      .map((s) => (
                        <a
                          key={s.uri}
                          href={s.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline hover:text-blue-600 truncate max-w-[200px]"
                        >
                          {s.title}
                        </a>
                      ))}
                  </div>
                )}
              </div>
            ))
          )}

          {simLoading && (
            <div className="flex items-start">
              <div className="px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-xs text-slate-500">
                Yozmoqda...
              </div>
            </div>
          )}

          {simError && <div className="text-xs text-red-700 px-1">{simError}</div>}
        </div>

        <form onSubmit={handleSimulateSend} className="p-4 border-t border-slate-200 bg-white flex gap-2">
          <input
            type="text"
            value={simInput}
            onChange={(e) => setSimInput(e.target.value)}
            placeholder={`${simSender} nomidan xabar yozing...`}
            className="flex-1 min-w-0 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
          />
          <button
            type="submit"
            disabled={simLoading || !simInput.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            Yuborish
          </button>
        </form>
      </section>
    </div>
  );
};
