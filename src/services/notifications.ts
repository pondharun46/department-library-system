import { supabase } from '@/lib/supabase';

export interface Notification {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  is_read: boolean;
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