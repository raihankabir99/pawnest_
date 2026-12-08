export function isUuid(value: unknown): boolean;

export function reconcileLocalOverrides<T extends object>(input: {
  localOverrides?: Partial<T>;
  overridesUpdatedAt?: string;
  remoteMascot?: Partial<T>;
  remoteUpdatedAt?: string;
}): Partial<T>;

export function reconcileMascotLayers<T extends object>(input: {
  defaults?: Partial<T>;
  shipped?: Partial<T>;
  remote?: Partial<T>;
  localOverrides?: Partial<T>;
}): T;

export function filterActiveMissRows<T extends { resolved?: boolean }>(rows: T[]): T[];

export function mergeBotMisses<
  T extends { id: string; query: string; at: string; path: string; count: number },
>(
  localMisses: T[],
  remoteMisses: T[],
  missKeyFn: (query: string) => string,
  maxMisses?: number,
): T[];

export function reconcilePublicKnowledge<
  T extends { id: string; enabled?: boolean; remoteId?: string },
>(currentKnowledge: T[], remoteActive: T[] | null | undefined): T[];

export function syncConversationToBackend(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  conversation: {
    id: string;
    sample?: boolean;
    needsHuman?: boolean;
    resolved?: boolean;
    messages: Array<{
      id: string;
      role: 'visitor' | 'bot';
      text: string;
      entryId?: string;
      sources?: string[];
    }>;
  },
  pagePath: string,
  deps: {
    remoteId: string;
    syncedMessages?: Record<string, string>;
    handoffSynced?: boolean;
    markMessageSynced?: (messageId: string) => void;
    markHandoffSynced?: (conversationId: string) => void;
  },
): Promise<boolean>;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function fetchActiveMissesFromBackend(supabase: any): Promise<Record<string, unknown>[] | null>;

export function resolveMissInBackend(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  tokenKey: string,
): Promise<{ ok: boolean; error?: string }>;

export function resolveAllMissesInBackend(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
): Promise<{ ok: boolean; error?: string }>;

export function fetchPublicKnowledgeFromBackend(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
): Promise<Record<string, unknown>[] | null>;

export function saveKnowledgeEntryToBackend(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  entry: {
    id: string;
    remoteId?: string;
    category: string;
    question: string;
    answer: string;
    keywords: string[];
    enabled: boolean;
  },
  sortOrder: number,
  generateId: () => string,
): Promise<{ ok: boolean; remoteId?: string; error?: string }>;

export function deleteKnowledgeEntryFromBackend(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  entry: { id: string; remoteId?: string; question: string },
): Promise<{ ok: boolean; error?: string }>;
