import { Button } from '@repo/ui/components/button';
import { SidebarGroup } from '@repo/ui/components/sidebar';
import { Link, useLocation } from '@tanstack/react-router';
import { UserCircle } from 'lucide-react';

export function SidebarLogin() {
  const location = useLocation();
  return (
    <SidebarGroup className="px-6 py-4 group-data-[collapsible=icon]:hidden gap-3">
      <p className="text-sm">Login to like, comment and subscribe.</p>
      <Button
        variant="outline"
        className="rounded-2xl h-8.5 px-4"
        nativeButton={false}
        render={
          <Link to="/login" search={{ redirectUrl: location.pathname }}>
            <UserCircle className="size-6" />
            Login
          </Link>
        }
      />
    </SidebarGroup>
  );
}
