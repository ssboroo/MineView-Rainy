import { describe, expect, it } from "vitest";
import { applyAiAction } from "./aiActions";
import { formatGrade, formatNsr, formatTonnes, strippingRatio } from "./geologyFormat";
import { LANGS, i18nEntry, i18nKeys, t, type I18nKey } from "../i18n";
import { LruCache, screenSpaceError, selectLod, type OctreeNodeInfo } from "../viewer/octree/lod";

const node: OctreeNodeInfo = {
  id: "r",
  level: 0,
  lod: 0,
  geometricError: 40,
  count: 100,
  children: ["r/0"],
  bounds: { min: [0, 0, 0], max: [10, 10, 10], min_x: 0, min_y: 0, min_z: 0, max_x: 10, max_y: 10, max_z: 10 },
};

describe("octree lod", () => {
  it("selects finer lod when the camera is close", () => {
    const far = selectLod(node, { position: { x: 0, y: 0, z: 4000 }, fov: 50, aspect: 1 }, 800);
    const near = selectLod(node, { position: { x: 5, y: 5, z: 20 }, fov: 50, aspect: 1 }, 800);
    expect(near).toBeGreaterThanOrEqual(far);
    expect(screenSpaceError(node, { position: { x: 5, y: 5, z: 20 }, fov: 50, aspect: 1 }, 800)).toBeGreaterThan(0);
  });

  it("evicts least recently used tiles", () => {
    const cache = new LruCache<string>(2);
    cache.set("a", "A");
    cache.set("b", "B");
    cache.get("a");
    const evicted = cache.set("c", "C");
    expect(evicted).toBe("B");
    expect(cache.keys()).toEqual(["a", "c"]);
  });
});

describe("geology formatters", () => {
  it("formats tonnes, grade, nsr and stripping ratio", () => {
    expect(formatTonnes(1200)).toContain("t");
    expect(formatGrade(0.812)).toContain("0.812");
    expect(formatNsr(42.5)).toBe("$42.50/t");
    expect(strippingRatio(50, 25)).toBe(2);
  });
});

describe("ai actions", () => {
  it("dispatches cutoff and hole actions", () => {
    let cutoff = 0;
    let hole = "";
    expect(applyAiAction({ type: "set_cutoff", cutoff: 0.45, field: "cu" }, { setCutoff: (v) => { cutoff = v; } })).toBe("cutoff");
    expect(cutoff).toBe(0.45);
    expect(applyAiAction({ type: "highlight_drillhole", holeId: "CU-01" }, { setCutoff: () => undefined, highlightHole: (id) => { hole = id; } })).toBe("hole");
    expect(hole).toBe("CU-01");
  });
});

describe("i18n completeness", () => {
  it("has every key in all 6 languages", () => {
    const keys = Object.keys({
      appName: 1, landingTitle: 1, tabGeology: 1, sqlBadge: 1, octreeTiles: 1, roleViewOnly: 1,
    }) as I18nKey[];
    for (const lang of LANGS) {
      for (const key of keys) {
        expect(t(lang.id, key).length).toBeGreaterThan(0);
      }
    }
    for (const key of i18nKeys()) {
      const entry = i18nEntry(key);
      for (const lang of LANGS) {
        expect(entry[lang.id], `${key}.${lang.id}`).toBeTruthy();
        expect(t(lang.id, key)).toBeTruthy();
      }
    }
  });
});
