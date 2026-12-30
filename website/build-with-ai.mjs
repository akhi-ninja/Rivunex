import {element as e,text as t} from "@rivunex/runtime-server";

import {starter} from "../tools/create-rivunex/snapshot.mjs";

// A single paste carries the same tested starter even when a chat has no files.
const baseline=["package.json","tsconfig.json","vite.config.mjs","index.html","main.tsx"]
  .map(name=>name+"\n"+starter[name].trim()).join("\n\n");
const tag=(name,cls,children)=>e(name,{attrs:{class:cls}},children);
const link=(href,label,attrs={})=>e("a",{attrs:{href,...attrs}},[t(label)]);
const download=(name,label,cls)=>link("/"+name,label,{download:name,class:cls});
const snippet=(label,content)=>tag("div","snippet",[
  tag("div","snippet-header",[tag("span","snippet-label",[t(label)])]),
  e("pre",{},[e("code",{},[t(content)])])
]);
const select=(id,label,items)=>tag("div","ai-field",[
  e("label",{attrs:{for:id}},[t(label)]),
  e("select",{attrs:{id}},items.map(([value,name])=>e("option",{attrs:{value}},[t(name)])))
]);
const assistants=[
  ["codex","Codex"],["claude","Claude Code"],["chatgpt","ChatGPT"],["cursor","Cursor"],["copilot","GitHub Copilot"]
];
const tasks=[
  ["Bookings","Build a workshop booking page with four sample sessions. Show remaining seats and let me book or cancel a seat. Disable booking when a session fills up."],
  ["Inventory","Build an inventory dashboard with five sample items. Add search, a low-stock filter and quantity controls. Prevent negative quantities and keep totals current."],
  ["Pet lookup","Build a pet registry lookup with three fictional pets. Show sample IDs, a labeled search field, a result with name and species, a helpful no-match message and a Clear button."]
];

function promptBuilder(){
  return e("section",{attrs:{id:"ai-builder","aria-labelledby":"ai-builder-title"}},[
    e("h2",{attrs:{id:"ai-builder-title"}},[t("Write your first request")]),
    e("p",{attrs:{id:"ai-fallback"}},[
      t("Open your project in Codex, Claude Code, Cursor or GitHub Copilot and ask it to read the Rivunex instructions. In ChatGPT, add the framework guide and the relevant files first. Try this request in your assistant.")
    ]),
    e("pre",{attrs:{id:"ai-baseline",hidden:true}},[t(baseline)]),
    tag("div","ai-workspace",[
      e("div",{attrs:{id:"ai-controls",hidden:true}},[
        tag("div","ai-fields",[
          select("ai-assistant","Coding assistant",assistants),
          select("ai-project","Project",[
            ["empty","Empty folder"],["starter","AI starter"],["existing","Existing Rivunex app"]
          ])
        ]),
        tag("div","ai-field",[
          e("label",{attrs:{for:"ai-task"}},[t("What should your app do?")]),
          e("textarea",{attrs:{id:"ai-task",rows:5,placeholder:"Describe the behavior you want to build."}},[t(tasks[0][1])])
        ]),
        e("div",{attrs:{class:"ai-examples",role:"group","aria-label":"Example requests"}},[
          t("Try"),
          ...tasks.map(([label,task])=>e("button",{attrs:{type:"button","data-example":task}},[t(label)]))
        ])
      ]),
      tag("div","ai-result",[
        tag("div","ai-result-heading",[
          e("label",{attrs:{for:"ai-prompt"}},[t("Your prompt")]),
          e("button",{attrs:{id:"ai-copy",class:"primary",type:"button",hidden:true}},[t("Copy prompt")])
        ]),
        e("textarea",{attrs:{id:"ai-prompt",readonly:true,rows:8,spellcheck:"false",placeholder:"Describe the task to prepare a prompt."}},[
          t("Use the project’s Rivunex instructions. "+tasks[0][1]+" Test booking a full session and report the checks you ran.")
        ]),
        e("p",{attrs:{id:"ai-status",role:"status"}}),
        e("div",{attrs:{id:"ai-context",hidden:true}},[
          download("rivunex-context.md","Get the ChatGPT guide")
        ])
      ])
    ]),
    tag("p","notice",[t("This page prepares text in your browser. It makes no model requests and needs no API key.")])
  ]);
}

