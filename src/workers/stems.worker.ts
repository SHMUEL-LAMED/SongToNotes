/// <reference lib="webworker" />
/**
 * The separation network, off the page. Without WebGPU it runs on the
 * processor, where one segment is many seconds of unbroken work: in the page
 * itself that froze everything, the progress bar and the cancel button
 * included. Here the page stays alive, and cancelling can stop the work at
 * once by ending the worker.
 */
import * as ort from "onnxruntime-web";
import { DemucsProcessor, type DemucsResult } from "demucs-web";
import { STEM_NAMES, averageInto, mirror, padToSegment, type StemsRequest, type StemsResponse } from "../lib/stemPasses";

const post = (message: StemsResponse, transfer: Transferable[] = []) => self.postMessage(message, transfer);

let processor: DemucsProcessor | null = null;

async function load(model: ArrayBuffer, runtimeBinary?: ArrayBuffer) {
  ort.env.wasm.numThreads = 1;
  if (runtimeBinary) ort.env.wasm.wasmBinary = runtimeBinary;
  const open = async (executionProviders: string[]) => {
    const made = new DemucsProcessor({
      ort,
      sessionOptions: {
        executionProviders,
        graphOptimizationLevel: "all",
        enableCpuMemArena: false,
        enableMemPattern: false,
      },
    });
    await made.loadModel(model);
    return made;
  };
  // WebGPU is faster but some phones expose it without supporting the
  // operators used by the network. Retry with WebAssembly using the weights
  // already in hand instead of leaving the user with a dead button — quietly,
  // because which engine ran is not the visitor's concern.
  if ("gpu" in navigator) {
    try {
      return await open(["webgpu"]);
    } catch (error) {
      console.warn("WebGPU separation unavailable, using WebAssembly", error);
    }
  }
  return open(["wasm"]);
}

async function run(left: Float32Array, right: Float32Array, passes: number): Promise<DemucsResult> {
  const engine = processor;
  if (!engine) throw new Error("The separation model is not loaded");
  const pass = (index: number, a: Float32Array, b: Float32Array) => {
    engine.onProgress = ({ progress }) => post({ type: "progress", pass: index, fraction: (index + progress) / passes });
    return engine.separate(a, b);
  };
  const length = left.length;
  const [paddedLeft, paddedRight] = [padToSegment(left), padToSegment(right)];
  const result = await pass(0, paddedLeft, paddedRight);
  if (passes > 1) {
    // Mirrored: right in the left channel and upside down. The stems come
    // back mirrored too, so each is flipped and swapped back before the average.
    const mirrored = await pass(1, mirror(paddedRight), mirror(paddedLeft));
    for (const name of STEM_NAMES) {
      averageInto(result[name].left, mirrored[name].right, -1);
      averageInto(result[name].right, mirrored[name].left, -1);
    }
  }
  if (paddedLeft.length !== length) {
    for (const name of STEM_NAMES) {
      result[name] = { left: result[name].left.slice(0, length), right: result[name].right.slice(0, length) };
    }
  }
  return result;
}

self.onmessage = async (event: MessageEvent<StemsRequest>) => {
  const request = event.data;
  try {
    if (request.type === "load") {
      processor = await load(request.model, request.runtimeBinary);
      post({ type: "ready" });
      return;
    }
    const result = await run(request.left, request.right, request.passes);
    post(
      { type: "done", result },
      STEM_NAMES.flatMap((name) => [result[name].left.buffer as ArrayBuffer, result[name].right.buffer as ArrayBuffer]),
    );
  } catch (error) {
    post({ type: "error", message: error instanceof Error ? error.message : String(error) });
  }
};
