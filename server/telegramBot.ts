import { Bot } from 'grammy';
import { store } from './store.ts';
import {
  analyzeGroupMessageForModeration,
  askGeminiWithSearch,
  generateGroupBotReply,
  generatePersonaReply,
} from './gemini.ts';
import type { GroundingSource } from './types.ts';

function formatSourcesForTelegram(sources: GroundingSource[]): string {
  if (!sources || sources.length === 0) return '';
  const links = sources.slice(0, 3).map((s) => `• ${s.title}: ${s.uri}`);
  return `\n\nManbalar:\n${links.join('\n')}`;
}

function looksLikeQuestion(text: string): boolean {
  if (text.includes('?')) return true;
  return /^(nima|qanday|qachon|qayer|kim|necha|qancha|nimaga|nega|ayting|topib ber|tushuntir|hisobla)/i.test(
    text.trim(),
  );
}

class TelegramBotService {
  private bot: Bot | null = null;
  private floodTracker = new Map<string, number[]>();
  private isStarting = false;
  private manualStop = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  async initFromStore() {
    const { botToken } = store.getSecrets();
    if (botToken) {
      this.manualStop = false;
      await this.start(botToken).catch((err) => {
        console.error('Auto-start Telegram Bot failed:', err);
      });
    }
  }

  private scheduleReconnect(token: string) {
    if (this.manualStop || this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.manualStop) {
        void this.start(token).catch((err) => {
          console.error('Bot auto-reconnect failed:', err);
        });
      }
    }, 10_000);
  }

  async start(token: string) {
    const cleanToken = token.trim();
    if (!cleanToken) {
      throw new Error("Bot token bo'sh bo'lishi mumkin emas.");
    }
    if (this.isStarting) {
      throw new Error('Bot hozir ulanmoqda, iltimos kuting.');
    }

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    this.manualStop = false;
    this.isStarting = true;
    store.setBotStatus('connecting');

    try {
      await this.teardownBot();

      const bot = new Bot(cleanToken);
      const me = await bot.api.getMe();

      this.registerHandlers(bot, me.username || 'bot', me.id);

      bot.catch((err) => {
        console.error('Telegram Bot runtime error:', err.error);
        store.setBotStatus('error', err.message || 'Bot xatoligi yuz berdi');
      });

      this.bot = bot;
      store.setBotCredentials(cleanToken, {
        id: String(me.id),
        username: me.username || 'bot',
        firstName: me.first_name,
      });
      store.setBotStatus('connected');

      // Start long polling in background with automatic recovery
      void bot
        .start({
          drop_pending_updates: false,
          onStart: () => {
            store.setBotStatus('connected');
          },
        })
        .catch((err) => {
          console.error('Telegram Bot polling stopped unexpectedly:', err);
          if (!this.manualStop) {
            store.setBotStatus('error', 'Bot aloqasi uzildi, qayta ulanmoqda...');
            this.scheduleReconnect(cleanToken);
          }
        });

      return {
        id: String(me.id),
        username: me.username || 'bot',
        firstName: me.first_name,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Botga ulanib bo'lmadi. Tokenni tekshiring.";
      store.setBotStatus('error', msg);
      throw new Error(msg);
    } finally {
      this.isStarting = false;
    }
  }

  private async teardownBot() {
    if (this.bot) {
      try {
        await this.bot.stop();
      } catch {
        // ignore stop errors
      }
      this.bot = null;
    }
  }

  async stop(clearCredentials = false) {
    this.manualStop = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    await this.teardownBot();
    if (clearCredentials) {
      store.clearBotCredentials();
    } else {
      store.setBotStatus('disconnected');
    }
  }

  async sendAnnouncement(chatId: string, text: string) {
    if (!this.bot) {
      throw new Error('Telegram Bot ulanmagan.');
    }
    const cleanText = text.trim();
    if (!cleanText) {
      throw new Error("Xabar matni bo'sh bo'lmasligi kerak.");
    }
    await this.bot.api.sendMessage(chatId, cleanText);
    const group = store.getPublicState().groups.find((g) => g.chatId === chatId);
    store.addLog({
      source: 'bot',
      chatId,
      chatTitle: group?.title || chatId,
      chatType: 'group',
      senderName: 'Panel Orqali Eʼlon',
      incomingText: '(Guruhga eʼlon yuborildi)',
      action: 'replied',
      replyText: cleanText,
    });
  }

  private registerHandlers(bot: Bot, botUsername: string, botId: number) {
    bot.command('start', async (ctx) => {
      const persona = store.getPersona();
      const isPrivate = ctx.chat.type === 'private';
      const reply = isPrivate
        ? `Assalomu alaykum! Men ${persona.displayName}ning AI yordamchi botiman. Xabar yozishingiz mumkin, tezda javob beraman.`
        : `Salom! Men ushbu guruhni tartibga soluvchi va savollarga javob beruvchi AI botman. Qoidalarni ko'rish: /qoida`;
      await ctx.reply(reply);
      store.addLog({
        source: 'bot',
        chatId: String(ctx.chat.id),
        chatTitle: ctx.chat.title || ctx.from?.first_name || 'Shaxsiy chat',
        chatType: isPrivate ? 'private' : 'group',
        senderName: ctx.from?.first_name || 'Foydalanuvchi',
        incomingText: '/start',
        action: 'command',
        replyText: reply,
      });
    });

    bot.command(['qoida', 'rules', 'help'], async (ctx) => {
      const mod = store.getGroupModeration();
      const text = `Guruh qoidalari:\n\n${mod.groupRulesText}\n\nHar qanday savol berish uchun: /savol <matn>`;
      await ctx.reply(text);
      store.addLog({
        source: 'bot',
        chatId: String(ctx.chat.id),
        chatTitle: ctx.chat.title || ctx.from?.first_name || 'Chat',
        chatType: ctx.chat.type === 'private' ? 'private' : 'group',
        senderName: ctx.from?.first_name || 'Foydalanuvchi',
        incomingText: ctx.message?.text || '/qoida',
        action: 'command',
        replyText: text,
      });
    });

    bot.command(['savol', 'ask', 'gemini'], async (ctx) => {
      const raw = (ctx.message?.text || '').trim();
      const question = raw.replace(/^\/(savol|ask|gemini)(@\S+)?\s*/i, '').trim();
      if (!question) {
        await ctx.reply("Savolingizni buyruqdan keyin yozing. Masalan: /savol Bugun dollar kursi qancha?");
        return;
      }
      const chatId = String(ctx.chat.id);
      const chatTitle = ctx.chat.title || ctx.from?.first_name || 'Chat';
      const senderName =
        [ctx.from?.first_name, ctx.from?.last_name].filter(Boolean).join(' ') || 'Foydalanuvchi';
      try {
        await ctx.replyWithChatAction('typing');
        const { reply, sources } = await askGeminiWithSearch({ question, senderName });
        await ctx.reply(`${reply}${formatSourcesForTelegram(sources)}`, {
          reply_parameters: ctx.message ? { message_id: ctx.message.message_id } : undefined,
        });
        store.addLog({
          source: 'bot',
          chatId,
          chatTitle,
          chatType: ctx.chat.type === 'private' ? 'private' : 'group',
          senderName,
          incomingText: raw,
          action: 'replied',
          replyText: reply,
          sources: sources.length > 0 ? sources : undefined,
        });
      } catch (err) {
        const reason = err instanceof Error ? err.message : 'Javob topib bo‘lmadi';
        await ctx.reply(`Xatolik: ${reason}`);
      }
    });

    // Welcome new members in groups
    bot.on('message:new_chat_members', async (ctx) => {
      const mod = store.getGroupModeration();
      if (!mod.enabled || !mod.welcomeEnabled) return;
      if (ctx.chat.type !== 'group' && ctx.chat.type !== 'supergroup') return;

      const chatId = String(ctx.chat.id);
      const title = ctx.chat.title || 'Guruh';
      store.upsertGroup({ chatId, title, source: 'bot' });
      if (!store.isGroupModerationEnabled(chatId)) return;

      const members = ctx.message.new_chat_members.filter((m) => !m.is_bot);
      if (members.length === 0) return;

      const names = members.map((m) => m.first_name).join(', ');
      const welcomeText = mod.welcomeTemplate
        .replace(/\{name\}/gi, names)
        .replace(/\{group\}/gi, title);

      try {
        await ctx.reply(welcomeText);
        store.addLog({
          source: 'bot',
          chatId,
          chatTitle: title,
          chatType: ctx.chat.type,
          senderName: names,
          incomingText: '(Yangi aʼzo qo‘shildi)',
          action: 'welcomed',
          replyText: welcomeText,
        });
      } catch (err) {
        console.error('Welcome reply error:', err);
      }
    });

    // Handle incoming text / captions
    bot.on(['message:text', 'message:caption'], async (ctx) => {
      const text = (ctx.message.text || ctx.message.caption || '').trim();
      if (!text || text.startsWith('/')) return;
      if (ctx.from?.is_bot) return;

      const chatId = String(ctx.chat.id);
      const senderId = String(ctx.from?.id || 'unknown');
      const senderName = [ctx.from?.first_name, ctx.from?.last_name].filter(Boolean).join(' ') || 'Foydalanuvchi';

      if (ctx.chat.type === 'private') {
        const mod = store.getGroupModeration();
        if (!mod.botAutoReplyInPrivate) return;
        try {
          await ctx.replyWithChatAction('typing');
          const { reply, sources } = await generatePersonaReply({
            persona: store.getPersona(),
            senderName,
            chatTitle: senderName,
            isGroup: false,
            incomingText: text,
            history: [],
          });
          await ctx.reply(`${reply}${formatSourcesForTelegram(sources)}`);
          store.addLog({
            source: 'bot',
            chatId,
            chatTitle: senderName,
            chatType: 'private',
            senderName,
            incomingText: text,
            action: 'replied',
            replyText: reply,
            sources: sources.length > 0 ? sources : undefined,
          });
        } catch (err) {
          await ctx
            .reply("Hozir biroz bandroq edim, bir daqiqadan keyin qayta yozing.")
            .catch(() => {});
          store.addLog({
            source: 'bot',
            chatId,
            chatTitle: senderName,
            chatType: 'private',
            senderName,
            incomingText: text,
            action: 'error',
            reason: err instanceof Error ? err.message : 'Javob yaratishda xatolik',
          });
        }
        return;
      }

      if (ctx.chat.type !== 'group' && ctx.chat.type !== 'supergroup') return;

      const groupTitle = ctx.chat.title || 'Guruh';
      let memberCount: number | undefined;
      try {
        memberCount = await ctx.api.getChatMemberCount(ctx.chat.id);
      } catch {
        // optional
      }

      store.upsertGroup({
        chatId,
        title: groupTitle,
        memberCount,
        source: 'bot',
      });

      const mod = store.getGroupModeration();
      if (!mod.enabled || !store.isGroupModerationEnabled(chatId)) return;

      // Skip admins/creators from moderation checks
      let isAdmin = false;
      try {
        const member = await ctx.getChatMember(ctx.from.id);
        isAdmin = member.status === 'administrator' || member.status === 'creator';
      } catch {
        isAdmin = false;
      }

      if (!isAdmin) {
        const violation = await this.checkGroupViolation(chatId, senderId, senderName, groupTitle, text, mod);
        if (violation) {
          let deleted = false;
          if (mod.autoDeleteViolations) {
            try {
              await ctx.deleteMessage();
              deleted = true;
              store.incrementGroupDeleted(chatId);
            } catch {
              // Bot might lack delete permission
            }
          }

          const warnCount = store.addWarning(chatId, senderId);
          let muted = false;
          if (mod.warnBeforeMute > 0 && warnCount >= mod.warnBeforeMute) {
            try {
              const untilDate = Math.floor(Date.now() / 1000) + 24 * 60 * 60;
              await ctx.api.restrictChatMember(
                ctx.chat.id,
                ctx.from.id,
                {
                  can_send_messages: false,
                  can_send_audios: false,
                  can_send_documents: false,
                  can_send_photos: false,
                  can_send_videos: false,
                  can_send_video_notes: false,
                  can_send_voice_notes: false,
                  can_send_polls: false,
                  can_send_other_messages: false,
                  can_add_web_page_previews: false,
                },
                { until_date: untilDate },
              );
              muted = true;
              store.resetWarnings(chatId, senderId);
            } catch {
              // Bot might lack restrict permission
            }
          }

          const warningNotice = muted
            ? `${senderName}, qoidalarni ${mod.warnBeforeMute} marta buzganingiz uchun 24 soatga yozish cheklandi.`
            : `${violation.warning} (Ogohlantirish: ${warnCount}/${mod.warnBeforeMute})`;

          try {
            await ctx.api.sendMessage(ctx.chat.id, warningNotice);
          } catch {
            // ignore
          }

          store.addLog({
            source: 'bot',
            chatId,
            chatTitle: groupTitle,
            chatType: ctx.chat.type,
            senderName,
            incomingText: text,
            action: muted ? 'muted' : deleted ? 'deleted_spam' : 'warned',
            replyText: warningNotice,
            reason: violation.reason,
          });
          return;
        }
      }

      // Check if Bot was mentioned, replied to, or group auto-Q&A is enabled
      const isMentioned =
        text.toLowerCase().includes(`@${botUsername.toLowerCase()}`) ||
        ctx.message.reply_to_message?.from?.id === botId;

      const shouldAnswerQuestion =
        mod.botAutoReplyInGroups &&
        (isMentioned || (mod.botAnswerAllGroupQuestions && looksLikeQuestion(text)));

      if (shouldAnswerQuestion) {
        try {
          await ctx.replyWithChatAction('typing');
          const cleanPrompt = text.replace(new RegExp(`@${botUsername}`, 'gi'), '').trim() || text;
          const { reply, sources } = await generateGroupBotReply({
            groupTitle,
            senderName,
            messageText: cleanPrompt,
            rulesText: mod.groupRulesText,
            persona: store.getPersona(),
          });
          await ctx.reply(`${reply}${formatSourcesForTelegram(sources)}`, {
            reply_parameters: { message_id: ctx.message.message_id },
          });
          store.addLog({
            source: 'bot',
            chatId,
            chatTitle: groupTitle,
            chatType: ctx.chat.type,
            senderName,
            incomingText: text,
            action: 'replied',
            replyText: reply,
            sources: sources.length > 0 ? sources : undefined,
          });
        } catch (err) {
          store.addLog({
            source: 'bot',
            chatId,
            chatTitle: groupTitle,
            chatType: ctx.chat.type,
            senderName,
            incomingText: text,
            action: 'error',
            reason: err instanceof Error ? err.message : 'Guruh javobida xatolik',
          });
        }
      }
    });
  }

  private async checkGroupViolation(
    chatId: string,
    senderId: string,
    senderName: string,
    groupTitle: string,
    text: string,
    mod: ReturnType<typeof store.getGroupModeration>,
  ): Promise<{ reason: string; warning: string } | null> {
    const lower = text.toLowerCase();

    // 1. Banned words
    for (const word of mod.bannedWords) {
      const w = word.trim().toLowerCase();
      if (w && lower.includes(w)) {
        return {
          reason: `Taqiqlangan so'z aniqlandi: "${word}"`,
          warning: `${senderName}, guruhda taqiqlangan so'z ishlatish mumkin emas.`,
        };
      }
    }

    // 2. Anti-link
    if (mod.antiLink) {
      const linkRegex = /(https?:\/\/\S+|t\.me\/\S+|telegram\.me\/\S+|www\.\S+)/i;
      if (linkRegex.test(text)) {
        return {
          reason: 'Ruxsatsiz havola (anti-link)',
          warning: `${senderName}, guruhga ruxsatsiz havola yuborish taqiqlangan.`,
        };
      }
    }

    // 3. Anti-spam flood (more than 5 messages within 10 seconds)
    if (mod.antiSpamFlood) {
      const key = `${chatId}:${senderId}`;
      const now = Date.now();
      const recent = (this.floodTracker.get(key) ?? []).filter((ts) => now - ts < 10_000);
      recent.push(now);
      this.floodTracker.set(key, recent);
      if (recent.length >= 6) {
        return {
          reason: 'Tez-tez takroriy spam xabarlar (flood)',
          warning: `${senderName}, iltimos ketma-ket spam yozmang.`,
        };
      }
    }

    // 4. AI Smart Moderation
    if (mod.aiSmartModeration && text.length >= 8) {
      try {
        const verdict = await analyzeGroupMessageForModeration({
          groupTitle,
          senderName,
          messageText: text,
          rules: mod,
        });
        if (verdict.isViolation && verdict.confidence >= 0.72) {
          return {
            reason: `AI nazorat (${verdict.category}): ${verdict.reason}`,
            warning: verdict.suggestedWarning,
          };
        }
      } catch {
        // Fail open if Gemini is temporarily unavailable
      }
    }

    return null;
  }
}

export const telegramBot = new TelegramBotService();
