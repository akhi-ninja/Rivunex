// All sessions take place on the same day in New York (EDT, UTC-4).
export const sessions = [
  ["signals","09:00","10:00","Core","How signals update a page","Maya Reed","Trace a button click from a signal write to a single text update. Learn where batching helps and when to dispose an effect."],
  ["design","10:15","11:00","Design","Accessible forms that feel effortless","Noah Kim","Build a sign-up form with clear error messages, keyboard navigation and focus that stays where the user needs it."],
  ["stream","11:15","12:00","Server","From first byte to interaction","Iris Chen","Stream a product page, inspect its server markers and diagnose a mismatch without exposing user data."],
  ["offline","13:00","14:00","Core","An offline-first shopping list","Leo Grant","Queue edits on a disconnected device, synchronize on reconnect and let the user resolve conflicting changes."],
  ["layout","14:15","15:00","Design","Designing for slow connections","Ava Shah","Make loading, empty and retry states part of the design. Test how the interface behaves when a request arrives late."],
  ["deploy","15:15","16:00","Server","Shipping a fullstack app","Sam Ortiz","Run the same route module in a Fetch environment and on Node. Check streaming responses, cookies and request cancellation."]
].map(([id,start,end,track,title,speaker,description])=>({id,start,end,track,title,speaker,description}));

export function calendar(ids) {
  const selected=sessions.filter(s=>ids.includes(s.id));
  if(!selected.length || selected.length!==ids.length)return null;
  const stamp=time=>"20270514T"+String(Number(time.slice(0,2))+4).padStart(2,"0")+time.slice(3)+"00Z";
  const lines=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Rivunex//Summit demo//EN"];
  for(const item of selected)lines.push("BEGIN:VEVENT","UID:"+item.id+"-20270514@rivunex.example",
    "DTSTAMP:20261214T000000Z","DTSTART:"+stamp(item.start),"DTEND:"+stamp(item.end),
    "SUMMARY:[Demo] "+item.title,"LOCATION:Online","END:VEVENT");
  return [...lines,"END:VCALENDAR",""].join("\r\n");
}
