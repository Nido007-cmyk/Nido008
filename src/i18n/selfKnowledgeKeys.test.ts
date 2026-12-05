/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

import { describe, it, expect } from "vitest";
import en from "./locales/en.json" with { type: "json" };
import es from "./locales/es.json" with { type: "json" };
import pt from "./locales/pt.json" with { type: "json" };

/**
 * Copy-honesty for the self-knowledge lane (2026-09-28): no
 * locale file may contain the overclaiming phrase anywhere.
 * The three existence pins that rode with this file
 * (sourceFootnotes.title, sourceFootnotes.relevanceCaption,
 * chatScreen.noRelevantOfflineSources) retired in E13 with
 * the letter itself: no PC surface paints those sections
 * (the evidence reader paints its own letter), so the pins
 * had no live object left. The global honesty guard stays:
 * it scans every key that does ship.
 */

const locales = { en, es, pt } as const;

describe("self-knowledge lane i18n keys", () => {
  it("no locale file contains the overclaiming phrase anywhere", () => {
    for (const [name, locale] of Object.entries(locales)) {
      expect(JSON.stringify(locale), name).not.toMatch(/verified offline/i);
      expect(JSON.stringify(locale), name).not.toMatch(/verificadas? offline/i);
    }
  });
});
