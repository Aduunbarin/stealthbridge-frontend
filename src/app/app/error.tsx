"use client";

export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="sb-page">
      <section className="sb-panel" role="alert">
        <h1 className="sb-h1">We couldn&apos;t open this page</h1>
        <p className="sb-muted">Try loading it again. If you just completed an action, check its status before repeating it.</p>
        <button type="button" className="sb-btn sb-btn-secondary" onClick={reset}>Try again</button>
      </section>
    </div>
  );
}
