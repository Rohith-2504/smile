import { describe, expect, it } from "vitest";
import { ExpressionDirector } from "../src/expressionDirector";

describe("ExpressionDirector", () => {
  const make = () => {
    let t = 0;
    const d = new ExpressionDirector(() => t);
    return { d, tick: (ms: number) => (t += ms) };
  };

  it("falls back to the state's face when nobody asks", () => {
    expect(make().d.resolve("listening")).toEqual({ name: "listening", source: "state" });
  });

  it("higher priority wins, and lower layers come back when it expires", () => {
    const { d, tick } = make();
    d.set("idle", "calm");
    d.set("chat", "happy", 1000);
    d.set("touch", "laughing", 300);
    expect(d.resolve("neutral").name).toBe("laughing");
    tick(400);
    expect(d.resolve("neutral")).toEqual({ name: "happy", source: "chat" });
    tick(700);
    expect(d.resolve("neutral")).toEqual({ name: "calm", source: "idle" });
  });

  it("equal priority: the newest request wins; null clears a source", () => {
    const { d, tick } = make();
    d.set("music", "singing");
    tick(1);
    d.set("gesture", "excited", 500);
    expect(d.resolve("neutral").name).toBe("excited");
    d.set("gesture", null);
    expect(d.resolve("neutral").name).toBe("singing");
    expect(d.get("gesture")).toBeNull();
  });

  it("the state source can't be overridden through set()", () => {
    const { d } = make();
    d.set("state", "angry");
    expect(d.resolve("friendly").name).toBe("friendly");
  });
});
