import { describe, expect, it } from 'vitest';
import { formatNotices, packageRootsFromModuleIds } from './third-party-notices';

describe('packageRootsFromModuleIds', () => {
  it('extracts ordinary and scoped pnpm packages and removes duplicates', () => {
    expect(
      packageRootsFromModuleIds([
        '/repo/node_modules/.pnpm/react@19.0.0/node_modules/react/index.js',
        '/repo/node_modules/.pnpm/react@19.0.0/node_modules/react/jsx-runtime.js',
        '/repo/node_modules/.pnpm/@react-three+fiber@9.0.0_react@19.0.0/node_modules/@react-three/fiber/dist/index.js',
      ]),
    ).toEqual([
      '/repo/node_modules/.pnpm/@react-three+fiber@9.0.0_react@19.0.0/node_modules/@react-three/fiber',
      '/repo/node_modules/.pnpm/react@19.0.0/node_modules/react',
    ]);
  });

  it('normalizes virtual prefixes, queries and Windows separators', () => {
    expect(
      packageRootsFromModuleIds([
        '\0/repo/node_modules/react/index.js?commonjs-proxy',
        '/repo/node_modules/react/index.js',
        '\0C:\\repo\\node_modules\\.pnpm\\@scope+name@1.0.0\\node_modules\\@scope\\name\\index.js?raw',
        'C:\\repo\\node_modules\\zustand\\index.js',
      ]),
    ).toEqual([
      '/repo/node_modules/react',
      'C:/repo/node_modules/.pnpm/@scope+name@1.0.0/node_modules/@scope/name',
      'C:/repo/node_modules/zustand',
    ]);
  });

  it('excludes workspace modules, runtime helpers and package-store directories', () => {
    expect(
      packageRootsFromModuleIds([
        '/repo/packages/shared/src/index.ts',
        '/repo/apps/web/src/main.tsx?query',
        'C:\\repo\\packages\\content\\index.ts',
        '\0vite/preload-helper.js',
        '/repo/node_modules/.pnpm/lock.yaml',
        '/repo/node_modules/.vite/deps/react.js',
      ]),
    ).toEqual([]);
    expect(packageRootsFromModuleIds([])).toEqual([]);
  });
});

describe('formatNotices', () => {
  it('sorts by name without mutating input and preserves license text verbatim', () => {
    const entries = [
      { name: 'zod', version: '4.0.0', license: 'MIT', licenseText: undefined },
      {
        name: '@scope/a',
        version: '1.2.3',
        license: 'BSD-3-Clause',
        licenseText: 'LICENSE.txt\n\nCopyright Example\r\nConditions\nDISCLAIMER\n',
      },
    ];
    expect(formatNotices(entries)).toBe(
      'Third-party license notices for npm packages included in this distribution.\n' +
        'See CREDITS.md for data sources and fonts.\n\n' +
        'Package: @scope/a@1.2.3\nLicense: BSD-3-Clause\n\n' +
        'LICENSE.txt\n\nCopyright Example\r\nConditions\nDISCLAIMER\n\n\n' +
        'Package: zod@4.0.0\nLicense: MIT\n\n' +
        'License text not found in package (license: MIT)\n',
    );
    expect(entries.map((entry) => entry.name)).toEqual(['zod', '@scope/a']);
  });

  it('keeps the input order for entries with the same name', () => {
    const source = formatNotices([
      { name: 'react', version: '19.0.0', license: 'MIT', licenseText: 'first' },
      { name: 'react', version: '18.0.0', license: 'MIT', licenseText: 'second' },
    ]);
    expect(source.slice(source.indexOf('Package:'))).toBe(
      'Package: react@19.0.0\nLicense: MIT\n\nfirst\n\n' +
        'Package: react@18.0.0\nLicense: MIT\n\nsecond\n',
    );
  });
});
