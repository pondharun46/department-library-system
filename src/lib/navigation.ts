import {
  LayoutDashboard,
  BookOpen,
  Users,
  ArrowLeftRight,
  CalendarClock,
  CircleDollarSign,
  Bell,
  FileBarChart,
  Settings,
} from 'lucide-react';
import type { NavItem, ViewId } from '@/types';

export const navItems: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'books', label: 'Books', icon: BookOpen },
  { id: 'members', label: 'Members', icon: Users },
  { id: 'issue-return', label: 'Issue & Return', icon: ArrowLeftRight },
  { id: 'reservations', label: 'Reservations', icon: CalendarClock },
  { id: 'fines', label: 'Fines', icon: CircleDollarSign },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'reports', label: 'Reports', icon: FileBarChart },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const navItemMap: Record<ViewId, NavItem> = Object.fromEntries(
  navItems.map((item) => [item.id, item])
) as Record<ViewId, NavItem>;
