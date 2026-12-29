export const examples={
  counter:{label:"Counter",source:`import { useState } from "react";

export default function App() {
  const [count, setCount] = useState(0);

  return (
    <main className="dashboard">
      <h1>Counter</h1>
      <p role="status">Count: {count}</p>
      <button type="button" onClick={() => setCount(n => n + 1)}>Increment</button>
      <button type="button" onClick={() => setCount(0)}>Reset</button>
    </main>
  );
}
`},
  project:{label:"Project review",source:`import { useState } from "react";

export default function App() {
  const [reviewed, setReviewed] = useState(false);
  const [pending, setPending] = useState(8);

  return (
    <main className="workspace">
      <h1>Project workspace</h1>
      <p>Pending reviews: {pending}</p>
      <p role="status">{reviewed ? "Reviewed" : "Needs review"}</p>
      <button type="button" disabled={reviewed} onClick={() => setReviewed(true)}>Approve project</button>
      <button type="button" disabled={pending === 0} onClick={() => setPending(n => n - 1)}>Resolve one review</button>
    </main>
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
