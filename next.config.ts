import { PHASE_DEVELOPMENT_SERVER } from "next/constants";
import type { NextConfig } from "next";

export default function createNextConfig(phase: string): NextConfig {
  return {
    // Isolate `next dev` output so `npm run build` (`prebuild`) never wipes active dev chunks.
    distDir: phase === PHASE_DEVELOPMENT_SERVER ? ".next-dev" : ".next",
    reactStrictMode: true,
    poweredByHeader: false,
  };
}
