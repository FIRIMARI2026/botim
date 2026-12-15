import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  BotConnectionStatus,
  GroupModerationConfig,
  LogEntry,
  ManagedGroup,
  PersonaConfig,
  PublicAppState,
  UserbotConnectionStatus,
  UserbotSettings,
} from './types.ts';

interface PersistedData {
  apiId?: number;
  apiHash?: string;
  phoneNumber?: string;
  sessionString?: string;
  pendingAuth?: {
    phoneCodeHash: string;
    tempSession: string;
    step: 'awaiting_code' | 'awaiting_password';
  };
  botToken?: string;
  userbotAccount?: {
    id: string;
    firstName: string;
    lastName?: string;
    username?: string;
    maskedPhone: string;
  };
  botAccount?: {
    id: string;
    username: string;
    firstName: string;
  };
  persona: PersonaConfig;
  userbotSettings: UserbotSettings;
  groupModeration: GroupModerationConfig;
  groups: ManagedGroup[];
  logs: LogEntry[];
  stats: {
    totalReplies: number;
    userbotReplies: number;
    botReplies: number;
    moderatedActions: number;
  };
  warningsMap: Record<string, number>;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_FILE = path.join(DATA_DIR, 'state.json');

const DEFAULT_PERSONA: PersonaConfig = {
  displayName: 'Akkaunt Egasi',
  bio: "O'zbekistonlik foydalanuvchi. Do'stona, samimiy va lo'nda muloqot qiladi. Ish va shaxsiy masalalarda aniq javob beradi.",
  languageStyle: 'uz-latin',
  tone: 'balanced-natural',
  replyLength: 'adaptive',
  emojiUsage: 'minimal',
  signaturePhrases: ["xo'p bo'ladi", "gap yo'q", "hozir qarab ko'raman", 'tushunarli'],
  exampleDialogues: [
    {
      id: 'ex-1',
      incoming: 'Assalomu alaykum, bugun uchrashamizmi?',
      myReply: "Va alaykum assalom! Kechki payt 6 lardan keyin bo'sh bo'laman, o'shanda ko'rishsak bo'ladi.",
    },
    {
      id: 'ex-2',
      incoming: 'Faylni tashlab bera olasizmi?',
      myReply: "Xo'p, birozdan keyin kompyuter oldiga o'tib tashlab beraman.",
    },
  ],
  forbiddenTopics: ['bank karta paroli', 'SMS kodlar', 'pul o‘tkazmalari va qarz berish'],
  autoReplyDelaySec: 0,
  contextWindowMessages: 10,
  webSearchEnabled: true,
};

const DEFAULT_USERBOT_SETTINGS: UserbotSettings = {
  enabled: true,
  replyMode: 'all-private',
  whitelistedChats: [],
  blacklistedChats: [],
  replyInGroupsWhenMentioned: true,
  markAsRead: true,
  showTypingIndicator: true,
  offlineOnlyMode: false,
  offlineMinutesThreshold: 3,
};

const DEFAULT_GROUP_MODERATION: GroupModerationConfig = {
  enabled: true,
  antiLink: true,
  antiSpamFlood: true,
  aiSmartModeration: true,
  autoDeleteViolations: true,
  warnBeforeMute: 3,
  bannedWords: ['kazino', '1xbet', 'stavka', 'tez boyish', 'kripto signal'],
  welcomeEnabled: true,
  welcomeTemplate: "Xush kelibsiz, {name}! {group} guruhiga qo'shilganingizdan xursandmiz. Qoidalarni ko'rish uchun /qoida yozing.",
  groupRulesText:
    "1. Hurmat bilan muloqot qiling.\n2. Ruxsatsiz reklama, havola va spam tarqatmang.\n3. Mavzudan chetga chiqmang.",
  botAutoReplyInGroups: true,
  botAutoReplyInPrivate: true,
  botAnswerAllGroupQuestions: false,
};

function maskPhone(phone?: string): string {
  if (!phone) return '';
  const cleaned = phone.trim();
  if (cleaned.length <= 5) return '•••••';
  return `${cleaned.slice(0, 4)} ••• •• ${cleaned.slice(-2)}`;
}

class AppStore {
  private data: PersistedData;
  private userbotStatus: UserbotConnectionStatus = 'disconnected';
  private userbotError?: string;
  private botStatus: BotConnectionStatus = 'disconnected';
  private botError?: string;
  private sseClients = new Set<(payload: string) => void>();

