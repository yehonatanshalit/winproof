import winproof from "./src/index.js";

export default [
  { ignores: ["fixtures/**", "proof/**", "bench/answers/**", "bench/review/**"] },
  winproof.configs.recommended,
];
