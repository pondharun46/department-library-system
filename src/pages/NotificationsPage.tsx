import { useEffect, useState } from 'react';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { EmptyState } from '@/components/ui/EmptyState';
import {
  getNotificationSettings,
  getNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
  updateNotificationSettings,
  DEFAULT_NOTIFICATION_SETTINGS,
  type Notification,
} from '@/services/notifications';
import type { NotificationSettings } from '@/types';
import {
  Bell,
  Check,
  CheckCheck,
  AlertCircle,
  Info,
  Settings2,
} from 'lucide-react';

type NotificationPreferenceKey =
  | 'due_date_reminders'
  | 'fine_notifications'
  | 'reservation_notifications';

/**
 * Strips literal Markdown `**` markers from saved notification messages and
 * replaces raw UUID references with plain text. Applied to already-saved
 * notifications so the UI never renders raw asterisks or bare loan UUIDs.
 */
function formatNotificationMessage(message: string): string {
  return message
    .replace(/\*\*/g, '')
    .replace(
      /\*\s*Loan ID:\s*([0-9a-fA-F-]{8,})\s*/gi,
      ''
    )
    .replace(
      /\*\s*Member ID:\s*([0-9a-fA-F-]{8,})\s*/gi,
      ''
    )
    .replace(/\s+/g, ' ')
    .trim();
}

const PREFERENCE_OPTIONS: Array<{
  key: NotificationPreferenceKey;
  label: string;
  description: string;
}> = [
  {
    key: 'due_date_reminders',
    label: 'Due date reminders',
    description:
      'Warnings before a book is due and when it becomes overdue.',
  },
  {
    key: 'fine_notifications',
    label: 'Fine notifications',
    description: 'Notices about fines charged to your account.',
  },
  {
    key: 'reservation_notifications',
    label: 'Reservation available',
    description:
      'Alerts when a reserved book is held ready for pickup.',
  },
];

