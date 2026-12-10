"use client";

/** Replaces the root layout when the layout itself fails, so it carries its own minimal styles. */
export default function GlobalError({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeContent: "center", gap: 12, padding: 24, background: "#1f2a44", color: "#fff", fontFamily: "system-ui, sans-serif" }}>
        <h1 style={{ margin: 0, fontSize: 24 }}>ShiftBoard could not start</h1>
        <p style={{ margin: 0, maxWidth: 420, color: "#c9d1e6" }}>Something failed before the page could load. Your saved shifts are not affected.</p>
        <button type="button" onClick={() => retry()} style={{ justifySelf: "start", padding: "10px 16px", border: 0, borderRadius: 6, background: "#ffd23f", color: "#1f2a44", fontWeight: 700, fontSize: 15, cursor: "pointer" }}>
          Try again
        </button>
      </body>
    </html>
  );
}
