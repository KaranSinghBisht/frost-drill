import { execFileSync, spawnSync } from 'node:child_process';
import { dirname, delimiter } from 'node:path';
import { fileURLToPath } from 'node:url';

// npm can place Homebrew Rust ahead of Rustup. Resolve the actual toolchain
// explicitly so wasm-pack uses the compiler whose WASM target was installed.
const rustc = execFileSync('rustup', ['which', '--toolchain', 'stable', 'rustc'], { encoding: 'utf8' }).trim();
const cargo = execFileSync('rustup', ['which', '--toolchain', 'stable', 'cargo'], { encoding: 'utf8' }).trim();
const runner = fileURLToPath(new URL('../node_modules/wasm-pack/run.js', import.meta.url));
const result = spawnSync(process.execPath, [runner, 'build', 'crates/crypto', '--target', 'web', '--out-dir', '../../public/wasm', '--release'], {
  stdio: 'inherit',
  env: { ...process.env, RUSTC: rustc, CARGO: cargo, PATH: `${dirname(rustc)}${delimiter}${process.env.PATH ?? ''}` },
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
