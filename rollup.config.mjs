import commonjs from "@rollup/plugin-commonjs";
import resolve from "@rollup/plugin-node-resolve";
import typescript from "@rollup/plugin-typescript";
import dts from "rollup-plugin-dts";

const javascriptPlugins = (outDir) => [
  resolve(),
  commonjs(),
  typescript({
    tsconfig: "./tsconfig.build.json",
    compilerOptions: {
      noEmit: false,
      declaration: false,
      emitDeclarationOnly: false,
      outDir,
    },
  }),
];

export default [
  {
    input: "src/index.ts",
    output: { file: "dist/esm/index.js", format: "esm", sourcemap: true },
    plugins: javascriptPlugins("dist/esm"),
  },
  {
    input: "src/index.ts",
    output: { file: "dist/cjs/index.js", format: "cjs", sourcemap: true },
    plugins: javascriptPlugins("dist/cjs"),
  },
  {
    input: ".types/index.d.ts",
    output: { file: "dist/esm/index.d.ts", format: "esm" },
    plugins: [dts()],
  },
  {
    input: ".types/index.d.ts",
    output: { file: "dist/cjs/index.d.ts", format: "esm" },
    plugins: [dts()],
  },
];
