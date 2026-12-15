import telegramPkg from 'telegram';
import eventsPkg from 'telegram/events/index.js';
import passwordPkg from 'telegram/Password.js';
import helpersPkg from 'telegram/Helpers.js';
import type { Api as ApiType, TelegramClient as TelegramClientType } from 'telegram';
import type { NewMessageEvent } from 'telegram/events/index.js';
import { store } from './store.ts';
import { generatePersonaReply, analyzeGroupMessageForModeration, type ChatTurn } from './gemini.ts';
import type { TelegramDialogSummary, TelegramSessionInfo } from './types.ts';

const { TelegramClient, Api, sessions } = telegramPkg;
const { StringSession } = sessions;
const { NewMessage } = eventsPkg;
const { computeCheck } = passwordPkg;
const { returnBigInt } = helpersPkg;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getEntityDisplayName(entity: unknown): string {
  if (!entity || typeof entity !== 'object') return 'Foydalanuvchi';
  const e = entity as Record<string, unknown>;
  if (typeof e.title === 'string' && e.title.trim()) return e.title.trim();
  const full = [e.firstName, e.lastName]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .join(' ');
  if (full) return full;
  if (typeof e.username === 'string' && e.username.trim()) return `@${e.username}`;
  return 'Foydalanuvchi';
}

function extractErrorCode(err: unknown): string {
  if (!err || typeof err !== 'object') return String(err ?? '');
  const e = err as { errorMessage?: string; message?: string };
  return e.errorMessage || e.message || String(err);
}

const CLIENT_PARAMS = {
  connectionRetries: 50,
  reconnectRetries: 100,
  retryDelay: 2500,
  autoReconnect: true,
  floodSleepThreshold: 60,
  deviceModel: 'TeleTwin AI Server',
  systemVersion: 'Linux',
  appVersion: '2.0.0',
};

class TelegramUserbotService {
  private client: TelegramClientType | null = null;
  private selfId: string | null = null;
  private selfUsername: string | null = null;
  private chatLocks = new Set<string>();
  private watchdogTimer: ReturnType<typeof setInterval> | null = null;
  private isReconnecting = false;
  private manualDisconnect = false;

  async initFromStore() {
    const { apiId, apiHash, sessionString } = store.getSecrets();
    if (apiId && apiHash && sessionString) {
      this.manualDisconnect = false;
      this.ensureWatchdog();
      await this.connectWithSavedSession(apiId, apiHash, sessionString).catch((err) => {
        console.error('Auto-connect Telegram Userbot failed:', err);
      });
    }
  }

  private ensureWatchdog() {
    if (this.watchdogTimer) return;
    this.watchdogTimer = setInterval(() => {
      void this.runHealthCheck();
    }, 25_000);
  }

  private clearWatchdog() {
    if (this.watchdogTimer) {
      clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }
  }

