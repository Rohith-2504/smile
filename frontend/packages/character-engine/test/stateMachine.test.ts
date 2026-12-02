import { describe, expect, it } from "vitest";
import { CharacterStateMachine, Priority, STATES, STATE_TABLE, canTransition } from "../src/stateMachine";

function make() {
  let now = 0;
  const sm = new CharacterStateMachine(() => now);
  return { sm, advance: (ms: number) => (now += ms) };
}

describe("CharacterStateMachine", () => {
  it("starts in LOADING and enters IDLE when loaded", () => {
    const { sm } = make();
    expect(sm.state).toBe("LOADING");
    expect(sm.request("GREETING", { priority: Priority.USER }).accepted).toBe(false);
    expect(sm.loaded().accepted).toBe(true);
    expect(sm.state).toBe("IDLE");
  });

  it("defines all 22 states with a clip and expression", () => {
    expect(STATES).toHaveLength(22);
    for (const s of STATES) {
      expect(STATE_TABLE[s].clip).toBeTruthy();
      expect(STATE_TABLE[s].expression).toBeTruthy();
    }
  });

  it("every non-IDLE, non-LOADING state can always exit to IDLE", () => {
    for (const s of STATES) if (s !== "IDLE") expect(canTransition(s, "IDLE")).toBe(true);
  });

  it("follows allowed transitions for conversation priority and rejects others", () => {
    const { sm } = make();
    sm.loaded();
    expect(sm.request("LISTENING", { priority: Priority.CONVERSATION }).accepted).toBe(true);
    expect(sm.request("THINKING", { priority: Priority.CONVERSATION }).accepted).toBe(true);
    const bad = sm.request("DANCING", { priority: Priority.CONVERSATION });
    expect(bad.accepted).toBe(false);
    expect(sm.state).toBe("THINKING");
  });

  it("user priority forces a transition, routed via IDLE", () => {
    const { sm } = make();
    sm.loaded();
    sm.request("THINKING", { priority: Priority.CONVERSATION });
    const r = sm.request("DANCING", { priority: Priority.USER, clip: "dance_happy" });
    expect(r.accepted).toBe(true);
    if (r.accepted) {
      expect(r.info.routedViaIdle).toBe(true);
      expect(r.info.clip).toBe("dance_happy");
    }
    expect(sm.state).toBe("DANCING");
  });

  it("lower priority cannot interrupt a state held at higher priority", () => {
    const { sm } = make();
    sm.loaded();
    sm.request("SINGING", { priority: Priority.USER });
    expect(sm.request("DANCING", { priority: Priority.CONVERSATION }).accepted).toBe(false);
    expect(sm.request("IDLE", { priority: Priority.AUDIO }).accepted).toBe(false);
    expect(sm.state).toBe("SINGING");
  });

  it("ambient behaviour only runs from IDLE", () => {
    const { sm } = make();
    sm.loaded();
    expect(sm.request("SLEEPY", { priority: Priority.AMBIENT }).accepted).toBe(true);
    expect(sm.request("GOODNIGHT", { priority: Priority.AMBIENT }).accepted).toBe(false);
  });

  it("stop() always wins and returns to IDLE", () => {
    const { sm } = make();
    sm.loaded();
    sm.request("DANCING", { priority: Priority.USER });
    sm.stop();
    expect(sm.state).toBe("IDLE");
    expect(sm.holdPriority).toBe(Priority.AMBIENT);
  });

  it("once-clip states return to IDLE when their clip finishes; others ignore", () => {
    const { sm } = make();
    sm.loaded();
    sm.request("GREETING", { priority: Priority.USER });
    expect(sm.clipFinished("some_other_clip")).toBeNull();
    expect(sm.clipFinished("greet_wave")?.state).toBe("IDLE");
    sm.request("DANCING", { priority: Priority.USER });
    expect(sm.clipFinished("dance_goofy")).toBeNull();
    expect(sm.state).toBe("DANCING");
  });

  it("timeout guard prevents getting stuck in temporary states", () => {
    const { sm, advance } = make();
    sm.loaded();
    sm.request("THINKING", { priority: Priority.CONVERSATION });
    advance(STATE_TABLE.THINKING.maxDurationMs! - 1);
    expect(sm.tick()).toBeNull();
    advance(2);
    expect(sm.tick()?.state).toBe("IDLE");
    for (const s of STATES) {
      if (s === "IDLE" || s === "ERROR_FALLBACK") continue;
      expect(STATE_TABLE[s].maxDurationMs, `${s} needs a guard`).toBeGreaterThan(0);
    }
  });

  it("loading timeout goes to ERROR_FALLBACK, retry returns to LOADING", () => {
    const { sm, advance } = make();
    advance(STATE_TABLE.LOADING.maxDurationMs! + 1);
    expect(sm.tick()?.state).toBe("ERROR_FALLBACK");
    expect(sm.retry().accepted).toBe(true);
    expect(sm.state).toBe("LOADING");
  });

  it("audio end returns SINGING/SPEAKING to IDLE", () => {
    const { sm } = make();
    sm.loaded();
    sm.request("SPEAKING", { priority: Priority.AUDIO });
    expect(sm.audioEnded()?.state).toBe("IDLE");
    expect(sm.audioEnded()).toBeNull();
  });

  it("user activity clip in IDLE is held and returns to ambient idle when finished", () => {
    const { sm } = make();
    sm.loaded();
    const r = sm.request("IDLE", { priority: Priority.USER, clip: "thumbs_up" });
    expect(r.accepted).toBe(true);
    expect(sm.holdPriority).toBe(Priority.USER);
    expect(sm.request("LISTENING", { priority: Priority.CONVERSATION }).accepted).toBe(false);
    const back = sm.clipFinished("thumbs_up");
    expect(back?.clip).toBe("idle_breath");
    expect(sm.holdPriority).toBe(Priority.AMBIENT);
  });

  it("notifies listeners with clip + expression", () => {
    const { sm } = make();
    const seen: string[] = [];
    sm.onEnter((i) => seen.push(`${i.state}:${i.clip}:${i.expression}`));
    sm.loaded();
    sm.request("LAUGHING", { priority: Priority.USER });
    expect(seen).toEqual(["IDLE:idle_breath:friendly", "LAUGHING:laugh_soft:laughing"]);
  });

  it("sitting, walking and sleeping are reachable from idle and always return to idle on stop", () => {
    for (const st of ["SITTING", "WALKING", "RUNNING", "SLEEPING", "CELEBRATING", "GESTURING"] as const) {
      const sm = new CharacterStateMachine();
      sm.loaded();
      expect(sm.request(st, { priority: Priority.USER }).accepted).toBe(true);
      expect(sm.state).toBe(st);
      sm.stop();
      expect(sm.state).toBe("IDLE");
    }
  });

  it("a seated state can move into a conversation moment without standing first", () => {
    const sm = new CharacterStateMachine();
    sm.loaded();
    sm.request("SITTING", { priority: Priority.USER });
    expect(canTransition("SITTING", "MOMENT")).toBe(true);
    expect(sm.request("MOMENT", { priority: Priority.USER, clip: "laptop_type" }).accepted).toBe(true);
  });
});
