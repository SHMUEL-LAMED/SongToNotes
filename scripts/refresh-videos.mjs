// Refresh recorded tutorials during deployment, keeping last good assets on failure.
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const baseline = "7a3e0dca23fd9baf789de1f58998a1cdd89f6b15";
const cache = ".video-cache";
const target = "public/videos";
const map = {"analyze":"Analyze","beats":"BeatMaker","calculator":"MusicCalc","changes":"Changes","chordbook":"ChordBook","chords":"Chords","convert":"Convert","denoise":"Denoise","drumkit":"DrumKit","ear":"EarTraining","joiner":"Joiner","melody":"Melody","metronome":"Metronome","mixer":"Mixer","notes":"Transcriber","pads":"Pad","piano":"Piano","progressions":"Progression","reading":"NoteReading","recorder":"Recorder","rhythm":"Rhythm","ringtone":"Ringtone","sing":"SingTrainer","songbook":"Songbook","songcard":"SongCard","speechsong":"SpeechSong","speed":"Speed","theory":"Theory","tts":"Tts","tuner":"Tuner","video":"Video","visualizer":"Visualizer","vocals":"Vocals","voice":"Voice"};
mkdirSync(cache, { recursive: true });
const manifestPath = join(cache, "manifest.json");
let manifest = {};
try { manifest = JSON.parse(readFileSync(manifestPath, "utf8")); } catch { /* first deployment */ }
function tree(ref) {
  return execFileSync("git", ["ls-tree", "-r", ref, "--", "src", "package-lock.json", "public/demo.wav"], { encoding: "utf8" }).trim().split("\n");
}
const oldTree = tree(baseline);
const currentTree = tree("HEAD");
const recorderHash = createHash("sha256").update(readFileSync("scripts/record-videos.mjs")).digest("hex");
function fingerprint(id, lines) {
  const component = map[id];
  return createHash("sha256").update(lines.filter(line => !/\.test\.[jt]sx?$/.test(line) &&
    (!line.includes("\tsrc/tools/") || line.includes("/" + component + "Tool.") || line.includes("/settings.") || line.endsWith(".css"))).join("\n")).digest("hex");
}
const ids = readdirSync(target).filter(file => file.endsWith(".mp4")).map(file => file.slice(0, -4));
const forced = new Set(process.argv.slice(2));
if (!existsSync(manifestPath)) forced.add("metronome");
const queue = [];
for (const id of ids) {
  const source = fingerprint(id, currentTree);
  const key = source + ":" + recorderHash;
  const pair = [id + ".mp4", id + ".webp"];
  const saved = pair.every(file => existsSync(join(cache, file)));
  if (saved) for (const file of pair) copyFileSync(join(cache, file), join(target, file));
  if (!forced.has(id) && saved && manifest[id] === key) continue;
  if (!forced.has(id) && !saved && source === fingerprint(id, oldTree)) continue;
  queue.push({ id, key, pair });
}
console.log("Tutorials requiring refresh:", queue.map(x => x.id).join(", ") || "none");
async function record({ id, key, pair }) {
  const out = join(cache, "staging-" + id);
  mkdirSync(out, { recursive: true });
  try {
    const code = await new Promise((resolve) => {
      const child = spawn(process.execPath, ["scripts/record-videos.mjs", id], {
        env: { ...process.env, RECORD_OUT: out }, stdio: "inherit",
      });
      const timeout = setTimeout(() => child.kill("SIGKILL"), 240000);
      child.on("error", () => { clearTimeout(timeout); resolve(1); });
      child.on("exit", code => { clearTimeout(timeout); resolve(code); });
    });
    if (code !== 0 || !pair.every(file => existsSync(join(out, file)))) {
      console.warn("::warning::Tutorial " + id + " could not be refreshed; keeping last good recording.");
      return;
    }
    for (const file of pair) {
      copyFileSync(join(out, file), join(cache, file));
      copyFileSync(join(out, file), join(target, file));
    }
    manifest[id] = key;
    writeFileSync(manifestPath, JSON.stringify(manifest));
  } finally { rmSync(out, { recursive: true, force: true }); }
}
await Promise.all(Array.from({ length: Math.min(3, queue.length) }, async () => {
  while (queue.length) await record(queue.shift());
}));
