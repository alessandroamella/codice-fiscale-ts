import type { Country, ListOptions, Municipality } from './types.ts';

export {
  calculateCheckCharacter,
  calculateDayGenderCode,
  calculateFirstNameCode,
  calculateFiscalCode,
  calculateLastNameCode,
  calculateMonthCode,
  calculateYearCode,
  decodeDay,
  decodeFiscalCode,
  decodeMonth,
  decodeYear,
  extractConsonants,
  extractVowels,
  getCountryCode,
  getMunicipalCodeFromPlace,
  getMunicipalityByCode,
  isFiscalCodeConsistent,
  isValidCadastralCode,
  isValidFiscalCode,
  normalizeOmocodia,
  normalizeString
} from './codiceFiscale.ts';

export type {
  Country,
  FiscalCodeData,
  ListOptions,
  Municipality,
  Person
} from './types.ts';

export {
  isForeignPerson,
  isItalianPerson,
  validatePerson
} from './types.ts';

/**
 * Get all Italian municipalities.
 * @param options - `includeSuppressed: true` to include suppressed
 * municipalities and former names too
 * @returns Array of municipalities with cadastral code, name, province and,
 * if bilingual, the Italian and the foreign name. Suppressed ones, listed
 * after the current ones, carry the last day the name was in use.
 * @example
 * ```ts
 * const municipalities = await getMunicipalities();
 * console.log(municipalities);
 * // [{ cadastralCode: 'H501', name: 'Roma', province: 'RM', suppressed: false }, ...]
 * const all = await getMunicipalities({ includeSuppressed: true });
 * console.log(all);
 * // [..., { cadastralCode: 'A558', name: 'PORRETTA TERME', province: 'BO', suppressed: true, ceasedOn: '2015-12-31' }]
 * ```
 */
export async function getMunicipalities(
  options: ListOptions = {}
): Promise<Municipality[]> {
  const { municipalities } = await import('./data/municipalities.ts');
  return options.includeSuppressed
    ? municipalities
    : municipalities.filter(({ suppressed }) => !suppressed);
}

/**
 * Get all foreign countries. Italy is not included.
 * @param options - `includeSuppressed: true` to include suppressed countries
 * too, such as the Soviet Union or old cadastral codes replaced by new ones
 * @returns Array of countries with cadastral code, ISO Alpha2 code (if any),
 * Italian name and, for suppressed ones, the last day they existed, if known.
 * @example
 * ```ts
 * const countries = await getForeignCountries();
 * console.log(countries);
 * // [{ cadastralCode: 'Z100', alpha2: 'AL', name: 'Albania', suppressed: false }, ...]
 * const all = await getForeignCountries({ includeSuppressed: true });
 * console.log(all);
 * // [..., { cadastralCode: 'Z135', alpha2: 'SU', name: 'Unione Sovietica', suppressed: true, ceasedOn: '1991-12-31' }, ...]
 * ```
 */
export async function getForeignCountries(
  options: ListOptions = {}
): Promise<Country[]> {
  const { countries } = await import('./data/countries.ts');
  return options.includeSuppressed
    ? countries
    : countries.filter(({ suppressed }) => !suppressed);
}
