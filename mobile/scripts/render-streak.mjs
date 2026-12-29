import { copyFileSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PNG } from "pngjs";

// Rebuild with Rive CLI 1.16: node scripts/render-streak.mjs [rive executable]
// The temporary project is editable as RML. No cloud upload or runtime scripts.
const rive = process.argv[2] || "rive";
const dir = join(tmpdir(), "betterlife-rive-tunas");
const images = fileURLToPath(new URL("../assets/images/", import.meta.url));
mkdirSync(dir, { recursive: true });
copyFileSync(join(images, "mascot/mascot-celebrate.png"), join(dir, "Tunas.png"));
writeFileSync(join(dir, "rive.yaml"), "name: Tunas\n");
const frames = [0, 6, 15, 24, 28, 36, 44, 51, 59, 66];
const tracks = [];
function animate(id, property, values, times = frames) {
  const keys = values
    .map(
      (value, i) =>
        '<KeyFrameDouble value="' +
        value +
        '" frame="' +
        times[i] +
        '" interpolationType="cubic"><CubicEaseInterpolator x1="0.35" y1="0" x2="0.65" y2="1"/></KeyFrameDouble>'
    )
    .join("");
  tracks.push(
    '<KeyedObject objectId="0:' +
      id +
      '"><KeyedProperty propertyKey="' +
      property +
      '">' +
      keys +
      "</KeyedProperty></KeyedObject>"
  );
}
function part(id, name, x, y, polygon, angles) {
  if (angles)
    animate(
      id,
      15,
      angles.map((v) => (v * Math.PI) / 180)
    );
  const points = polygon
    .split(" ")
    .map((pt) => {
      const [a, b] = pt.split(",").map(Number);
      return '<StraightVertex x="' + (a - x) + '" y="' + (b - y) + '"/>';
    })
    .join("");
  return `<Node id="0:${id}" name="${name}" x="${x}" y="${y}">
    <Shape id="0:${id + 100}"><PointsPath isClosed="true">${points}</PointsPath></Shape>
    <Image assetId="0:60" x="${256 - x}" y="${256 - y}"><ClippingShape sourceId="0:${id + 100}"/></Image>
  </Node>`;
}
const body = [
  part(
    10,
    "Sprout",
    240,
    164,
    "90,0 320,0 320,134 245,146 251,168 228,168 219,150 90,150",
    [0, 10, -14, 7, 14, -12, 6, -4, 3, 0]
  ),
  part(
    11,
    "Left hand",
    151,
    300,
    "70,238 139,238 146,274 173,284 161,335 134,329 70,329",
    [0, -24, 16, 5, -19, 20, -14, 14, -8, 0]
  ),
  part(
    12,
    "Right hand",
    366,
    278,
    "359,252 370,214 443,214 443,308 377,303 359,291",
    [0, 23, -16, 10, 19, -15, 16, -12, 8, 0]
  ),
  part(
    13,
    "Left foot",
    205,
    422,
    "147,426 191,396 238,425 222,482 146,482",
    [0, -5, 11, 5, 0, -5, 2, 0, 0, 0]
  ),
  part(
    14,
    "Right foot",
    346,
    409,
    "310,416 347,375 413,396 413,463 312,463",
    [0, 10, -8, 7, 11, -9, 4, -2, 0, 0]
  ),
  part(
    15,
    "Body",
    256,
    300,
    "125,156 226,156 230,162 246,159 288,144 330,172 365,253 381,303 401,359 365,390 342,407 316,426 237,443 176,418 118,394 138,320 146,272 143,232 150,200"
  ),
  part(
    16,
    "Spark",
    360,
    142,
    "324,94 420,94 420,207 360,207 324,166",
    [0, 0, -15, 15, 0, 20, 0, 0, 0, 0]
  ),
  part(
    17,
    "Spark",
    118,
    197,
    "90,168 141,168 141,228 90,228",
    [0, -5, 17, 0, 10, -20, 10, 0, 0, 0]
  ),
]
  .reverse()
  .join("");
