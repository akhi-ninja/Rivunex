import assert from "node:assert/strict";

export const validId=id=>typeof id==="string"&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id);

export function checkReceipt(item,result,version){
  // npm's --json output is keyed by package name. Never echo raw npm responses.
  const receipt=result?.[item.name];
  assert.ok(receipt?.name===item.name&&receipt.version===version&&
    receipt.integrity===item.integrity&&/^[a-f0-9]{40}$/.test(receipt.shasum),
    "Unexpected npm archive for "+item.name);
  return receipt;
}

export function stageReader(npm,version){
  return {
    list(){
      const entries=JSON.parse(npm(["stage","list","--json"]));
      assert.ok(Array.isArray(entries)&&entries.every(e=>typeof e?.packageName==="string"),
        "Could not read staged packages. Reconcile them on npm before retrying");
      return entries;
    },
    download(item,id){
      assert.ok(validId(id),"Invalid npm staging ID");
      const result=JSON.parse(npm(["stage","download",id,"--json"]));
      return checkReceipt(item,result,version).shasum;
    }
  };
}

// A public 0.0.0-stage marker can outlive approval or belong to another release.
export function pendingStage(entries,item,version,tag,download){
  const matches=entries.filter(entry=>entry.packageName===item.name);
  if(!matches.length)return null;
  const [entry]=matches;
  assert.ok(matches.length===1&&entry.tag===tag&&entry.version===version,
    "Conflicting staged versions or tags for "+item.name+". Reconcile on npm first");
  const shasum=download(item,entry.id);
  assert.equal(shasum,entry.shasum,"Staged SHASUM mismatch for "+item.name);
  return shasum;
}
