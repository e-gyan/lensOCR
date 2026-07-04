import DocumentViewer from '@/components/DocumentViewer';

export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = await params;
  return <DocumentViewer docId={parseInt(resolvedParams.id, 10)} />;
}
