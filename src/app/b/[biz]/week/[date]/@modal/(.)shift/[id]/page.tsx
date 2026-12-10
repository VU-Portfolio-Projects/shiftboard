import { Suspense } from "react";
import { RouteModal } from "@/components/shift-editor";
import { ShiftView } from "@/components/shift-view";

export default function ShiftModal({ params }: PageProps<"/b/[biz]/week/[date]/shift/[id]">) {
  return (
    <RouteModal>
      <Suspense fallback={<div className="grid gap-3 p-4" role="status" aria-label="Loading shift"><div className="skeleton h-6 w-48" /><div className="skeleton h-9" /><div className="skeleton h-9" /><div className="skeleton h-9" /></div>}>
        <ShiftView params={params} mode="modal" />
      </Suspense>
    </RouteModal>
  );
}
