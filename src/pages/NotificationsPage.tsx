import { useEffect, useState } from 'react';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { EmptyState } from '@/components/ui/EmptyState';
import {
  getNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
  type Notification,
} from '@/services/notifications';
import {
  Bell,
  Check,
  CheckCheck,
  AlertCircle,
  Info,
} from 'lucide-react';

export function NotificationsPage() {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);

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

  useEffect(() => {
    loadNotifications();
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
                          {notification.message}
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