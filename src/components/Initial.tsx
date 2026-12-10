import type { ReactNode } from "react";

/**
 * The first letter of the person's name, shown in place of a profile photo:
 * photos come from Google, filters such as NetFree replace them with their
 * review notice, and a letter is clear at any size. Falls back to the icon.
 */
export function Initial({ name, fallback }: { name?: string | null; fallback: ReactNode }) {
  const letter = name?.trim().charAt(0);
  return letter ? <b className="avatar-initial">{letter}</b> : <>{fallback}</>;
}
