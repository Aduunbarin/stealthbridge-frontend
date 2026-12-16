import type { ReactNode } from "react";

/** One titled panel on a Settings tab. */
export function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="sb-panel grid gap-5 md:!p-8 scroll-mt-24" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="sb-section-title">{title}</h2>
      {children}
    </section>
  );
}
