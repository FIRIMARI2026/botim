import { GoogleGenAI, ThinkingLevel, Type, type GenerateContentResponse } from '@google/genai';
import type { GroundingSource, GroupModerationConfig, LogEntry, PersonaConfig } from './types.ts';

let cachedAiClient: { key: string; client: GoogleGenAI } | null = null;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY server muhitida sozlanmagan. Settings > Secrets bo‘limidan tekshiring.');
  }
  if (!cachedAiClient || cachedAiClient.key !== apiKey) {
    cachedAiClient = {
      key: apiKey,
      client: new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      }),
    };
  }
  return cachedAiClient.client;
}

function extractGroundingSources(response: GenerateContentResponse): GroundingSource[] {
  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) return [];
  const seen = new Set<string>();
  const sources: GroundingSource[] = [];
  for (const chunk of chunks) {
    const uri = chunk?.web?.uri;
    if (typeof uri === 'string' && uri.startsWith('http') && !seen.has(uri)) {
      seen.add(uri);
      sources.push({
        title: (chunk.web?.title || new URL(uri).hostname).trim(),
        uri,
      });
      if (sources.length >= 4) break;
    }
  }
  return sources;
}

let cbuCache: { expiresAt: number; text: string } | null = null;
const weatherCache = new Map<string, { expiresAt: number; text: string }>();

