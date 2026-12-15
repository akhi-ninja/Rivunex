import {test} from "node:test";
import assert from "node:assert/strict";
import {checkWebManifest,webNames,webVersion} from "./web-core.mjs";

const core={name:"@rivunex/core",version:webVersion,license:"MIT",
  publishConfig:{access:"public",tag:"latest",registry:"https://registry.npmjs.org/"},
  dependencies:{"@rivunex/reactivity":webVersion}};
const check=pkg=>checkWebManifest(pkg,pkg.name,new Set(["@rivunex/reactivity"]));

test("web core has a separate fixed scope and version",()=>{
  assert.equal(webVersion,"1.0.0");
  assert.equal(new Set(webNames).size,10);
  check(core);
  for(const name of ["cli","server","native","agents","ai","react","vue","offline"]){
    assert.throws(()=>check({...core,name:"@rivunex/"+name}));
  }
});

test("reject mixed versions, external Rivunex peers and wrong order",()=>{
  assert.throws(()=>checkWebManifest(core,core.name,new Set()));
  for(const section of ["dependencies","optionalDependencies","peerDependencies"]){
    assert.throws(()=>check({...core,[section]:{"@rivunex/reactivity":"0.1.0-alpha.2"}}));
    assert.throws(()=>check({...core,[section]:{"@rivunex/native":webVersion}}));
  }
});

test("reject preview tags, private manifests and lifecycle hooks",()=>{
  assert.throws(()=>check({...core,version:"0.1.0-alpha.2"}));
  assert.throws(()=>check({...core,publishConfig:{...core.publishConfig,tag:"alpha"}}));
  assert.throws(()=>check({...core,private:true}));
  assert.throws(()=>check({...core,scripts:{preinstall:"echo unexpected"}}));
});
