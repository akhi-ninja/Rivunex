import {createHostedUXHandler} from "../website/ux-live.server.mjs";

export const config={maxDuration:60};
const handle=createHostedUXHandler();
export async function POST(request){
  return handle(request);
}
