module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      from: {},
      to: { circular: true },
    },
    {
      name: "entry-point-is-a-barrel",
      severity: "error",
      from: { path: "^src/index\\.ts$" },
      to: { dependencyTypes: ["npm", "core"] },
    },
    {
      name: "signature-adapters-private",
      severity: "error",
      from: {
        pathNot: "^src/signature/(signer\\.ts|sha256-v1\\.ts|sha512-v2\\.ts|[^/]+\\.test\\.ts)$",
      },
      to: { path: "^src/signature/(sha256-v1|sha512-v2)\\.ts$" },
    },
    // src/index.ts and src/redsys.ts are public composition points. Other modules reach the codec through their own layer.
    {
      name: "codec-internal",
      severity: "error",
      from: { pathNot: "^src/(merchant|notification|transport)/|^src/(index|redsys)\\.ts$" },
      to: { path: "^src/merchant/codec\\.ts$" },
    },
    {
      name: "no-orphans",
      severity: "error",
      from: { orphan: true, pathNot: "(^src/index\\.ts$|\\.test\\.ts$)" },
      to: {},
    },
  ],
  options: {
    tsPreCompilationDeps: true,
    doNotFollow: { path: "node_modules" },
    tsConfig: { fileName: "tsconfig.json" },
  },
};
