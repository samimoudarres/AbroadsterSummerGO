import { CityPage, cityMetadata } from '@/components/cities/CityPage';
import { getCity } from '@/lib/cities';

const city = getCity('florence');

export const metadata = cityMetadata(city);

export default function FlorencePage() {
  return <CityPage city={city} />;
}
