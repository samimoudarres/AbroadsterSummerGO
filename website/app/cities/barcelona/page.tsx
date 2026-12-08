import { CityPage, cityMetadata } from '@/components/cities/CityPage';
import { getCity } from '@/lib/cities';

const city = getCity('barcelona');

export const metadata = cityMetadata(city);

export default function BarcelonaPage() {
  return <CityPage city={city} />;
}
