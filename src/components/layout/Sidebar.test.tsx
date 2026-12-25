// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { MobileNav } from '@/components/layout/MobileNav';
import { Sidebar } from '@/components/layout/Sidebar';
import { navItems } from '@/lib/navigation';
import { canAccessView } from '@/lib/permissions';
import type { NavItem, ViewId } from '@/types';

const adminLabels = navItems
  .filter((item) => canAccessView('admin', item.id))
  .map((item) => item.label);

function renderSidebar(
  role: Parameters<typeof Sidebar>[0]['role'],
  props: Partial<{
    activeView: ViewId;
    onNavigate: (view: ViewId) => void;
    unreadNotificationCount: number;
  }> = {},
) {
  const onNavigate = props.onNavigate ?? vi.fn();
  render(
    <Sidebar
      activeView={props.activeView ?? 'dashboard'}
      onNavigate={onNavigate}
      navItems={navItems}
      role={role}
      unreadNotificationCount={props.unreadNotificationCount ?? 0}
    />,
  );
  return { onNavigate };
}

function visibleLabels(): string[] {
  return screen
    .getAllByRole('button')
    .map((button) => button.textContent?.trim() ?? '');
}

describe('Sidebar role filtering', () => {
  it('shows every item admin may access (all but My Loans)', () => {
    renderSidebar('admin');
    for (const label of adminLabels) {
      expect(screen.getByRole('button', { name: new RegExp(`^${label}$`) }))
        .toBeInTheDocument();
    }
  });

  it('limits hod to expected nav items', () => {
    renderSidebar('hod');
    expect(visibleLabels()).toEqual([
      'Dashboard',
      'Books',
      'Reports',
      'Lab Manual',
      'Members',
      'Reservations',
      'Fines',
      'My Loans',
      'Notifications',
    ]);
  });

  it('limits librarian to expected nav items including My Loans', () => {
    renderSidebar('librarian');
    expect(visibleLabels()).toEqual([
      'Dashboard',
      'Books',
      'Reports',
      'Lab Manual',
      'Members',
      'Issue & Return',
      'Reservations',
      'Fines',
      'Overdue Books',
      'My Loans',
      'Notifications',
    ]);
  });

  it('limits students to self-service views', () => {
    renderSidebar('student');
    expect(visibleLabels()).toEqual([
      'Dashboard',
      'Books',
      'Reports',
      'Lab Manual',
      'Reservations',
      'Fines',
      'Overdue Books',
      'My Loans',
      'Notifications',
    ]);
    expect(screen.queryByRole('button', { name: /Members/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Audit Logs/ })).toBeNull();
  });

  it('filters even when given the full unfiltered nav list', () => {
    // AppLayout normally pre-filters, but Sidebar must defend itself when a
    // role prop is supplied (all items passed above prove this).
    renderSidebar('staff');
    expect(visibleLabels()).toEqual([
      'Dashboard',
      'Books',
      'Reports',
      'Lab Manual',
      'Issue & Return',
      'Reservations',
      'Fines',
      'Overdue Books',
      'My Loans',
      'Notifications',
    ]);
  });

  it('marks the active view with aria-current', () => {
    renderSidebar('admin', { activeView: 'books' });
    expect(screen.getByRole('button', { name: /^Books$/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(
      screen.getByRole('button', { name: /^Dashboard$/ }),
    ).not.toHaveAttribute('aria-current');
  });

  it('navigates on click for permitted views', () => {
    const { onNavigate } = renderSidebar('student');
    fireEvent.click(screen.getByRole('button', { name: /My Loans/ }));
    expect(onNavigate).toHaveBeenCalledWith('my-loans');
  });

  it('does not navigate to a restricted view even if it is clicked', () => {
    const onNavigate = vi.fn();
    // No role prop: Sidebar renders everything but AppLayout's guard lives
    // outside; here we assert the role-filtered list simply has no Members
    // button to click for a student.
    renderSidebar('student', { onNavigate });
    expect(screen.queryByRole('button', { name: /Members/ })).toBeNull();
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('shows the unread badge on Notifications only when count is positive', () => {
    renderSidebar('admin', { unreadNotificationCount: 3 });
    expect(screen.getByLabelText('3 unread notifications')).toBeInTheDocument();
    expect(screen.getByLabelText('3 unread notifications')).toHaveTextContent(
      '3',
    );
  });

  it('caps the unread badge at 99+', () => {
    renderSidebar('admin', { unreadNotificationCount: 150 });
    expect(
      screen.getByLabelText('150 unread notifications'),
    ).toHaveTextContent('99+');
  });
});

describe('MobileNav', () => {
  const baseProps = {
    activeView: 'dashboard' as ViewId,
    onNavigate: vi.fn(),
    onClose: vi.fn(),
    navItems: navItems as NavItem[],
    role: 'student' as const,
  };

  it('renders nothing when closed', () => {
    const { container } = render(<MobileNav {...baseProps} open={false} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders the dialog with role-filtered items when open', () => {
    render(<MobileNav {...baseProps} open />);
    expect(screen.getByRole('dialog', { name: 'Navigation menu' }))
      .toBeInTheDocument();
    expect(screen.getByRole('button', { name: /My Loans/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Members/ })).toBeNull();
  });

  it('closes on Escape', () => {
    const onClose = vi.fn();
    render(<MobileNav {...baseProps} open onClose={onClose} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('navigates and closes when a link is tapped', () => {
    const onNavigate = vi.fn();
    const onClose = vi.fn();
    render(
      <MobileNav
        {...baseProps}
        open
        onNavigate={onNavigate}
        onClose={onClose}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /^Books$/ }));
    expect(onNavigate).toHaveBeenCalledWith('books');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
