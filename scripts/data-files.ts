import fs from 'node:fs';
import path from 'node:path';

/** Directory of the generated data files */
export const dataDir = path.resolve(import.meta.dirname, '../src/data');

/**
 * A JSON array of `entries`, one object per line so that changes are easy to
 * review; `undefined` properties are omitted.
 */
export function renderJson(entries: object[]): string {
  return `[
${entries.map((entry) => `  ${JSON.stringify(entry)}`).join(',\n')}
]
`;
}

/** Writes the file if its content changed; returns whether it did. */
export function writeIfChanged(filePath: string, content: string): boolean {
  const current = fs.existsSync(filePath)
    ? fs.readFileSync(filePath, 'utf8')
    : '';
  if (current === content) {
    console.log(`No changes in ${path.basename(filePath)}`);
    return false;
  }
  fs.writeFileSync(filePath, content);
  console.log(`Updated ${path.basename(filePath)}`);
  return true;
}
