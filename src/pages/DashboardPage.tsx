import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { StatCard } from '@/components/dashboard/StatCard';
import {
  BarChart3,
  TrendingUp,
  ArrowRight,
  BookOpen as BookIcon,
  CheckCircle2 as CheckIcon,
  ArrowLeftRight as ArrowRightLeftIcon,
  AlertTriangle as AlertIcon,
  Users as UsersIcon,
  BarChart3 as ChartIcon,
} from 'lucide-react';
import { formatRelativeTime } from '@/utils';
import { canAccessView } from '@/lib/permissions';
import { useAuth } from '@/hooks/useAuth';
import { getRoleLabel } from '@/lib/permissions';
import type { ActivityEntry, DashboardStat, QuickAction, RoleId, ViewId } from '@/types';

const stats: DashboardStat[] = [
  { id: 'total', label: 'Total Books', value: 4827, hint: 'Across 12 categories', icon: BookIcon, tone: 'primary' },
  { id: 'available', label: 'Available', value: 3691, hint: '76% of collection', icon: CheckIcon, tone: 'success' },
  { id: 'issued', label: 'Issued', value: 983, hint: '20% of collection', icon: ArrowRightLeftIcon, tone: 'accent' },
  { id: 'overdue', label: 'Overdue', value: 153, hint: 'Requires follow-up', icon: AlertIcon, tone: 'error' },
];

const recentActivity: ActivityEntry[] = [
  {
    id: '1',
    type: 'issue',
    title: '“Introduction to Algorithms” issued',
    detail: 'To Sarah Johnson · 14-day loan',
    timestamp: new Date(Date.now() - 1000 * 60 * 25).toISOString(),
  },
  {
    id: '2',
    type: 'return',
    title: '“Clean Code” returned',
    detail: 'From Michael Chen · On time',
    timestamp: new Date(Date.now() - 1000 * 60 * 60 * 2).toISOString(),
  },
  {
    id: '3',
    type: 'reservation',
    title: '“Database Systems” reserved',
    detail: 'By Emily Rodriguez · Pickup by Fri',
    timestamp: new Date(Date.now() - 1000 * 60 * 60 * 5).toISOString(),
  },
  {
    id: '4',
    type: 'fine',
    title: 'Overdue fine paid',
    detail: 'David Kim · $3.50 settled',
    timestamp: new Date(Date.now() - 1000 * 60 * 60 * 26).toISOString(),
  },
  {
    id: '5',
    type: 'acquisition',
    title: 'New book added to catalog',
    detail: '“Operating System Concepts” · 3 copies',
    timestamp: new Date(Date.now() - 1000 * 60 * 60 * 48).toISOString(),
  },
];

const allQuickActions: QuickAction[] = [
  { id: 'qa1', label: 'Issue Book', icon: ArrowRightLeftIcon, target: 'issue-return' },
  { id: 'qa2', label: 'Add Member', icon: UsersIcon, target: 'members' },
  { id: 'qa3', label: 'Add Book', icon: BookIcon, target: 'books' },
  { id: 'qa4', label: 'View Reports', icon: ChartIcon, target: 'reports' },
];

const activityTone: Record<ActivityEntry['type'], { tone: 'primary' | 'success' | 'accent' | 'error' | 'warning'; label: string }> = {
  issue: { tone: 'accent', label: 'Issue' },
  return: { tone: 'success', label: 'Return' },
  reservation: { tone: 'primary', label: 'Reserve' },
  fine: { tone: 'warning', label: 'Fine' },
  acquisition: { tone: 'primary', label: 'New' },
};

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function getFirstName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  return parts[0] || fullName;
}

interface DashboardPageProps {
  onNavigate: (view: ViewId) => void;
}

