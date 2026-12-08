import { CityPage, cityMetadata } from '@/components/cities/CityPage';
import { getCity } from '@/lib/cities';

const city = getCity('rome');

export const metadata = cityMetadata(city);

export default function RomePage() {
  return <CityPage city={city} />;
}
