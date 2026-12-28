import Link from "next/link";

export default function NotFound() {
  return (
    <div className="max-w-xl py-16 flex flex-col gap-4">
      <span className="font-mono text-[12px] uppercase text-secondary">
        404 · Record Not Found
      </span>
      <h1 className="font-display text-[36px] font-medium text-on-surface">
        Airframe or type not in index.
      </h1>
      <p className="text-[15px] text-on-surface-variant">
        The requested record does not exist in our curated 52-type PostgreSQL
        index.
      </p>
      <div className="pt-2">
        <Link
          href="/"
          className="inline-flex px-5 py-2.5 rounded bg-primary text-on-primary text-[14px] font-medium hover:bg-primary-container transition-colors duration-120"
        >
          Return to Search
        </Link>
      </div>
    </div>
  );
}
