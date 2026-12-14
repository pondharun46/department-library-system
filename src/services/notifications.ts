import { supabase } from '@/lib/supabase';
import { createAuditLog } from '@/services/auditLogs';
import type {
  NotificationSettings,
  NotificationSettingsUpdate,
} from '@/types';

export interface Notification {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  is_read: boolean;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

export async function getNotifications(): Promise<Notification[]> {
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(
      error.message || 'Unable to load notifications.'
    );
  }

  return (data ?? []) as Notification[];
}

export async function getUnreadNotifications(): Promise<Notification[]> {
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('is_read', false)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(
      error.message || 'Unable to load unread notifications.'
    );
  }

  return (data ?? []) as Notification[];
}

/**
 * Count of the signed-in user's unread notifications. RLS restricts
 * the query to the caller's own rows, so the count is always scoped.
 */
export async function getUnreadNotificationCount(): Promise<number> {
  const { count, error } = await supabase
    .from('notifications')
    .select('*', { count: 'exact', head: true })
    .eq('is_read', false);

  if (error) {
    throw new Error(
      error.message || 'Unable to load unread notification count.'
    );
  }

  return count ?? 0;
}

export async function markNotificationAsRead(
  notificationId: string
): Promise<boolean> {
  const { error } = await supabase
    .from('notifications')
    .update({
      is_read: true,
    })
    .eq('id', notificationId);

  if (error) {
    throw new Error(
      error.message || 'Unable to mark notification as read.'
    );
  }

  return true;
}

export async function markAllNotificationsAsRead(): Promise<boolean> {
  const { error } = await supabase
    .from('notifications')
    .update({
      is_read: true,
    })
    .eq('is_read', false);

  if (error) {
    throw new Error(
      error.message || 'Unable to mark notifications as read.'
    );
  }

  return true;
}

/**
 * Defaults applied when the caller has never saved preferences.
 * The backend senders treat a missing notification_settings row as
 * "all enabled", so these defaults mirror that exactly.
 */
export const DEFAULT_NOTIFICATION_SETTINGS: Omit<
  NotificationSettings,
  'user_id' | 'created_at' | 'updated_at'
> = {
  fine_notifications: true,
  due_date_reminders: true,
  reservation_notifications: true,
};

/**
 * Loads the signed-in user's persisted notification preferences from
 * `notification_settings`. RLS scopes the row to auth.uid(). When no
 * row exists yet (the common case), the all-enabled defaults are
 * returned without writing anything.
 */
export async function getNotificationSettings(): Promise<NotificationSettings> {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    throw new Error('You must be signed in to load notification settings.');
  }

  const { data, error } = await supabase
    .from('notification_settings')
    .select('*')
    .eq('user_id', user.id)
    .maybeSingle();

  if (error) {
    throw new Error(
      error.message || 'Unable to load notification settings.'
    );
  }

  if (!data) {
    return {
      ...DEFAULT_NOTIFICATION_SETTINGS,
      user_id: user.id,
      created_at: '',
      updated_at: '',
    };
  }

  return data as NotificationSettings;
}

/**
 * Persists preference changes for the signed-in user (upsert keyed by
 * user_id = auth.uid(); RLS enforces ownership on both INSERT and
 * UPDATE). `updated_at` is maintained by the database trigger.
 */
export async function updateNotificationSettings(
  update: NotificationSettingsUpdate
): Promise<NotificationSettings> {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    throw new Error('You must be signed in to save notification settings.');
  }

  const current = await getNotificationSettings();

  const payload = {
    user_id: user.id,
    fine_notifications:
      update.fine_notifications ?? current.fine_notifications,
    due_date_reminders:
      update.due_date_reminders ?? current.due_date_reminders,
    reservation_notifications:
      update.reservation_notifications ??
      current.reservation_notifications,
  };

  const { data, error } = await supabase
    .from('notification_settings')
    .upsert(payload, { onConflict: 'user_id' })
    .select('*')
    .single();

  if (error) {
    throw new Error(
      error.message || 'Unable to save notification settings.'
    );
  }

  await createAuditLog({
    action: 'update_notification_settings',
    entity_type: 'notification_settings',
    entity_id: user.id,
    details: { ...update },
  });

  return data as NotificationSettings;
}