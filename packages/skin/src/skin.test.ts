import { describe, expect, it } from "bun:test";
import { ARCHIVED_SKINS, MISORIENTED, SKINS, type Skin, stickerColor, withStickers } from "./skin";

describe("withStickers", () => {
  it("turns a stickerless brand into a stickered cube: black plastic platforms, the brand's stickers lying on them", () => {
    const s = withStickers(SKINS.moyu, "thin");
    expect(s.body).toBe(SKINS.moyu.stickerSet!.body!); // MoYu's dark grey plastic
    expect(withStickers(ARCHIVED_SKINS.standard).body).toBe("#222222"); // the default
    expect(s.pieces?.colored).toBeFalsy(); // black plastic under the tiles
    expect(s.stickers.overlay?.size).toBe(SKINS.moyu.stickerSet!.size);
    expect(s.stickers.overlay?.shape).toEqual(SKINS.moyu.stickerSet!.shape);
    expect(s.stickers.overlay?.margin).toBe(SKINS.moyu.stickerSet!.margin);
    expect(s.stickers.colors).toEqual(SKINS.moyu.stickers.colors);
  });

  it("raised stickers stand out more than thin ones, a flat print hardly at all", () => {
    const t = (style: "raised" | "thin" | "flat") => withStickers(SKINS.gan, style).stickers.overlay!.thickness;
    expect(t("raised")).toBeGreaterThan(t("thin"));
    expect(t("thin")).toBeGreaterThan(t("flat"));
    expect(withStickers(SKINS.gan, "flat").stickers.overlay!.bevel).toBe(0);
  });

  it("uses the skin's own shapes when it has no sticker set", () => {
    expect(withStickers(ARCHIVED_SKINS.standard).stickers.overlay!.size).toBeLessThanOrEqual(ARCHIVED_SKINS.standard.stickers.size);
    expect(withStickers(ARCHIVED_SKINS.stickerless).stickers.overlay!.size).toBeLessThan(ARCHIVED_SKINS.stickerless.stickers.size);
  });
});

describe("stickered skins", () => {
  it("QiYi's round and square cubes differ only in how round the body is", () => {
    const r = SKINS.qiyiStickersRounded.stickers, q = SKINS.qiyiStickersSquare.stickers;
    expect(r.edgeRadius!).toBeGreaterThan(q.edgeRadius!);
    expect(r.cornerRound!).toBeGreaterThan(q.cornerRound!);
    expect({ ...q.overlay, cornerRound: 0, edgeRadius: 0 }).toEqual({ ...r.overlay, cornerRound: 0, edgeRadius: 0 });
    for (const s of [SKINS.qiyiStickersRounded, SKINS.qiyiStickersSquare]) expect(s.body).toBe("#2e2e2e"); // QiYi's plastic
    expect(q.colors).toEqual(SKINS.qiyiSC.stickers.colors);
  });
});

describe("masked sticker colours", () => {
  it("oriented and misoriented stickers take the skin's two colours, whatever their own", () => {
    for (const skin of Object.values<Skin>(SKINS)) {
      expect(stickerColor(skin, 0, "oriented")).toBe(skin.mask.oriented);
      expect(stickerColor(skin, 3, "misoriented")).toBe(skin.mask.misoriented ?? MISORIENTED);
      expect(stickerColor(skin, 3, "misoriented")).not.toBe(skin.mask.oriented);
      expect(stickerColor({ ...skin, mask: { ...skin.mask, misoriented: "#123456" } }, 3, "misoriented")).toBe("#123456");
    }
  });
});
