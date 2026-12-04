import { describe, expect, it } from "vitest";
import { AnimationRegistry, CharacterStateMachine, Priority, STATE_TABLE, STATES } from "../src";

describe("AnimationRegistry & expanded CharacterStateMachine", () => {
  it("populates structured registry metadata and picks mood-compatible clips", () => {
    const reg = new AnimationRegistry([
      { id: "dance_happy", label: "Happy Dance", group: "dance", loop: true, duration: 4 },
      { id: "dance_groove", label: "Smooth Groove", group: "dance", loop: true, duration: 4.8 },
      { id: "sing_gesture", label: "Expressive Singing", group: "sing", loop: true, duration: 12 },
    ]);

    expect(reg.get("dance_happy")?.compatibleRig).toBe("minimave_cc3");
    expect(reg.get("dance_happy")?.loop).toBe(true);
    expect(reg.listByCategory("dance").length).toBe(2);
    const happyPick = reg.pickForMood("dance", "excited");
    expect(happyPick?.id).toBe("dance_happy");
  });

  it("includes all core interactive states and enforces priorities", () => {
    const required = [
      "IDLE",
      "GREETING",
      "WAVING",
      "LISTENING",
      "THINKING",
      "TALKING",
      "LAUGHING",
      "DANCING",
      "SINGING",
      "SURPRISED",
      "CELEBRATING",
      "SLEEPY",
      "RELAXED",
    ] as const;
    for (const s of required) {
      expect(STATES).toContain(s);
      expect(STATE_TABLE[s]).toBeDefined();
    }

    const sm = new CharacterStateMachine();
    sm.loaded();
    expect(sm.state).toBe("IDLE");
    expect(sm.request("DANCING", { priority: Priority.USER, clip: "dance_mocap_cool" }).accepted).toBe(true);
    expect(sm.request("LISTENING", { priority: Priority.AMBIENT }).accepted).toBe(false);
    expect(sm.request("SURPRISED", { priority: Priority.USER }).accepted).toBe(true);
    expect(sm.state).toBe("SURPRISED");
    sm.stop("done");
    expect(sm.state).toBe("IDLE");
  });
});
