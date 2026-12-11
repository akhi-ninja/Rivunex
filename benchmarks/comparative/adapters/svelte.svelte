<script>
 let {initialRows,initialCount}=$props();
 let rows=$state.raw(initialRows),count=$state(initialCount);
 export function update(nextRows,nextCount){rows=nextRows;count=nextCount;}
</script>
<section><p>{count}</p><ul>{#each rows as row (row.id)}<li>{row.label}</li>{/each}</ul></section>
