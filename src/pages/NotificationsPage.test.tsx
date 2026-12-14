// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getNotifications: vi.fn(),
  getNotificationSettings: vi.fn(),
  markNotificationAsRead: vi.fn(),
  markAllNotificationsAsRead: vi.fn(),
  updateNotificationSettings: vi.fn(),
}));

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

vi.mock('@/services/notifications', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/notifications')>();
  return {
    ...actual,
    getNotifications: mocks.getNotifications,
    getNotificationSettings: mocks.getNotificationSettings,
    markNotificationAsRead: mocks.markNotificationAsRead,
    markAllNotificationsAsRead: mocks.markAllNotificationsAsRead,
    updateNotificationSettings: mocks.updateNotificationSettings,
  };
});

import { NotificationsPage } from '@/pages/NotificationsPage';
import type { Notification } from '@/services/notifications';
import type { NotificationSettings } from '@/types';

const TODAY = '2026-06-15';

function makeNotification(
  overrides: Partial<Notification> = {},
): Notification {
  return {
    id: 'notif-1',
    user_id: 'user-1',
    title: 'Book due soon',
    message: 'Algorithms is due tomorrow.',
    type: 'warning',
    is_read: false,
    metadata: null,
    created_at: '2026-06-14T09:00:00.000Z',
    ...overrides,
  };
}

