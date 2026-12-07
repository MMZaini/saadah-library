import { HadithRoute } from '@/components/reader/BookRoutes'

// Older Al-Kāfi links without a volume resolve to the lowest volume holding the id.
export default function AlKafiHadithPage() {
  return <HadithRoute bookSlug="al-kafi" />
}
