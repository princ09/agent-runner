# Agent runner

An agent loop with guardrails and a visible trace. Node backend plus a static trace viewer.

- **Live demo:** https://princ09.github.io/agent-runner/ (pick "Live API" to use the Render backend)
- **API:** https://agent-runner-REPLACE.onrender.com/health

## What it does
- Loop: plan, call a tool, observe, repeat until a final answer.
- Guardrails: tool allowlist, argument validation (the calculator accepts digits and operators only), per-tool timeout, retries with attempt counts, loop detection (same call twice stops the run), step budget.
- Trace: every step with tool, arguments, reason, attempts, result or error.
- Tools: calculator, keyword search over a tiny doc set, word count, and a deliberately flaky tool that shows retries.

## API
- `POST /run` `{goal}` returns `{status, answer, trace}`; `GET /tools`

## Run
    npm test
    npm start

## Honest limits
- The planner is a set of rules, not a language model. It handles the goal types in the demo buttons and falls back to keyword search. It is not a general assistant.
- The doc set for search has three sentences. State is not kept between runs.
- Server is shared, resets on restart, and Render free sleeps when idle (about 50 s to wake). No auto-deploy.
