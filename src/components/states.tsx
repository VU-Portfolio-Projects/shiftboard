import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "./logo";

/** A centred message page: used for not-found, errors and the cleared-demo state. */
export function MessagePage({ code, title, children, actions }: { code: string; title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <main className="mx-auto grid w-full max-w-[460px] flex-1 content-center gap-4 px-4 py-12">
      <Logo />
      <p className="mono text-xs font-medium uppercase tracking-widest text-ink-2">{code}</p>
      <h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>
      <div className="grid gap-2 text-[14px] text-ink-2">{children}</div>
      <div className="flex flex-wrap gap-2">
        {actions ?? (
          <Link href="/" className="btn btn-ink">
            Back to the start
          </Link>
        )}
      </div>
    </main>
  );
}

export function BoardSkeleton() {
  return (
    <div className="mx-auto grid w-full max-w-[1440px] gap-3 px-2.5 pt-2.5 sm:px-4" role="status" aria-label="Loading the week">
      <div className="flex items-center gap-3">
        <div className="skeleton h-6 w-28" />
        <div className="skeleton h-6 w-44" />
        <div className="skeleton ml-auto h-8 w-40" />
      </div>
      <div className="skeleton h-12 w-full" />
      <div className="grid gap-3 xl:grid-cols-[212px_minmax(0,1fr)_264px]">
        <div className="skeleton hidden h-80 xl:block" />
        <div className="grid grid-cols-2 gap-1 sm:grid-cols-7">
          {Array.from({ length: 21 }, (_, i) => (
            <div key={i} className="skeleton h-[72px]" />
          ))}
        </div>
        <div className="skeleton hidden h-40 xl:block" />
      </div>
    </div>
  );
}
