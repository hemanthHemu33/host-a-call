import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { Children, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('expo-router', () => ({
  Tabs: Object.assign(() => null, { Screen: () => null }),
  useSegments: () => [],
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ bottom: 0, left: 0, right: 0, top: 0 }),
}));

import CustomerLayout from '../app/(customer)/_layout';
import HostLayout from '../app/(host)/_layout';

type ScreenProps = { name: string; options?: { href?: null } };

function routeFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const name = join(directory, entry.name);
    if (entry.isDirectory()) return routeFiles(name);
    return entry.isFile() &&
      entry.name.endsWith('.tsx') &&
      entry.name !== '_layout.tsx'
      ? [name]
      : [];
  });
}

describe('mobile tab navigation', () => {
  it.each([
    ['customer', CustomerLayout, ['home', 'calls', 'profile']],
    ['host', HostLayout, ['dashboard', 'recent', 'profile']],
  ] as const)(
    'declares every %s route and shows only its intended primary tabs',
    (group, Layout, visible) => {
      const directory = join(process.cwd(), 'src', 'app', `(${group})`);
      const routes = routeFiles(directory)
        .map((file) =>
          relative(directory, file).replaceAll('\\', '/').slice(0, -4),
        )
        .sort();
      const layout = Layout() as ReactElement<{ children: ReactNode }>;
      const screens = Children.toArray(
        layout.props.children,
      ) as ReactElement<ScreenProps>[];
      const declared = screens.map((screen) => screen.props.name).sort();
      const shown = screens
        .filter((screen) => screen.props.options?.href !== null)
        .map((screen) => screen.props.name)
        .sort();

      expect(declared).toEqual(routes);
      expect(shown).toEqual([...visible].sort());
    },
  );
});
