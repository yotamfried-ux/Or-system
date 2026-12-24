import {fileURLToPath} from "node:url";
import {defineConfig} from "vitest/config";
// Dedicated test process with a disposable loopback database only.
export default defineConfig({
  resolve:{alias:{"@":fileURLToPath(new URL("./src",import.meta.url))}},
  test:{include:["tests/integration/*.db.ts"],fileParallelism:false,testTimeout:90000},
});
