import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const config = [
  ...nextVitals,
  ...nextTs,
  { ignores: [".next/**", "node_modules/**", "convex/_generated/**", "next-env.d.ts"] },
  {
    // Every write must run the triggers: import `mutation` and
    // `internalMutation` from convex/functions.ts, never the raw ones.
    files: ["convex/**/*.ts", "tests/**/*.ts"],
    ignores: ["convex/functions.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: ["./_generated/server", "../_generated/server", "@/convex/_generated/server"].map((name) => ({
            name,
            importNames: ["mutation", "internalMutation"],
            message: "Import mutation and internalMutation from convex/functions.ts so triggers run.",
          })),
        },
      ],
    },
  },
];

export default config;
