import path from 'node:path';

import type { Municipality } from '../src/types.ts';
import AnprMissingCadastralCodes from './data/anpr-missing-cadastral-codes.json' with {
  type: 'json'
};
import { dataDir, renderJson, writeIfChanged } from './data-files.ts';

// Current municipalities, as of the given date (dd/mm/yyyy)
const ISTAT_API_URL =
  'https://situas-servizi.istat.it/publish/reportspooljson?pfun=61&pdata=';
// Every municipality that ever existed, with validity periods. The GitHub copy
// is a fallback: it is updated less often than the official one.
const ANPR_ARCHIVE_URLS = [
  'https://www.anagrafenazionale.interno.it/wp-content/uploads/ANPR_archivio_comuni.csv',
  'https://raw.githubusercontent.com/italia/anpr/master/src/archivi/ANPR_archivio_comuni.csv'
];

interface IstatMunicipality {
  COD_CATASTO: string;
  COMUNE: string;
  COMUNE_IT?: string;
  COMUNE_A?: string;
  SIGLA_AUTOMOBILISTICA: string;
}

interface AnprMunicipality {
  CODCATASTALE: string;
  DENOMINAZIONE_IT: string;
  SIGLAPROVINCIA: string;
  DATACESSAZIONE: string;
  STATO: string;
}

/** An entry of anpr-missing-cadastral-codes.json */
interface MissingCadastralCode {
  /** Name of the municipality, as in the ANPR archive */
  name: string;
  /** Its cadastral code, or the one of the municipality it was merged into */
  cadastralCode: string;
  /** Name of the municipality it was merged into, if any */
  mergedInto?: string;
}

const municipalitiesFilePath = path.join(dataDir, 'municipalities.json');

async function fetchIstatMunicipalities(): Promise<IstatMunicipality[]> {
  const today = new Date().toLocaleDateString('en-GB', {
    timeZone: 'Europe/Rome'
  });
  console.log(`Fetching municipalities from ISTAT (as of ${today})...`);
  const response = await fetch(ISTAT_API_URL + today);

  if (!response.ok) {
    throw new Error(
      `Failed to fetch ISTAT data: ${response.status} ${response.statusText}`
    );
  }

  const data = (await response.json()) as { resultset?: IstatMunicipality[] };

  if (!Array.isArray(data.resultset)) {
    throw new Error('Invalid ISTAT API response format');
  }

  console.log(`Fetched ${data.resultset.length} municipalities from ISTAT`);
  return data.resultset;
}

/** Minimal CSV parser for the ANPR archive (quoted fields, no newlines). */
function parseCsv(text: string): Record<string, string>[] {
  const parseLine = (line: string): string[] =>
    [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map(
      (m) => m[1]?.replace(/""/g, '"') ?? m[2] ?? ''
    );

  const [header, ...lines] = text
    .replace(/^﻿/, '')
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '');
  if (!header) {
    throw new Error('Empty ANPR archive');
  }
  const columns = parseLine(header);

  return lines.map((line) => {
    const values = parseLine(line);
    return Object.fromEntries(columns.map((col, i) => [col, values[i] ?? '']));
  });
}

async function fetchAnprArchive(): Promise<AnprMunicipality[]> {
  for (const url of ANPR_ARCHIVE_URLS) {
    console.log(`Fetching municipalities archive from ${url}...`);
    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`${response.status} ${response.statusText}`);
      }
      const rows = parseCsv(await response.text());
      if (!rows[0]?.['CODCATASTALE']) {
        throw new Error('Invalid ANPR archive format');
      }
      console.log(`Fetched ${rows.length} archive entries from ANPR`);
      return rows as unknown as AnprMunicipality[];
    } catch (error) {
      console.warn(`Failed to fetch ANPR archive from ${url}:`, error);
    }
  }
  throw new Error('Could not fetch the ANPR archive from any source');
}

/** Same normalization as normalizeString in src/codiceFiscale.ts */
function normalize(str: string): string {
  return str
    .toUpperCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^A-Z]/g, '');
}

/** A cadastral code: a letter and three digits */
const CADASTRAL_CODE_REGEX = /^[A-Z]\d{3}$/;

/**
 * The ANPR archive has "ND" (not available) as cadastral code for the
 * historical records of some municipalities: anpr-missing-cadastral-codes.json
 * gives, by name, the
 * code of each of them, or of the municipality it was merged into
 * (`mergedInto`). Records not in it are dropped: without a code they can't be
 * in a fiscal code.
 */
