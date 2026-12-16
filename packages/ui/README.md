# @rivunex/ui

> **Experimental workspace.** This package is outside the [web 1.0 release](https://rivunex-akhininjas-projects.vercel.app/docs/releases/). See the [guide](https://rivunex-akhininjas-projects.vercel.app/docs/components/) for context.

Experimental platform-neutral component contracts with explicit DOM and SSR implementations. This is a foundation for future native adapters, not a native UI runtime. The root exports types, light/dark color tokens and createUI(backend). Import actual components from @rivunex/ui/dom or @rivunex/ui/server. Components produce existing Rivunex mount instructions; no virtual DOM, React dependency or runtime CSS-in-JS.

```ts
import {Button,Text,Stack,Theme} from "@rivunex/ui/dom";
import "@rivunex/ui/theme.css";
const view=Theme({mode:"light",children:[Stack({gap:"md",children:[
  Text({value:"Welcome",variant:"heading",level:1}),
  Button({label:"Continue",onPress:()=>console.log("continue")})
]})]});
```

Text, Button, Input, Stack, Container, Card and Theme are supported. Reactive values are explicit reader functions. Input is controlled by its caller; supply a stable unique ID per field and update the value in onChange. Use meaningful labels and error messages. Native HTML controls, visible focus styles, minimum control heights, label association and polite error live regions provide accessibility defaults, not WCAG certification. Include the CSS explicitly; for SSR serve it as a separate stylesheet. Theme tokens and CSS palettes are predefined, not arbitrary runtime token injection. SSR emits markup only, not interactive events; no hydration adapter is included yet. Layout is CSS flexbox with an opt-in wrapping stack; native layout, advanced breakpoints, dialogs, menus, selects and comprehensive form validation remain future work. The DOM and SSR adapters share markup construction; native backends may implement the neutral contract independently.
