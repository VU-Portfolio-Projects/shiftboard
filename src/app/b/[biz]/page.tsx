import { redirect } from "next/navigation";
import { Suspense } from "react";
import { BoardSkeleton } from "@/components/states";
import { clock } from "@/server/clock";
import { addDays } from "@/lib/rules";

async function Go({ params }: { params: Promise<{ biz: string }> }) {
  const { biz } = await params;
  redirect(`/b/${biz}/week/${addDays((await clock()).thisWeek, 7)}`);
  return null;
}

export default function BusinessHome({ params }: PageProps<"/b/[biz]">) {
  return (
    <Suspense fallback={<BoardSkeleton />}>
      <Go params={params} />
    </Suspense>
  );
}
