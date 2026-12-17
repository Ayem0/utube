import { usePlayerRefs } from '@/lib/video-player/create-player';
import { Button } from '@repo/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuTrigger,
} from '@repo/ui/components/dropdown-menu';
import { Settings } from 'lucide-react';
import { useLayoutEffect, useState } from 'react';

export function VideoPlayerSettings({
  children,
}: {
  children: React.ReactNode;
}) {
  const { containerRef } = usePlayerRefs();
  const [container, setContainer] = useState<HTMLElement | null>(null);

  useLayoutEffect(() => {
    console.log('in the layout effect trying to capture the container element');
    console.log(!!containerRef.current);
    setContainer(containerRef.current);
  }, [containerRef]);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button variant="ghost" className="size-9 rounded-full">
            <Settings className="size-6" />
          </Button>
        }
      />
      <DropdownMenuContent
        side="top"
        align="center"
        sideOffset={32}
        className="w-80"
        container={container}
      >
        <DropdownMenuGroup>{children}</DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
