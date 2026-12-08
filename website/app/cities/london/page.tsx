import { CityPage, cityMetadata } from '@/components/cities/CityPage';
import { getCity } from '@/lib/cities';

const city = getCity('london');

export const metadata = cityMetadata(city);

export default function LondonPage() {
  return <CityPage city={city} />;
}
