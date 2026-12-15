import {test} from "node:test";
import assert from "node:assert/strict";
import {checkProvenance} from "./web-provenance.mjs";
import {webVersion} from "./web-core.mjs";

const sha="f".repeat(40);
const item={name:"@rivunex/core",integrity:"sha512-"+Buffer.alloc(64).toString("base64")};
const repository="https://github.com/akhi-ninja/Rivunex";
const predicateType="https://slsa.dev/provenance/v1";
function audit(change=()=>{}){
  const statement={predicateType,
    subject:[{name:"pkg:npm/%40rivunex/core@1.0.0",digest:{sha512:"0".repeat(128)}}],
    predicate:{buildDefinition:{
      externalParameters:{workflow:{repository,path:".github/workflows/publish-web.yml",ref:"refs/heads/main"}},
      resolvedDependencies:[{uri:"git+"+repository+"@refs/heads/main",digest:{gitCommit:sha}}]
    }}};
  change(statement);
  const payload=Buffer.from(JSON.stringify(statement)).toString("base64");
  return {missing:[],invalid:[],verified:[{name:item.name,version:webVersion,
    registry:"https://registry.npmjs.org/",location:"node_modules/"+item.name,
    attestationBundles:[{predicateType,bundle:{dsseEnvelope:{payload}}}]}]};
}
test("require verified attestations on every release package",()=>{
  checkProvenance(audit(),[item],sha);
  assert.throws(()=>checkProvenance(audit(),[item,{...item,name:"@rivunex/store"}],sha));
  for(const change of [{verified:[]},{missing:[item]},{invalid:[item]}]){
    assert.throws(()=>checkProvenance({...audit(),...change},[item],sha));
  }
});
test("reject mismatched source, workflow, package and digest",()=>{
  assert.throws(()=>checkProvenance(audit(),[item],"a".repeat(40)));
  for(const change of [
    s=>s.predicate.buildDefinition.externalParameters.workflow.path=".github/workflows/publish-alpha.yml",
    s=>s.predicate.buildDefinition.externalParameters.workflow.ref="refs/heads/test",
    s=>s.predicate.buildDefinition.externalParameters.workflow.repository="https://example.org",
    s=>s.subject[0].name="pkg:npm/%40rivunex/core@0.1.0-alpha.1",
    s=>s.subject[0].digest.sha512="1".repeat(128)
  ])assert.throws(()=>checkProvenance(audit(change),[item],sha));
});
