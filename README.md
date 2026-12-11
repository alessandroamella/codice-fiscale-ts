# codice-fiscale-ts

A TypeScript library for calculating, validating, and decoding Italian fiscal codes (codice fiscale).

Try it in the [live demo](https://cf.bitrey.it).

## Why another library?

Other libraries, such as codice-fiscale-js, ship a municipality list that goes stale when cadastral codes change. This one checks the [ISTAT API](https://situas-servizi.istat.it/publish/reportspooljson?pfun=61&pdata=01/01/2026) every week and releases a new version when the list changes.

It also handles suppressed municipalities. Someone born in a municipality that no longer exists (Porretta Terme, for example, merged in 2016) still carries its code. Former names come from the [ANPR archive](https://www.anagrafenazionale.interno.it/wp-content/uploads/ANPR_archivio_comuni.csv), so those codes can be calculated and decoded.

Foreign countries come from the Agenzia delle Entrate [ArCom](https://arcom.agenziaentrate.gov.it/CitizenArCom/InitForm.do?ric=stati) archive, which assigns the cadastral codes, suppressed ones included: states that no longer exist, such as the Soviet Union (Z135) or South Vietnam (Z244), and old codes replaced by new ones, such as Georgia's Z136 (now Z254). Names, and the last day of the states ceased since 1990, come from the [ISTAT foreign countries history](https://situas.istat.it/web/#/home/in-evidenza?id=469&dateFrom=1990-01-01). As with municipalities, the cadastral code identifies the country of birth, suppressed ones and those without an ISO code included:

```typescript
await calculateFiscalCode({ ...person, cadastralCode: "Z135" }); // Soviet Union
```

`getMunicipalities` and `getForeignCountries` list current ones only; pass `{ includeSuppressed: true }` to include suppressed ones too, for example to offer them as choices when entering a fiscal code.

Other differences:

- The birth place is given by its cadastral code, for people born in Italy and abroad alike; names and ISO 3166-1 alpha-2 country codes can be converted to it.
- Municipality data is loaded lazily. If you only validate codes with `isValidFiscalCode`, the library is under 10kB, or about 5kB with tree shaking.
- It calculates codes from personal data and decodes codes back into personal data.
- It runs in browsers and Node.js, and ships both CJS and ESM builds.
- Every function is documented and tested.

## Installation

```bash
npm install codice-fiscale-ts
# or
yarn add codice-fiscale-ts
# or
pnpm add codice-fiscale-ts
# or
bun add codice-fiscale-ts
```

## Usage

### Calculating a fiscal code

```typescript
import { calculateFiscalCode, type Person } from "codice-fiscale-ts";

const person: Person = {
  firstName: "Mario",
  lastName: "Rossi",
  birthDate: "1990-01-01", // or a Date, e.g. new Date(1990, 0, 1)
  gender: "M",
  cadastralCode: "H501" // Roma; a country for people born abroad, e.g. "Z404"
};

const fiscalCode = await calculateFiscalCode(person);
console.log(fiscalCode); // RSSMRA90A01H501W
```

The birth place is always given by its cadastral code. To start from the name of a municipality or the ISO Alpha2 code of a country, convert it first:

```typescript
import { getCountryCode, getMunicipalCodeFromPlace } from "codice-fiscale-ts";

await getMunicipalCodeFromPlace("Roma"); // "H501"
await getMunicipalCodeFromPlace("Peglio", "PU"); // the province disambiguates homonyms
await getCountryCode("US"); // "Z404"
```

> **Dates and time zones:** prefer a `"YYYY-MM-DD"` string for `birthDate`. A
> `Date` is read in local time, and `new Date("1990-01-01")` is midnight UTC,
> which is still December 31st in time zones west of UTC.

Suppressed municipalities and former names also work:

```typescript
await calculateFiscalCode({ ...person, birthDate: "1950-03-10", cadastralCode: "A558" }); // Porretta Terme
// RSSMRA50C10A558L
```

### Validating a fiscal code

```typescript
import { isValidFiscalCode } from "codice-fiscale-ts";

const isValid = isValidFiscalCode("RSSMRA90A01H501W");
console.log(isValid); // true
```

### Decoding a fiscal code

```typescript
import { decodeFiscalCode } from "codice-fiscale-ts";

const decodedData = await decodeFiscalCode("RSSMRA90A01H501W");
console.log(decodedData);
/*
{
  birthDate: new Date(1990, 0, 1), // local midnight
  birthDateISO: '1990-01-01',
  gender: 'M',
  cadastralCode: 'H501',
  birthPlace: 'Roma',
  birthProvince: 'RM'
}
*/
```

For people born abroad the country is given by its `cadastralCode` (e.g. `'Z404'`), which can be passed back as is to `calculateFiscalCode`, suppressed countries included.

## API

### Functions

- `calculateFiscalCode(person: Person): Promise<string>`: Calculate a fiscal code from personal data
- `isValidFiscalCode(fiscalCode: string): boolean`: Validate a fiscal code
- `isFiscalCodeConsistent(fiscalCode: string, person: Person): Promise<boolean>`: Check that a fiscal code is valid and matches the person data, omocodia tolerated
- `decodeFiscalCode(fiscalCode: string): Promise<FiscalCodeData>`: Decode a fiscal code into its components

### Utility functions

- `calculateFirstNameCode(firstName: string): string`: Get the three letters representing a first name
- `calculateLastNameCode(lastName: string): string`: Get the three letters representing a last name
- `calculateYearCode(date: Date): string`: Get the two digits representing the year
- `calculateMonthCode(date: Date): string`: Get the letter representing the month
- `calculateDayGenderCode(date: Date, gender: 'M' | 'F'): string`: Get the two digits for the day and gender
- `calculateCheckCharacter(code: string): string`: Calculate the final check character
- `normalizeString(str: string): string`: Normalize a string by removing spaces, accents and special characters
- `extractConsonants(str: string): string`: Extract consonants from a string
- `extractVowels(str: string): string`: Extract vowels from a string
- `validatePerson(person: Person): void`: Validate that a person object has all required fields
- `isItalianPerson(person: Person): boolean`: Check if a person was born in Italy
- `isForeignPerson(person: Person): boolean`: Check if a person was born abroad
- `getMunicipalityByCode(code: string): Promise<Municipality>`: Get municipality by cadastral code (suppressed ones included)
- `isValidCadastralCode(code: string): Promise<boolean>`: Check that a cadastral code is the one of a municipality or of a foreign country, suppressed ones included
- `normalizeOmocodia(fiscalCode: string): string`: Revert omocodia substitutions back to digits
- `getMunicipalCodeFromPlace(place: string, province?: string, includeSuppressed?: boolean): Promise<string>`: Get cadastral code from place name; falls back to suppressed municipalities and former names unless `includeSuppressed` is `false` (default: `true`)
- `getMunicipalities(options?: ListOptions): Promise<Municipality[]>`: Get all Italian municipalities; with `{ includeSuppressed: true }`, suppressed ones and former names too
- `getForeignCountries(options?: ListOptions): Promise<Country[]>`: Get all foreign countries; with `{ includeSuppressed: true }`, suppressed ones too
- `getCountryCode(countryCode: string): Promise<string>`: Get country code from ISO Alpha2 country code
- `decodeYear(yearCode: string): number`: Decode the year from a fiscal code
- `decodeMonth(monthCode: string): number`: Decode the month from a fiscal code
- `decodeDay(dayCode: number): number`: Decode the day from a fiscal code

### Types

- `Person`: The person data needed for fiscal code calculation; the birth place is its `cadastralCode`, of a municipality (e.g. "H501") or of a country (e.g. "Z404")
- `FiscalCodeData`: The decoded components of a fiscal code
- `Municipality`: `{ cadastralCode, name, province, italianName?, foreignName?, suppressed, ceasedOn? }`: an Italian municipality; `italianName` and `foreignName` for bilingual ones, `ceasedOn` (the last day the name was in use) for suppressed ones
- `Country`: `{ cadastralCode, alpha2?, name, suppressed, ceasedOn? }`: a foreign country; `alpha2` when it has an ISO code, `ceasedOn` for suppressed ones when known
- `ListOptions`: `{ includeSuppressed?: boolean }`, for the lists of municipalities and countries

## Contributing

Pull requests are welcome.

## License

MIT. See [LICENSE](LICENSE).
