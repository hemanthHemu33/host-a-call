import type { InfiniteData } from '@tanstack/react-query';
import { createApiError, FrontendApiError } from '@connecto/domain';
import type { DiscoveryFilterPage } from './discovery.types';

export const metadataWindowSize = 5;
export type MetadataCursor = { after?: string; before?: string } | undefined;
export type MetadataPage = DiscoveryFilterPage & {
  sequence: number;
  backwards: boolean;
  forwardTrail: string[];
  backwardTrail: string[];
  continueForward: boolean;
  continueBackward: boolean;
};
export type MetadataWindow = InfiniteData<MetadataPage, MetadataCursor>;

const unique = <T>(values: T[]) => [...new Set(values)];
export const metadataPageError = () =>
  new FrontendApiError(
    createApiError({
      code: 'server',
      message: 'More filters could not be loaded. Please refresh.',
      retryable: false,
    }),
  );

export const prepareMetadataPage = (
  page: DiscoveryFilterPage,
  cursor?: MetadataCursor,
  cached?: MetadataWindow,
): MetadataPage => {
  const latest = cached?.pages.reduce<MetadataPage | undefined>(
    (found, entry) =>
      !found || entry.sequence > found.sequence ? entry : found,
    undefined,
  );
  const backwards = cursor?.before !== undefined;
  const request = backwards ? cursor.before : cursor?.after;
  const forwardTrail = [
    ...(latest?.backwards === backwards ? latest.forwardTrail : []),
    ...(!backwards && request ? [request] : []),
  ].slice(-metadataWindowSize);
  const backwardTrail = [
    ...(latest?.backwards === backwards ? latest.backwardTrail : []),
    ...(backwards && request ? [request] : []),
  ].slice(-metadataWindowSize);
  const next = backwards ? page.previousCursor : page.nextCursor;
  if (
    request &&
    next != null &&
    (backwards ? backwardTrail : forwardTrail).includes(next)
  )
    throw metadataPageError();
  const sequence = (latest?.sequence ?? 0) + 1;
  if (!Number.isSafeInteger(sequence)) throw metadataPageError();
  const known = new Set(cached?.pages.flatMap((entry) => entry.intents) ?? []);
  const noNewTopics = !page.intents.some((topic) => !known.has(topic));
  return {
    ...page,
    // Languages come only from observed DB pages and the supported language enum.
    languages: unique([...(latest?.languages ?? []), ...page.languages]),
    sequence,
    backwards,
    forwardTrail,
    backwardTrail,
    continueForward: !backwards && noNewTopics,
    continueBackward: backwards && noNewTopics,
  };
};

export const compactMetadataWindow = (data: MetadataWindow): MetadataWindow => {
  const pages: MetadataPage[] = [];
  const pageParams: MetadataCursor[] = [];
  for (const [index, page] of data.pages.entries()) {
    const previous = pages[pages.length - 1];
    const topics = unique([...(previous?.intents ?? []), ...page.intents]);
    if (
      previous?.mode === 'catalog' &&
      page.mode === 'catalog' &&
      topics.length <= 50
    ) {
      const latest = previous.sequence > page.sequence ? previous : page;
      // Merge the range, not its cursors: older choices remain reachable in either direction.
      pages[pages.length - 1] = {
        ...latest,
        intents: topics,
        languages: unique([...previous.languages, ...page.languages]),
        previousCursor: previous.previousCursor,
        nextCursor: page.nextCursor,
        continueBackward: previous.continueBackward,
        continueForward: page.continueForward,
      };
    } else {
      pages.push(page);
      pageParams.push(data.pageParams[index]);
    }
  }
  return pages.length === data.pages.length ? data : { pages, pageParams };
};
