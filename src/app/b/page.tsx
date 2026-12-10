import { redirect } from "next/navigation";
import { Suspense } from "react";
import { auth } from "@/auth";
import { BoardSkeleton } from "@/components/states";
import { clock } from "@/server/clock";
import { addDays } from "@/lib/rules";

/** /b sends a signed-in owner to the week they are most likely planning: next week. */
async function Go() {
  const session = await auth();
  if (!session?.user?.bizSlug) redirect("/signin");
  redirect(`/b/${session.user.bizSlug}/week/${addDays((await clock()).thisWeek, 7)}`);
  return null;
}

export default function OwnerHome() {
  return (
    <Suspense fallback={<BoardSkeleton />}>
      <Go />
    </Suspense>
  );
}
