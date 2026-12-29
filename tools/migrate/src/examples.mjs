export const examples={
  counter:{label:"Counter",source:`import { useState } from "react";

export default function App() {
  const [count, setCount] = useState(0);

  return (
    <section className="dashboard">
      <h4>Counter</h4>
      <p role="status">Count: {count}</p>
      <button type="button" onClick={() => setCount(n => n + 1)}>Increment</button>
      <button type="button" onClick={() => setCount(0)}>Reset</button>
    </section>
  );
}
`},
  project:{label:"Project review",source:`import { useState } from "react";

export default function App() {
  const [reviewed, setReviewed] = useState(false);
  const [pending, setPending] = useState(8);

  return (
    <section className="workspace">
      <h4>Project workspace</h4>
      <p>Pending reviews: {pending}</p>
      <p role="status">{reviewed ? "Reviewed" : "Needs review"}</p>
      <button type="button" disabled={reviewed} onClick={() => setReviewed(true)}>Approve project</button>
      <button type="button" disabled={pending === 0} onClick={() => setPending(n => n - 1)}>Resolve one review</button>
    </section>
  );
}
`},
  unsupported:{label:"Unsupported effect",source:`import { useState, useEffect } from "react";

export default function App() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    document.title = "Dashboard";
  }, []);
  return <main><h1>Dashboard</h1><p>{count}</p></main>;
}
`}
};


for(const [scenario,sample] of Object.entries(examples))Object.assign(sample,{framework:"React",scenario});
const counterTemplate=(bind,click)=>`
  <section class="dashboard">
    <h4>Counter</h4>
    <p role="status">Count: {{ count }}</p>
    <button type="button" ${click}="count = count + 1">Increment</button>
    <button type="button" ${click}="count = 0">Reset</button>
  </section>`;
const projectTemplate=(bind,click)=>`
  <section class="workspace">
    <h4>Project workspace</h4>
    <p>Pending reviews: {{ pending }}</p>
    <p role="status">{{ reviewed ? "Reviewed" : "Needs review" }}</p>
    <button type="button" ${bind}="reviewed" ${click}="reviewed = true">Approve project</button>
    <button type="button" ${bind}="pending === 0" ${click}="pending = pending - 1">Resolve one review</button>
  </section>`;
const vue=(state,template)=>'<script setup lang="ts">\nimport { ref } from "vue";\n'+state+'\n</script>\n<template>'+template+'\n</template>\n';
const angular=(state,template)=>'import { Component } from "@angular/core";\n\n@Component({\n  selector: "app-root",\n  standalone: true,\n  template: `'+template+'\n  `\n})\nexport class AppComponent {\n'+state+'\n}\n';
Object.assign(examples,{
  "vue-counter":{framework:"Vue",scenario:"counter",label:"Vue · Counter",source:vue("const count = ref(0);",counterTemplate(":disabled","@click"))},
  "vue-project":{framework:"Vue",scenario:"project",label:"Vue · Project review",source:vue("const reviewed = ref(false);\nconst pending = ref(8);",projectTemplate(":disabled","@click"))},
  "vue-unsupported":{framework:"Vue",scenario:"unsupported",label:"Vue · Unsupported list",source:vue("const count = ref(0);",'<main><h1>Dashboard</h1><p v-for="item in items">{{ item }}</p></main>')},
  "angular-counter":{framework:"Angular",scenario:"counter",label:"Angular · Counter",source:angular("  count = 0;",counterTemplate("[disabled]","(click)"))},
  "angular-project":{framework:"Angular",scenario:"project",label:"Angular · Project review",source:angular("  reviewed = false;\n  pending = 8;",projectTemplate("[disabled]","(click)"))},
  "angular-unsupported":{framework:"Angular",scenario:"unsupported",label:"Angular · Unsupported template",source:angular("  count = 0;",'<main><h1>Dashboard</h1><p *ngIf="count">Count: {{ count }}</p></main>')}
});
