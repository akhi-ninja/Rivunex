import {createMigrationDemoHandler} from "../tools/migrate/src/hosted.mjs";

export const config={maxDuration:20};
const handle=createMigrationDemoHandler();
export async function POST(request){return handle(request);}
