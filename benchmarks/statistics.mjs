/** Deterministic nearest-rank percentile and arithmetic median. */
export function summarize(values){
  if(!Array.isArray(values)||!values.length||values.some(v=>typeof v!=="number"||!Number.isFinite(v)))throw Error("Expected finite samples");
  const sorted=[...values].sort((a,b)=>a-b),n=sorted.length;
  return {min:sorted[0],median:n%2?sorted[(n-1)/2]:(sorted[n/2-1]+sorted[n/2])/2,p95:sorted[Math.ceil(n*.95)-1],max:sorted[n-1]};
}
/** Informational comparison, never a pass/fail timing gate. */
export function compareReports(baseline,current){
  if(baseline?.version!==1||current?.version!==1)throw Error("Unsupported benchmark report");
  const keys=["node","v8","os","release","arch","cpu","logicalCPUs","totalMemoryBytes","jsdom"];
  const comparable=keys.every(k=>baseline.environment[k]===current.environment[k])&&["samples","warmups","dom","bundle"].every(k=>baseline.configuration[k]===current.configuration[k]);
  const previous=new Map(baseline.results.map(r=>[r.name,r]));
  const sizes={};
  if(baseline.bundles?.length && current.bundles?.length &&
      baseline.configuration.bundle===current.configuration.bundle){
    sizes.bundleDeltaBytes={};
    for(const key of ["rawBytes","gzipBytes","brotliBytes"]){
      const total=report=>report.bundles.reduce((sum,file)=>sum+file[key],0);
      sizes.bundleDeltaBytes[key]=total(current)-total(baseline);
    }
  }
  return {sameReportedEnvironment:comparable,...sizes,measurements:current.results.flatMap(r=>{
    const old=previous.get(r.name);
    if(!old||old.operations!==r.operations||!Number.isFinite(old.ms.median)||old.ms.median<=0)return [];
    return [{name:r.name,baselineMedianMs:old.ms.median,currentMedianMs:r.ms.median,changePercent:(r.ms.median/old.ms.median-1)*100}];
  })};
}

/** Aggregate byte ceilings for the production Vite counter, across all JS chunks. */
export function checkCounterBudget(totals){
  const limits={rawBytes:6656,gzipBytes:2750,brotliBytes:2500};
  for(const [name,limit] of Object.entries(limits)){
    const size=totals[name];
    if(!Number.isSafeInteger(size)||size<=0)throw Error("Invalid counter size: "+name);
    if(size>limit)throw Error("Counter exceeds "+name+" budget ("+size+" > "+limit+")");
  }
}
