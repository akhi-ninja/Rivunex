import {element as e,text as t} from "@rivunex/runtime-server";

// Brand marks sourced from the products' own public sites or deployments.
// Showcase the ecosystem without claiming that an entire product runs exclusively on Rivunex.
const projects=[
  {name:"MYC.dev",url:"https://myc.dev/",mark:"myc.jpg",width:640,height:255,wordmark:true,description:"AI app builder · Platinum sponsor",className:"myc"},
  {name:"KennelKart",url:"https://www.kennelkart.com/",mark:"kennelkart.svg",width:42,height:42,description:"Animal shelter management",className:"kennelkart"},
  {name:"HeyOven",url:"https://www.heyoven.com/",mark:"heyoven.svg",width:64,height:64,description:"AI cooking and recipes",className:"heyoven"},
  {name:"Chipped Monkey",url:"https://chippedmonkey.com/",mark:"chipped-monkey.png",width:384,height:180,wordmark:true,description:"Pet identification & recovery",className:"chipped-monkey"}
];
export const showcaseAssets=projects.map(({mark})=>["brands/"+mark,mark.endsWith(".svg")?"image/svg+xml":mark.endsWith(".jpg")?"image/jpeg":"image/png"]);

export function showcase(){
  return e("section",{attrs:{class:"showcase","aria-labelledby":"showcase-title"}},[
    e("h2",{attrs:{id:"showcase-title"}},[t("Who uses Rivunex?")]),
    e("ul",{attrs:{class:"showcase-grid"}},projects.map(project=>e("li",{},[
      e("a",{attrs:{href:project.url,class:"showcase-card",referrerpolicy:"no-referrer"}},[
        e("span",{attrs:{class:"showcase-logo showcase-"+project.className}},[
          e("img",{attrs:{src:"/brands/"+project.mark,alt:project.wordmark?project.name:"",width:project.width,height:project.height,loading:"lazy",decoding:"async"}}),
          ...(project.wordmark?[]:[e("span",{attrs:{class:"showcase-name"}},[t(project.name)])])
        ]),
        e("span",{attrs:{class:"showcase-description"}},[t(project.description)])
      ])
    ])))
  ]);
}
