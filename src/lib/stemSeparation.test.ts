import { describe, expect, it, vi } from "vitest";
import { SeparationError, separateStems } from "./stemSeparation";
import { SEGMENT_SAMPLES, averageInto, mirror, padToSegment } from "./stemPasses";

describe("separateStems", () => {
  it("does not touch the model for a run cancelled before it began", async () => {
    const controller = new AbortController();
    controller.abort();
    const progress = vi.fn();
    const buffer = { duration: 1, numberOfChannels: 2 } as unknown as AudioBuffer;
    await expect(separateStems(buffer, progress, 2, controller.signal)).rejects.toBeInstanceOf(SeparationError);
    // Only the opening "preparing" line: no download, no engine.
    expect(progress).toHaveBeenCalledTimes(1);
    expect(progress.mock.calls[0][0].phase).toBe("model");
  });

  it("lets the next run start after a cancelled one", async () => {
    const first = new AbortController();
    first.abort();
    const second = new AbortController();
    second.abort();
    const buffer = { duration: 1, numberOfChannels: 2 } as unknown as AudioBuffer;
    const runs = [
      separateStems(buffer, () => {}, 2, first.signal),
      separateStems(buffer, () => {}, 2, second.signal),
    ];
    const settled = await Promise.allSettled(runs);
    expect(settled.map((result) => result.status)).toEqual(["rejected", "rejected"]);
  });
});

describe("the arithmetic between passes", () => {
  it("gives the network at least one whole segment", () => {
    const short = padToSegment(new Float32Array([1, 2]));
    expect(short.length).toBe(SEGMENT_SAMPLES);
    expect([...short.slice(0, 3)]).toEqual([1, 2, 0]);
    const long = new Float32Array(SEGMENT_SAMPLES + 1);
    expect(padToSegment(long)).toBe(long);
  });

  it("averages a mirrored pass back onto the first", () => {
    const first = new Float32Array([0.5, -0.25]);
    averageInto(first, mirror(new Float32Array([0.25, -0.75])), -1);
    expect([...first]).toEqual([0.375, -0.5]);
  });
});
