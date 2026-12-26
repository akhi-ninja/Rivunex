import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createAgentMemory} from "@rivunex/ai/server";
import {createFileMemoryStorage} from "./file-storage.mjs";

test("file-backed example persists across reopened adapters and serializes concurrent writes in one process",async t=>{
  const directory=await mkdtemp(join(tmpdir(),"rivunex-memory-test-"));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const a=createAgentMemory({storage:await createFileMemoryStorage(directory),scope:"tenant_user"});
  const b=createAgentMemory({storage:await createFileMemoryStorage(directory),scope:"tenant_user"});
  await Promise.all([a.remember("a","alpha"),b.remember("b","beta")]);
  const reopened=createAgentMemory({storage:await createFileMemoryStorage(directory),scope:"tenant_user"});
  const saved=await reopened.list();
  assert.equal(saved.version,2);assert.deepEqual(saved.entries.map(e=>e.id).sort(),["a","b"]);
  assert.equal(JSON.parse(await readFile(join(directory,"tenant_user.json"),"utf8")).version,2);
  await reopened.clear();
  const again=createAgentMemory({storage:await createFileMemoryStorage(directory),scope:"tenant_user"});
  assert.deepEqual((await again.list()).entries,[]);assert.equal((await again.list()).version,3);
});
