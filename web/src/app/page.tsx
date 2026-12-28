import { SearchLandingClient } from "@/components/SearchLandingClient";
import { getAllTypesWithStats, getGlobalStats } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [types, stats] = await Promise.all([
    getAllTypesWithStats(),
    getGlobalStats(),
  ]);

  return <SearchLandingClient types={types} stats={stats} />;
}
