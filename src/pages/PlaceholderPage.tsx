import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { navItemMap } from '@/lib/navigation';
import { Construction } from 'lucide-react';
import type { ViewId } from '@/types';

interface PlaceholderPageProps {
  view: ViewId;
  description?: string;
}

export function PlaceholderPage({ view, description }: PlaceholderPageProps) {
  const item = navItemMap[view];
  const Icon = item.icon;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-serif text-2xl font-semibold text-primary-900">{item.label}</h2>
        <p className="mt-1 text-sm text-gray-500">
          {description ?? `The ${item.label} module will be available in a future phase.`}
        </p>
      </div>

      <Card>
        <CardHeader title="Coming soon" />
        <CardBody>
          <EmptyState
            icon={Construction}
            title={`${item.label} is not yet available`}
            description="This module is part of the library system roadmap. It will be built out in an upcoming phase."
            action={
              <Button variant="secondary" size="sm" onClick={() => {
                /* placeholder — no action yet */
              }}>
                <Icon className="h-4 w-4" />
                Learn more
              </Button>
            }
          />
        </CardBody>
      </Card>
    </div>
  );
}
