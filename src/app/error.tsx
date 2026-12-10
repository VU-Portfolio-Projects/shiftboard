"use client";

import { useEffect } from "react";
import { MessagePage } from "@/components/states";

export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <MessagePage
      code="Something broke"
      title="That did not load"
      actions={
        <>
          <button type="button" className="btn btn-ink" onClick={() => retry()}>
            Try again
          </button>
          {/* A full page load on purpose: it clears whatever client state caused this. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/" className="btn">
            Back to the start
          </a>
        </>
      }
    >
      <p>Your saved changes are safe: every move is stored the moment you make it. This is a loading problem, usually a dropped connection.</p>
      {error.digest && <p className="mono text-xs">Reference: {error.digest}</p>}
    </MessagePage>
  );
}
