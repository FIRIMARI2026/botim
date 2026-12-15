export type LanguageStyle = 'uz-latin' | 'uz-cyrillic' | 'uz-ru-mix' | 'en-uz-mix';
export type ToneStyle = 'friendly-casual' | 'balanced-natural' | 'professional-warm' | 'short-direct';
export type ReplyLength = 'short' | 'medium' | 'adaptive';
export type EmojiUsage = 'none' | 'minimal' | 'expressive';

export interface ExampleDialogue {
  id: string;
  incoming: string;
  myReply: string;
}

export interface PersonaConfig {
  displayName: string;
  bio: string;
  languageStyle: LanguageStyle;
  tone: ToneStyle;
  replyLength: ReplyLength;
  emojiUsage: EmojiUsage;
  signaturePhrases: string[];
  exampleDialogues: ExampleDialogue[];
  forbiddenTopics: string[];
  autoReplyDelaySec: number;
  contextWindowMessages: number;
  webSearchEnabled: boolean;
}

export type UserbotReplyMode =
  | 'all-private'
  | 'whitelist-only'
  | 'all-except-muted'
  | 'mentions-and-private';

export interface UserbotSettings {
  enabled: boolean;
  replyMode: UserbotReplyMode;
  whitelistedChats: string[];
  blacklistedChats: string[];
  replyInGroupsWhenMentioned: boolean;
  markAsRead: boolean;
  showTypingIndicator: boolean;
  offlineOnlyMode: boolean;
  offlineMinutesThreshold: number;
}

export interface GroupModerationConfig {
  enabled: boolean;
  antiLink: boolean;
  antiSpamFlood: boolean;
  aiSmartModeration: boolean;
  autoDeleteViolations: boolean;
  warnBeforeMute: number;
  bannedWords: string[];
  welcomeEnabled: boolean;
  welcomeTemplate: string;
  groupRulesText: string;
  botAutoReplyInGroups: boolean;
  botAutoReplyInPrivate: boolean;
  botAnswerAllGroupQuestions: boolean;
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export type LogSource = 'userbot' | 'bot' | 'simulator';
export type LogAction =
  | 'replied'
  | 'ignored'
  | 'deleted_spam'
  | 'warned'
  | 'muted'
  | 'welcomed'
  | 'command'
  | 'error';

export interface LogEntry {
  id: string;
  timestamp: string;
  source: LogSource;
  chatId: string;
  chatTitle: string;
  chatType: 'private' | 'group' | 'supergroup';
  senderName: string;
  incomingText: string;
  action: LogAction;
  replyText?: string;
  reason?: string;
  sources?: GroundingSource[];
}

export interface ManagedGroup {
  chatId: string;
  title: string;
  memberCount?: number;
  source: 'bot' | 'userbot';
  moderationActive: boolean;
  lastActiveAt: string;
  warningsCount: number;
  deletedCount: number;
}

export interface TelegramDialogSummary {
  id: string;
  title: string;
  username?: string;
  type: 'private' | 'group' | 'channel';
  unreadCount: number;
  lastMessage?: string;
  lastMessageDate?: string;
}

export interface TelegramSessionInfo {
  hash: string;
  current: boolean;
  officialApp: boolean;
  deviceModel: string;
  platform: string;
  systemVersion: string;
  appName: string;
  appVersion: string;
  dateCreated: string;
  dateActive: string;
  ip: string;
  country: string;
  region: string;
}

export type UserbotConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'awaiting_code'
  | 'awaiting_password'
  | 'connected'
  | 'error';

export type BotConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'error';

export interface PublicAppState {
  userbotStatus: UserbotConnectionStatus;
  userbotError?: string;
  userbotAccount?: {
    id: string;
    firstName: string;
    lastName?: string;
    username?: string;
    maskedPhone: string;
  };
  hasApiCredentials: boolean;
  botStatus: BotConnectionStatus;
  botError?: string;
  botAccount?: {
    id: string;
    username: string;
    firstName: string;
  };
  hasBotToken: boolean;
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
    activeGroupsCount: number;
  };
}

export interface ChatTurn {
  sender: 'me' | 'them';
  name: string;
  text: string;
  sources?: GroundingSource[];
}
