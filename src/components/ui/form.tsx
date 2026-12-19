"use client";
import { useSyncExternalStore, type ComponentProps } from "react";

const never = () => () => {};

/**
 * A form that can't be used until the page's scripts run. Before that, the
 * browser would submit it itself (a reload that clears it), or accept text the
 * app never sees. Mounted by client navigation, it is usable at once.
 */
export function Form({ children, ...props }: ComponentProps<"form">) {
  const ready = useSyncExternalStore(never, () => true, () => false);
  return (
    <form {...props}>
      <fieldset disabled={!ready} className="contents">{children}</fieldset>
    </form>
  );
}
