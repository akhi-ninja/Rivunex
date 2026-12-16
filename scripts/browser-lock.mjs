import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

export async function verifyBrowserLock() {
  const read = async file => JSON.parse(await readFile(new URL("../tests/browser/tools/"+file,import.meta.url),"utf8"));
  const manifest = await read("package.json");
  const lock = await read("package-lock.json");
  assert.equal(manifest.private,true,"Browser tooling must stay private");
  assert.equal(lock.lockfileVersion,3,"Expected browser lockfile v3");
  const root = lock.packages[""];
  assert.equal(root.name,manifest.name);
  assert.equal(root.version,manifest.version);
  for (const field of ["dependencies","devDependencies","optionalDependencies","peerDependencies"]) {
    assert.deepEqual(root[field],manifest[field],"Browser manifest mismatch for "+field);
  }
  const axe = manifest.devDependencies["axe-core"];
  assert.match(axe,/^\d+\.\d+\.\d+$/,"Pin an exact axe-core version");
  assert.equal(lock.packages["node_modules/axe-core"].version,axe);
  const version = manifest.devDependencies.playwright;
  assert.match(version,/^\d+\.\d+\.\d+$/,"Pin an exact Playwright version");
  assert.equal(lock.packages["node_modules/playwright"].version,version);
  assert.equal(lock.packages["node_modules/playwright-core"].version,version);
  for (const [path,entry] of Object.entries(lock.packages)) {
    if (!path) continue;
    const url = new URL(entry.resolved);
    assert.ok(url.origin==="https://registry.npmjs.org" && !url.username && !url.password &&
      !url.search && !url.hash && !entry.link,"Unexpected browser dependency source: "+path);
    assert.match(entry.integrity??"",/^sha512-[A-Za-z0-9+/]{86}==$/,"Invalid SHA-512 integrity: "+path);
  }
}
