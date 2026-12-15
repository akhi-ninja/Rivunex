// This unchanged client runs before the upgrade, on the candidate and after rollback.
import {computed,effect,signal} from "@rivunex/core";

const field=document.querySelector("input");
const key="order.boxes";
const boxes=signal(Number(localStorage.getItem(key)??1));
const total=computed(()=>boxes()*12);
field.value=String(boxes());
field.addEventListener("input",()=>{
  if(field.validity.valid)boxes.set(field.valueAsNumber);
});
effect(()=>{
  localStorage.setItem(key,String(boxes()));
  document.querySelector("output").textContent="$"+total();
});
