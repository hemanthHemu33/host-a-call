import type { InfiniteData } from '@tanstack/react-query';
import type { WindowCursor } from '@/data/cursor-window';
import type { DiscoveryHostPage } from './discovery.types';

export const compactHostWindow = (
  data: InfiniteData<DiscoveryHostPage, WindowCursor>,
): InfiniteData<DiscoveryHostPage, WindowCursor> => {
  const pages: DiscoveryHostPage[] = [];
  const pageParams: WindowCursor[] = [];
  for (const [index, page] of data.pages.entries()) {
    const previous = pages[pages.length - 1];
    const hosts = [
      ...new Map(
        [...(previous?.hosts ?? []), ...page.hosts].map((host) => [
          host.id,
          host,
        ]),
      ).values(),
    ];
    if (previous && hosts.length <= 50) {
      // Empty filtered ranges advance without evicting every loaded card.
      pages[pages.length - 1] = {
        ...page,
        hosts,
        previousCursor: previous.previousCursor,
        previousEmpty: previous.previousEmpty,
      };
    } else {
      pages.push(page);
      pageParams.push(data.pageParams[index]);
    }
  }
  return pages.length === data.pages.length ? data : { pages, pageParams };
};
