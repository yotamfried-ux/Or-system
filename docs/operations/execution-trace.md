# Execution trace (Engineering OS EXECUTION-TRACE records)

Records routing/delegation decisions that materially change execution, per `Engineering-OS/capability-registry/EXECUTION-FAST-PATH.json` (`trace_rule`). Append one row per decision.

| Date | Task | Entry point | Route key | Trigger | Candidates | Selected | Cost class | Parallelizable | Delegated | Reason | Verification |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-01 | Backend V1 continuation (B/E/A series) | EXECUTION-FAST-PATH.json | deterministic_repo_work + claude_specialists | 3+ bounded workstreams | local LLM worker (Ollama), hosted Sonnet/Haiku subagents, main session | Main session implements SQL serially; deterministic tools (RTK, grep, pgTAP, gitleaks) for search/verification; one separate hosted reviewer agent per significant change | none (tools) / included (reviewer) | Partly: SQL migrations share schema and timestamps | Reviewer only | No ready none/local worker on this host. Parallel SQL agents would collide on migration ordering and shared schema. Independent review passes the hosted ROI gate because it is the user-requested separation of builder and verifier. | pgTAP + HTTP integration on local Supabase; reviewer findings reconciled in PR |
