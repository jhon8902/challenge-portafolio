import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
export default {
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  turbopack: { root },
  outputFileTracingRoot: root,
  outputFileTracingIncludes: {
    "/api/data": ["./migrations/**"],
    "/api/auth": ["./migrations/**"],
  },
  poweredByHeader: false,
};
