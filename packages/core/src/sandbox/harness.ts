/**
 * Runs inside the sandbox. Loads the script, calls its default export, and
 * prints the keys that it changed on `Object.prototype` after `marker`.
 *
 * The snapshot is taken after loading, so that a package which extends
 * `Object.prototype` on purpose does not count as polluted.
 */
export const HARNESS = `
import { writeSync } from 'node:fs';
const [marker, script] = process.argv.slice(1);
const { default: attack } = await import(script);
if (typeof attack !== 'function') {
  throw new Error('The script must export a function as its default export');
}
const prototype = Object.prototype;
const before = new Map(Reflect.ownKeys(prototype).map((key) => [key, prototype[key]]));
process.on('exit', () => {
  const changed = Reflect.ownKeys(prototype).filter(
    (key) => !before.has(key) || !Object.is(before.get(key), prototype[key]),
  );
  const list = changed.map((key) => JSON.stringify(String(key))).join(',');
  let rest = Buffer.from('\\n' + marker + '[' + list + ']\\n');
  while (rest.length > 0) {
    try {
      rest = rest.subarray(writeSync(1, rest));
    } catch (error) {
      // The output is full because the script printed much. Try again.
      if (error.code !== 'EAGAIN') throw error;
    }
  }
});
await attack();
process.exit();
`;
