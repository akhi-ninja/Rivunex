import {parseUXDocument,type UXDocument,type UXTheme} from "@rivunex/ux";
const light:UXTheme={background:"#edf2f8",surface:"#ffffff",text:"#172033",muted:"#475569",accent:"#5b35b5",onAccent:"#ffffff",radius:"medium",density:"comfortable"};
const dark:UXTheme={background:"#101524",surface:"#1c2436",text:"#f3f4fa",muted:"#c0c8d9",accent:"#c4a7ff",onAccent:"#20133b",radius:"medium",density:"comfortable"};
export const examples=[
  {label:"Project dashboard",prompt:"Create a project management dashboard"},
  {label:"Product landing page",prompt:"Create a landing page for a developer platform"},
  {label:"Customer intake",prompt:"Create a customer intake form"}
] as const;
/** Deliberately scripted. No arbitrary AI generation, credentials, or network traffic. */
export function demoDesign(brief:string,previous?:UXDocument):UXDocument{
  const command=brief.toLowerCase();
  const theme=command.includes("dark")?dark:command.includes("light")?light:previous?.theme??light;
  const density=command.includes("compact")?"compact":command.includes("comfortable")?"comfortable":theme.density;
  const reskin={...theme,density};
  const intake=/\b(?:intake|forms?)\b/.test(command),dashboard=/\bdashboards?\b/.test(command);
  const landing=!dashboard&&/\b(?:landing|product|platform)\b/.test(command);
  if(previous&&!dashboard&&!landing&&!intake)return parseUXDocument({...previous,theme:reskin});
  if(intake)return parseUXDocument({
    version:1,title:"Customer intake",subtitle:"Help us understand your needs. This is a sample experience.",theme:reskin,sections:[
      {kind:"hero",heading:"Tell us about your business",body:"Start with your contact information and business details. A specialist can follow up after your submission.",action:""},
      {kind:"form",heading:"Your information",fields:[{label:"Business name",type:"text",placeholder:"Example Company"},{label:"Work email",type:"email",placeholder:"name@example.test"},{label:"Team size",type:"number",placeholder:"10"},{label:"How can we help?",type:"textarea",placeholder:"Describe your requirements"}],action:"Submit request"},
      {kind:"text",heading:"What happens next",body:"A team member reviews the request and provides next steps. This prototype does not collect or submit information."}
    ]});
  if(landing)return parseUXDocument({
    version:1,title:"Build better experiences",subtitle:"A developer platform concept",theme:reskin,sections:[
      {kind:"hero",heading:"From idea to production",body:"Design responsive applications with reusable components, intuitive workflows and a clear developer experience.",action:"Get started"},
      {kind:"cards",heading:"Everything you need",items:[{title:"Design",body:"Turn requirements into a consistent layout.",action:"Explore design"},{title:"Develop",body:"Use reusable components and clear source code.",action:"Explore tools"},{title:"Deploy",body:"Ship your own application on your terms.",action:"View options"}]},
      {kind:"text",heading:"Own your work",body:"The prototype is editable source. Connect your application integrations and business logic when you are ready."}
    ]});
  return parseUXDocument({
    version:1,title:"Project management",subtitle:"Team workspace · illustrative data",theme:reskin,sections:[
      {kind:"metrics",heading:"Project overview",items:[{label:"Active projects",value:"24",detail:"8 awaiting review"},{label:"Tasks completed",value:"125",detail:"This month"},{label:"Milestones due",value:"12",detail:"Next 30 days"}]},
      {kind:"table",heading:"Project queue",columns:["Project","Workstream","Status"],rows:[["Website redesign","Design","Review"],["Mobile app launch","Development","In progress"],["Customer portal","Planning","New"]]},
      {kind:"cards",heading:"Next steps",items:[{title:"Review projects",body:"Check work in review and approve the next project.",action:"Review project"},{title:"Plan milestones",body:"Check upcoming deadlines and coordinate team updates.",action:"View milestones"}]}
    ]});
}
