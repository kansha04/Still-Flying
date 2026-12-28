import { GlobalMapClient } from "@/components/GlobalMapClient";
import { getAllTypesWithStats, getExplorerData } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function ExplorerPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string }>;
}) {
  const sp = await searchParams;
  const types = await getAllTypesWithStats();
  const populated = types.filter((t) => t.totalAirframes > 0);

  const requestedId = Number(sp.type ?? "");
  const selectedType =
    populated.find((t) => t.id === requestedId) ??
    populated.find((t) => t.icaoTypeCode === "DC10") ??
    populated[0];

  if (!selectedType) {
    return (
      <div className="py-12 text-on-surface-variant">
        No populated aircraft types found in PostgreSQL yet.
      </div>
    );
  }

  const { stations, operators } = await getExplorerData(selectedType.id);

  return (
    <GlobalMapClient
      types={types}
      selectedType={selectedType}
      stations={stations}
      operators={operators}
    />
  );
}
