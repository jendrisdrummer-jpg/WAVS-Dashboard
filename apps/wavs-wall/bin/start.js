#!/usr/bin/env node
/**
 * Run WAVS Wall without the Mac app: open /control and /output in a browser (Chrome works best).
 * Usage: node bin/start.js [--port 7300] [--osc 7000] [--data <folder>]
 */
import { createWall } from '../engine/server.js';

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : def;
};

const wall = createWall({
  port: Number(arg('port', process.env.PORT || 7300)),
  oscPort: Number(arg('osc', 7000)),
  dataDir: arg('data', undefined),
});
await wall.start();
const stop = async () => { await wall.stop(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
