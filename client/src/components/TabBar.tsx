import type { ReactNode } from "react";
import "./TabBar.css";

export interface TabItem<T extends string> {
  id: T;
  label: ReactNode;
  testId?: string;
}

interface Props<T extends string> {
  items: readonly TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  className?: string;
  ariaLabel?: string;
}

/**
 * The single tab bar used across the app: chat, people, text room and account.
 * A rounded outline wraps the group and the active tab is an accent pill.
 */
export function TabBar<T extends string>({
  items,
  value,
  onChange,
  className = "",
  ariaLabel,
}: Props<T>) {
  return (
    <div
      className={`tabs ${className}`.trim()}
      role="tablist"
      aria-label={ariaLabel}
    >
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            className={`tab${active ? " active" : ""}`}
            data-testid={item.testId}
            onClick={() => onChange(item.id)}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
