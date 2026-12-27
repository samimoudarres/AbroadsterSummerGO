export const PROSPECTIVE_REGIONS = [
  'Europe',
  'Asia',
  'North America',
  'South America',
  'Africa',
  'Oceania',
  'Middle East',
] as const;

export type ProspectiveRegion = (typeof PROSPECTIVE_REGIONS)[number];

const COUNTRY_REGION: Record<string, ProspectiveRegion> = {
  Argentina: 'South America',
  Australia: 'Oceania',
  Austria: 'Europe',
  Belgium: 'Europe',
  Botswana: 'Africa',
  Brazil: 'South America',
  Bulgaria: 'Europe',
  Canada: 'North America',
  Chile: 'South America',
  China: 'Asia',
  'Costa Rica': 'North America',
  Cyprus: 'Europe',
  'Czech Republic': 'Europe',
  Denmark: 'Europe',
  Ecuador: 'South America',
  France: 'Europe',
  Germany: 'Europe',
  Greece: 'Europe',
  Hungary: 'Europe',
  Iceland: 'Europe',
  Ireland: 'Europe',
  Israel: 'Middle East',
  Italy: 'Europe',
  Japan: 'Asia',
  Kenya: 'Africa',
  Luxembourg: 'Europe',
  Mexico: 'North America',
  Morocco: 'Africa',
  Nepal: 'Asia',
  Netherlands: 'Europe',
  'New Zealand': 'Oceania',
  Poland: 'Europe',
  Portugal: 'Europe',
  'Puerto Rico': 'North America',
  Romania: 'Europe',
  Singapore: 'Asia',
  Slovakia: 'Europe',
  Slovenia: 'Europe',
  'South Africa': 'Africa',
  'South Korea': 'Asia',
  Spain: 'Europe',
  Sweden: 'Europe',
  Switzerland: 'Europe',
  Taiwan: 'Asia',
  Thailand: 'Asia',
  Türkiye: 'Middle East',
  Turkey: 'Middle East',
  'United Arab Emirates': 'Middle East',
  'United Kingdom': 'Europe',
  'United States': 'North America',
};

export function regionForCountry(country: string | null | undefined): ProspectiveRegion | null {
  const key = (country || '').trim();
  if (!key) return null;
  if (key === 'Europe') return 'Europe';
  return COUNTRY_REGION[key] ?? null;
}