function makeSettings(
  overrides: Partial<NotificationSettings> = {},
): NotificationSettings {
  return {
    user_id: 'user-1',
    fine_notifications: true,
    due_date_reminders: true,
    reservation_notifications: false,
    created_at: '',
    updated_at: '',
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function mockLoadData({
  notifications = [] as Notification[],
  settings = makeSettings(),
}: {
  notifications?: Notification[];
  settings?: NotificationSettings;
} = {}) {
  mocks.getNotifications.mockResolvedValue(notifications);
  mocks.getNotificationSettings.mockResolvedValue(settings);
}

async function renderReady(
  options: Parameters<typeof mockLoadData>[0] = {},
) {
  mockLoadData(options);
  render(<NotificationsPage />);
  await screen.findByLabelText('Due date reminders');
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date(`${TODAY}T12:00:00`));
  mocks.markNotificationAsRead.mockResolvedValue(true);
  mocks.markAllNotificationsAsRead.mockResolvedValue(true);
  mocks.updateNotificationSettings.mockResolvedValue(makeSettings());
  mockLoadData();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('NotificationsPage loading', () => {
  it('shows spinners while notifications and preferences load', async () => {
    const pendingNotifications = deferred<Notification[]>();
    const pendingSettings = deferred<NotificationSettings>();
    mocks.getNotifications.mockReturnValue(pendingNotifications.promise);
    mocks.getNotificationSettings.mockReturnValue(pendingSettings.promise);

    render(<NotificationsPage />);
    expect(screen.getAllByRole('status')).toHaveLength(2);

    pendingNotifications.resolve([]);
    pendingSettings.resolve(makeSettings());
    await screen.findByLabelText('Due date reminders');
    await waitFor(() =>
      expect(screen.queryAllByRole('status')).toHaveLength(0),
    );
  });

  it('shows an error when the notification list fails to load', async () => {
    mocks.getNotifications.mockRejectedValue(new Error('Inbox unavailable'));
    mocks.getNotificationSettings.mockResolvedValue(makeSettings());

    render(<NotificationsPage />);

    expect(
      await screen.findByText('Inbox unavailable'),
    ).toBeInTheDocument();
    expect(
      await screen.findByLabelText('Due date reminders'),
    ).toBeInTheDocument();
  });

  it('falls back to all-enabled defaults when preferences fail to load', async () => {
    mocks.getNotifications.mockResolvedValue([]);
    mocks.getNotificationSettings.mockRejectedValue(
      new Error('Settings unavailable'),
    );

    render(<NotificationsPage />);

    expect(
      await screen.findByText('Settings unavailable'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Due date reminders')).toBeChecked();
    expect(screen.getByLabelText('Fine notifications')).toBeChecked();
    expect(screen.getByLabelText('Reservation available')).toBeChecked();
  });

  it('shows the empty state when there are no notifications', async () => {
    await renderReady({ notifications: [] });

    expect(screen.getByText('No notifications')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Mark all as read' }),
    ).not.toBeInTheDocument();
  });
});


describe('NotificationsPage list actions', () => {
  it('renders unread and read notifications with the unread count', async () => {
    await renderReady({
      notifications: [
        makeNotification(),
        makeNotification({
          id: 'notif-2',
          title: 'Fine charged',
          message: 'A fine of ₹50.00 was charged.',
          type: 'info',
          is_read: true,
        }),
      ],
    });

    expect(screen.getByText('Book due soon')).toBeInTheDocument();
    expect(screen.getByText('Fine charged')).toBeInTheDocument();
    expect(screen.getByText('Notifications (1 unread)')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Mark all as read' }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Mark as read' })).toHaveLength(1);
  });

  it('marks a single notification as read', async () => {
    await renderReady({ notifications: [makeNotification()] });

    fireEvent.click(
      screen.getByRole('button', { name: 'Mark as read' }),
    );

    await waitFor(() =>
      expect(mocks.markNotificationAsRead).toHaveBeenCalledWith('notif-1'),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Mark as read' }),
      ).not.toBeInTheDocument(),
    );
    expect(
      screen.queryByText('Notifications (1 unread)'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Mark all as read' }),
    ).not.toBeInTheDocument();
  });

  it('marks all notifications as read', async () => {
    await renderReady({
      notifications: [
        makeNotification(),
        makeNotification({ id: 'notif-2', title: 'Fine charged', is_read: false }),
      ],
    });

    fireEvent.click(
      screen.getByRole('button', { name: 'Mark all as read' }),
    );

    await waitFor(() =>
      expect(mocks.markAllNotificationsAsRead).toHaveBeenCalled(),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Mark as read' }),
      ).not.toBeInTheDocument(),
    );
    expect(screen.getByText('Fine charged')).toBeInTheDocument();
  });

  it('keeps the notification unread when marking fails', async () => {
    mocks.markNotificationAsRead.mockRejectedValue(
      new Error('Could not mark as read'),
    );
    await renderReady({ notifications: [makeNotification()] });

    fireEvent.click(
      screen.getByRole('button', { name: 'Mark as read' }),
    );

    expect(
      await screen.findByText('Could not mark as read'),
    ).toBeInTheDocument();
    // The page replaces the list with the error banner on failure, but
    // the notification itself remains unread in state.
    expect(
      screen.queryByRole('button', { name: 'Mark as read' }),
    ).not.toBeInTheDocument();
    expect(screen.getByText('Notifications (1 unread)')).toBeInTheDocument();
  });
});

describe('NotificationsPage preferences', () => {
  it('renders persisted preference states', async () => {
    await renderReady({
      settings: makeSettings({
        due_date_reminders: false,
        fine_notifications: true,
        reservation_notifications: true,
      }),
    });

    expect(screen.getByLabelText('Due date reminders')).not.toBeChecked();
    expect(screen.getByLabelText('Fine notifications')).toBeChecked();
    expect(screen.getByLabelText('Reservation available')).toBeChecked();
  });

  it('saves a toggled preference with an optimistic update', async () => {
    const saved = deferred<NotificationSettings>();
    mocks.updateNotificationSettings.mockReturnValue(saved.promise);
    await renderReady();

    const toggle = screen.getByLabelText('Reservation available');
    expect(toggle).not.toBeChecked();

    fireEvent.click(toggle);

    expect(toggle).toBeChecked();
    expect(toggle).toBeDisabled();
    expect(mocks.updateNotificationSettings).toHaveBeenCalledWith({
      reservation_notifications: true,
    });

    saved.resolve(makeSettings({ reservation_notifications: true }));
    await waitFor(() => expect(toggle).toBeEnabled());
    expect(toggle).toBeChecked();
  });

  it('rolls back and shows an error when saving a preference fails', async () => {
    mocks.updateNotificationSettings.mockRejectedValue(
      new Error('Unable to save preferences'),
    );
    await renderReady();

    const toggle = screen.getByLabelText('Due date reminders');
    expect(toggle).toBeChecked();

    fireEvent.click(toggle);

    expect(
      await screen.findByText('Unable to save preferences'),
    ).toBeInTheDocument();
    await waitFor(() => expect(toggle).toBeChecked());
    expect(mocks.updateNotificationSettings).toHaveBeenCalledWith({
      due_date_reminders: false,
    });
  });
});
