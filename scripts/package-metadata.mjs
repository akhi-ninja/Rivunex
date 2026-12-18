import assert from "node:assert/strict";

export const homepage="https://rivunex.vercel.app/";
export const author=Object.freeze({name:"Akhil Gopinath",url:"https://github.com/akhi-ninja"});
export const creatorCredit=`Rivunex was created by [${author.name}](${homepage}about/).`;

export function checkPackageMetadata(pkg,readme,{allowLegacy=false}={}){
  // Only archive verification needs to recognize the original, immutable web and AI releases.
  if(allowLegacy&&pkg.version===(pkg.name==="@rivunex/ai"?"1.1.0":"1.0.0")&&!Object.hasOwn(pkg,"author")){
    assert.equal(pkg.homepage,"https://rivunex-akhininjas-projects.vercel.app/");
    return;
  }
  assert.equal(pkg.homepage,homepage);
  assert.deepEqual(pkg.author,author);
  if(readme!==undefined)assert.ok(readme.split(/\r?\n/).includes(creatorCredit),"Missing Rivunex creator credit");
}
