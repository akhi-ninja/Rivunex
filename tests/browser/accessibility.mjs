import assert from "node:assert/strict";

export async function audit(page,axe,label){
  if(!await page.evaluate(()=>Boolean(window.axe)))await page.addScriptTag({path:axe});
  const result=await page.evaluate(async()=>{
    const {passes,violations,incomplete}=await window.axe.run(document,{
      runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa"]}
    });
    const describe=rule=>({id:rule.id,targets:rule.nodes.map(node=>node.target)});
    return {version:window.axe.version,passes:passes.length,violations:violations.map(describe),
      manualReview:incomplete.map(describe)};
  });
  assert.ok(result.passes>0);
  assert.deepEqual(result.violations,[],label+" violations "+JSON.stringify(result.violations));
  return {label,...result};
}
