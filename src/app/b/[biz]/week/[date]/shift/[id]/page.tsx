import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "@/components/logo";
import { ShiftView } from "@/components/shift-view";

export const metadata: Metadata = { title: "Shift" };

async function BackLink({ params }: { params: Promise<{ biz: string; date: string }> }) {
  const { biz, date } = await params;
  return (
    <Link href={`/b/${biz}/week/${date}`} className="btn btn-quiet">
      ← Back to the week
    </Link>
  );
}

/** The same shift editor as the modal, as a page: what you get from a direct link or a refresh. */
export default function ShiftPage({ params }: PageProps<"/b/[biz]/week/[date]/shift/[id]">) {
  return (
    <main className="mx-auto grid w-full max-w-[520px] flex-1 content-start gap-3 px-3 py-4">
      <div className="flex items-center justify-between">
        <Logo />
        <Suspense fallback={null}>
          <BackLink params={params} />
        </Suspense>
      </div>
      <div className="panel">
        <Suspense fallback={<div className="grid gap-3 p-4" role="status" aria-label="Loading shift"><div className="skeleton h-6 w-48" /><div className="skeleton h-9" /><div className="skeleton h-9" /><div className="skeleton h-9" /></div>}>
          <ShiftView params={params} mode="page" />
        </Suspense>
      </div>
    </main>
  );
}
