import {
  LayoutDashboard,
  BookOpen,
  FileBarChart,
  FlaskConical,
  Users,
  ArrowLeftRight,
  CalendarClock,
  CircleDollarSign,
  Clock3,
  BookMarked,
  Bell,
  Settings,
  ClipboardList,
} from 'lucide-react';

import type { NavItem, ViewId } from '@/types';

export const navItems: NavItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard,
  },

  {
    id: 'books',
    label: 'Books',
    icon: BookOpen,
  },

  {
    id: 'reports',
    label: 'Reports',
    icon: FileBarChart,
  },

  {
    id: 'lab-manual',
    label: 'Lab Manual',
    icon: FlaskConical,
  },

  {
    id: 'members',
    label: 'Members',
    icon: Users,
  },

  {
    id: 'issue-return',
    label: 'Issue & Return',
    icon: ArrowLeftRight,
  },

  {
    id: 'reservations',
    label: 'Reservations',
    icon: CalendarClock,
  },

  {
    id: 'fines',
    label: 'Fines',
    icon: CircleDollarSign,
  },

  {
    id: 'overdue-books',
    label: 'Overdue Books',
    icon: Clock3,
  },

  {
    id: 'my-loans',
    label: 'My Loans',
    icon: BookMarked,
  },

  {
    id: 'notifications',
    label: 'Notifications',
    icon: Bell,
  },

  {
    id: 'settings',
    label: 'Settings',
    icon: Settings,
  },
  {
    id: 'audit-logs',
    label: 'Audit Logs',
    icon: ClipboardList,
  },
];

export const navItemMap: Record<ViewId, NavItem> =
  Object.fromEntries(
    navItems.map((item) => [item.id, item]),
  ) as Record<ViewId, NavItem>;
  