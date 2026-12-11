import { ExplorerDetailClient } from "@/components/transparansi/ExplorerDetailClient";

export const dynamic = "force-dynamic";

export default function TransparansiDetailPage({
  params,
}: {
  params: { id: string };
}) {
  return <ExplorerDetailClient activityId={params.id} />;
}
