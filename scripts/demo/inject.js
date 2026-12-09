import { Buffer } from 'buffer';
const process = { env: {}, pid: 1, platform: 'browser', version: 'v22', versions: { node: '22' }, on() {}, once() {}, removeAllListeners() {}, emitWarning() {}, cwd: () => '/srv', nextTick: (f, ...a) => queueMicrotask(() => f(...a)), hrtime: Object.assign(() => [0, 0], { bigint: () => 0n }), memoryUsage: () => ({ rss: 0 }) };
export { Buffer, process };
