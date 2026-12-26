# Knowledge retrieval, RAG and scoped agent memory

From the repository root, run:

```sh
npm ci --ignore-scripts
npm run build
node examples/knowledge-memory/demo.mjs
```

The example uses fictional returns and shipping documents, a deterministic local lexical index, a scripted model provider, and an explicit customer preference stored in a private temporary file. It reopens the file-backed adapter, performs RAG with validated source IDs, and runs an agent using the same approved knowledge plus relevant scoped memory. The metadata-only trace links retrieval, memory and model spans. No API key, external network or paid model calls are used. The temporary directory is deleted when the demo exits.

The file adapter is a **single-process example** using a process-local lock and atomic file replacement. It is not a multi-worker or production persistence backend, does not provide encryption, and does not guarantee crash durability. Use a trusted private directory; do not expose files via HTTP. A real deployment must implement atomic per-scope compare-and-swap in an authorized persistent store (for example a transactional database), plus data retention, access control and any required deletion/encryption policies. Memory is explicitly written by trusted application code, never automatically learned by the model.

The built-in knowledge index is lexical, not an embedding model. You may adapt a vector search service through the `KnowledgeRetriever` interface, with your own access control, costs and provider configuration. Source IDs are validated against supplied records, not factual support for each generated claim.
