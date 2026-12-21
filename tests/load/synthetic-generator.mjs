// Only the CLI writes. Estimates imported by unit tests never count as persisted results.
export {buildSyntheticManifest,deterministicUuid,mulberry32,SCALE_TIERS} from "./manifest.mjs";

if (import.meta.url === `file://${process.argv[1]}`) {
  const {persist} = await import("./persist.mjs");
  const tier = process.env.SCALE_TIER ?? "S0";
  const overrideTrainees = process.env.SCALE_COUNT ? Number(process.env.SCALE_COUNT) : null;
  console.log(JSON.stringify(await persist({tier,overrideTrainees}),null,2));
}
