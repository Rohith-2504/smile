import { describe, expect, it } from "vitest";
import { detectIntent } from "../src/conversation";
import type { ManifestMoment } from "../src/types";

const MOMENTS: ManifestMoment[] = [
  { id: "working", label: "Working", clip: "laptop_type", keywords: ["work", "working", "laptop", "coding", "project", "assignment"] },
  { id: "relaxing", label: "Relaxing", clip: "relax_chair", keywords: ["relax", "chill", "sofa", "take a break"] },
];

describe("conversation intents", () => {
  it("starts a moment when the topic needs props", () => {
    expect(detectIntent("I'm working on my project tonight", MOMENTS)).toMatchObject({ kind: "moment", id: "working" });
    expect(detectIntent("let's just chill on the sofa", MOMENTS)).toMatchObject({ kind: "moment", id: "relaxing" });
  });
  it("ends a moment and handles goodbyes first", () => {
    expect(detectIntent("ok I'm done with work", MOMENTS)).toMatchObject({ kind: "end" });
    expect(detectIntent("bye, laptop is shutting down", MOMENTS)).toMatchObject({ kind: "state", state: "GOODNIGHT" });
  });
  it("maps short reactions, keeping the moment where it makes sense", () => {
    expect(detectIntent("hahaha that's so funny", MOMENTS)).toMatchObject({ kind: "state", state: "LAUGHING", keepMoment: true });
    expect(detectIntent("hi Mave", MOMENTS)).toMatchObject({ kind: "state", state: "GREETING" });
    expect(detectIntent("I had a bad day", MOMENTS)).toMatchObject({ kind: "state", state: "CARING" });
  });
  it("matches whole words only and ignores empty text", () => {
    expect(detectIntent("this is a homework question", MOMENTS).kind).toBe("none");
    expect(detectIntent("   ", MOMENTS).kind).toBe("none");
    expect(detectIntent("which", MOMENTS).kind).toBe("none");
  });
});
