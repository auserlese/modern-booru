import { defineConfig } from "vite-plus";

const web = "apps/web/src";

// FSD layers, top to bottom. A layer imports only from layers below it and
// never from a sibling slice. `no-restricted-imports` matches the literal
// specifier, so cross-layer imports must use the `~/` alias (intra-slice
// imports stay relative).
type Pattern = { group: string[]; message: string };

// Every in-app link goes through AppLink, which prefetches the destination when ForesightJS predicts the click.
const routerLinks = {
  name: "react-router",
  importNames: ["Link", "NavLink"],
  message:
    "Use AppLink or AppNavLink from ~/shared/ui/components/app-link: they prefetch the route when the visitor heads for it.",
};

const layerRule = (
  patterns: Pattern[]
): {
  "no-restricted-imports": ["error", { patterns: Pattern[]; paths: (typeof routerLinks)[] }];
} => ({
  "no-restricted-imports": ["error", { patterns, paths: [routerLinks] }],
});

export default defineConfig({
  staged: {
    "*": "vp lint",
  },
  fmt: {
    semi: true,
    singleAttributePerLine: true,
    trailingComma: "es5",
    endOfLine: "lf",
    insertFinalNewline: true,
    ignorePatterns: [
      "**/dist",
      "**/build",
      "**/.react-router",
      "pnpm-lock.yaml",
      ".scratch",
      "docs",
      "*.md",
      `${web}/shared/i18n/paraglide`,
      "packages/api-client/src/generated",
      "apps/api/drizzle",
      "apps/api/openapi.json",
    ],
  },
  lint: {
    plugins: ["oxc", "typescript", "unicorn", "react"],
    categories: {
      correctness: "error",
      suspicious: "error",
      perf: "error",
    },
    env: {
      builtin: true,
      node: true,
    },
    ignorePatterns: [
      "**/dist",
      "**/build",
      "**/.react-router",
      `${web}/shared/i18n/paraglide`,
      "packages/api-client/src/generated",
      "apps/api/drizzle",
      ".scratch",
    ],
    rules: {
      "react/react-in-jsx-scope": "off",
    },
    overrides: [
      {
        files: ["**/*.{ts,tsx}"],
        rules: {
          "typescript/no-explicit-any": "error",
          "typescript/ban-ts-comment": "error",
          "typescript/no-non-null-assertion": "error",
          "typescript/consistent-type-assertions": ["error", { assertionStyle: "never" }],
          "typescript/no-floating-promises": "error",
          "typescript/no-misused-promises": "error",
          "typescript/await-thenable": "error",
          "typescript/require-await": "error",
          "typescript/only-throw-error": "error",
          "typescript/prefer-promise-reject-errors": "error",
          "typescript/no-unsafe-argument": "error",
          "typescript/no-unsafe-assignment": "error",
          "typescript/no-unsafe-call": "error",
          "typescript/no-unsafe-member-access": "error",
          "typescript/no-unsafe-return": "error",
          "typescript/no-unsafe-type-assertion": "error",
          "typescript/no-unnecessary-type-assertion": "error",
          "typescript/no-unnecessary-boolean-literal-compare": "error",
          "typescript/no-base-to-string": "error",
          "typescript/restrict-plus-operands": "error",
          "typescript/restrict-template-expressions": "error",
          "typescript/switch-exhaustiveness-check": [
            "error",
            { considerDefaultExhaustiveForUnions: true },
          ],
          "typescript/use-unknown-in-catch-callback-variable": "error",
          "typescript/prefer-nullish-coalescing": "error",
          "typescript/prefer-optional-chain": "error",
          "typescript/consistent-type-imports": "error",
          "typescript/consistent-type-definitions": ["error", "type"],
          "typescript/array-type": "error",
          "typescript/no-import-type-side-effects": "error",
          "typescript/no-inferrable-types": "error",
          "typescript/prefer-function-type": "error",
          "typescript/consistent-indexed-object-style": "error",
          eqeqeq: "error",
          curly: "error",
          "no-var": "error",
          "prefer-const": "error",
          "prefer-template": "error",
          "object-shorthand": "error",
          "no-console": "error",
          "no-else-return": "error",
          "no-lonely-if": "error",
          "no-param-reassign": "error",
          "no-shadow": "error",
          "no-eval": "error",
          "no-throw-literal": "error",
          "default-case-last": "error",
          "no-unneeded-ternary": "error",
          "no-useless-rename": "error",
          "no-useless-return": "error",
          "no-unused-expressions": "error",
          "no-unused-vars": "error",
          "unicorn/prefer-node-protocol": "error",
          "unicorn/no-array-for-each": "error",
          "unicorn/prefer-array-flat-map": "error",
          "unicorn/no-null": "off",
        },
        env: { es2020: true },
      },
      {
        files: [`${web}/**/*.{ts,tsx}`],
        env: { browser: true },
        rules: {
          "react/rules-of-hooks": "error",
          "react/exhaustive-deps": "error",
          "react/only-export-components": [
            "error",
            { allowConstantExport: true, allowExportNames: ["buttonVariants", "buttonGroupVariants", "toggleVariants"] },
          ],
          "no-restricted-globals": [
            "error",
            {
              name: "localStorage",
              message:
                "Browser storage goes through a typed module in shared/storage (zod-validated reads), not the raw global.",
            },
            {
              name: "sessionStorage",
              message:
                "Browser storage goes through a typed module in shared/storage (zod-validated reads), not the raw global.",
            },
          ],
        },
      },
      {
        files: [`${web}/shared/storage/**`],
        rules: { "no-restricted-globals": "off" },
      },
      {
        files: ["apps/api/src/**/*.ts"],
        rules: { "typescript/no-extraneous-class": ["error", { allowWithDecorator: true }] },
      },
      // Nest reads constructor and handler parameter classes from emitted metadata, so a DTO imported only to
      // type a @Query/@Param/@Body parameter must stay a value import.
      {
        files: ["apps/api/src/**/*.controller.ts"],
        rules: { "typescript/consistent-type-imports": "off" },
      },
      // Tests and fixtures await in order on purpose (paging, rate limiting).
      {
        files: ["**/*.test.ts", "apps/api/test/**", "apps/web/e2e/**"],
        rules: { "no-await-in-loop": "off" },
      },
      // Drizzle needs the module to exist before the first table does.
      {
        files: ["apps/api/src/db/schema.ts"],
        rules: { "unicorn/no-empty-file": "off" },
      },
      // A route module exports its loader, action or meta next to the page component; React Router owns that shape.
      {
        files: [`${web}/pages/*/page.tsx`],
        rules: { "react/only-export-components": "off" },
      },
      {
        files: [`${web}/pages/**`],
        rules: layerRule([
          {
            group: ["~/pages/**"],
            message:
              "FSD: a page must not import another page. Move the shared piece down to widgets/ or shared/.",
          },
        ]),
      },
      {
        files: [`${web}/widgets/**`],
        rules: layerRule([
          {
            group: ["~/widgets/**"],
            message:
              "FSD: a widget must not import another widget. Compose them in pages/, or move the shared piece to shared/.",
          },
          {
            group: ["~/pages/**", "~/app/**"],
            message: "FSD: widgets sit below pages, so they must not import upwards.",
          },
        ]),
      },
      {
        files: [`${web}/features/**`],
        rules: layerRule([
          {
            group: ["~/features/**"],
            message:
              "FSD: a feature must not import another feature. Move the shared piece down to entities/ or shared/.",
          },
          {
            group: ["~/widgets/**", "~/pages/**", "~/app/**"],
            message: "FSD: features sit below widgets, so they must not import upwards.",
          },
        ]),
      },
      {
        files: [`${web}/entities/**`],
        rules: layerRule([
          {
            group: ["~/entities/**"],
            message:
              "FSD: an entity must not import another entity. Declare the structural shape it needs locally, or move it to shared/.",
          },
          {
            group: ["~/features/**", "~/widgets/**", "~/pages/**", "~/app/**"],
            message: "FSD: entities sit below features, so they must not import upwards.",
          },
        ]),
      },
      {
        files: [`${web}/shared/**`],
        rules: layerRule([
          {
            group: ["~/entities/**", "~/features/**", "~/widgets/**", "~/pages/**", "~/app/**"],
            message: "FSD: shared is the bottom layer, so it must not import upwards.",
          },
        ]),
      },
      {
        files: [`${web}/shared/ui/components/app-link.tsx`],
        rules: { "no-restricted-imports": "off" },
      },
    ],
    options: {
      typeAware: true,
      typeCheck: true,
    },
  },
});