export function NotificationsPage() {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);

  const [preferences, setPreferences] =
    useState<NotificationSettings | null>(null);
  const [preferencesError, setPreferencesError] = useState<string | null>(
    null
  );
  const [preferencesSavingKey, setPreferencesSavingKey] =
    useState<NotificationPreferenceKey | null>(null);

  async function loadNotifications() {
    try {
      setLoading(true);
      setError(null);

      const data = await getNotifications();
      setNotifications(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to load notifications.'
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleMarkAsRead(id: string) {
    try {
      setUpdating(true);

      await markNotificationAsRead(id);

      setNotifications((current) =>
        current.map((notification) =>
          notification.id === id
            ? { ...notification, is_read: true }
            : notification
        )
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to mark notification as read.'
      );
    } finally {
      setUpdating(false);
    }
  }

  async function handleMarkAllAsRead() {
    try {
      setUpdating(true);

      await markAllNotificationsAsRead();

      setNotifications((current) =>
        current.map((notification) => ({
          ...notification,
          is_read: true,
        }))
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to mark notifications as read.'
      );
    } finally {
      setUpdating(false);
    }
  }

  async function handlePreferenceToggle(
    key: NotificationPreferenceKey,
    checked: boolean
  ) {
    const previous = preferences;

    // Optimistic update; roll back if the save fails.
    setPreferences((current) =>
      current ? { ...current, [key]: checked } : current
    );
    setPreferencesSavingKey(key);
    setPreferencesError(null);

    try {
      const saved = await updateNotificationSettings({ [key]: checked });
      setPreferences(saved);
    } catch (err) {
      setPreferences(previous);
      setPreferencesError(
        err instanceof Error
          ? err.message
          : 'Unable to save notification preferences.'
      );
    } finally {
      setPreferencesSavingKey(null);
    }
  }

  useEffect(() => {
    loadNotifications();
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadPreferences() {
      try {
        const data = await getNotificationSettings();
        if (!cancelled) {
          setPreferences(data);
        }
      } catch (err) {
        if (!cancelled) {
          setPreferences({
            ...DEFAULT_NOTIFICATION_SETTINGS,
            user_id: '',
            created_at: '',
            updated_at: '',
          });
          setPreferencesError(
            err instanceof Error
              ? err.message
              : 'Unable to load notification preferences.'
          );
        }
      }
    }

    void loadPreferences();

    return () => {
      cancelled = true;
    };
  }, []);

  const unreadCount = notifications.filter(
    (notification) => !notification.is_read
  ).length;

  function getNotificationIcon(type: Notification['type']) {
    switch (type) {
      case 'success':
        return <Check className="h-5 w-5" />;

      case 'warning':
        return <AlertCircle className="h-5 w-5" />;

      case 'error':
        return <AlertCircle className="h-5 w-5" />;

      default:
        return <Info className="h-5 w-5" />;
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-primary-900">
            Notifications
          </h2>

          <p className="mt-1 text-sm text-gray-500">
            View and manage your library notifications.
          </p>
        </div>

        {unreadCount > 0 && (
          <button
            type="button"
            onClick={handleMarkAllAsRead}
            disabled={updating}
            className="inline-flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <CheckCheck className="h-4 w-4" />
            Mark all as read
          </button>
        )}
      </div>

      <Card>
        <CardHeader
          title="Notification preferences"
          subtitle="Choose which notifications you receive. Changes are saved automatically."
          action={<Settings2 className="h-5 w-5 text-gray-400" />}
        />

        <CardBody>
          {preferencesError && (
            <div className="mb-4 flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              <AlertCircle className="h-5 w-5 shrink-0" />
              <span>{preferencesError}</span>
            </div>
          )}

          {!preferences ? (
            <div className="flex justify-center py-8">
              <Spinner />
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {PREFERENCE_OPTIONS.map((option) => {
                const checked = preferences[option.key];
                const saving = preferencesSavingKey === option.key;

                return (
                  <div
                    key={option.key}
                    className="flex items-center justify-between gap-4 py-4"
                  >
                    <div>
                      <p className="text-sm font-medium text-gray-900">
                        {option.label}
                      </p>
                      <p className="mt-0.5 text-sm text-gray-500">
                        {option.description}
                      </p>
                    </div>

                    <label className="relative inline-flex shrink-0 cursor-pointer items-center">
                      <input
                        type="checkbox"
                        className="peer sr-only"
                        checked={checked}
                        disabled={saving}
                        aria-label={option.label}
                        onChange={(event) =>
                          void handlePreferenceToggle(
                            option.key,
                            event.target.checked
                          )
                        }
                      />
                      <span className="h-6 w-11 rounded-full bg-gray-200 transition peer-checked:bg-primary-600 peer-focus-visible:ring-2 peer-focus-visible:ring-primary-500 peer-disabled:opacity-50" />
                      <span className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition peer-checked:translate-x-5" />
                    </label>
                  </div>
                );
              })}
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        />

        <CardBody>
          {loading ? (
            <div className="flex justify-center py-12">
              <Spinner />
            </div>
          ) : error ? (
            <div className="flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              <AlertCircle className="h-5 w-5" />
              <span>{error}</span>
            </div>
          ) : notifications.length === 0 ? (
            <EmptyState
              icon={Bell}
              title="No notifications"
              description="There are currently no notifications to display."
            />
          ) : (
            <div className="divide-y divide-gray-100">
              {notifications.map((notification) => (
                <div
                  key={notification.id}
                  className={`flex items-start gap-4 px-4 py-4 ${
                    notification.is_read
                      ? 'bg-white'
                      : 'bg-blue-50/40'
                  }`}
                >
                  <div
                    className={`mt-1 rounded-full p-2 ${
                      notification.type === 'error'
                        ? 'bg-red-100 text-red-600'
                        : notification.type === 'warning'
                          ? 'bg-yellow-100 text-yellow-600'
                          : notification.type === 'success'
                            ? 'bg-green-100 text-green-600'
                            : 'bg-blue-100 text-blue-600'
                    }`}
                  >
                    {getNotificationIcon(notification.type)}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <h3
                          className={`text-sm ${
                            notification.is_read
                              ? 'font-medium text-gray-700'
                              : 'font-semibold text-gray-900'
                          }`}
                        >
                          {notification.title}
                        </h3>

                        <p className="mt-1 text-sm text-gray-600">
                          {formatNotificationMessage(notification.message)}
                        </p>

                        <p className="mt-2 text-xs text-gray-400">
                          {new Date(
                            notification.created_at
                          ).toLocaleString()}
                        </p>
                      </div>

                      {!notification.is_read && (
                        <button
                          type="button"
                          onClick={() =>
                            handleMarkAsRead(notification.id)
                          }
                          disabled={updating}
                          className="shrink-0 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          Mark as read
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}