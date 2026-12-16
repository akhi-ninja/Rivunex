# @rivunex/a11y

> **Experimental workspace.** This package is outside the [web 1.0 release](https://rivunex-akhininjas-projects.vercel.app/docs/releases/). See the [guide](https://rivunex-akhininjas-projects.vercel.app/docs/accessibility/) for context.

Optional preliminary accessibility audit utilities. auditDOM accepts an existing Document or Element; it does not load URLs, execute scripts or require a DOM implementation at runtime. Checks missing alt attributes, heuristic control names, broken ARIA references, selected boolean ARIA values, duplicate IDs, heading order, positive tabindex and custom control focus. Findings contain rule IDs, severity, related WCAG criterion numbers, location and remediation. WCAG references indicate related criteria, not definitive conformance failures. Reviews require human judgment. No complete accessible-name calculation, CSS visibility or layout evaluation, shadow DOM traversal, keyboard simulation, screen reader testing, full ARIA validation or WCAG certification.

```ts
import {auditDOM,assertAccessibility,contrast} from "@rivunex/a11y";
const result=auditDOM(document);
assertAccessibility(result); // optionally failOnReview:true
console.log(contrast("#174eb6","#ffffff"));
```

contrast computes WCAG relative luminance ratios for opaque six-digit RGB hex colors and compares unrounded ratios to normal/large AA and AAA text thresholds. It cannot infer actual rendered foreground/background, opacity, gradients or large-text eligibility.

Use auditSource from @rivunex/a11y/source for a build-time TSX audit combining existing compiler warnings with limited syntactic label and keyboard reviews. Dynamic props, component implementations and runtime output are not inferred. Keep this entry out of browser bundles; it imports the compiler and TypeScript. No automatic fixes, CI plugin, automated browser crawler or accessibility score. Use assertAccessibility in project CI as a preliminary gate alongside established accessibility testing and manual review. Findings and diagnostic locations may disclose source names; review before sharing externally.
