import { useEffect, useId, useRef, useState } from 'react';

import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { navItemMap } from '@/lib/navigation';
import {
  getLibrarySettings,
  updateLibrarySettings,
} from '@/services/settings';
import type {
  LibrarySettings,
  LibrarySettingsUpdate,
} from '@/services/settings';
import { Construction } from 'lucide-react';
import type { ViewId } from '@/types';

interface PlaceholderPageProps {
  view: ViewId;
  description?: string;
}

export function PlaceholderPage({
  view,
  description,
}: PlaceholderPageProps) {
  const item = navItemMap[view];

  if (view === 'settings') {
    return (
      <LibrarySettingsPage
        title={item.label}
        description={description}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-serif text-2xl font-semibold text-primary-900">
          {item.label}
        </h2>

        <p className="mt-1 text-sm text-gray-500">
          {description ??
            `The ${item.label} module will be available in a future phase.`}
        </p>
      </div>

      <Card>
        <CardHeader title="Coming soon" />

        <CardBody>
          <EmptyState
            icon={Construction}
            title={`${item.label} is not yet available`}
            description="This module is part of the library system roadmap. It will be built out in an upcoming phase."
          />
        </CardBody>
      </Card>
    </div>
  );
}

export function LibrarySettingsPage({
  title,
  description,
}: {
  title: string;
  description?: string;
}) {
  const [settings, setSettings] =
    useState<LibrarySettings | null>(null);

  const [loading, setLoading] = useState(true);
  const [savingKeys, setSavingKeys] =
    useState<Set<keyof LibrarySettingsUpdate>>(() => new Set());
  const savingKeysRef = useRef<Set<keyof LibrarySettingsUpdate>>(new Set());
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    const loadSettings = async () => {
      setLoading(true);
      setError('');

      try {
        const data = await getLibrarySettings();
        setSettings(data);
      } catch (cause) {
        setError(
          cause instanceof Error
            ? cause.message
            : 'Failed to load library settings.'
        );
      } finally {
        setLoading(false);
      }
    };

    void loadSettings();
  }, []);

  const handleSettingChange = async (
    key: keyof LibrarySettingsUpdate,
    value: number | boolean
  ) => {
    if (!settings || savingKeysRef.current.has(key)) return;

    const previousValue = settings[key];

    savingKeysRef.current.add(key);
    setSavingKeys(new Set(savingKeysRef.current));
    setError('');
    setSuccess('');


    setSettings((current: LibrarySettings | null) =>
      current
        ? {
            ...current,
            [key]: value,
          }
        : current
    );

    try {
      await updateLibrarySettings({
        [key]: value,
      } as LibrarySettingsUpdate);

      setSuccess('Library settings updated successfully.');
    } catch (cause) {
      setSettings((current: LibrarySettings | null) =>
        current
          ? {
              ...current,
              [key]: previousValue,
            }
          : current
      );

      setError(
        cause instanceof Error
          ? cause.message
          : 'Failed to update library settings.'
      );
    } finally {
      savingKeysRef.current.delete(key);
      setSavingKeys(new Set(savingKeysRef.current));
    }
  };

  const updateNumber = (
    key: keyof LibrarySettingsUpdate,
    value: string
  ) => {
    const numberValue = Number(value);

    if (!Number.isFinite(numberValue)) return;

    void handleSettingChange(key, numberValue);
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-primary-900">
            {title}
          </h2>

          <p className="mt-1 text-sm text-gray-500">
            {description ??
              'Configure library policies and system preferences.'}
          </p>
        </div>

        <Card>
          <CardBody>
            <div className="py-10 text-center text-sm text-gray-500">
              Loading settings...
            </div>
          </CardBody>
        </Card>
      </div>
    );
  }

  if (!settings) {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-primary-900">
            {title}
          </h2>

          <p className="mt-1 text-sm text-gray-500">
            {description ??
              'Configure library policies and system preferences.'}
          </p>
        </div>

        <Card>
          <CardBody>
            <div className="py-10 text-center text-sm text-error-600">
              {error || 'Library settings could not be loaded.'}
            </div>
          </CardBody>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-serif text-2xl font-semibold text-primary-900">
          {title}
        </h2>

        <p className="mt-1 text-sm text-gray-500">
          {description ??
            'Configure library policies and system preferences.'}
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700">
          {error}
        </div>
      )}

      {success && (
        <div className="rounded-lg border border-success-200 bg-success-50 px-4 py-3 text-sm text-success-700">
          {success}
        </div>
      )}

      <div className="rounded-lg border border-warning-100 bg-warning-50 px-4 py-3 text-sm text-warning-700">
        <p className="font-medium">
          Library settings are managed in Supabase.
        </p>
        <p className="mt-1 text-xs text-warning-600">
          This UI preview is coming soon. Change borrowing limits, fines,
          reminders, and reservation rules directly in the Supabase dashboard
          until the settings editor is fully available.
        </p>
      </div>

      <Card>
        <CardHeader
          title="Library policy settings"
          subtitle="Control borrowing, fines, reminders, and reservation rules."
        />

        <CardBody>
          <div className="divide-y divide-gray-100">

            <SettingNumberRow
              label="Maximum renewals"
              description="Maximum number of times a loan can be renewed."
              value={settings.max_renewals}
              saving={savingKeys.has('max_renewals')}
              onChange={(value) =>
                updateNumber('max_renewals', value)
              }
              min={0}
            />

            <SettingNumberRow
              label="Student borrow limit"
              description="Maximum active books allowed for a student."
              value={settings.student_borrow_limit}
              saving={savingKeys.has('student_borrow_limit')}
              onChange={(value) =>
                updateNumber('student_borrow_limit', value)
              }
              min={0}
            />

            <SettingNumberRow
              label="Faculty borrow limit"
              description="Maximum active books allowed for faculty."
              value={settings.faculty_borrow_limit}
              saving={savingKeys.has('faculty_borrow_limit')}
              onChange={(value) =>
                updateNumber('faculty_borrow_limit', value)
              }
              min={0}
            />

            <SettingNumberRow
              label="Fine per day"
              description="Daily overdue fine amount."
              value={settings.fine_per_day}
              saving={savingKeys.has('fine_per_day')}
              onChange={(value) =>
                updateNumber('fine_per_day', value)
              }
              min={0}
              prefix="₹"
            />

            <SettingNumberRow
              label="Maximum fine"
              description="Maximum overdue fine that can be charged."
              value={settings.max_fine}
              saving={savingKeys.has('max_fine')}
              onChange={(value) =>
                updateNumber('max_fine', value)
              }
              min={0}
              prefix="₹"
            />

            <SettingNumberRow
              label="Reminder days before due"
              description="Days before the due date when a reminder should be sent."
              value={settings.reminder_days_before_due}
              saving={savingKeys.has('reminder_days_before_due')}
              onChange={(value) =>
                updateNumber(
                  'reminder_days_before_due',
                  value
                )
              }
              min={0}
            />

            <SettingNumberRow
              label="Reservation expiry"
              description="Number of days a reservation remains valid."
              value={settings.reservation_expiry_days}
              saving={
                savingKeys.has('reservation_expiry_days')
              }
              onChange={(value) =>
                updateNumber(
                  'reservation_expiry_days',
                  value
                )
              }
              min={1}
            />

            <div className="flex items-center justify-between gap-6 py-5">
              <div>
                <p className="text-sm font-medium text-gray-900">
                  Block borrowing at maximum fine
                </p>

                <p className="mt-1 text-xs text-gray-500">
                  Prevent members from borrowing books when their
                  outstanding fine reaches the maximum.
                </p>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={
                  settings.block_borrowing_on_max_fine
                }
                disabled={savingKeys.has('block_borrowing_on_max_fine')}
                aria-label="Block borrowing at maximum fine"
                onClick={() =>
                  void handleSettingChange(
                    'block_borrowing_on_max_fine',
                    !settings.block_borrowing_on_max_fine
                  )
                }
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  settings.block_borrowing_on_max_fine
                    ? 'bg-primary-700'
                    : 'bg-gray-300'
                } disabled:cursor-not-allowed disabled:opacity-50`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                    settings.block_borrowing_on_max_fine
                      ? 'translate-x-5'
                      : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}

function SettingNumberRow({
  label,
  description,
  value,
  saving,
  onChange,
  min,
  prefix,
}: {
  label: string;
  description: string;
  value: number;
  saving: boolean;
  onChange: (value: string) => void;
  min: number;
  prefix?: string;
}) {
  const inputId = useId();
  const descriptionId = `${inputId}-description`;
  const errorId = `${inputId}-error`;
  const [draftValue, setDraftValue] =
    useState(String(value));

  const [validationError, setValidationError] =
    useState('');

  useEffect(() => {
    setDraftValue(String(value));
    setValidationError('');
  }, [value]);

  const hasChanges =
    draftValue !== String(value);

  const handleSave = () => {
    if (draftValue.trim() === '') {
      setValidationError('Enter a value.');
      return;
    }

    const numberValue = Number(draftValue);

    if (
      !Number.isFinite(numberValue) ||
      numberValue < min
    ) {
      setValidationError(
        `Enter a value greater than or equal to ${min}.`,
      );
      return;
    }

    setValidationError('');
    onChange(draftValue);
  };

  return (
    <div className="flex items-center justify-between gap-6 py-5">
      <div className="min-w-0 flex-1">
        <label htmlFor={inputId} className="text-sm font-medium text-gray-900">
          {label}
        </label>

        <p id={descriptionId} className="mt-1 text-xs text-gray-500">
          {description}
        </p>

        {validationError && (
          <p id={errorId} className="mt-1 text-xs text-error-600" role="alert">
            {validationError}
          </p>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <div className="relative w-28">
          {prefix && (
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-gray-500">
              {prefix}
            </span>
          )}

          <input
            id={inputId}
            type="number"
            min={min}
            value={draftValue}
            disabled={saving}
            aria-describedby={validationError ? `${descriptionId} ${errorId}` : descriptionId}
            onChange={(e) => {
              setDraftValue(e.target.value);
              setValidationError('');
            }}
            className={`input w-full ${
              prefix ? 'pl-8' : ''
            }`}
          />
        </div>

        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={!hasChanges || saving}
          onClick={handleSave}
        >
          {saving ? 'Saving...' : 'Save'}
        </Button>
      </div>
    </div>
  );
}
