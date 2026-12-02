import { access, mkdir, rm, writeFile } from "node:fs/promises";

await mkdir("dist/cjs", { recursive: true });
await writeFile("dist/cjs/package.json", '{"type":"commonjs"}\n');
await rm(".types", { recursive: true, force: true });

for (const file of [
  "dist/esm/index.js",
  "dist/esm/index.d.ts",
  "dist/cjs/index.js",
  "dist/cjs/index.d.ts",
  "dist/cjs/package.json",
]) {
  try {
    await access(file);
  } catch {
    throw new Error(`Missing build artifact: ${file}`);
  }
}
