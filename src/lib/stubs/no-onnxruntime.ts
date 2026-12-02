// The identifier model runs on @newmean-ai/pii's builtin WebAssembly engine; its optional
// onnxruntime engine is not shipped (vite alias in vite.config.ts), so nothing dead is bundled.
export const InferenceSession = {
  create() {
    throw new Error("onnxruntime engine not bundled");
  },
};
export const env = { wasm: {} as Record<string, unknown> };
