import { CityPage, cityMetadata } from '@/components/cities/CityPage';
import { getCity } from '@/lib/cities';

const city = getCity('madrid');

export const metadata = cityMetadata(city);

export default function MadridPage() {
  return <CityPage city={city} />;
}
