/** A clear sign that something is on its way: a turning ring and a label. */
export function LoadingLine({ text = "טוען…", large = false }: { text?: string; large?: boolean }) {
  return (
    <p className={`loading-line ${large ? "is-large" : ""}`} role="status" aria-live="polite">
      <span className="loading-ring" aria-hidden="true" />
      <span>{text}</span>
    </p>
  );
}
