import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { Plugin } from 'vite';

interface NoticeEntry {
  name: string;
  version: string;
  license: string;
  licenseText: string | undefined;
}

export function packageRootsFromModuleIds(ids: string[]): string[] {
  const roots = new Set<string>();
  for (const id of ids) {
    const path = id.replace(/\0/g, '').split('?')[0]!.replace(/\\/g, '/');
    // The last node_modules segment identifies the actual package in pnpm's store.
    const match = /^(.*(?:^|\/)node_modules\/)((?:@[^/]+\/)?[^/]+)(?:\/|$)/.exec(path);
    if (!match || match[2] === '.pnpm' || match[2] === '.vite') continue;
    roots.add(`${match[1]}${match[2]}`);
  }
  return [...roots].sort();
}

export function formatNotices(entries: NoticeEntry[]): string {
  const sorted = [...entries].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const sections = sorted.map(
    ({ name, version, license, licenseText }) =>
      `Package: ${name}@${version}\nLicense: ${license}\n\n${
        licenseText ?? `License text not found in package (license: ${license})`
      }\n`,
  );
  return [
    'Third-party license notices for npm packages included in this distribution.',
    'See CREDITS.md for data sources and fonts.',
    '',
    ...sections,
  ].join('\n');
}

export function thirdPartyNotices(): Plugin {
  return {
    name: 'third-party-notices',
    apply: 'build',
    async generateBundle(_options, bundle) {
      const ids = Object.values(bundle).flatMap((output) =>
        output.type === 'chunk'
          ? Object.entries(output.modules)
              .filter(([, module]) => module.renderedLength > 0)
              .map(([id]) => id)
          : [],
      );
      const entries = await Promise.all(
        packageRootsFromModuleIds(ids).map(async (root): Promise<NoticeEntry> => {
          const metadata: { name: string; version: string; license?: string } = JSON.parse(
            await readFile(join(root, 'package.json'), 'utf8'),
          );
          const files = (await readdir(root, { withFileTypes: true }))
            .filter(
              (file) =>
                file.isFile() && /^(?:licen[cs]e|copying|notice)(?:$|[._-])/i.test(file.name),
            )
            .map((file) => file.name)
            .sort();
          const texts = await Promise.all(
            files.map(async (file) => `${file}\n\n${await readFile(join(root, file), 'utf8')}`),
          );
          return {
            name: metadata.name,
            version: metadata.version,
            license: metadata.license ?? 'Unspecified',
            licenseText: texts.length > 0 ? texts.join('\n\n') : undefined,
          };
        }),
      );
      this.emitFile({
        type: 'asset',
        fileName: 'third-party-notices.txt',
        source: formatNotices(entries),
      });
    },
  };
}
