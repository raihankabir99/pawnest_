export interface StaffSyncLike<TOrder = unknown> {
  ok: boolean;
  reason?: string;
  order?: TOrder;
}

export interface StaffOrderChangeResult<TApplied = unknown, TOrder = unknown> {
  ok: boolean;
  reason?: 'not_allowed' | 'sync_failed' | 'apply_failed' | 'timeout' | 'conflict' | string;
  applied?: TApplied;
  result?: StaffSyncLike<TOrder>;
}

export function commitStaffOrderChange<TPreview = unknown, TApplied = unknown, TOrder = unknown>(input: {
  preview: TPreview | null;
  sync: (preview: TPreview) => Promise<boolean | StaffSyncLike<TOrder>> | boolean | StaffSyncLike<TOrder>;
  apply?: (syncResult?: StaffSyncLike<TOrder>) => TApplied | null;
}): Promise<StaffOrderChangeResult<TApplied, TOrder>>;