function isTransientOrQuotaError(err: unknown): {
  isQuotaOrUnavailable: boolean;
  status?: number;
} {
  const e = err as { status?: number; name?: string; message?: string };
  const status = typeof e?.status === 'number' ? e.status : undefined;
  const msg = String(e?.message || err || '');
  const name = String(e?.name || '');
  const isQuotaOrUnavailable =
    status === 429 ||
    status === 503 ||
    name === 'AbortError' ||
    name === 'TimeoutError' ||
    msg.includes('429') ||
    msg.includes('503') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('aborted');
  return { isQuotaOrUnavailable, status };
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

const CONVERSATIONAL_STOPWORDS = new Set([
  'salom',
  'assalomu',
  'alaykum',
  'qalaysiz',
  'qalesiz',
  'qandaysiz',
  'yaxshimisiz',
  'yaxshi',
  'zor',
  "zo'r",
  'tinchmi',
  'tinch',
  'tinchlik',
  'tinchlikmi',
  'ishlar',
  'ishlaring',
  'ishlaringiz',
  'ahvol',
  'ahvollar',
  'ahvolingiz',
  'gap',
  'gaplar',
  'yangilik',
  'yangiliklar',
  'nima',
  'rahmat',
  'raxmat',
  'mayli',
  'xop',
  "xo'p",
  'bopti',
  "bo'pti",
  'ha',
  'yoq',
  "yo'q",
  'alo',
  'yozing',
  'javob',
  'qaytaring',
  'ok',
  'oka',
  'aka',
  'uka',
  'opa',
  'dost',
  "do'st",
  'bro',
  'privet',
  'kak',
  'dela',
  'hi',
  'hello',
  'menga',
  'bizga',
  'mengachi',
  'senga',
  'sizga',
  'iltimos',
  'haqida',
  "to'g'risida",
  'togrisida',
  'malumot',
  "ma'lumot",
  'ber',
  'bering',
  'aytib',
  'ayting',
  'tushuntir',
  'tushuntiring',
  'kim',
  'qachon',
  'qayerda',
  'qancha',
  'necha',
  'qanday',
  'nega',
  'nimaga',
  'bu',
  'u',
  'va',
  'yoki',
  'ham',
  'uchun',
  'bilan',
]);

async function fetchAllowlistedWebContext(
  query: string,
  forceTopicLookup = false,
): Promise<{
  contextText: string;
  sources: GroundingSource[];
}> {
  const q = query.trim();
  if (!q) return { contextText: '', sources: [] };
  const lower = q.toLowerCase();
  const snippets: string[] = [];
  const sources: GroundingSource[] = [];

  try {
    // 1. Official CBU Uzbekistan currency rates (10-min cache)
    if (/(dollar|usd|kurs|valyuta|evro|yevro|eur|rubl|rub|so'm|som)/i.test(lower)) {
      if (cbuCache && Date.now() < cbuCache.expiresAt) {
        snippets.push(cbuCache.text);
        sources.push({
          title: "O'zbekiston Markaziy banki (cbu.uz)",
          uri: 'https://cbu.uz/uz/arkhiv-kursov-valyut/',
        });
      } else {
        const res = await fetch('https://cbu.uz/uz/arkhiv-kursov-valyut/json/', {
          signal: AbortSignal.timeout(1800),
        });
        if (res.ok) {
          const rates = (await res.json()) as Array<{
            Ccy: string;
            CcyNm_UZ: string;
            Rate: string;
            Diff: string;
            Date: string;
          }>;
          const main = rates.filter((r) => ['USD', 'EUR', 'RUB', 'GBP', 'KZT'].includes(r.Ccy));
          if (main.length > 0) {
            const text =
              `O'zbekiston Markaziy banki rasmiy valyuta kurslari (${main[0].Date}): ` +
              main.map((r) => `1 ${r.Ccy} (${r.CcyNm_UZ}) = ${r.Rate} so'm (${r.Diff})`).join('; ');
            cbuCache = { text, expiresAt: Date.now() + 10 * 60_000 };
            snippets.push(text);
            sources.push({
              title: "O'zbekiston Markaziy banki (cbu.uz)",
              uri: 'https://cbu.uz/uz/arkhiv-kursov-valyut/',
            });
          }
        }
      }
    }

    // 2. Live Tashkent / Uzbekistan weather via Open-Meteo (5-min cache)
    if (/(ob-havo|ob havo|havo|harorat|pogoda|weather)/i.test(lower)) {
      const cityCoords: Record<string, { name: string; lat: number; lon: number }> = {
        samarqand: { name: 'Samarqand', lat: 39.6542, lon: 66.9597 },
        buxoro: { name: 'Buxoro', lat: 39.7747, lon: 64.4286 },
        andijon: { name: 'Andijon', lat: 40.7821, lon: 72.3442 },
        fargona: { name: "Farg'ona", lat: 40.3842, lon: 71.7843 },
        namangan: { name: 'Namangan', lat: 40.9983, lon: 71.6726 },
        toshkent: { name: 'Toshkent', lat: 41.2995, lon: 69.2401 },
      };
      const matched =
        Object.entries(cityCoords).find(([k]) => lower.includes(k))?.[1] ?? cityCoords.toshkent;
      const cachedW = weatherCache.get(matched.name);
      if (cachedW && Date.now() < cachedW.expiresAt) {
        snippets.push(cachedW.text);
        sources.push({ title: `Open-Meteo (${matched.name})`, uri: 'https://open-meteo.com/' });
      } else {
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${matched.lat}&longitude=${matched.lon}&current=temperature_2m,relative_humidity_2m,wind_speed_10m&timezone=Asia%2FTashkent`;
        const res = await fetch(url, { signal: AbortSignal.timeout(1800) });
        if (res.ok) {
          const w = (await res.json()) as {
            current?: { temperature_2m?: number; relative_humidity_2m?: number; wind_speed_10m?: number };
          };
          if (w.current) {
            const text = `${matched.name}da hozirgi ob-havo: harorat ${w.current.temperature_2m}°C, namlik ${w.current.relative_humidity_2m}%, shamol ${w.current.wind_speed_10m} km/soat.`;
            weatherCache.set(matched.name, { text, expiresAt: Date.now() + 5 * 60_000 });
            snippets.push(text);
            sources.push({
              title: `Open-Meteo (${matched.name})`,
              uri: 'https://open-meteo.com/',
            });
          }
        }
      }
    }

    // 3. Wikipedia search only when the query contains substantive non-greeting topic words
    const topicTokens = lower
      .replace(/[^a-z0-9а-яёўқғҳ'\-\s]/gi, ' ')
      .split(/\s+/)
      .filter((tok) => tok.length >= 2 && !CONVERSATIONAL_STOPWORDS.has(tok));

    const looksInformational =
      forceTopicLookup ||
      /(haqida|malumot|ma'lumot|tarix|tushuntir|nima u|kim u|qayerda|qachon|\?)/i.test(lower);

    if (topicTokens.length > 0 && looksInformational && snippets.length === 0) {
      const cleanTopic = topicTokens.slice(0, 5).join(' ');
      for (const lang of ['uz', 'en'] as const) {
        const searchUrl = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
          cleanTopic,
        )}&srlimit=2&format=json`;
        const searchRes = await fetch(searchUrl, {
          headers: { 'User-Agent': 'TeleTwinAI/1.0' },
          signal: AbortSignal.timeout(1800),
        });
        if (!searchRes.ok) continue;
        const searchData = (await searchRes.json()) as {
          query?: { search?: Array<{ title: string; snippet: string }> };
        };
        const first = searchData.query?.search?.[0];
        if (!first) continue;

        const summaryUrl = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
          first.title,
        )}`;
        const sumRes = await fetch(summaryUrl, {
          headers: { 'User-Agent': 'TeleTwinAI/1.0' },
          signal: AbortSignal.timeout(1800),
        });
        if (sumRes.ok) {
          const sumData = (await sumRes.json()) as {
            title?: string;
            extract?: string;
            content_urls?: { desktop?: { page?: string } };
          };
          const combined = `${sumData.title || ''} ${sumData.extract || ''}`.toLowerCase();
          const relevant = topicTokens.some((tok) => combined.includes(tok));
          if (sumData.extract && relevant) {
            snippets.push(`Wikipedia (${lang.toUpperCase()}) — ${sumData.title}: ${sumData.extract}`);
            if (sumData.content_urls?.desktop?.page) {
              sources.push({
                title: `${sumData.title} — Wikipedia`,
                uri: sumData.content_urls.desktop.page,
              });
            }
            break;
          }
        } else if (first.snippet) {
          const plainSnippet = stripHtml(first.snippet);
          const combined = `${first.title} ${plainSnippet}`.toLowerCase();
          if (topicTokens.some((tok) => combined.includes(tok))) {
            snippets.push(`Wikipedia (${lang.toUpperCase()}) — ${first.title}: ${plainSnippet}`);
            break;
          }
        }
      }
    }
  } catch {
    // Non-fatal: continue with Gemini's own knowledge
  }

  return {
    contextText: snippets.join('\n\n'),
    sources,
  };
}

async function generateWithResilience(params: {
  contents: string;
  systemInstruction: string;
  useSearch: boolean;
  webQueryHint?: string;
  forceTopicLookup?: boolean;
}): Promise<{ text: string; sources: GroundingSource[] }> {
  const ai = getGeminiClient();
  const { contents, systemInstruction, useSearch, webQueryHint, forceTopicLookup } = params;

  // 1. Enrich with fast cached allowlisted live lookup when search is enabled (~0-1.8s)
  let enrichedContents = contents;
  let webSources: GroundingSource[] = [];
  if (useSearch && webQueryHint) {
    const web = await fetchAllowlistedWebContext(webQueryHint, forceTopicLookup);
    webSources = web.sources;
    if (web.contextText) {
      enrichedContents = `${contents}\n\n[Internetdan topilgan dolzarb ma'lumotlar]:\n${web.contextText}`;
    }
  }

  // 2. Prioritize fast gemini-3.5-flash-lite (~1-2s) with brief retry on 503/abort, fallback to gemini-4-hydrogen
  const candidateModels: Array<{
    model: string;
    thinkingLevel: ThinkingLevel;
    timeoutMs: number;
    pauseBeforeMs?: number;
  }> = [
    {
      model: 'gemini-3.5-flash-lite',
      thinkingLevel: ThinkingLevel.MINIMAL,
      timeoutMs: 15000,
    },
    {
      model: 'gemini-3.5-flash-lite',
      thinkingLevel: ThinkingLevel.MINIMAL,
      timeoutMs: 15000,
      pauseBeforeMs: 600,
    },
    {
      model: 'gemini-4-hydrogen',
      thinkingLevel: ThinkingLevel.LOW,
      timeoutMs: 15000,
    },
  ];

  let lastError: unknown;
  for (const candidate of candidateModels) {
    if (candidate.pauseBeforeMs) {
      await new Promise((resolve) => setTimeout(resolve, candidate.pauseBeforeMs));
    }
    try {
      const response = await ai.models.generateContent({
        model: candidate.model,
        contents: enrichedContents,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: candidate.thinkingLevel },
          abortSignal: AbortSignal.timeout(candidate.timeoutMs),
        },
      });
      const text = response.text?.trim();
      if (text) {
        const grounding = extractGroundingSources(response);
        return { text, sources: grounding.length > 0 ? grounding : webSources };
      }
    } catch (err) {
      lastError = err;
      const { isQuotaOrUnavailable } = isTransientOrQuotaError(err);
      if (!isQuotaOrUnavailable) {
        throw err;
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Gemini bilan bog'lanishda xatolik yuz berdi. Birozdan so'ng qayta urining.");
}

function describeLanguageStyle(style: PersonaConfig['languageStyle']): string {
  switch (style) {
    case 'uz-latin':
      return "O'zbek tilida (lotin alifbosida) tabiiy va jonli yoz.";
    case 'uz-cyrillic':
      return "Ўзбек тилида (кирилл алифбосида) табиий ва жонли ёз.";
    case 'uz-ru-mix':
      return "O'zbekcha (lotin) tilida yoz, suhbatdosh ruscha yozsa yoki vaziyatga qarab tabiiy o'zbek-rus aralash uslubda javob ber.";
    case 'en-uz-mix':
      return "O'zbekcha (lotin) asosiy tilda yoz, texnik atamalar yoki inglizcha murojaatlarda mos ravishda inglizcha qo'shib javob ber.";
  }
}

function describeTone(tone: PersonaConfig['tone']): string {
  switch (tone) {
    case 'friendly-casual':
      return "Do'stona, samimiy, xuddi yaqin tanishdek iliq va erkin ohangda.";
    case 'balanced-natural':
      return "Tabiiy, vazmin, hurmatli va jonli ohangda — suhbatdoshga qarab moslash.";
    case 'professional-warm':
      return "Madaniyatli, ishchan, lekin samimiy va qisqa ohangda.";
    case 'short-direct':
      return "Juda qisqa, lo'nda, ortiqcha so'zlarsiz aniq javob ber.";
  }
}

function describeLength(length: PersonaConfig['replyLength']): string {
  switch (length) {
    case 'short':
      return "Javoblar 1-2 qisqa gapdan oshmasin.";
    case 'medium':
      return "Javoblar o'rtacha 2-4 gap bo'lsin, tushunarli va to'liq.";
    case 'adaptive':
      return "Suhbatdoshning xabariga mos uzunlikda javob ber: oddiy salomga qisqa, savol yoki ma'lumot so'ralganda aniq va to'liq javob ber.";
  }
}

function describeEmoji(emoji: PersonaConfig['emojiUsage']): string {
  switch (emoji) {
    case 'none':
      return 'Emojilardan umuman foydalanma.';
    case 'minimal':
      return "Emojilarni juda kam, faqat tabiiy joyda (masalan 👍, 😊, 🤝) ishlatsang bo'ladi.";
    case 'expressive':
      return 'Tabiiy chat ohangiga mos ravishda jonli emojilardan foydalan.';
  }
}

export interface ChatTurn {
  sender: 'me' | 'them';
  name: string;
  text: string;
}

export async function generatePersonaReply(params: {
  persona: PersonaConfig;
  senderName: string;
  chatTitle: string;
  isGroup: boolean;
  incomingText: string;
  history: ChatTurn[];
}): Promise<{ reply: string; sources: GroundingSource[] }> {
  const { persona, senderName, chatTitle, isGroup, incomingText, history } = params;

  const examplesBlock =
    persona.exampleDialogues.length > 0
      ? persona.exampleDialogues
          .map((ex, i) => `Misol ${i + 1}:\nSuhbatdosh: "${ex.incoming}"\nMening javobim: "${ex.myReply}"`)
          .join('\n\n')
      : "Misollar berilmagan — tabiiy o'zbekcha suhbat uslubini tanla.";

  const phrasesBlock =
    persona.signaturePhrases.length > 0
      ? `Men tez-tez ishlatadigan iboralar (majburiy emas, o'rniga qarab tabiiy qo'sh): ${persona.signaturePhrases.join(', ')}.`
      : '';

  const forbiddenBlock =
    persona.forbiddenTopics.length > 0
      ? `TAQIQLANGAN / NOZIK MAVZULAR: ${persona.forbiddenTopics.join(', ')}. Agar suhbatdosh shu mavzularda aniq qaror, parol, pul yoki shaxsiy maxfiy ma'lumot so'rasa, aslo va'da berma va ma'lumot aytma — xuddi band odamdek tabiiy ravishda "Hozir yo'lda/band edim, birozdan keyin o'zim ko'rib yozaman" qabilida muloyim javob qaytar.`
      : '';

  const searchInstruction = persona.webSearchEnabled
    ? "Suhbatdosh har qanday mavzuda savol bersa (valyuta kursi, ob-havo, yangiliklar, dasturlash, ta'lim, narxlar, tarix, texnologiya yoki kundalik ma'lumotlar), qidiruv va o'z bilimingdan foydalanib eng aniq va foydali ma'lumotni topib, xuddi o'zing biladigandek tushunarli javob ber."
    : "Har qanday savolga o'z biliming doirasida aniq va foydali javob ber.";

  const systemInstruction = `
Sen "${persona.displayName}" ismli haqiqiy Telegram foydalanuvchisisiz. Hozir Telegramda ${
    isGroup ? `"${chatTitle}" guruhida` : `"${senderName}" bilan shaxsiy chatda`
  } suhbatlashyapsan.

ASOSIY QOIDA (JUDA MUHIM):
- Sen o'zingni HECH QACHON AI, bot, yordamchi yoki avtomat javob beruvchi deb tanishtirma. Suhbatdosh sen bilan xuddi haqiqiy o'zing bilan gaplashayotgandek his qilishi kerak.
- Rasmiy, robotga o'xshash kirish so'zlar ("Albatta! Sizga qanday yordam bera olaman?", "Tushunarli, quyidagicha...") ISHLATMA.
- Telegram chatida odamlar yozadigan tabiiy uslubda yoz.
- ${searchInstruction}

SHAXSIY MA'LUMOT VA KONTEKST:
${persona.bio}

USLUB SOZLAMALARI:
- Til: ${describeLanguageStyle(persona.languageStyle)}
- Ohang: ${describeTone(persona.tone)}
- Uzunlik: ${describeLength(persona.replyLength)}
- Emojilar: ${describeEmoji(persona.emojiUsage)}
${phrasesBlock}
${forbiddenBlock}

MENING HAQIQIY YOZISH USLUBIMDAN NAMUNALAR:
${examplesBlock}

Agar suhbatdosh boshqa tilda (masalan ruscha yoki inglizcha) yozsa, sening til sozlamangga mos ravishda tabiiy javob ber. Faqat bitta tayyor chat xabarini qaytar — qo'shtirnoq, izoh yoki sarlavhasiz.
`.trim();

  const historyText =
    history.length > 0
      ? history
          .slice(-persona.contextWindowMessages)
          .map((turn) => `${turn.sender === 'me' ? `${persona.displayName} (Men)` : turn.name}: ${turn.text}`)
          .join('\n')
      : '(Oldingi xabarlar yo‘q)';

  const prompt = `So'nggi suhbat tarixi:\n${historyText}\n\nYangi kelgan xabar (${senderName}):\n${incomingText}\n\nEndi xuddi o'zimdek tabiiy va aniq javob yoz:`;

  const res = await generateWithResilience({
    contents: prompt,
    systemInstruction,
    useSearch: persona.webSearchEnabled,
    webQueryHint: incomingText,
  });

  return {
    reply: res.text,
    sources: res.sources,
  };
}

export async function askGeminiWithSearch(params: {
  question: string;
  senderName?: string;
  history?: ChatTurn[];
}): Promise<{ reply: string; sources: GroundingSource[] }> {
  const { question, senderName = 'Foydalanuvchi', history = [] } = params;

  const historyText =
    history.length > 0
      ? history
          .slice(-8)
          .map((turn) => `${turn.sender === 'me' ? 'Gemini' : turn.name}: ${turn.text}`)
          .join('\n')
      : '';

  const contents = historyText
    ? `Oldingi suhbat:\n${historyText}\n\n${senderName}ning savoli:\n${question}`
    : question;

  const res = await generateWithResilience({
    contents,
    systemInstruction:
      "Sen Telegramda har qanday savolga javob beruvchi aqlli Gemini yordamchisan. Foydalanuvchi so'ragan har qanday savol bo'yicha (yangiliklar, valyuta kurslari, ob-havo, dasturlash, fan, biznes, tarix, hayotiy maslahatlar) eng aniq ma'lumotlarni topib, o'zbek tilida (yoki savol berilgan tilda) tushunarli, lo'nda va faktlarga asoslangan javob ber.",
    useSearch: true,
    webQueryHint: question,
    forceTopicLookup: true,
  });

  return {
    reply: res.text,
    sources: res.sources,
  };
}

export interface ModerationVerdict {
  isViolation: boolean;
  category: 'clean' | 'spam' | 'scam' | 'abuse' | 'advertising' | 'banned_content';
  confidence: number;
  reason: string;
  suggestedWarning: string;
}

export async function analyzeGroupMessageForModeration(params: {
  groupTitle: string;
  senderName: string;
  messageText: string;
  rules: GroupModerationConfig;
}): Promise<ModerationVerdict> {
  const ai = getGeminiClient();
  const { groupTitle, senderName, messageText, rules } = params;

  const response = await ai.models.generateContent({
    model: 'gemini-3.5-flash-lite',
    contents: `Guruh: "${groupTitle}"\nFoydalanuvchi: "${senderName}"\nXabar: """${messageText}"""\n\nGuruh qoidalari:\n${rules.groupRulesText}\nAnti-link: ${rules.antiLink ? 'Yoqilgan' : "O'chirilgan"}\nTaqiqlangan so'zlar: ${rules.bannedWords.join(', ')}`,
    config: {
      systemInstruction:
        "Sen Telegram guruh moderatori AI san. Xabarni tahlil qil: haqorat, firibgarlik (scam/kripto/qimor), reklama/spam yoki guruh qoidalarini buzish bor-yo'qligini aniqlab, JSON formatida aniq xulosa qaytar. Oddiy salomlashish, savollar, hazil yoki tabiiy muhokamalar 'clean' hisoblanadi — bekorchi xabarlarni bloklama.",
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          isViolation: { type: Type.BOOLEAN },
          category: { type: Type.STRING },
          confidence: { type: Type.NUMBER },
          reason: { type: Type.STRING },
          suggestedWarning: { type: Type.STRING },
        },
        required: ['isViolation', 'category', 'confidence', 'reason', 'suggestedWarning'],
      },
    },
  });

  const raw = (response.text ?? '{}').trim();
  try {
    const parsed = JSON.parse(raw) as Partial<ModerationVerdict>;
    const validCategories = ['clean', 'spam', 'scam', 'abuse', 'advertising', 'banned_content'] as const;
    const cat = validCategories.includes(parsed.category as ModerationVerdict['category'])
      ? (parsed.category as ModerationVerdict['category'])
      : 'clean';
    return {
      isViolation: Boolean(parsed.isViolation),
      category: cat,
      confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 0.5,
      reason: parsed.reason || '',
      suggestedWarning:
        parsed.suggestedWarning ||
        `${senderName}, iltimos guruh qoidalariga rioya qiling va spam/reklama tarqatmang.`,
    };
  } catch {
    return {
      isViolation: false,
      category: 'clean',
      confidence: 0,
      reason: 'Tahlil xatosi',
      suggestedWarning: '',
    };
  }
}

export async function generateGroupBotReply(params: {
  groupTitle: string;
  senderName: string;
  messageText: string;
  rulesText: string;
  persona: PersonaConfig;
}): Promise<{ reply: string; sources: GroundingSource[] }> {
  const { groupTitle, senderName, messageText, rulesText, persona } = params;

  const res = await generateWithResilience({
    contents: `Guruh: "${groupTitle}"\nGuruh qoidalari:\n${rulesText}\n\n${senderName} yozdi: ${messageText}`,
    systemInstruction: `Sen "${groupTitle}" guruhini boshqaruvchi va har qanday savolga javob beruvchi aqlli Gemini AI botisan. Egasi: ${persona.displayName}. A'zolar so'ragan har qanday savolga (guruh qoidalari, umumiy bilim, yangiliklar, texnologiya, valyuta, ob-havo va h.k.) eng aniq ma'lumotni topib, o'zbek tilida (yoki savol berilgan tilda) qisqa, tushunarli va samimiy javob ber.`,
    useSearch: persona.webSearchEnabled,
    webQueryHint: messageText,
  });

  return {
    reply:
      res.text ||
      "Savolingiz uchun rahmat! Guruh qoidalarini ko'rish uchun /qoida buyrug'ini yuboring.",
    sources: res.sources,
  };
}

export async function generateAccountDigest(logs: LogEntry[], personaName: string): Promise<string> {
  if (logs.length === 0) {
    return "Hozircha faoliyat jurnali bo'sh. Bot yoki Shaxsiy Akkaunt ulangandan so'ng bu yerda kundalik tahlil paydo bo'ladi.";
  }

  const summaryItems = logs
    .slice(0, 35)
    .map(
      (l) =>
        `[${l.source}] ${l.chatTitle} (${l.senderName}) -> ${l.action}: "${l.incomingText.slice(0, 80)}"${
          l.replyText ? ` | Javob: "${l.replyText.slice(0, 80)}"` : ''
        }`,
    )
    .join('\n');

  const res = await generateWithResilience({
    contents: `Foydalanuvchi: ${personaName}\nOxirgi Telegram hodisalari:\n${summaryItems}`,
    systemInstruction:
      "O'zbek tilida (lotin) foydalanuvchi uchun qisqa, tushunarli va foydali xulosa yoz: nechta xabarga javob berildi, kimlar bilan muhim suhbatlar bo'ldi, guruhlarda qanday moderatsiya ishlari bajarildi. 4-5 ta aniq jumla bilan cheklan.",
    useSearch: false,
  });

  return res.text || "Xulosa tayyorlashda xatolik yuz berdi.";
}
