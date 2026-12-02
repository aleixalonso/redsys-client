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
    // Signature adapters use the shared portable base64 codec for key and digest bytes; other modules reach it through their own layer.
    {
      name: "codec-internal",
      severity: "error",
      from: {
        pathNot:
          "^src/(merchant|notification|signature|transport|threeds)/|^src/(index|redsys|client|portability)(\\.test)?\\.ts$",
      },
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