function projectMemory(){
  return e("section",{attrs:{id:"ai-memory","aria-labelledby":"ai-memory-title"}},[
    tag("p","eyebrow",[t("Project memory")]),
    e("h2",{attrs:{id:"ai-memory-title"}},[t("Pick up a task in another assistant")]),
    e("p",{},[t("Suppose you built the workshop page in Claude Code. Save the booking rule and your next test in the AI starter, then open the same project in another tool.")]),
    tag("div","ai-workspace",[
      tag("div","ai-notes",[
        e("h3",{},[t("1. Save two notes")]),
        snippet("AI starter terminal",[
          'npm run memory -- add decision "Each member can book a workshop only once."',
          'npm run memory -- add next "Test that a duplicate workshop booking leaves the seat count unchanged."',
          'npm run memory -- show'
        ].join("\n")),
        e("p",{},[t("The CLI saves selected notes in "),e("code",{},[t(".rivunex/memory.md")]),t(". The new starter excludes this file from Git. Rivunex never imports chat history or changes an assistant’s account memory.")])
      ]),
      tag("div","ai-handoff",[
        e("h3",{},[t("2. Resume the work")]),
        e("div",{attrs:{id:"ai-memory-controls",hidden:true}},[
          select("ai-memory-tool","Continue in",assistants)
        ]),
        e("p",{attrs:{id:"ai-memory-help"}},[t("Ask a workspace assistant to read the local file. For ChatGPT, run npm run --silent memory -- export and paste only the notes you want to share.")]),
        tag("div","ai-result",[
          tag("div","ai-result-heading",[
            e("label",{attrs:{for:"ai-memory-prompt"}},[t("Startup prompt")]),
            e("button",{attrs:{id:"ai-memory-copy",class:"primary",type:"button",hidden:true}},[t("Copy startup prompt")])
          ]),
          e("textarea",{attrs:{id:"ai-memory-prompt",readonly:true,rows:8,spellcheck:"false"}},[
            t("Review the project notes and current booking code. Add the duplicate booking test and verify that the seat count stays unchanged. Report what you tested.")
          ]),
          e("p",{attrs:{id:"ai-memory-status",role:"status"}})
        ])
      ])
    ]),
    tag("p","notice",[t("An assistant that reads your notes may send them to its provider. Keep credentials and private data out. This demo only prepares prompts.")]),
    e("details",{},[
      e("summary",{},[t("Search, share, update or remove notes")]),
      tag("div","ai-commands",[
        snippet("Find workshop notes",'npm run memory -- search "workshop"'),
        snippet("Prepare a prompt for your next session","npm run --silent memory -- handoff claude\nnpm run --silent memory -- handoff chatgpt workshop"),
        e("p",{},[t("Choose codex, claude, chatgpt, cursor or copilot. Add a keyword to include only matching notes. Review the output and paste it into the next chat.")]),
        snippet("Print Markdown for review","npm run --silent memory -- export"),
        e("p",{},[t("To update a note, use "),e("code",{},[t('npm run memory -- replace <id> "Revised text"')]),t(". To remove a local entry, copy its ID from "),e("code",{},[t("npm run memory -- show")]),t(" and replace "),e("code",{},[t("<id>")]),t(" in "),e("code",{},[t("npm run memory -- forget <id>")]),t(". Copies already shared with a provider remain separate.")]),
        snippet("Inspect an existing app from the CLI tools folder","node cli.mjs memory show --project ../my-app")
      ])
    ])
  ]);
}

