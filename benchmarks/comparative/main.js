import {adapter} from "@benchmark-adapter";
const rows=Array.from({length:1000},(_,id)=>({id,label:"Row "+id}));
const root=document.querySelector("#root");
const check=(condition,message)=>{if(!condition)throw Error(message);};
window.benchmark=async function(workload){
 let app,elapsed;
 try{
  if(workload==="mount"){
   const start=performance.now();
   app=await adapter.mount(root,rows,0);
   elapsed=performance.now()-start;
  }else{
   app=await adapter.mount(root,rows,0);
   const first=root.querySelector("li");
   const start=performance.now();
   if(workload==="text"){
    for(let i=1;i<=100;i++)await app.update(rows,i);
   }else if(workload==="reverse"){
    await app.update([...rows].reverse(),0);
   }else throw Error("Unknown workload");
   elapsed=performance.now()-start;
   if(workload==="reverse")check(root.querySelectorAll("li")[999]===first,"Keyed node identity lost");
  }
  const list=root.querySelectorAll("li");
  check(list.length===1000,"Incorrect row count");
  check(list[0].textContent===(workload==="reverse"?"Row 999":"Row 0"),"Incorrect first row");
  check(list[999].textContent===(workload==="reverse"?"Row 0":"Row 999"),"Incorrect last row");
  check(root.querySelector("p").textContent===String(workload==="text"?100:0),"Incorrect counter");
  return elapsed;
 }finally{
  await app?.dispose();
  check(root.childNodes.length===0,"Incomplete disposal");
 }
};
