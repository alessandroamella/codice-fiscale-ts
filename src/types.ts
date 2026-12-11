/**
 * The data a fiscal code is calculated from. The birth place is given only by
 * its `cadastralCode`: to start from the name of a municipality or the ISO
 * Alpha2 code of a country, convert it with `getMunicipalCodeFromPlace` or
 * `getCountryCode`.
 */
export interface Person {
  firstName: string;
  lastName: string;
  /**
   * Birth date: a `"YYYY-MM-DD"` string (recommended, as it is not affected
   * by time zones) or a `Date`, whose local date is used.
   */
  birthDate: Date | string;
  gender: 'M' | 'F';
  /**
   * Cadastral code of the birth place, suppressed ones included: a
   * municipality for people born in Italy (e.g. "H501"), a country for people
   * born abroad (e.g. "Z404", or "Z135" for the Soviet Union)
   */
  cadastralCode: string;
  /** Name of the municipality of birth; informative, `cadastralCode` is used */
  birthPlace?: string;
  /** Province of the municipality of birth (e.g. "RM"); informative */
  birthProvince?: string;
}

/** Cadastral code of a municipality: a letter other than Z and three digits */
export const MUNICIPALITY_CODE_REGEX = /^[A-Y]\d{3}$/;
/** Cadastral code of a foreign country: Z and three digits */
export const COUNTRY_CODE_REGEX = /^Z\d{3}$/;

/**
 * Checks if a person was born in Italy: their cadastral code is the one of a
 * municipality
 * @example
 * isItalianPerson(\{ ...person, cadastralCode: "H501" \}); // Returns true
 */
export function isItalianPerson(person: Person): boolean {
  return (
    typeof person.cadastralCode === 'string' &&
    MUNICIPALITY_CODE_REGEX.test(person.cadastralCode)
  );
}

/**
 * Checks if a person was born abroad: their cadastral code is the one of a
 * country
 * @example
 * isForeignPerson(\{ ...person, cadastralCode: "Z404" \}); // Returns true
 */
export function isForeignPerson(person: Person): boolean {
  return (
    typeof person.cadastralCode === 'string' &&
    COUNTRY_CODE_REGEX.test(person.cadastralCode)
  );
}

/**
 * Validates that a person object has all required fields and follows the correct format
 * @throws Error if the person object is invalid
 */
export function validatePerson(person: Person): void {
  if (!person) throw new Error('Person object is required');

  // Check basic required fields
  if (!person.firstName || person.firstName.trim() === '')
    throw new Error('First name is required');

  if (!person.lastName || person.lastName.trim() === '')
    throw new Error('Last name is required');

  if (!isValidBirthDate(person.birthDate))
    throw new Error(
      'Valid birth date is required (a Date or a "YYYY-MM-DD" string)'
    );

  if (!person.gender || !['M', 'F'].includes(person.gender))
    throw new Error('Gender must be either "M" or "F"');

  if (!isItalianPerson(person) && !isForeignPerson(person))
    throw new Error(
      'Valid cadastral code is required (a municipality like "H501" or a country like "Z404")'
    );
}

/** A valid `Date`, or a `"YYYY-MM-DD"` string naming a real calendar day. */
function isValidBirthDate(birthDate: unknown): boolean {
  if (birthDate instanceof Date) {
    return !Number.isNaN(birthDate.getTime());
  }
  if (typeof birthDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) {
    return false;
  }
  // Reject days that don't exist, e.g. "2023-02-30"
  const date = new Date(`${birthDate}T00:00:00Z`);
  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === birthDate
  );
}

export type FiscalCodeData = {
  /** Local midnight of the birth day; see `birthDateISO` */
  birthDate?: Date;
  /** Birth date as `"YYYY-MM-DD"`, independent of the time zone */
  birthDateISO?: string;
  gender?: 'M' | 'F';
  firstName?: string;
  lastName?: string;
  birthPlace?: string;
  birthProvince?: string;
  /** Cadastral code of the birth place (municipality, or `Z###` country) */
  cadastralCode?: string;
};

/**
 * An Italian municipality. Suppressed ones (a suppressed municipality, or a
 * former name of a current one) are still carried by people born there; their
 * names are uppercase, as published by ANPR.
 */
export interface Municipality {
  cadastralCode: string;
  name: string;
  province: string;
  /** Italian name of a bilingual municipality */
  italianName?: string;
  /** Foreign (German, French or Slovene) name of a bilingual municipality */
  foreignName?: string;
  suppressed: boolean;
  /** Last day the name of a suppressed municipality was in use (YYYY-MM-DD) */
  ceasedOn?: string;
}

/**
 * A foreign state or territory. Suppressed ones (e.g. the Soviet Union, or an
 * old cadastral code replaced by a new one) are still carried by people born
 * there. Codes come from the Agenzia delle Entrate; names and the dates of the
 * states ceased since 1990 from ISTAT.
 */
export interface Country {
  cadastralCode: string;
  /**
   * ISO 3166-1 alpha2 code, if any (the polar dependencies, for example, have
   * none). A suppressed country may carry a withdrawn code, possibly
   * reassigned since (e.g. "CS").
   */
  alpha2?: string;
  /**
   * Italian name: as published by ISTAT, or uppercase as published by the
   * Agenzia delle Entrate
   */
  name: string;
  suppressed: boolean;
  /** Last day a suppressed state existed (YYYY-MM-DD), if known */
  ceasedOn?: string;
}

/** Options of the lists of municipalities and countries */
export interface ListOptions {
  /** Include suppressed ones too (default: `false`) */
  includeSuppressed?: boolean;
}
