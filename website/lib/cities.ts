/** Top host cities on Abroadster. Share = % of all students with that host city, Dec 7, 2026 snapshot. */
export type City = {
  slug: string;
  name: string;
  country: string;
  share: number;
  programs: string[];
  blurb: string;
};

export const CITIES: City[] = [
  {
    slug: 'florence',
    name: 'Florence',
    country: 'Italy',
    share: 17.4,
    programs: [
      'Lorenzo de Medici (LdM)',
      'Florence University of the Arts (FUA)',
      'CEA CAPA Florence',
      'ISI Florence',
      'NYU Florence',
    ],
    blurb:
      'Florence is the biggest study abroad city on Abroadster. Students are spread across a lot of different programs in a small, walkable center, so the people you meet in class are only a slice of the students in town.',
  },
  {
    slug: 'barcelona',
    name: 'Barcelona',
    country: 'Spain',
    share: 14.4,
    programs: ['CIEE Barcelona', 'CEA CAPA Barcelona', 'API Barcelona'],
    blurb:
      'Barcelona draws students from dozens of US schools and providers, and friend groups tend to form inside each program first. Meeting students outside your own program usually takes a deliberate step.',
  },
  {
    slug: 'madrid',
    name: 'Madrid',
    country: 'Spain',
    share: 12.0,
    programs: ['CIEE Madrid', 'IES Abroad Madrid', 'Syracuse Madrid'],
    blurb:
      'Madrid is a big capital city, so study abroad students are spread across neighborhoods and universities. Knowing who else is in the city, and where, makes it much easier to turn a plan into a group.',
  },
  {
    slug: 'rome',
    name: 'Rome',
    country: 'Italy',
    share: 6.5,
    programs: ['John Cabot University', 'CIEE Rome'],
    blurb:
      'Rome has students from many different programs and universities across the city. A city-wide view helps you find people near your neighborhood, not just your classroom.',
  },
  {
    slug: 'london',
    name: 'London',
    country: 'United Kingdom',
    share: 4.7,
    programs: [],
    blurb:
      'London is huge, and study abroad students land at universities all over the city. Seeing who else is studying there, and in which part of town, is the fastest way to build a social circle outside your own program.',
  },
];

export function getCity(slug: string): City {
  const city = CITIES.find((c) => c.slug === slug);
  if (!city) throw new Error(`Unknown city: ${slug}`);
  return city;
}
