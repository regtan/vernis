import { build } from "vite";

export async function bundleContent(entry: string) {
  const result = await build({
    configFile: false,
    logLevel: "error",
    build: {
      write: false,
      lib: { entry, formats: ["es"] },
      rolldownOptions: { external: /^cloudflare:/ },
    },
  });
  const output = Array.isArray(result) ? result[0] : result;
  if (!("output" in output) || output.output.length !== 1) {
    throw new Error("配信Workerを単一モジュールにまとめられませんでした");
  }
  return output.output[0].code;
}
