interface KeyedRange {
  start: Comment;
  end: Comment;
  index: () => number;
}
type Container = Element | DocumentFragment;

// Return positions in the new list whose previous indices form a longest
// increasing subsequence. New keys do not participate in the move count.
function stationary(rows: readonly (KeyedRange | undefined)[]): number[] {
  const tails: number[] = [];
  const previous: number[] = [];
  for (let i=0;i<rows.length;i++) {
    const row=rows[i];
    if (!row) continue;
    const old=row.index();
    let lo=0, hi=tails.length;
    if (hi && rows[tails[hi-1]]!.index()<old) lo=hi;
    while (lo<hi) {
      const mid=(lo+hi)>>>1;
      if (rows[tails[mid]]!.index()<old) lo=mid+1;
      else hi=mid;
    }
    previous[i]=lo ? tails[lo-1] : -1;
    tails[lo]=i;
  }
  let cursor=tails[tails.length-1];
  for (let i=tails.length-1;i>=0;i--) {
    tails[i]=cursor;
    cursor=previous[cursor];
  }
  return tails;
}

function move(parent:Container,row:KeyedRange,before:Node):void {
  if (row.end.nextSibling===before) return;
  const doc=row.start.ownerDocument;
  const active=doc.activeElement as HTMLElement | null;
  const fragment=doc.createDocumentFragment();
  let restore=false;
  let selection:[number,number,"forward"|"backward"|"none"] | undefined;
  let node:Node|null=row.start;
  while (node) {
    const next:Node|null=node.nextSibling;
    if (active && node.contains(active) && typeof active.focus==="function") {
      restore=true;
      if (active.localName==="input" || active.localName==="textarea") {
        const field=active as HTMLInputElement | HTMLTextAreaElement;
        if (field.selectionStart!=null && field.selectionEnd!=null)
          selection=[field.selectionStart,field.selectionEnd,field.selectionDirection??"none"];
      }
    }
    fragment.appendChild(node);
    if (node===row.end) break;
    node=next;
  }
  parent.insertBefore(fragment,before);
  // Do not override focus deliberately transferred by application handlers.
  if (restore && active?.isConnected && (!doc.activeElement || doc.activeElement===doc.body)) {
    active.focus({preventScroll:true});
    if (selection && doc.activeElement===active)
      (active as HTMLInputElement | HTMLTextAreaElement).setSelectionRange(...selection);
  }
}

/** @internal Shared by client mounts and hydration. Call before updating index signals. */
export function reconcileKeyedRanges<R extends KeyedRange>(
  parent:Container, end:Comment, rows:(R | undefined)[],
  create:(index:number,before:Node)=>R, discard:(row:R)=>void
):void {
  // A value-only refresh needs no move plan or DOM operations.
  if (rows.every((row,i)=>row?.index()===i)) return;
  const stable=stationary(rows);
  const added:R[]=[];
  let anchorIndex=0;
  const moved:number[]=[];
  try {
    for (let i=0;i<rows.length;i++) {
      if (stable[anchorIndex]===i) { anchorIndex++; continue; }
      if (rows[i]) { moved.push(i); continue; }
      // Insert new rows in source order directly before the next stationary row.
      const anchor=rows[stable[anchorIndex]]?.start??end;
      const row=create(i,anchor);
      rows[i]=row;
      added.push(row);
    }
  } catch (error) {
    const errors=[error];
    for (const row of added.reverse()) {
      try { discard(row); } catch (cleanup) { errors.push(cleanup); }
    }
    if (errors.length>1) throw new AggregateError(errors,"Keyed insertion and rollback failed");
    throw error;
  }
  for (let i=moved.length-1;i>=0;i--) {
    const index=moved[i];
    move(parent,rows[index]!,rows[index+1]?.start??end);
  }
}