  private async runHealthCheck() {
    if (this.manualDisconnect || this.isReconnecting) return;
    const status = store.getPublicState().userbotStatus;
    if (status === 'awaiting_code' || status === 'awaiting_password') return;

    const { apiId, apiHash, sessionString } = store.getSecrets();
    if (!apiId || !apiHash || !sessionString) return;

    if (!this.client || !this.client.connected) {
      console.log('Userbot connection lost — attempting auto-reconnect...');
      await this.connectWithSavedSession(apiId, apiHash, sessionString);
      return;
    }

    try {
      await Promise.race([
        this.client.getMe(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('PING_TIMEOUT')), 8000)),
      ]);
    } catch (err) {
      const codeStr = extractErrorCode(err);
      if (
        codeStr.includes('AUTH_KEY_UNREGISTERED') ||
        codeStr.includes('SESSION_REVOKED') ||
        codeStr.includes('USER_DEACTIVATED')
      ) {
        this.manualDisconnect = true;
        this.clearWatchdog();
        await this.teardownClient();
        store.setUserbotStatus(
          'error',
          "Telegram sessiyasi boshqa qurilmadan bekor qilindi. Qaytadan kiring.",
        );
        return;
      }
      console.log('Userbot ping failed — reconnecting...', codeStr);
      await this.connectWithSavedSession(apiId, apiHash, sessionString);
    }
  }

  private async teardownClient() {
    if (this.client) {
      try {
        await this.client.disconnect();
      } catch {
        // ignore disconnect errors
      }
      this.client = null;
    }
    this.selfId = null;
    this.selfUsername = null;
  }

  private async connectWithSavedSession(apiId: number, apiHash: string, sessionString: string) {
    if (this.isReconnecting) return;
    this.isReconnecting = true;
    store.setUserbotStatus('connecting');
    try {
      await this.teardownClient();
      const client = new TelegramClient(new StringSession(sessionString), apiId, apiHash, CLIENT_PARAMS);
      await client.connect();
      const authorized = await client.checkAuthorization();
      if (!authorized) {
        this.manualDisconnect = true;
        this.clearWatchdog();
        store.setUserbotStatus('disconnected', 'Sessiya muddati tugagan. Qaytadan kiring.');
        return;
      }
      await this.finalizeClient(client);
    } catch (err) {
      const msg = this.formatTelegramError(err);
      store.setUserbotStatus('error', msg);
    } finally {
      this.isReconnecting = false;
    }
  }

  async connectWithSessionString(params: {
    apiId: number;
    apiHash: string;
    sessionString: string;
  }) {
    const { apiId, apiHash, sessionString } = params;
    if (!Number.isInteger(apiId) || apiId <= 0 || apiId > 2147483647) {
      throw new Error(
        "API ID noto'g'ri: 1 dan 2147483647 gacha bo'lgan butun son bo'lishi shart.",
      );
    }
    if (!apiHash.trim() || apiHash.trim().length < 16) {
      throw new Error("API Hash noto'g'ri yoki to'liq kiritilmagan.");
    }
    if (!sessionString.trim() || sessionString.trim().length < 20) {
      throw new Error("Session String noto'g'ri yoki bo'sh.");
    }

    this.manualDisconnect = false;
    await this.teardownClient();
    store.clearPendingAuth();
    store.setApiCredentials(apiId, apiHash.trim(), store.getSecrets().phoneNumber || '');
    store.setUserbotStatus('connecting');

    try {
      const client = new TelegramClient(
        new StringSession(sessionString.trim()),
        apiId,
        apiHash.trim(),
        CLIENT_PARAMS,
      );
      await client.connect();
      const authorized = await client.checkAuthorization();
      if (!authorized) {
        throw new Error('Kiritilgan Session String yaroqsiz yoki muddati tugagan.');
      }
      await this.finalizeClient(client);
      return store.getPublicState();
    } catch (err) {
      const msg = this.formatTelegramError(err);
      store.setUserbotStatus('error', msg);
      throw new Error(msg);
    }
  }

  private formatTelegramError(err: unknown): string {
    const raw = extractErrorCode(err);
    if (raw.includes('out of range') || raw.includes('2147483647')) {
      return "API ID noto'g'ri (2147483647 dan kichik bo'lishi shart). my.telegram.org > API development tools bo'limidan 'App api_id' raqamini tekshiring.";
    }
    if (raw.includes('API_ID_INVALID')) {
      return "API ID yoki API Hash noto'g'ri. my.telegram.org saytidan olingan qiymatlarni tekshiring.";
    }
    if (raw.includes('PHONE_NUMBER_INVALID')) {
      return "Telefon raqam noto'g'ri formatda. Xalqaro formatda kiriting (masalan: +998901234567).";
    }
    if (raw.includes('PHONE_CODE_INVALID')) {
      return "Tasdiqlash kodi noto'g'ri. Telegramdan kelgan kodni qayta tekshirib kiriting.";
    }
    if (raw.includes('PHONE_CODE_EXPIRED')) {
      return "Tasdiqlash kodi muddati tugagan. Qaytadan kod yuboring.";
    }
    if (raw.includes('PASSWORD_HASH_INVALID')) {
      return "Ikki bosqichli himoya (2FA) paroli noto'g'ri. Qayta tekshirib kiriting.";
    }
    if (raw.includes('FRESH_RESET_AUTHORISATION_FORBIDDEN')) {
      return "Telegram xavfsizlik qoidasi: yangi kirilgan sessiyadan 24 soat o'tmasdan eski qurilmalarni chiqarib bo'lmaydi. Hozircha eski «Tokyo, Japan» sessiyalarini Telegram ilovangizda (Sozlamalar > Qurilmalar) yoping — 24 soatdan keyin bu paneldan ham chiqarib yubora olasiz.";
    }
    if (raw.includes('FLOOD_WAIT')) {
      return "Telegram vaqtinchalik cheklov qo'ydi (juda ko'p urinish). Biroz kutib qayta urining.";
    }
    return raw || 'Telegram bilan bog‘lanishda xatolik yuz berdi.';
  }

  private async ensureAuthClient(): Promise<TelegramClientType> {
    if (this.client) {
      if (!this.client.connected) {
        await this.client.connect();
      }
      return this.client;
    }

    const secrets = store.getSecrets();
    const pending = store.getPendingAuth();
    if (!secrets.apiId || !secrets.apiHash || !pending?.tempSession) {
      throw new Error('Kirish sessiyasi topilmadi. Telefon raqam orqali qaytadan kod yuboring.');
    }

    const client = new TelegramClient(
      new StringSession(pending.tempSession),
      secrets.apiId,
      secrets.apiHash,
      CLIENT_PARAMS,
    );
    await client.connect();
    this.client = client;
    return client;
  }

  async startLogin(params: { apiId: number; apiHash: string; phoneNumber: string }) {
    const { apiId, apiHash, phoneNumber } = params;
    if (!Number.isInteger(apiId) || apiId <= 0 || apiId > 2147483647) {
      const msg =
        "API ID noto'g'ri: my.telegram.org saytidagi 'App api_id' qiymati 1 dan 2147483647 gacha bo'lgan butun son (odatda 7–9 xonali) bo'lishi shart.";
      store.setUserbotStatus('error', msg);
      throw new Error(msg);
    }
    if (!apiHash.trim() || apiHash.trim().length < 16) {
      const msg =
        "API Hash noto'g'ri yoki to'liq kiritilmagan (my.telegram.org saytidagi 32 belgili 'App api_hash').";
      store.setUserbotStatus('error', msg);
      throw new Error(msg);
    }
    if (!phoneNumber.trim()) {
      const msg = "Telefon raqam kiritilishi shart (masalan: +998901234567).";
      store.setUserbotStatus('error', msg);
      throw new Error(msg);
    }

    this.manualDisconnect = false;
    this.clearWatchdog();
    await this.teardownClient();
    store.clearPendingAuth();
    store.setApiCredentials(apiId, apiHash.trim(), phoneNumber.trim());
    store.setUserbotStatus('connecting');

    try {
      const client = new TelegramClient(new StringSession(''), apiId, apiHash.trim(), CLIENT_PARAMS);
      await client.connect();

      const { phoneCodeHash } = await client.sendCode(
        { apiId, apiHash: apiHash.trim() },
        phoneNumber.trim(),
      );

      this.client = client;
      const tempSession = (client.session as unknown as { save(): string }).save();
      store.setPendingAuth({
        phoneCodeHash,
        tempSession,
        step: 'awaiting_code',
      });
      store.setUserbotStatus('awaiting_code');

      return { status: 'awaiting_code' as const };
    } catch (err) {
      const msg = this.formatTelegramError(err);
      store.setUserbotStatus('error', msg);
      throw new Error(msg);
    }
  }

  async submitCode(code: string) {
    const cleanCode = code.trim();
    if (!cleanCode) {
      throw new Error('Tasdiqlash kodini kiriting.');
    }

    const secrets = store.getSecrets();
    const pending = store.getPendingAuth();
    if (!secrets.phoneNumber || !pending?.phoneCodeHash) {
      throw new Error('Tasdiqlash kodi sessiyasi topilmadi. Qaytadan kod yuboring.');
    }

    store.setUserbotStatus('connecting');

    try {
      const client = await this.ensureAuthClient();
      const result = await client.invoke(
        new Api.auth.SignIn({
          phoneNumber: secrets.phoneNumber,
          phoneCodeHash: pending.phoneCodeHash,
          phoneCode: cleanCode,
        }),
      );

      if (result instanceof Api.auth.AuthorizationSignUpRequired) {
        throw new Error("Bu telefon raqamida Telegram akkaunti ro'yxatdan o'tmagan.");
      }

      await this.finalizeClient(client);
      return store.getPublicState();
    } catch (err) {
      const codeStr = extractErrorCode(err);
      if (codeStr.includes('SESSION_PASSWORD_NEEDED')) {
        const tempSession = this.client
          ? (this.client.session as unknown as { save(): string }).save()
          : pending.tempSession;
        store.setPendingAuth({
          phoneCodeHash: pending.phoneCodeHash,
          tempSession,
          step: 'awaiting_password',
        });
        store.setUserbotStatus('awaiting_password');
        return store.getPublicState();
      }

      const msg = this.formatTelegramError(err);
      if (codeStr.includes('PHONE_CODE_INVALID')) {
        store.setUserbotStatus('awaiting_code', msg);
      } else {
        store.setUserbotStatus('error', msg);
      }
      throw new Error(msg);
    }
  }

  async submitPassword(password: string) {
    if (!password) {
      throw new Error('2FA parolni kiriting.');
    }

    store.setUserbotStatus('connecting');

    try {
      const client = await this.ensureAuthClient();
      const passwordSrpResult = await client.invoke(new Api.account.GetPassword());
      const passwordSrpCheck = await computeCheck(passwordSrpResult, password);
      await client.invoke(
        new Api.auth.CheckPassword({
          password: passwordSrpCheck,
        }),
      );

      await this.finalizeClient(client);
      return store.getPublicState();
    } catch (err) {
      const codeStr = extractErrorCode(err);
      const msg = this.formatTelegramError(err);
      if (codeStr.includes('PASSWORD_HASH_INVALID')) {
        store.setUserbotStatus('awaiting_password', msg);
      } else {
        store.setUserbotStatus('error', msg);
      }
      throw new Error(msg);
    }
  }

  private async finalizeClient(client: TelegramClientType) {
    this.client = client;
    this.manualDisconnect = false;
    const me = (await client.getMe()) as ApiType.User;
    this.selfId = String(me.id);
    this.selfUsername = me.username ? me.username.toLowerCase() : null;

    const savedSession = (client.session as unknown as { save(): string }).save();
    store.setUserbotSession(savedSession, {
      id: String(me.id),
      firstName: me.firstName || 'Telegram',
      lastName: me.lastName,
      username: me.username,
      phone: me.phone,
    });

    client.addEventHandler((event: NewMessageEvent) => {
      void this.handleIncomingMessage(event);
    }, new NewMessage({ incoming: true }));

    store.setUserbotStatus('connected');
    this.ensureWatchdog();
  }

  async disconnect(clearSession = false, revokeRemote = false) {
    this.manualDisconnect = true;
    this.clearWatchdog();
    if (revokeRemote && this.client && this.client.connected) {
      try {
        await this.client.invoke(new Api.auth.LogOut());
      } catch {
        // Ignore if session was already invalidated remotely
      }
    }
    await this.teardownClient();
    if (clearSession) {
      store.clearUserbotSession();
    } else {
      store.clearPendingAuth();
      store.setUserbotStatus('disconnected');
    }
  }

  async getAuthorizations(): Promise<TelegramSessionInfo[]> {
    if (!this.client || store.getPublicState().userbotStatus !== 'connected') {
      throw new Error('Shaxsiy Telegram akkauntingiz ulanmagan.');
    }
    const res = await this.client.invoke(new Api.account.GetAuthorizations());
    const list = Array.isArray(res.authorizations) ? res.authorizations : [];
    return list.map((a) => ({
      hash: String(a.hash),
      current: Boolean(a.current),
      officialApp: Boolean(a.officialApp),
      deviceModel: a.deviceModel || 'Nomaʼlum qurilma',
      platform: a.platform || '',
      systemVersion: a.systemVersion || '',
      appName: a.appName || 'Telegram',
      appVersion: a.appVersion || '',
      dateCreated: a.dateCreated ? new Date(a.dateCreated * 1000).toISOString() : '',
      dateActive: a.dateActive ? new Date(a.dateActive * 1000).toISOString() : '',
      ip: a.ip || '',
      country: a.country || '',
      region: a.region || '',
    }));
  }

  async terminateAuthorization(hash: string): Promise<void> {
    if (!this.client || store.getPublicState().userbotStatus !== 'connected') {
      throw new Error('Shaxsiy Telegram akkauntingiz ulanmagan.');
    }
    if (!/^-?\d+$/.test(hash.trim())) {
      throw new Error('Sessiya identifikatori noto‘g‘ri.');
    }
    try {
      await this.client.invoke(
        new Api.account.ResetAuthorization({
          hash: returnBigInt(hash.trim()),
        }),
      );
    } catch (err) {
      throw new Error(this.formatTelegramError(err));
    }
  }

  async terminateOtherAuthorizations(): Promise<void> {
    if (!this.client || store.getPublicState().userbotStatus !== 'connected') {
      throw new Error('Shaxsiy Telegram akkauntingiz ulanmagan.');
    }
    try {
      await this.client.invoke(new Api.auth.ResetAuthorizations());
    } catch (err) {
      throw new Error(this.formatTelegramError(err));
    }
  }

  async getDialogs(limit = 30): Promise<TelegramDialogSummary[]> {
    if (!this.client || store.getPublicState().userbotStatus !== 'connected') {
      return [];
    }
    const dialogs = await this.client.getDialogs({ limit });
    return dialogs.map((d) => ({
      id: String(d.id ?? ''),
      title: d.title || d.name || 'Nomsiz chat',
      username: (d.entity as { username?: string } | undefined)?.username,
      type: d.isGroup ? 'group' : d.isChannel ? 'channel' : 'private',
      unreadCount: d.unreadCount ?? 0,
      lastMessage: d.message?.message?.slice(0, 100),
      lastMessageDate: d.date ? new Date(d.date * 1000).toISOString() : undefined,
    }));
  }

  async sendManualMessage(chatId: string, text: string) {
    if (!this.client || store.getPublicState().userbotStatus !== 'connected') {
      throw new Error('Shaxsiy Telegram akkauntingiz ulanmagan.');
    }
    const cleanText = text.trim();
    if (!cleanText) {
      throw new Error("Xabar matni bo'sh bo'lmasligi kerak.");
    }
    await this.client.sendMessage(chatId, { message: cleanText });
    store.addLog({
      source: 'userbot',
      chatId,
      chatTitle: chatId,
      chatType: 'private',
      senderName: 'Panel Orqali Yuborildi',
      incomingText: '(Qo‘lda yuborilgan xabar)',
      action: 'replied',
      replyText: cleanText,
    });
  }

  private async handleIncomingMessage(event: NewMessageEvent) {
    try {
      const client = this.client;
      if (!client) return;

      const message = event.message;
      if (!message || message.out) return;

      const text = (message.message || '').trim();
      if (!text) return;

      // Skip official Telegram service notifications (777000) and channels
      if (event.isChannel && !event.isGroup) return;

      const peerChatId = message.chatId;
      if (!peerChatId) return;
      const chatId = String(peerChatId);
      if (!chatId || chatId === '777000') return;
      if (this.selfId && String(message.senderId) === this.selfId) return;

      // Prevent concurrent duplicate processing for the same chat
      if (this.chatLocks.has(chatId)) return;
      this.chatLocks.add(chatId);

      try {
        const [senderEntity, chatEntity, recentMessages] = await Promise.all([
          message.getSender().catch(() => null),
          message.getChat().catch(() => null),
          client
            .getMessages(message.chatId, { limit: Math.max(4, store.getPersona().contextWindowMessages) })
            .catch(() => []),
        ]);

        // Ignore other bots
        if (senderEntity && typeof senderEntity === 'object' && (senderEntity as { bot?: boolean }).bot) {
          return;
        }

        const senderName = getEntityDisplayName(senderEntity);
        const senderUsername = (senderEntity as { username?: string } | null)?.username?.toLowerCase();
        const chatTitle = event.isGroup ? getEntityDisplayName(chatEntity) : senderName;

        // Track groups discovered via Userbot
        if (event.isGroup) {
          store.upsertGroup({
            chatId,
            title: chatTitle,
            source: 'userbot',
          });

          const mod = store.getGroupModeration();
          if (mod.enabled && store.isGroupModerationEnabled(chatId)) {
            const lower = text.toLowerCase();
            const hasBannedWord = mod.bannedWords.some((w) => w.trim() && lower.includes(w.trim().toLowerCase()));
            const hasLink =
              mod.antiLink && /(https?:\/\/\S+|t\.me\/\S+|telegram\.me\/\S+|www\.\S+)/i.test(text);

            let isViolation = hasBannedWord || hasLink;
            let violationReason = hasBannedWord
              ? "Taqiqlangan so'z"
              : hasLink
                ? 'Ruxsatsiz havola'
                : '';

            if (!isViolation && mod.aiSmartModeration && text.length >= 10) {
              const verdict = await analyzeGroupMessageForModeration({
                groupTitle: chatTitle,
                senderName,
                messageText: text,
                rules: mod,
              }).catch(() => null);
              if (verdict?.isViolation && verdict.confidence >= 0.78) {
                isViolation = true;
                violationReason = `AI nazorat (${verdict.category}): ${verdict.reason}`;
              }
            }

            if (isViolation && mod.autoDeleteViolations) {
              try {
                await client.deleteMessages(message.chatId, [message.id], { revoke: true });
                store.incrementGroupDeleted(chatId);
                store.addLog({
                  source: 'userbot',
                  chatId,
                  chatTitle,
                  chatType: 'group',
                  senderName,
                  incomingText: text,
                  action: 'deleted_spam',
                  reason: violationReason,
                });
                return;
              } catch {
                // User might not be admin in this group; fall through normally
              }
            }
          }
        }

        const settings = store.getUserbotSettings();
        if (!settings.enabled) return;

        // Check blacklist
        const isBlacklisted = settings.blacklistedChats.some((item) => {
          const norm = item.trim().toLowerCase().replace(/^@/, '');
          return norm === chatId.toLowerCase() || (senderUsername && norm === senderUsername);
        });
        if (isBlacklisted) {
          store.addLog({
            source: 'userbot',
            chatId,
            chatTitle,
            chatType: event.isGroup ? 'group' : 'private',
            senderName,
            incomingText: text,
            action: 'ignored',
            reason: "Qora ro'yxatdagi chat",
          });
          return;
        }

        // Determine if we should reply in this chat context
        if (event.isGroup) {
          if (!settings.replyInGroupsWhenMentioned) return;
          const mentionedByUsername = this.selfUsername ? text.toLowerCase().includes(`@${this.selfUsername}`) : false;
          let repliedToMe = false;
          if (message.isReply) {
            const replyMsg = await message.getReplyMessage().catch(() => null);
            repliedToMe = Boolean(replyMsg?.out);
          }
          if (!mentionedByUsername && !repliedToMe) return;
        } else {
          if (settings.replyMode === 'whitelist-only') {
            const isWhitelisted = settings.whitelistedChats.some((item) => {
              const norm = item.trim().toLowerCase().replace(/^@/, '');
              return norm === chatId.toLowerCase() || (senderUsername && norm === senderUsername);
            });
            if (!isWhitelisted) return;
          }
        }

        const persona = store.getPersona();

        // Offline-only guard: if real owner sent a message in last N minutes, don't interrupt
        if (settings.offlineOnlyMode && !event.isGroup) {
          const thresholdSec = settings.offlineMinutesThreshold * 60;
          const nowSec = Math.floor(Date.now() / 1000);
          const ownerRecentlyReplied = recentMessages.some(
            (m) => m.out && typeof m.date === 'number' && nowSec - m.date < thresholdSec,
          );
          if (ownerRecentlyReplied) {
            store.addLog({
              source: 'userbot',
              chatId,
              chatTitle,
              chatType: 'private',
              senderName,
              incomingText: text,
              action: 'ignored',
              reason: `Egasi yaqinda (${settings.offlineMinutesThreshold} daq ichida) o'zi javob yozgan`,
            });
            return;
          }
        }

        const history: ChatTurn[] = recentMessages
          .filter((m) => m.id !== message.id && Boolean(m.message?.trim()))
          .reverse()
          .map((m) => ({
            sender: m.out ? 'me' : 'them',
            name: m.out ? persona.displayName : senderName,
            text: m.message.trim(),
          }));

        if (settings.markAsRead && message.chatId) {
          void client.markAsRead(message.chatId).catch(() => {});
        }

        if (settings.showTypingIndicator && message.chatId) {
          void client
            .invoke(
              new Api.messages.SetTyping({
                peer: message.chatId,
                action: new Api.SendMessageTypingAction(),
              }),
            )
            .catch(() => {});
        }

        const delayMs = Math.min(8, Math.max(0, persona.autoReplyDelaySec)) * 1000;
        const [{ reply, sources }] = await Promise.all([
          generatePersonaReply({
            persona,
            senderName,
            chatTitle,
            isGroup: Boolean(event.isGroup),
            incomingText: text,
            history,
          }),
          delayMs > 0 ? sleep(delayMs) : Promise.resolve(),
        ]);

        await client.sendMessage(peerChatId, {
          message: reply,
          replyTo: event.isGroup ? message.id : undefined,
        });

        store.addLog({
          source: 'userbot',
          chatId,
          chatTitle,
          chatType: event.isGroup ? 'group' : 'private',
          senderName,
          incomingText: text,
          action: 'replied',
          replyText: reply,
          sources: sources.length > 0 ? sources : undefined,
        });
      } finally {
        this.chatLocks.delete(chatId);
      }
    } catch (err) {
      console.error('Userbot message handler error:', err);
      store.addLog({
        source: 'userbot',
        chatId: String(event.message?.chatId ?? 'unknown'),
        chatTitle: 'Xatolik',
        chatType: event.isGroup ? 'group' : 'private',
        senderName: 'Tizim',
        incomingText: event.message?.message?.slice(0, 100) || '',
        action: 'error',
        reason: err instanceof Error ? err.message : "Javob berishda xatolik",
      });
    }
  }
}

export const telegramUserbot = new TelegramUserbotService();
