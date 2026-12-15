import {devNull} from "node:os";
import {execFileSync} from "node:child_process";
import {test} from "node:test";
import assert from "node:assert/strict";
import {checkProvenance} from "./web-provenance.mjs";
import {webVersion} from "./web-core.mjs";

const sha="f".repeat(40);
const item={name:"@rivunex/core",integrity:"sha512-"+Buffer.alloc(64).toString("base64")};
const repository="https://github.com/akhi-ninja/Rivunex";
const predicateType="https://slsa.dev/provenance/v1";
// Test only the policy applied after npm verifies the signature and trust chain.
function fixtureCertificate({workflow="publish-web.yml",issuer="https://token.actions.githubusercontent.com",commit=sha}={}){
  const rawBytes=execFileSync("openssl",[
    "req","-newkey","ec","-pkeyopt","ec_paramgen_curve:P-256","-nodes","-x509","-keyout",devNull,
    "-outform","DER","-subj","/CN=Test",
    "-addext","subjectAltName=URI:"+repository+"/.github/workflows/"+workflow+"@refs/heads/main",
    "-addext","1.3.6.1.4.1.57264.1.8=ASN1:UTF8String:"+issuer,
    "-addext","1.3.6.1.4.1.57264.1.13=ASN1:UTF8String:"+commit
  ],{stdio:["ignore","pipe","pipe"]}).toString("base64");
  return {rawBytes};
}
const certificate=fixtureCertificate();
function audit(change=()=>{},verificationMaterial={certificate}){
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
    attestationBundles:[{predicateType,bundle:{verificationMaterial,dsseEnvelope:{payload,signatures:[{keyid:""}]}}}]}]};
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

test("bind the authenticated leaf to the stable GitHub workflow and exact commit",()=>{
  const chain=leaf=>({x509CertificateChain:{certificates:[leaf]}});
  checkProvenance(audit(undefined,chain(certificate)),[item],sha);
  for(const [options,error] of [
    [{workflow:"publish-alpha.yml"},/signing workflow/],
    [{issuer:"https://example.org"},/OIDC issuer/],
    [{commit:"0".repeat(40)},/signing commit/]
  ]){
    assert.throws(()=>checkProvenance(audit(undefined,chain(fixtureCertificate(options))),[item],sha),error);
  }
  for(const material of [{},{certificate,publicKey:{}},{certificate,...chain(certificate)},chain({})]){
    assert.throws(()=>checkProvenance(audit(undefined,material),[item],sha));
  }
});