export function DashboardPage({ onNavigate }: DashboardPageProps) {
  const { profile } = useAuth();

  if (!profile) return null;

  const role = profile.role as RoleId;
  const roleLabel = getRoleLabel(role);
  const firstName = getFirstName(profile.full_name);

  const quickActions = allQuickActions.filter((action) => canAccessView(role, action.target));
  const canViewReports = canAccessView(role, 'reports');
  const canViewNotifications = canAccessView(role, 'notifications');

  return (
    <div className="space-y-6">
      {/* Greeting */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-primary-900">
            {getGreeting()}, {firstName}
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            You are signed in as <span className="font-medium text-primary-700">{roleLabel}</span>
            {profile.department && <> in {profile.department}</>}.
          </p>
        </div>
        {canViewReports && (
          <Button variant="secondary" size="sm" onClick={() => onNavigate('reports')}>
            <BarChart3 className="h-4 w-4" />
            View full report
          </Button>
        )}
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => (
          <StatCard key={stat.id} stat={stat} />
        ))}
      </div>

      {/* Chart + Quick actions */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Usage chart placeholder */}
        <Card className="lg:col-span-2">
          <CardHeader
            title="Library Usage"
            subtitle="Monthly circulation over the last 6 months"
            action={
              <div className="flex items-center gap-2 text-xs text-success-600">
                <TrendingUp className="h-4 w-4" />
                <span className="font-medium">+12%</span>
                <span className="text-gray-400">vs last period</span>
              </div>
            }
          />
          <CardBody>
            <UsageChartPlaceholder />
          </CardBody>
        </Card>

        {/* Quick actions */}
        {quickActions.length > 0 && (
          <Card>
            <CardHeader title="Quick Actions" subtitle="Common tasks" />
            <CardBody>
              <div className="grid grid-cols-2 gap-3">
                {quickActions.map((action) => {
                  const Icon = action.icon;
                  return (
                    <button
                      key={action.id}
                      type="button"
                      onClick={() => onNavigate(action.target)}
                      className="group flex flex-col items-start gap-3 rounded-lg border border-gray-200 p-4 text-left transition-colors hover:border-primary-300 hover:bg-primary-50"
                    >
                      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-100 text-primary-700 group-hover:bg-primary-700 group-hover:text-white transition-colors">
                        <Icon className="h-4.5 w-4.5" />
                      </span>
                      <span className="text-sm font-medium text-primary-800">{action.label}</span>
                    </button>
                  );
                })}
              </div>
            </CardBody>
          </Card>
        )}
      </div>

      {/* Recent activity */}
      <Card>
        <CardHeader
          title="Recent Activity"
          subtitle="Latest circulation and catalog events"
          action={
            canViewNotifications ? (
              <Button variant="ghost" size="sm" onClick={() => onNavigate('notifications')}>
                View all
                <ArrowRight className="h-4 w-4" />
              </Button>
            ) : undefined
          }
        />
        <CardBody className="px-0 pb-0">
          <ul className="divide-y divide-gray-100">
            {recentActivity.map((entry) => {
              const tone = activityTone[entry.type];
              return (
                <li key={entry.id} className="flex items-center gap-4 px-5 py-3.5">
                  <Badge tone={tone.tone}>{tone.label}</Badge>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-primary-900">{entry.title}</p>
                    <p className="truncate text-xs text-gray-500">{entry.detail}</p>
                  </div>
                  <span className="shrink-0 text-xs text-gray-400">{formatRelativeTime(entry.timestamp)}</span>
                </li>
              );
            })}
          </ul>
        </CardBody>
      </Card>
    </div>
  );
}

/** Lightweight CSS bar chart placeholder — no charting dependency. */
function UsageChartPlaceholder() {
  const bars = [
    { label: 'Mar', issued: 62, returned: 55 },
    { label: 'Apr', issued: 70, returned: 64 },
    { label: 'May', issued: 58, returned: 60 },
    { label: 'Jun', issued: 82, returned: 75 },
    { label: 'Jul', issued: 75, returned: 71 },
    { label: 'Aug', issued: 90, returned: 84 },
  ];
  const max = 100;

  return (
    <div>
      <div className="flex items-end justify-between gap-3" style={{ height: 200 }}>
        {bars.map((bar) => (
          <div key={bar.label} className="flex flex-1 flex-col items-center gap-2">
            <div className="flex h-full w-full items-end justify-center gap-1.5">
              <div
                className="w-1/2 max-w-[18px] rounded-t bg-primary-600 transition-all"
                style={{ height: `${(bar.issued / max) * 100}%` }}
                title={`Issued: ${bar.issued}`}
              />
              <div
                className="w-1/2 max-w-[18px] rounded-t bg-accent-300 transition-all"
                style={{ height: `${(bar.returned / max) * 100}%` }}
                title={`Returned: ${bar.returned}`}
              />
            </div>
            <span className="text-xs text-gray-400">{bar.label}</span>
          </div>
        ))}
      </div>
      <div className="mt-4 flex items-center justify-center gap-6 text-xs text-gray-500">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-primary-600" /> Issued
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-accent-300" /> Returned
        </span>
      </div>
    </div>
  );
}