  constructor() {
    this.data = this.load();
    this.applyEnvOverrides();
    if (!this.data.sessionString && this.data.pendingAuth) {
      this.userbotStatus = this.data.pendingAuth.step;
    }
  }

  private load(): PersistedData {
    try {
      if (fs.existsSync(STORE_FILE)) {
        const raw = fs.readFileSync(STORE_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<PersistedData>;
        return {
          apiId: parsed.apiId,
          apiHash: parsed.apiHash,
          phoneNumber: parsed.phoneNumber,
          sessionString: parsed.sessionString,
          pendingAuth: parsed.pendingAuth,
          botToken: parsed.botToken,
          userbotAccount: parsed.userbotAccount,
          botAccount: parsed.botAccount,
          persona: { ...DEFAULT_PERSONA, ...(parsed.persona ?? {}) },
          userbotSettings: { ...DEFAULT_USERBOT_SETTINGS, ...(parsed.userbotSettings ?? {}) },
          groupModeration: { ...DEFAULT_GROUP_MODERATION, ...(parsed.groupModeration ?? {}) },
          groups: Array.isArray(parsed.groups) ? parsed.groups : [],
          logs: Array.isArray(parsed.logs) ? parsed.logs.slice(0, 200) : [],
          stats: {
            totalReplies: parsed.stats?.totalReplies ?? 0,
            userbotReplies: parsed.stats?.userbotReplies ?? 0,
            botReplies: parsed.stats?.botReplies ?? 0,
            moderatedActions: parsed.stats?.moderatedActions ?? 0,
          },
          warningsMap: parsed.warningsMap ?? {},
        };
      }
    } catch {
      // Fallback to fresh defaults if file cannot be read
    }

    return {
      persona: structuredClone(DEFAULT_PERSONA),
      userbotSettings: structuredClone(DEFAULT_USERBOT_SETTINGS),
      groupModeration: structuredClone(DEFAULT_GROUP_MODERATION),
      groups: [],
      logs: [],
      stats: {
        totalReplies: 0,
        userbotReplies: 0,
        botReplies: 0,
        moderatedActions: 0,
      },
      warningsMap: {},
    };
  }

  private applyEnvOverrides() {
    if (!this.data.botToken && process.env.TELEGRAM_BOT_TOKEN?.trim()) {
      this.data.botToken = process.env.TELEGRAM_BOT_TOKEN.trim();
    }
    if (!this.data.apiId && process.env.TELEGRAM_API_ID?.trim()) {
      const parsedId = Number(process.env.TELEGRAM_API_ID.trim());
      if (Number.isFinite(parsedId) && parsedId > 0) {
        this.data.apiId = parsedId;
      }
    }
    if (!this.data.apiHash && process.env.TELEGRAM_API_HASH?.trim()) {
      this.data.apiHash = process.env.TELEGRAM_API_HASH.trim();
    }
    if (!this.data.sessionString && process.env.TELEGRAM_SESSION?.trim()) {
      this.data.sessionString = process.env.TELEGRAM_SESSION.trim();
    }
  }

  private save() {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
      const tmp = `${STORE_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), { encoding: 'utf-8', mode: 0o600 });
      fs.renameSync(tmp, STORE_FILE);
    } catch (err) {
      console.error('Failed to persist store:', err);
    }
  }

  subscribe(listener: (payload: string) => void): () => void {
    this.sseClients.add(listener);
    return () => {
      this.sseClients.delete(listener);
    };
  }

  broadcastState() {
    const payload = JSON.stringify({ type: 'state', state: this.getPublicState() });
    for (const listener of this.sseClients) {
      listener(payload);
    }
  }

  broadcastLog(entry: LogEntry) {
    const payload = JSON.stringify({ type: 'log', entry, stats: this.getPublicState().stats });
    for (const listener of this.sseClients) {
      listener(payload);
    }
  }

  getSecrets() {
    return {
      apiId: this.data.apiId,
      apiHash: this.data.apiHash,
      phoneNumber: this.data.phoneNumber,
      sessionString: this.data.sessionString,
      botToken: this.data.botToken,
    };
  }

  setApiCredentials(apiId: number, apiHash: string, phoneNumber: string) {
    this.data.apiId = apiId;
    this.data.apiHash = apiHash;
    this.data.phoneNumber = phoneNumber;
    this.save();
    this.broadcastState();
  }

  getPendingAuth() {
    return this.data.pendingAuth;
  }

  setPendingAuth(pending: {
    phoneCodeHash: string;
    tempSession: string;
    step: 'awaiting_code' | 'awaiting_password';
  }) {
    this.data.pendingAuth = pending;
    this.save();
  }

  clearPendingAuth() {
    this.data.pendingAuth = undefined;
    this.save();
  }

  setUserbotSession(
    sessionString: string,
    account: { id: string; firstName: string; lastName?: string; username?: string; phone?: string },
  ) {
    this.data.sessionString = sessionString;
    this.data.pendingAuth = undefined;
    this.data.userbotAccount = {
      id: account.id,
      firstName: account.firstName,
      lastName: account.lastName,
      username: account.username,
      maskedPhone: maskPhone(account.phone || this.data.phoneNumber),
    };
    this.save();
    this.broadcastState();
  }

  clearUserbotSession() {
    this.data.sessionString = undefined;
    this.data.pendingAuth = undefined;
    this.data.userbotAccount = undefined;
    this.userbotStatus = 'disconnected';
    this.userbotError = undefined;
    this.save();
    this.broadcastState();
  }

  setUserbotStatus(status: UserbotConnectionStatus, error?: string) {
    this.userbotStatus = status;
    this.userbotError = error;
    this.broadcastState();
  }

  setBotCredentials(token: string, account: { id: string; username: string; firstName: string }) {
    this.data.botToken = token;
    this.data.botAccount = account;
    this.save();
    this.broadcastState();
  }

  clearBotCredentials() {
    this.data.botToken = undefined;
    this.data.botAccount = undefined;
    this.botStatus = 'disconnected';
    this.botError = undefined;
    this.save();
    this.broadcastState();
  }

  setBotStatus(status: BotConnectionStatus, error?: string) {
    this.botStatus = status;
    this.botError = error;
    this.broadcastState();
  }

  private stripUndefined<T extends object>(patch: Partial<T>): Partial<T> {
    const clean: Partial<T> = {};
    for (const [k, v] of Object.entries(patch)) {
      if (v !== undefined) {
        (clean as Record<string, unknown>)[k] = v;
      }
    }
    return clean;
  }

  getPersona(): PersonaConfig {
    return this.data.persona;
  }

  updatePersona(patch: Partial<PersonaConfig>) {
    this.data.persona = {
      ...DEFAULT_PERSONA,
      ...this.data.persona,
      ...this.stripUndefined(patch),
    };
    this.save();
    this.broadcastState();
    return this.data.persona;
  }

  getUserbotSettings(): UserbotSettings {
    return this.data.userbotSettings;
  }

  updateUserbotSettings(patch: Partial<UserbotSettings>) {
    this.data.userbotSettings = {
      ...DEFAULT_USERBOT_SETTINGS,
      ...this.data.userbotSettings,
      ...this.stripUndefined(patch),
    };
    this.save();
    this.broadcastState();
    return this.data.userbotSettings;
  }

  getGroupModeration(): GroupModerationConfig {
    return this.data.groupModeration;
  }

  updateGroupModeration(patch: Partial<GroupModerationConfig>) {
    this.data.groupModeration = {
      ...DEFAULT_GROUP_MODERATION,
      ...this.data.groupModeration,
      ...this.stripUndefined(patch),
    };
    this.save();
    this.broadcastState();
    return this.data.groupModeration;
  }

  upsertGroup(group: Partial<ManagedGroup> & { chatId: string; title: string; source: 'bot' | 'userbot' }) {
    const idx = this.data.groups.findIndex((g) => g.chatId === group.chatId);
    const now = new Date().toISOString();
    if (idx === -1) {
      this.data.groups.unshift({
        chatId: group.chatId,
        title: group.title,
        memberCount: group.memberCount,
        source: group.source,
        moderationActive: group.moderationActive ?? true,
        lastActiveAt: now,
        warningsCount: group.warningsCount ?? 0,
        deletedCount: group.deletedCount ?? 0,
      });
    } else {
      const existing = this.data.groups[idx];
      this.data.groups[idx] = {
        ...existing,
        ...group,
        lastActiveAt: now,
      };
    }
    this.save();
    this.broadcastState();
  }

  toggleGroupModeration(chatId: string, active: boolean) {
    const target = this.data.groups.find((g) => g.chatId === chatId);
    if (target) {
      target.moderationActive = active;
      this.save();
      this.broadcastState();
    }
    return target;
  }

  isGroupModerationEnabled(chatId: string): boolean {
    const target = this.data.groups.find((g) => g.chatId === chatId);
    return target ? target.moderationActive : true;
  }

  addWarning(chatId: string, userId: string): number {
    const key = `${chatId}:${userId}`;
    const count = (this.data.warningsMap[key] ?? 0) + 1;
    this.data.warningsMap[key] = count;
    const grp = this.data.groups.find((g) => g.chatId === chatId);
    if (grp) {
      grp.warningsCount += 1;
    }
    this.save();
    return count;
  }

  resetWarnings(chatId: string, userId: string) {
    const key = `${chatId}:${userId}`;
    delete this.data.warningsMap[key];
    this.save();
  }

  incrementGroupDeleted(chatId: string) {
    const grp = this.data.groups.find((g) => g.chatId === chatId);
    if (grp) {
      grp.deletedCount += 1;
      this.save();
    }
  }

  addLog(entryInput: Omit<LogEntry, 'id' | 'timestamp'>): LogEntry {
    const entry: LogEntry = {
      id: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      ...entryInput,
    };
    this.data.logs.unshift(entry);
    if (this.data.logs.length > 200) {
      this.data.logs.length = 200;
    }

    if (entry.action === 'replied' && entry.source !== 'simulator') {
      this.data.stats.totalReplies += 1;
      if (entry.source === 'userbot') this.data.stats.userbotReplies += 1;
      if (entry.source === 'bot') this.data.stats.botReplies += 1;
    } else if (
      entry.action === 'deleted_spam' ||
      entry.action === 'warned' ||
      entry.action === 'muted'
    ) {
      this.data.stats.moderatedActions += 1;
    }

    this.save();
    this.broadcastLog(entry);
    return entry;
  }

  clearLogs() {
    this.data.logs = [];
    this.save();
    this.broadcastState();
  }

  getLogs(): LogEntry[] {
    return this.data.logs;
  }

  getPublicState(): PublicAppState {
    return {
      userbotStatus: this.userbotStatus,
      userbotError: this.userbotError,
      userbotAccount: this.data.userbotAccount,
      hasApiCredentials: Boolean(this.data.apiId && this.data.apiHash),
      botStatus: this.botStatus,
      botError: this.botError,
      botAccount: this.data.botAccount,
      hasBotToken: Boolean(this.data.botToken),
      persona: this.data.persona,
      userbotSettings: this.data.userbotSettings,
      groupModeration: this.data.groupModeration,
      groups: this.data.groups,
      logs: this.data.logs,
      stats: {
        ...this.data.stats,
        activeGroupsCount: this.data.groups.filter((g) => g.moderationActive).length,
      },
    };
  }
}

export const store = new AppStore();
