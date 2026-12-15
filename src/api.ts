import type {
  ChatTurn,
  GroupModerationConfig,
  PersonaConfig,
  PublicAppState,
  TelegramDialogSummary,
  UserbotSettings,
} from './types';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : `So'rov xatosi (${res.status})`);
  }
  return data as T;
}

export const api = {
  getState: () => request<PublicAppState>('/api/state'),

  updatePersona: (persona: Partial<PersonaConfig>) =>
    request<{ persona: PersonaConfig }>('/api/persona', {
      method: 'PUT',
      body: JSON.stringify(persona),
    }),

  updateUserbotSettings: (settings: Partial<UserbotSettings>) =>
    request<{ userbotSettings: UserbotSettings }>('/api/userbot/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),

  startUserbotLogin: (payload: { apiId: number; apiHash: string; phoneNumber: string }) =>
    request<{ ok: boolean; status: string; state: PublicAppState }>('/api/userbot/start-login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  verifyUserbotCode: (code: string) =>
    request<{ ok: boolean; state: PublicAppState }>('/api/userbot/verify-code', {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),

  verifyUserbotPassword: (password: string) =>
    request<{ ok: boolean; state: PublicAppState }>('/api/userbot/verify-password', {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),

  pingHealth: () =>
    request<{ ok: boolean; userbotStatus: string; botStatus: string }>('/api/health'),

  connectUserbotSession: (payload: { apiId: number; apiHash: string; sessionString: string }) =>
    request<{ ok: boolean; state: PublicAppState }>('/api/userbot/connect-session', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  exportUserbotSecrets: () =>
    request<{
      TELEGRAM_API_ID: string;
      TELEGRAM_API_HASH: string;
      TELEGRAM_SESSION: string;
      TELEGRAM_BOT_TOKEN: string;
    }>('/api/userbot/export-secrets', {
      method: 'POST',
    }),

  disconnectUserbot: (clearSession = false, revokeRemote = false) =>
    request<{ ok: boolean; state: PublicAppState }>('/api/userbot/disconnect', {
      method: 'POST',
      body: JSON.stringify({ clearSession, revokeRemote }),
    }),

  getUserbotSessions: () =>
    request<{ sessions: import('./types').TelegramSessionInfo[] }>('/api/userbot/sessions'),

  terminateUserbotSession: (hash: string) =>
    request<{ ok: boolean; sessions: import('./types').TelegramSessionInfo[] }>(
      '/api/userbot/sessions/terminate',
      {
        method: 'POST',
        body: JSON.stringify({ hash }),
      },
    ),

  terminateOtherUserbotSessions: () =>
    request<{ ok: boolean; sessions: import('./types').TelegramSessionInfo[] }>(
      '/api/userbot/sessions/terminate',
      {
        method: 'POST',
        body: JSON.stringify({ allOthers: true }),
      },
    ),

  getUserbotDialogs: () => request<{ dialogs: TelegramDialogSummary[] }>('/api/userbot/dialogs'),

  sendUserbotMessage: (chatId: string, text: string) =>
    request<{ ok: boolean }>('/api/userbot/send', {
      method: 'POST',
      body: JSON.stringify({ chatId, text }),
    }),

  connectBot: (token: string) =>
    request<{ ok: boolean; state: PublicAppState }>('/api/bot/connect', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),

  disconnectBot: (clearCredentials = false) =>
    request<{ ok: boolean; state: PublicAppState }>('/api/bot/disconnect', {
      method: 'POST',
      body: JSON.stringify({ clearCredentials }),
    }),

  updateGroupModeration: (config: Partial<GroupModerationConfig>) =>
    request<{ groupModeration: GroupModerationConfig }>('/api/groups/moderation', {
      method: 'PUT',
      body: JSON.stringify(config),
    }),

  toggleGroupModeration: (chatId: string, active: boolean) =>
    request<{ ok: boolean }>(`/api/groups/${encodeURIComponent(chatId)}/toggle`, {
      method: 'POST',
      body: JSON.stringify({ active }),
    }),

  announceInGroup: (chatId: string, text: string) =>
    request<{ ok: boolean }>(`/api/groups/${encodeURIComponent(chatId)}/announce`, {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),

  simulateChat: (payload: {
    senderName: string;
    incomingText: string;
    isGroup: boolean;
    mode?: 'persona' | 'gemini';
    chatTitle?: string;
    history: ChatTurn[];
  }) =>
    request<{ reply: string; sources?: import('./types').GroundingSource[] }>('/api/simulator/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  generateDigest: () =>
    request<{ digest: string }>('/api/digest', {
      method: 'POST',
    }),

  clearLogs: () =>
    request<{ ok: boolean }>('/api/logs', {
      method: 'DELETE',
    }),
};
