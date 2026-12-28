import {devNull} from "node:os";
import {execFileSync} from "node:child_process";
import {test} from "node:test";
import assert from "node:assert/strict";
import {checkAIProvenance,checkProvenance} from "./web-provenance.mjs";
import {aiVersion} from "./ai-release.mjs";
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
const web={name:item.name,version:webVersion,subject:"pkg:npm/%40rivunex/core@1.0.0",workflow:"publish-web.yml"};
const aiItem={...item,name:"@rivunex/ai"};
const ai={name:aiItem.name,version:aiVersion,subject:"pkg:npm/%40rivunex/ai@"+aiVersion,workflow:"publish-ai.yml"};
const aiCertificate=fixtureCertificate({workflow:ai.workflow});
function audit(change=()=>{},verificationMaterial={certificate},release=web){
  const statement={predicateType,
    subject:[{name:release.subject,digest:{sha512:"0".repeat(128)}}],
    predicate:{buildDefinition:{
      externalParameters:{workflow:{repository,path:".github/workflows/"+release.workflow,ref:"refs/heads/main"}},
      resolvedDependencies:[{uri:"git+"+repository+"@refs/heads/main",digest:{gitCommit:sha}}]
    }}};
  change(statement);
  const payload=Buffer.from(JSON.stringify(statement)).toString("base64");
  return {missing:[],invalid:[],verified:[{name:release.name,version:release.version,
    registry:"https://registry.npmjs.org/",location:"node_modules/"+release.name,
    attestationBundles:[{predicateType,bundle:{verificationMaterial,dsseEnvelope:{payload,signatures:[{keyid:""}]}}}]}]};
}
const aiAudit=change=>audit(change,{certificate:aiCertificate},ai);

test("AI provenance requires just the reviewed AI archive and its own signing workflow",()=>{
  const report=aiAudit();
  // npm can also verify dependencies, which are outside the AI release.
  report.verified.push(...audit().verified);
  checkAIProvenance(report,[aiItem],sha);
  for(const packages of [[],[item],[aiItem,item],[aiItem,aiItem]]){
    assert.throws(()=>checkAIProvenance(report,packages,sha),/Expected only/);
  }
  assert.throws(()=>checkAIProvenance(audit(undefined,{certificate},ai),[aiItem],sha),/signing workflow/);
  assert.throws(()=>checkProvenance(audit(undefined,{certificate:aiCertificate}),[item],sha),/signing workflow/);
  report.verified[0].version=webVersion;
  assert.throws(()=>checkAIProvenance(report,[aiItem],sha),/Missing verified provenance/);
});

test("AI provenance rejects malformed statements, forged sources and a different archive",()=>{
  for(const change of [
    s=>s.predicate.buildDefinition.externalParameters.workflow.path=".github/workflows/publish-web.yml",
    s=>s.predicate.buildDefinition.resolvedDependencies[0].digest.gitCommit="d".repeat(40),
    s=>s.subject[0].name="pkg:npm/%40rivunex/ai@1.0.0",
    s=>s.subject[0].digest.sha512="a".repeat(128),
    s=>s.predicateType="unexpected"
  ])assert.throws(()=>checkAIProvenance(aiAudit(change),[aiItem],sha));
  const report=aiAudit();
  assert.throws(()=>checkAIProvenance(report,[{...aiItem,integrity:"sha256-"+aiItem.integrity.slice(7)}],sha),/Invalid SHA-512/);
  report.verified[0].attestationBundles[0].bundle.dsseEnvelope.payload=Buffer.from("{").toString("base64");
  assert.throws(()=>checkAIProvenance(report,[aiItem],sha),SyntaxError);
});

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
