/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * Control segmentado de 2 a 4 opciones, como grupo de radios: una sola
 * parada de tabulador y las flechas cambian la opción. La elegida va en
 * superficie con borde y en negrita, no solo en color.
 */
import { nextSegment } from "./logic";
import React, { useRef } from "react";

export type SegmentOption<T extends string> = { value: T; label: string };

export type SegmentedControlProps<T extends string> = {
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
};

/** La opción a la que lleva una flecha, dando la vuelta en los extremos. */
export function SegmentedControl<T extends string>({ options, value, onChange, label }: SegmentedControlProps<T>) {
  const list = options.slice(0, 4);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = Math.max(0, list.findIndex((o) => o.value === value));
  return (
    <div className="k-segmented" role="radiogroup" aria-label={label}>
      {list.map((o, i) => {
        const selected = i === current;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            className={selected ? "k-segment k-segment-on" : "k-segment"}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => {
              const n = nextSegment(list.length, i, e.key);
              if (n !== i) {
                e.preventDefault();
                onChange(list[n].value);
                refs.current[n]?.focus();
              }
            }}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export { nextSegment };