const face = [
  [230, 242, "B0DDC8"],
  [312, 229, "A7DDC3"],
  [275, 254, "ABDDC2"],
]
  .map(([x, y, color], i) => {
    const w = i === 2 ? 44 : 34,
      id = 20 + i;
    animate(
      id,
      17,
      i === 2
        ? [1, 0.55, 1.34, 1, 0.66, 1.32, 1, 1.12, 1, 1]
        : [1, 0.38, 1, 1, 0.38, 1, 1, 1, 1, 1]
    );
    return (
      part(
        id,
        i === 2 ? "Smile" : "Blink",
        x,
        y,
        [
          [x - w / 2, y - 10],
          [x + w / 2, y - 10],
          [x + w / 2, y + 10],
          [x - w / 2, y + 10],
        ].join(" ")
      ) +
      '<Shape x="' +
      x +
      '" y="' +
      y +
      '"><Ellipse width="' +
      w +
      '" height="24"/><Fill><SolidColor colorValue="FF' +
      color +
      '"/></Fill></Shape>'
    );
  })
  .join("");
const rml = `<Rive version="1" kind="fragment"><Artboard width="512" height="512" defaultStateMachineId="0:7" name="Tunas" id="0:2">
<Fill><SolidColor colorValue="FFMATTE"/></Fill>
${face}${body}
<StateMachine name="Cheer" id="0:7"><StateMachineLayer name="Dance"><AnyState/><ExitState/><EntryState><StateTransition stateToId="0:9"/></EntryState><AnimationState animationId="0:6" id="0:9"/></StateMachineLayer></StateMachine>
<LinearAnimation name="Cheer" duration="66" fps="60" id="0:6">${tracks.join("")}</LinearAnimation>
</Artboard><ImageAsset file="Tunas.png" name="Tunas" id="0:60"/></Rive>`;
const count = 34;
for (const matte of ["000000", "FFFFFF"]) {
  writeFileSync(join(dir, "scene.rml"), rml.replace("MATTE", matte));
  const commands = Array.from(
    { length: count },
    (_, i) => (i ? "advance 2\n" : "") + "screenshot " + matte + i + ".png"
  ).join("\n");
  writeFileSync(join(dir, "poses.txt"), commands + "\n");
  execFileSync(rive, [".", "--commands=poses.txt"], { cwd: dir, stdio: "inherit" });
}
writeFileSync(
  join(dir, "scene.rml"),
  rml.replace('<Fill><SolidColor colorValue="FFMATTE"/></Fill>', "")
);
// Recover antialiased alpha from the two opaque CLI render passes.
const tile = 256,
  atlas = new PNG({ width: tile * 6, height: tile * 6 });
atlas.data.fill(0);
for (let n = 0; n < count; n++) {
  const [b, w] = ["000000", "FFFFFF"].map((c) =>
    PNG.sync.read(readFileSync(join(dir, c + n + ".png")))
  );
  if (b.width !== 512 || b.height !== 512) throw Error("Unexpected viewport");
  for (let y = 0; y < tile; y++)
    for (let x = 0; x < tile; x++) {
      const dest =
        ((Math.floor(n / 6) * tile + y) * atlas.width + (n % 6) * tile + x) * 4;
      let a = 0,
        r = 0,
        g = 0,
        blue = 0;
      for (let j = 0; j < 3; j++)
        for (let i = 0; i < 3; i++) {
          const k =
            (Math.floor(((y + j / 3) * 512) / tile) * 512 +
              Math.floor(((x + i / 3) * 512) / tile)) *
            4;
          a += 255 - w.data[k] + b.data[k];
          r += b.data[k];
          g += b.data[k + 1];
          blue += b.data[k + 2];
        }
      if (a < 9) continue;
      atlas.data[dest + 3] = Math.min(255, Math.round(a / 9));
      [r, g, blue].forEach(
        (v, c) => (atlas.data[dest + c] = Math.min(255, Math.round((v * 255) / a)))
      );
    }
}
writeFileSync(join(images, "mascot/streak-cheer.png"), PNG.sync.write(atlas));
