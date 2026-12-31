import type { Metadata } from "next";
import { GlobalMapClient } from "@/components/GlobalMapClient";
import { getAllTypesWithStats, getExplorerData } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ type?: string }>;
}): Promise<Metadata> {
  const sp = await searchParams;
  const rawType = sp.type?.trim();
  const defaultTitle = "Global Map & Operator Explorer";
  const defaultDescription =
    "Interactive global airframe distribution map and operator directory across 52 classic civil, military, and historic aircraft types.";

  if (!rawType) {
    return {
      title: defaultTitle,
      description: defaultDescription,
    };
  }

  const requestedId = Number(rawType);
  if (!Number.isFinite(requestedId)) {
    return {
      title: defaultTitle,
      description: defaultDescription,
    };
  }

  try {
    const types = await getAllTypesWithStats();
    const selectedType = types.find((t) => t.id === requestedId);
    if (selectedType) {
      return {
        title: `${selectedType.manufacturer} ${selectedType.model} — Global Map`,
        description: `Global airframe distribution and operator directory for the ${selectedType.manufacturer} ${selectedType.model} (${selectedType.totalAirframes.toLocaleString()} indexed hulls).`,
      };
    }
  } catch {
    // Fall back to generic Explorer metadata if DB is unreachable
  }

  return {
    title: defaultTitle,
    description: defaultDescription,
  };
}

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