const missingCadastralCodes = new Map(
  AnprMissingCadastralCodes.map(
    ({ name, cadastralCode }: MissingCadastralCode) => [
      normalize(name),
      cadastralCode
    ]
  )
);

/**
 * The archive with the "ND" codes replaced from
 * anpr-missing-cadastral-codes.json; the records with "ND" not in the file are
 * dropped.
 */
function resolveMissingCodes(anpr: AnprMunicipality[]): AnprMunicipality[] {
  return anpr.flatMap((row) => {
    if (row.CODCATASTALE !== 'ND') {
      return [row];
    }
    const code = missingCadastralCodes.get(normalize(row.DENOMINAZIONE_IT));
    return code ? [{ ...row, CODCATASTALE: code }] : [];
  });
}

function formatMunicipalities(istat: IstatMunicipality[]): Municipality[] {
  return istat
    .filter((m) => m.COD_CATASTO && m.COMUNE && m.SIGLA_AUTOMOBILISTICA)
    .map((m): Municipality => {
      const bilingual = m.COMUNE_IT && m.COMUNE_A;
      return {
        cadastralCode: m.COD_CATASTO,
        name: m.COMUNE_IT || m.COMUNE,
        province: m.SIGLA_AUTOMOBILISTICA,
        italianName: bilingual ? m.COMUNE_IT : undefined,
        foreignName: bilingual ? m.COMUNE_A : undefined,
        suppressed: false
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'it'));
}

/**
 * Names that are no longer in use: suppressed municipalities, and former names
 * of current ones, flagged as suppressed. Sorted by code, most recently ceased
 * first, so a lookup by code finds the last name a municipality had.
 */
function formatHistoricalMunicipalities(
  anpr: AnprMunicipality[],
  current: Municipality[]
): Municipality[] {
  const currentNames = new Map<string, Set<string>>();
  for (const { cadastralCode, name, italianName, foreignName } of current) {
    currentNames.set(
      cadastralCode,
      new Set(
        [name, italianName, foreignName]
          .filter((n) => n !== undefined)
          .map(normalize)
      )
    );
  }

  // Keep one entry per (code, name), the most recently ceased
  const latest = new Map<string, AnprMunicipality>();
  for (const row of resolveMissingCodes(anpr)) {
    if (
      row.STATO !== 'C' ||
      !CADASTRAL_CODE_REGEX.test(row.CODCATASTALE) ||
      !row.DENOMINAZIONE_IT
    ) {
      continue;
    }
    if (
      currentNames.get(row.CODCATASTALE)?.has(normalize(row.DENOMINAZIONE_IT))
    ) {
      continue;
    }
    const key = `${row.CODCATASTALE}|${normalize(row.DENOMINAZIONE_IT)}`;
    const existing = latest.get(key);
    if (!existing || existing.DATACESSAZIONE < row.DATACESSAZIONE) {
      latest.set(key, row);
    }
  }

  return [...latest.values()]
    .sort(
      (a, b) =>
        a.CODCATASTALE.localeCompare(b.CODCATASTALE) ||
        b.DATACESSAZIONE.localeCompare(a.DATACESSAZIONE)
    )
    .map((row) => ({
      cadastralCode: row.CODCATASTALE,
      name: row.DENOMINAZIONE_IT,
      province: row.SIGLAPROVINCIA,
      suppressed: true,
      ceasedOn: row.DATACESSAZIONE
    }));
}

async function main() {
  try {
    const [istat, anpr] = await Promise.all([
      fetchIstatMunicipalities(),
      fetchAnprArchive()
    ]);

    const municipalities = formatMunicipalities(istat);
    const historical = formatHistoricalMunicipalities(anpr, municipalities);
    console.log(
      `${municipalities.length} current municipalities, ${historical.length} historical names`
    );

    // Current municipalities first, so a lookup by code finds them before the
    // suppressed names sharing their code
    const changed = writeIfChanged(
      municipalitiesFilePath,
      renderJson([...municipalities, ...historical])
    );

    // Exit with code 1 to indicate changes were made (useful for CI/CD)
    process.exit(changed ? 1 : 0);
  } catch (error) {
    console.error('Error updating municipalities:', error);
    process.exit(2);
  }
}

main();
