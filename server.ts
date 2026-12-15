import 'dotenv/config';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { store } from './server/store.ts';
import { telegramBot } from './server/telegramBot.ts';
import { telegramUserbot } from './server/telegramUserbot.ts';
import {
  askGeminiWithSearch,
  generateAccountDigest,
  generatePersonaReply,
  type ChatTurn,
} from './server/gemini.ts';

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection (guarded):', reason);
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught exception (guarded):', err);
});

async function bootstrap() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Real-time Server-Sent Events stream for dashboard updates
  app.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const send = (payload: string) => {
      res.write(`data: ${payload}\n\n`);
    };

    // Send immediate snapshot
    send(JSON.stringify({ type: 'state', state: store.getPublicState() }));

    const unsubscribe = store.subscribe(send);
    const keepAlive = setInterval(() => {
      res.write(': keepalive\n\n');
    }, 25_000);

    req.on('close', () => {
      clearInterval(keepAlive);
      unsubscribe();
    });
  });

  // Public state snapshot (never exposes secrets)
  app.get('/api/state', (_req, res) => {
    res.json(store.getPublicState());
  });

  app.get('/api/health', (_req, res) => {
    const pub = store.getPublicState();
    res.json({
      ok: true,
      userbotStatus: pub.userbotStatus,
      botStatus: pub.botStatus,
    });
  });

  // Persona configuration
  app.put('/api/persona', (req, res) => {
    const body = req.body ?? {};
    const updated = store.updatePersona({
      displayName: typeof body.displayName === 'string' ? body.displayName.trim() || 'Akkaunt Egasi' : undefined,
      bio: typeof body.bio === 'string' ? body.bio : undefined,
      languageStyle: body.languageStyle,
      tone: body.tone,
      replyLength: body.replyLength,
      emojiUsage: body.emojiUsage,
      signaturePhrases: Array.isArray(body.signaturePhrases)
        ? body.signaturePhrases.filter((x: unknown): x is string => typeof x === 'string')
        : undefined,
      exampleDialogues: Array.isArray(body.exampleDialogues) ? body.exampleDialogues : undefined,
      forbiddenTopics: Array.isArray(body.forbiddenTopics)
        ? body.forbiddenTopics.filter((x: unknown): x is string => typeof x === 'string')
        : undefined,
      autoReplyDelaySec:
        typeof body.autoReplyDelaySec === 'number' ? Math.min(10, Math.max(0, body.autoReplyDelaySec)) : undefined,
      contextWindowMessages:
        typeof body.contextWindowMessages === 'number'
          ? Math.min(25, Math.max(2, body.contextWindowMessages))
          : undefined,
      webSearchEnabled: typeof body.webSearchEnabled === 'boolean' ? body.webSearchEnabled : undefined,
    });
    res.json({ persona: updated });
  });

  // Userbot settings
  app.put('/api/userbot/settings', (req, res) => {
    const body = req.body ?? {};
    const updated = store.updateUserbotSettings({
      enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
      replyMode: body.replyMode,
      whitelistedChats: Array.isArray(body.whitelistedChats)
        ? body.whitelistedChats.filter((x: unknown): x is string => typeof x === 'string')
        : undefined,
      blacklistedChats: Array.isArray(body.blacklistedChats)
        ? body.blacklistedChats.filter((x: unknown): x is string => typeof x === 'string')
        : undefined,
      replyInGroupsWhenMentioned:
        typeof body.replyInGroupsWhenMentioned === 'boolean' ? body.replyInGroupsWhenMentioned : undefined,
      markAsRead: typeof body.markAsRead === 'boolean' ? body.markAsRead : undefined,
      showTypingIndicator: typeof body.showTypingIndicator === 'boolean' ? body.showTypingIndicator : undefined,
      offlineOnlyMode: typeof body.offlineOnlyMode === 'boolean' ? body.offlineOnlyMode : undefined,
      offlineMinutesThreshold:
        typeof body.offlineMinutesThreshold === 'number'
          ? Math.min(60, Math.max(1, body.offlineMinutesThreshold))
          : undefined,
    });
    res.json({ userbotSettings: updated });
  });

  // Userbot MTProto login flow
  app.post('/api/userbot/start-login', async (req, res) => {
    try {
      const apiId = Number(req.body?.apiId);
      const apiHash = String(req.body?.apiHash ?? '');
      const phoneNumber = String(req.body?.phoneNumber ?? '');
      const result = await telegramUserbot.startLogin({ apiId, apiHash, phoneNumber });
      res.json({ ok: true, status: result.status, state: store.getPublicState() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Kirishda xatolik yuz berdi.' });
    }
  });

  app.post('/api/userbot/verify-code', async (req, res) => {
    try {
      const code = String(req.body?.code ?? '');
      const state = await telegramUserbot.submitCode(code);
      res.json({ ok: true, state });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Kod tasdiqlanmadi.' });
    }
  });

  app.post('/api/userbot/verify-password', async (req, res) => {
    try {
      const password = String(req.body?.password ?? '');
      const state = await telegramUserbot.submitPassword(password);
      res.json({ ok: true, state });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Parol tasdiqlanmadi.' });
    }
  });

  app.post('/api/userbot/connect-session', async (req, res) => {
    try {
      const apiId = Number(req.body?.apiId);
      const apiHash = String(req.body?.apiHash ?? '');
      const sessionString = String(req.body?.sessionString ?? '');
      const state = await telegramUserbot.connectWithSessionString({ apiId, apiHash, sessionString });
      res.json({ ok: true, state });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Sessiya ulanmadi.' });
    }
  });

  app.post('/api/userbot/export-secrets', (_req, res) => {
    const pub = store.getPublicState();
    const secrets = store.getSecrets();
    if (pub.userbotStatus !== 'connected' || !secrets.apiId || !secrets.apiHash || !secrets.sessionString) {
      return res.status(400).json({ error: 'Avval shaxsiy Telegram akkauntingizni ulang.' });
    }
    res.json({
      TELEGRAM_API_ID: String(secrets.apiId),
      TELEGRAM_API_HASH: secrets.apiHash,
      TELEGRAM_SESSION: secrets.sessionString,
      TELEGRAM_BOT_TOKEN: secrets.botToken || '',
    });
  });

  app.post('/api/userbot/disconnect', async (req, res) => {
    const clearSession = Boolean(req.body?.clearSession);
    const revokeRemote = Boolean(req.body?.revokeRemote);
    await telegramUserbot.disconnect(clearSession, revokeRemote);
    res.json({ ok: true, state: store.getPublicState() });
  });

  app.get('/api/userbot/sessions', async (_req, res) => {
    try {
      const sessions = await telegramUserbot.getAuthorizations();
      res.json({ sessions });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Sessiyalar yuklanmadi.' });
    }
  });

  app.post('/api/userbot/sessions/terminate', async (req, res) => {
    try {
      const allOthers = Boolean(req.body?.allOthers);
      const hash = typeof req.body?.hash === 'string' ? req.body.hash.trim() : '';
      if (allOthers) {
        await telegramUserbot.terminateOtherAuthorizations();
      } else if (hash) {
        await telegramUserbot.terminateAuthorization(hash);
      } else {
        return res.status(400).json({ error: 'Sessiya tanlanmagan.' });
      }
      const sessions = await telegramUserbot.getAuthorizations().catch(() => []);
      res.json({ ok: true, sessions });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Sessiyani chiqarib yuborib bo‘lmadi.',
      });
    }
  });

  app.get('/api/userbot/dialogs', async (_req, res) => {
    try {
      const dialogs = await telegramUserbot.getDialogs(35);
      res.json({ dialogs });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Chatlarni yuklab bo‘lmadi.' });
    }
  });

  app.post('/api/userbot/send', async (req, res) => {
    try {
      const chatId = String(req.body?.chatId ?? '');
      const text = String(req.body?.text ?? '');
      await telegramUserbot.sendManualMessage(chatId, text);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Xabar yuborib bo‘lmadi.' });
    }
  });

  // Bot API connection & group moderation
  app.post('/api/bot/connect', async (req, res) => {
    try {
      const token = String(req.body?.token ?? '');
      const account = await telegramBot.start(token);
      res.json({ ok: true, account, state: store.getPublicState() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Bot ulanmadi.' });
    }
  });

  app.post('/api/bot/disconnect', async (req, res) => {
    const clearCredentials = Boolean(req.body?.clearCredentials);
    await telegramBot.stop(clearCredentials);
    res.json({ ok: true, state: store.getPublicState() });
  });

  app.put('/api/groups/moderation', (req, res) => {
    const body = req.body ?? {};
    const updated = store.updateGroupModeration({
      enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
      antiLink: typeof body.antiLink === 'boolean' ? body.antiLink : undefined,
      antiSpamFlood: typeof body.antiSpamFlood === 'boolean' ? body.antiSpamFlood : undefined,
      aiSmartModeration: typeof body.aiSmartModeration === 'boolean' ? body.aiSmartModeration : undefined,
      autoDeleteViolations: typeof body.autoDeleteViolations === 'boolean' ? body.autoDeleteViolations : undefined,
      warnBeforeMute:
        typeof body.warnBeforeMute === 'number' ? Math.min(10, Math.max(1, body.warnBeforeMute)) : undefined,
      bannedWords: Array.isArray(body.bannedWords)
        ? body.bannedWords.filter((x: unknown): x is string => typeof x === 'string')
        : undefined,
      welcomeEnabled: typeof body.welcomeEnabled === 'boolean' ? body.welcomeEnabled : undefined,
      welcomeTemplate: typeof body.welcomeTemplate === 'string' ? body.welcomeTemplate : undefined,
      groupRulesText: typeof body.groupRulesText === 'string' ? body.groupRulesText : undefined,
      botAutoReplyInGroups:
        typeof body.botAutoReplyInGroups === 'boolean' ? body.botAutoReplyInGroups : undefined,
      botAutoReplyInPrivate:
        typeof body.botAutoReplyInPrivate === 'boolean' ? body.botAutoReplyInPrivate : undefined,
      botAnswerAllGroupQuestions:
        typeof body.botAnswerAllGroupQuestions === 'boolean'
          ? body.botAnswerAllGroupQuestions
          : undefined,
    });
    res.json({ groupModeration: updated });
  });

  app.post('/api/groups/:chatId/toggle', (req, res) => {
    const { chatId } = req.params;
    const active = Boolean(req.body?.active);
    const updated = store.toggleGroupModeration(chatId, active);
    res.json({ ok: true, group: updated });
  });

  app.post('/api/groups/:chatId/announce', async (req, res) => {
    try {
      const { chatId } = req.params;
      const text = String(req.body?.text ?? '');
      await telegramBot.sendAnnouncement(chatId, text);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Eʼlon yuborib bo‘lmadi.' });
    }
  });

  // Live Persona Twin & Gemini Search Q&A Simulator
  app.post('/api/simulator/chat', async (req, res) => {
    try {
      const senderName = String(req.body?.senderName || 'Do‘stim Sardor');
      const incomingText = String(req.body?.incomingText ?? '').trim();
      const isGroup = Boolean(req.body?.isGroup);
      const mode = req.body?.mode === 'gemini' ? 'gemini' : 'persona';
      const chatTitle = String(req.body?.chatTitle || (isGroup ? 'IT Hamjamiyat' : senderName));
      const history = Array.isArray(req.body?.history) ? (req.body.history as ChatTurn[]) : [];

      if (!incomingText) {
        return res.status(400).json({ error: 'Sinov xabarini kiriting.' });
      }

      const persona = store.getPersona();
      const { reply, sources } =
        mode === 'gemini'
          ? await askGeminiWithSearch({
              question: incomingText,
              senderName,
              history,
            })
          : await generatePersonaReply({
              persona,
              senderName,
              chatTitle,
              isGroup,
              incomingText,
              history,
            });

      store.addLog({
        source: 'simulator',
        chatId: 'sim-local',
        chatTitle: mode === 'gemini' ? 'Gemini Qidiruv' : chatTitle,
        chatType: isGroup ? 'group' : 'private',
        senderName,
        incomingText,
        action: 'replied',
        replyText: reply,
        sources: sources.length > 0 ? sources : undefined,
      });

      res.json({ reply, sources });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'AI sinovida xatolik yuz berdi.' });
    }
  });

  // Daily AI summary digest
  app.post('/api/digest', async (_req, res) => {
    try {
      const digest = await generateAccountDigest(store.getLogs(), store.getPersona().displayName);
      res.json({ digest });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Hisobot yaratib bo‘lmadi.' });
    }
  });

  // Clear logs
  app.delete('/api/logs', (_req, res) => {
    store.clearLogs();
    res.json({ ok: true });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`TeleTwin AI server running on http://0.0.0.0:${port}`);
    // Reconnect saved Telegram Bot & Personal Account sessions in background
    void telegramBot.initFromStore();
    void telegramUserbot.initFromStore();
  });
}

bootstrap().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
