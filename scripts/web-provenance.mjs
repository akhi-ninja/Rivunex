import assert from "node:assert/strict";
import {webVersion} from "./web-core.mjs";

const repository="https://github.com/akhi-ninja/Rivunex";
const predicate="https://slsa.dev/provenance/v1";

// Only consume the output of a successful npm audit signatures invocation.
// npm checks signatures. Bind each verified statement to the reviewed workflow and bytes.
export function checkProvenance(audit,packages,sha){
  assert.match(sha,/^[0-9a-f]{40}$/);
  assert.deepEqual(audit.invalid,[]);
  assert.deepEqual(audit.missing,[]);
  assert.ok(Array.isArray(audit.verified),"Use npm with --include-attestations support");
  for(const item of packages){
    const pkg=audit.verified.find(p=>p.name===item.name&&p.version===webVersion&&
      p.registry==="https://registry.npmjs.org/"&&p.location==="node_modules/"+item.name);
    const proof=pkg?.attestationBundles?.find(bundle=>bundle.predicateType===predicate);
    assert.ok(proof,"Missing verified provenance for "+item.name);
    const statement=JSON.parse(Buffer.from(proof.bundle.dsseEnvelope.payload,"base64").toString("utf8"));
    assert.equal(statement.predicateType,predicate);
    const digest=Buffer.from(item.integrity.slice("sha512-".length),"base64").toString("hex");
    const packagePath=item.name.split("/").map(encodeURIComponent).join("/");
    assert.ok(statement.subject.some(subject=>subject.name==="pkg:npm/"+packagePath+"@"+webVersion&&
      subject.digest.sha512===digest),"Unexpected provenance subject for "+item.name);
    const build=statement.predicate.buildDefinition;
    const workflow=build.externalParameters.workflow;
    assert.equal(workflow.repository,repository);
    assert.equal(workflow.path,".github/workflows/publish-web.yml");
    assert.equal(workflow.ref,"refs/heads/main");
    assert.ok(build.resolvedDependencies.some(dep=>dep.uri==="git+"+repository+"@refs/heads/main"&&
      dep.digest.gitCommit===sha),"Unexpected source commit for "+item.name);
  }
}