export function buildWithAI(){
  return e("main",{attrs:{id:"content",class:"build-ai",tabindex:-1}},[
    tag("div","ai-intro",[
      tag("div","ai-start",[
        tag("p","eyebrow",[t("Rivunex Web 1.0.0")]),
        e("h1",{},[t("Build with "),tag("span","accent",[t("AI")])]),
        tag("p","lead",[t("Start with a single prompt, download a ready-to-run project or add Rivunex guidance to an existing app.")]),
        tag("div","actions",[
          download("rivunex-ai-starter.zip","Download AI starter","primary"),
          link("#ai-builder","Start with a prompt",{class:"secondary"}),
          link("#ai-memory","Project memory ↓")
        ])
      ]),
      tag("div","ai-quickstart",[
        e("h2",{},[t("Run the starter")]),
        e("p",{},[t("Extract the ZIP and open the folder containing package.json. Use Node.js 24 and npm.")]),
        snippet("Terminal","npm install\nnpm run verify\nnpm run dev"),
        e("p",{},[t("Open the local URL and try Increment and Reset. Then ask your assistant to replace the counter.")])
      ])
    ]),
    promptBuilder(),
    projectMemory(),
    tag("section","ai-info",[
      tag("div","ai-info-copy",[
        e("h2",{},[t("Keep instructions with your code")]),
        e("p",{},[t("The starter includes these instruction files and a Rivunex skill for Codex and Claude Code. Commit them with your app so your team can share the same conventions.")]),
        e("p",{},[t("In ChatGPT, add the guide to your Project and include the files you want to change. Leave out secrets and private data.")]),
        tag("div","ai-links",[
          download("rivunex-context.md","Download the ChatGPT guide"),
          download("llms.txt","Get the docs index (llms.txt)")
        ])
      ]),
      tag("dl","ai-files",[
        ...[["Codex","AGENTS.md"],["Claude Code","CLAUDE.md"],["Cursor",".cursor/rules/rivunex.mdc"],["GitHub Copilot",".github/copilot-instructions.md"]].map(([tool,file])=>
          e("div",{},[e("dt",{},[t(tool)]),e("dd",{},[e("code",{},[t(file)])])])
        )
      ])
    ]),
    e("section",{attrs:{id:"ai-existing",class:"ai-info"}},[
      tag("div","ai-info-copy",[
        e("h2",{},[t("Already using Rivunex?")]),
        e("p",{},[t("Extract the CLI tools and open the folder containing cli.mjs. Replace ../existing-app with your project path. Preview the files, then run the second command to add the instructions.")]),
        download("rivunex-ai-tools.zip","Download CLI tools","secondary")
      ]),
      tag("div","ai-commands",[
        snippet("Preview changes","node cli.mjs --init-ai ../existing-app --dry-run"),
        snippet("Add project instructions","node cli.mjs --init-ai ../existing-app"),
        snippet("Or create a new app","node cli.mjs my-app --ai")
      ])
    ]),
    tag("section","ai-info",[
      tag("div","ai-info-copy",[
        e("h2",{},[t("Connect the local docs server")]),
        e("p",{},[t("If your assistant supports Model Context Protocol (MCP) over stdio, it can look up bundled Rivunex examples and API guidance as you work.")]),
        e("p",{},[t("In your assistant’s MCP settings, use "),e("code",{},[t("node")]),t(" as the command and the absolute path to the starter’s "),e("code",{},[t("tools/mcp.mjs")]),t(" as its argument. The assistant starts the server.")]),
        e("p",{},[t("Try asking “Look up Rivunex form examples and use the search pattern to add a pet lookup field.”")]),
        e("p",{},[t("To allow read-only lookup of project notes, add "),e("code",{},[t("--memory")]),t(" and the app’s absolute path to the server arguments. Enable this only for an assistant you trust with those notes.")])
      ]),
      tag("div","ai-commands",[
        snippet("From the starter folder","node tools/mcp.mjs"),
        snippet("From the CLI tools folder","node cli.mjs --mcp"),
        snippet("Optional memory access from the starter","node tools/mcp.mjs --memory /absolute/path/to/app")
      ])
    ])
  ]);
}
