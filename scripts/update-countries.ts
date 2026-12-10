import fs from 'node:fs';
import path from 'node:path';

import type { Country } from '../src/types.ts';
import { dataDir, renderJson, writeIfChanged } from './data-files.ts';

// Foreign countries ("Storico Paesi esteri"), as of the given date
// (dd/mm/yyyy). A ceased state is listed up to its last day of existence.
const ISTAT_COUNTRIES_URL =
  'https://situas-servizi.istat.it/publish/reportspooljson?pfun=469&pdata=';
// Earliest date the foreign countries report is available for
const ISTAT_COUNTRIES_FIRST_DATE = '1990-01-01';
// Every foreign state, current and suppressed, exported by hand from the
// Agenzia delle Entrate ArCom search
// (https://arcom.agenziaentrate.gov.it/CitizenArCom/InitForm.do?ric=stati),
// which is behind a captcha. It is the source of the cadastral codes, but has
// no dates. The "alpha2" column, added to the export, holds the ISO code,
// filled by hand where one exists: from ISTAT, the code of the state that
// replaced an old cadastral code, or the withdrawn ISO 3166-3 code.
const ARCOM_COUNTRIES_FILE = path.resolve(
  import.meta.dirname,
  'data/arcom-stati-esteri.csv'
);

interface IstatCountry {
  /** "Stato", "Territorio", "Stato storico", "Territorio storico", ... */
  TIPO_PAESE: string;
  DENOMINAZIONE_IT: string;
  COD_AT?: string;
  ISO_3166_ALPHA2?: string;
}

interface ArcomCountry {
  code: string;
  name: string;
  alpha2: string;
  suppressed: boolean;
}

const countriesFilePath = path.join(dataDir, 'countries.json');

const countriesByDate = new Map<string, Promise<IstatCountry[]>>();

/** Foreign countries as of the given date (YYYY-MM-DD), cached by date. */
function fetchIstatCountries(date: string): Promise<IstatCountry[]> {
  let countries = countriesByDate.get(date);
  if (!countries) {
    countries = fetchIstatCountriesUncached(date);
    countriesByDate.set(date, countries);
  }
  return countries;
}

async function fetchIstatCountriesUncached(
  date: string
): Promise<IstatCountry[]> {
  const [year, month, day] = date.split('-');
  const response = await fetch(`${ISTAT_COUNTRIES_URL}${day}/${month}/${year}`);

  if (!response.ok) {
    throw new Error(
      `Failed to fetch ISTAT countries as of ${date}: ${response.status} ${response.statusText}`
    );
  }

  const data = (await response.json()) as { resultset?: IstatCountry[] };

  if (!Array.isArray(data.resultset) || !data.resultset[0]?.TIPO_PAESE) {
    throw new Error(`Invalid ISTAT countries API response as of ${date}`);
  }

  return data.resultset;
}

/** Codes may carry trailing non-breaking spaces, which trim() removes */
function countryCode(country: IstatCountry): string {
  return country.COD_AT?.trim() ?? '';
}

/** ISTAT countries by cadastral code, those without one left out */
function byCode(countries: IstatCountry[]): Map<string, IstatCountry> {
  return new Map(
    countries.filter((c) => countryCode(c)).map((c) => [countryCode(c), c])
  );
}

function addDays(date: string, days: number): string {
  const time = new Date(`${date}T00:00:00Z`).getTime() + days * 86_400_000;
  return new Date(time).toISOString().slice(0, 10);
}

function daysBetween(from: string, to: string): number {
  return (
    (new Date(`${to}T00:00:00Z`).getTime() -
      new Date(`${from}T00:00:00Z`).getTime()) /
    86_400_000
  );
}

/**
 * Last day the country with the given code was listed, found by bisecting
 * between a date it was listed on and one it was not.
 */
async function findCeasedOn(
  code: string,
  listedOn: string,
  notListedOn: string
): Promise<string> {
  let [lo, hi] = [listedOn, notListedOn];
  while (daysBetween(lo, hi) > 1) {
    const mid = addDays(lo, Math.floor(daysBetween(lo, hi) / 2));
    const listed = (await fetchIstatCountries(mid)).some(
      (c) => countryCode(c) === code
    );
    if (listed) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return lo;
}

/** Every foreign state from the ArCom export */
function readArcomCountries(): ArcomCountry[] {
  const [, ...lines] = fs
    .readFileSync(ARCOM_COUNTRIES_FILE, 'utf8')
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '');

  return lines
    .map((line) => line.split(';'))
    .filter(([code]) => code)
    .map(([code = '', name = '', , , suppressed = '', alpha2 = '']) => ({
      code: code.trim(),
      name: name.trim(),
      alpha2: alpha2.trim(),
      suppressed: suppressed.trim() === 'SI'
    }));
}

/**
 * Every foreign state, sorted by code. Codes, ISO codes and the suppressed
 * flag come from the ArCom export; codes ISTAT still lists as current (e.g.
 * Hong Kong) are kept current, though. Names come from ISTAT where it knows
 * the code, from ArCom otherwise. The states ceased since 1990 get from ISTAT
 * their last day of existence.
 */
async function fetchCountries(): Promise<Country[]> {
  console.log('Fetching foreign countries from ISTAT...');
  const today = new Date().toLocaleDateString('sv-SE', {
    timeZone: 'Europe/Rome'
  });
  const [first, current] = await Promise.all([
    fetchIstatCountries(ISTAT_COUNTRIES_FIRST_DATE),
    fetchIstatCountries(today)
  ]);
  const istatFirst = byCode(first);
  const istatCurrent = byCode(current);

  const countries: Country[] = [];
  for (const { code, name, alpha2, suppressed } of readArcomCountries()) {
    const istatName = (
      istatCurrent.get(code) ?? istatFirst.get(code)
    )?.DENOMINAZIONE_IT.trim();

    const country: Country = {
      cadastralCode: code,
      alpha2: alpha2 || undefined,
      name: istatName || name,
      suppressed: suppressed && !istatCurrent.has(code)
    };
    if (country.suppressed && istatFirst.has(code)) {
      // Ceased since 1990: ISTAT lists it up to its last day
      country.ceasedOn = await findCeasedOn(
        code,
        ISTAT_COUNTRIES_FIRST_DATE,
        today
      );
    }
    countries.push(country);
  }
  console.log(
    `Fetched countries from ISTAT (${countriesByDate.size} requests)`
  );

  return countries.sort((a, b) =>
    a.cadastralCode.localeCompare(b.cadastralCode)
  );
}

async function main() {
  try {
    const countries = await fetchCountries();
    const suppressed = countries.filter((c) => c.suppressed).length;
    console.log(
      `${countries.length - suppressed} current countries, ${suppressed} suppressed`
    );

    const changed = writeIfChanged(countriesFilePath, renderJson(countries));

    // Exit with code 1 to indicate changes were made (useful for CI/CD)
    process.exit(changed ? 1 : 0);
  } catch (error) {
    console.error('Error updating countries:', error);
    process.exit(2);
  }
}

main();
