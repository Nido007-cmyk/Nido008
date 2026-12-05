/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

import { describe, it, expect, vi } from "vitest";

vi.mock("../core/ram.js", () => ({
  getDeviceTotalRamBytes: () => 0,
  getMemoryInfo: () => ({ rssBytes: 0, totalPssBytes: 0 }),
}));

import { resolveModelForRole, buildModelProfiles, AvailableModel } from "./profiles.js";
import { CatalogModel } from "../models/manifest.js";

const GB = 1024 * 1024 * 1024;

function model(id: string, sizeBytes: number, roles: string[] = []): CatalogModel {
  return {
    id,
    kind: "llm",
    label: id,
    filename: `models/${id}.gguf`,
    sizeBytes,
    sha256: "",
    sourceUrl: "",
    license: "MIT",
    required: false,
    capabilities: roles.length ? { roles: roles as any } : undefined,
  };
}

const FAST = model("fast-model", 1 * GB, ["fast"]);
const GENERAL = model("general-model", 2.2 * GB, ["general", "reasoning"]);
const UNCAPTURED = model("mystery-model", 1 * GB); // discovered via HF search, no curated roles

describe("resolveModelForRole", () => {
  it("a present user override wins over the curated match", () => {
    const available: AvailableModel[] = [
      { model: FAST, present: true },
      { model: GENERAL, present: true },
    ];
    const profile = resolveModelForRole("general", available, { general: "fast-model" }, 8 * GB);
    expect(profile.modelId).toBe("fast-model");
    expect(profile.userOverride).toBe(true);
    expect(profile.enabled).toBe(true);
  });

  it("an override for a model that is not downloaded is ignored", () => {
    const available: AvailableModel[] = [{ model: GENERAL, present: true }];
    const profile = resolveModelForRole("general", available, { general: "fast-model" }, 8 * GB);
    expect(profile.modelId).toBe("general-model");
    expect(profile.userOverride).toBe(false);
  });

  it("with no override, the curated catalog match is the fallback", () => {
    const available: AvailableModel[] = [
      { model: FAST, present: true },
      { model: GENERAL, present: true },
    ];
    const profile = resolveModelForRole("reasoning", available, {}, 8 * GB);
    expect(profile.modelId).toBe("general-model");
    expect(profile.enabled).toBe(true);
  });

  it("never resolves to a model absent from disk, even when the catalog lists it", () => {
    const available: AvailableModel[] = [{ model: GENERAL, present: false }];
    const profile = resolveModelForRole("general", available, {}, 8 * GB);
    expect(profile.enabled).toBe(false);
    expect(profile.modelId).toBe("");
  });

  it("when no curated match exists for the role, the default active model takes over", () => {
    const available: AvailableModel[] = [{ model: UNCAPTURED, present: true }];
    const profile = resolveModelForRole("verifier", available, {}, 8 * GB, "mystery-model");
    expect(profile.enabled).toBe(true);
    expect(profile.modelId).toBe("mystery-model");
    expect(profile.userOverride).toBe(false);
  });

  it("when nothing is available at all, a disabled profile comes back instead of a throw", () => {
    const profile = resolveModelForRole("verifier", [], {}, 8 * GB);
    expect(profile.enabled).toBe(false);
    expect(profile.compatibilityStatus).toBe("unknown");
  });

  it("marks a model whose estimated footprint is larger than device RAM", () => {
    const HUGE = model("huge-model", 10 * GB, ["reasoning"]);
    const available: AvailableModel[] = [{ model: HUGE, present: true }];
    const profile = resolveModelForRole("reasoning", available, {}, 8 * GB);
    expect(profile.compatibilityStatus).toBe("red");
  });
});

describe("buildModelProfiles", () => {
  it("the simple preset resolves the only role it needs: 'general'", () => {
    const available: AvailableModel[] = [{ model: GENERAL, present: true }];
    const profiles = buildModelProfiles("simple", available, {}, 8 * GB);
    expect(profiles).toHaveLength(1);
    expect(profiles[0].role).toBe("general");
    expect(profiles[0].enabled).toBe(true);
  });

  it("a required role with nothing available still yields a (disabled) profile, never an omission", () => {
    const profiles = buildModelProfiles("research", [], {}, 8 * GB);
    const reasoning = profiles.find((p) => p.role === "reasoning");
    expect(reasoning).toBeDefined();
    expect(reasoning!.enabled).toBe(false);
  });

  it("the custom preset carries no fixed roles", () => {
    const profiles = buildModelProfiles("custom", [{ model: GENERAL, present: true }], {}, 8 * GB);
    expect(profiles).toHaveLength(0);
  });
});
