import {defineConfig} from "vitest/config";
// Dedicated test process with a disposable loopback database only.
export default defineConfig({test:{include:["tests/integration/*.db.ts"],fileParallelism:false,testTimeout:90000}});
