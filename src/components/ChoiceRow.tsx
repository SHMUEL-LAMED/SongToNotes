/** A labelled row of toggle buttons, in the site's segmented style. */
export function Choice<T extends string>({
  label,
  items,
  value,
  labelOf,
  onChange,
}: {
  label: string;
  items: readonly T[];
  value: T;
  labelOf: (item: T) => string;
  onChange: (item: T) => void;
}) {
  return (
    <div className="setting-field">
      <span>{label}</span>
      <div className="segmented-control wrap" role="group" aria-label={label}>
        {items.map((item) => (
          <button key={item} type="button" className={value === item ? "active" : ""} aria-pressed={value === item} onClick={() => onChange(item)}>
            {labelOf(item)}
          </button>
        ))}
      </div>
    </div>
  );
}
