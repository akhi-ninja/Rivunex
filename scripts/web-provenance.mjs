import assert from "node:assert/strict";
import {X509Certificate} from "@sigstore/core";
import {webVersion} from "./web-core.mjs";

const repository="https://github.com/akhi-ninja/Rivunex";
const predicate="https://slsa.dev/provenance/v1";

const workflowPath=".github/workflows/publish-web.yml";
const ref="refs/heads/main";

// Read the same leaf npm verified, never a registry-key signature or a second certificate.
function checkSigner(bundle,sha){
  const {verificationMaterial:material,dsseEnvelope}=bundle;
  assert.equal(dsseEnvelope.signatures?.length,1,"Expected one provenance signature");
  assert.ok(!dsseEnvelope.signatures[0].keyid&&!material?.publicKey,"Expected keyless signing");
  const {certificate,x509CertificateChain}=material??{};
  assert.ok(Boolean(certificate)!==Boolean(x509CertificateChain),"Expected one certificate source");
  const leaf=certificate??x509CertificateChain.certificates[0];
  assert.ok(leaf?.rawBytes,"Missing provenance signing certificate");
  const cert=X509Certificate.parse(Buffer.from(leaf.rawBytes,"base64"));
  assert.equal(cert.extSubjectAltName?.uri,repository+"/"+workflowPath+"@"+ref,"Unexpected signing workflow");
  // Fulcio's DER-encoded OIDC issuer and source repository digest extensions.
  const claim=oid=>cert.extension(oid)?.valueObj.subs[0]?.value.toString("utf8");
  assert.equal(claim("1.3.6.1.4.1.57264.1.8"),"https://token.actions.githubusercontent.com","Unexpected OIDC issuer");
  assert.equal(claim("1.3.6.1.4.1.57264.1.13"),sha,"Unexpected signing commit");
}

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
    checkSigner(proof.bundle,sha);
    const statement=JSON.parse(Buffer.from(proof.bundle.dsseEnvelope.payload,"base64").toString("utf8"));
    assert.equal(statement.predicateType,predicate);
    const digest=Buffer.from(item.integrity.slice("sha512-".length),"base64").toString("hex");
    const packagePath=item.name.split("/").map(encodeURIComponent).join("/");
    assert.ok(statement.subject.some(subject=>subject.name==="pkg:npm/"+packagePath+"@"+webVersion&&
      subject.digest.sha512===digest),"Unexpected provenance subject for "+item.name);
    const build=statement.predicate.buildDefinition;
    const workflow=build.externalParameters.workflow;
    assert.equal(workflow.repository,repository);
    assert.equal(workflow.path,workflowPath);
    assert.equal(workflow.ref,ref);
    assert.ok(build.resolvedDependencies.some(dep=>dep.uri==="git+"+repository+"@"+ref&&
      dep.digest.gitCommit===sha),"Unexpected source commit for "+item.name);
  }
}
