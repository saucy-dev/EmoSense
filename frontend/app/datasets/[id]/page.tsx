import { DatasetDetailView } from "@/features/datasets/dataset-detail-view";

export default async function DatasetDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <DatasetDetailView datasetId={id} />;
}
