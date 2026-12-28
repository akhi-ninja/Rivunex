import assert from "node:assert/strict";
import {test} from "node:test";
import * as internal from "@rivunex/agents";
import * as server from "@rivunex/ai/server";
import * as client from "@rivunex/ai";
import * as reactive from "@rivunex/ai/reactive";

test("private agent workspace is the same runtime as the public server-only API",()=>{
  const names=["AgentError","defineTool","createAgent","aiPlanner","createWorkflow","createAgentContextLoader"] as const;
  assert.deepEqual(Object.keys(internal).sort(),[...names].sort());
  for(const name of names){
    assert.equal(internal[name],server[name]);
    assert.equal(Object.hasOwn(client,name),false);
    assert.equal(Object.hasOwn(reactive,name),false);
  }
});
