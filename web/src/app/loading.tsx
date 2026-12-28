export default function Loading() {
  return (
    <div className="flex flex-col gap-8 animate-pulse">
      <div className="h-10 w-72 rounded bg-surface-container" />
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="h-32 rounded border border-outline-variant bg-surface-lowest" />
        <div className="h-32 rounded border border-outline-variant bg-surface-lowest" />
        <div className="h-32 rounded border border-outline-variant bg-surface-lowest" />
      </div>
      <div className="h-72 rounded border border-outline-variant bg-surface-lowest" />
    </div>
  );
}
