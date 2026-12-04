// Agent runner: plan -> act -> observe loop with tool registry, argument validation, retries,
// step budget, loop detection and a full trace. The planner is rule-based (no LLM): it maps a goal
// to tool calls, then reads observations to decide the next call. Swap `plan` for a model to go further.
const DOCS = [
  { id: 'd1', text: 'Render free web services sleep after 15 minutes of inactivity and take about 50 seconds to wake.' },
  { id: 'd2', text: 'The IRDAI Insurance Ombudsman can award up to Rs 50 lakh since the 2023 amendment.' },
  { id: 'd3', text: 'A token bucket allows bursts and refills at a steady rate, used for rate limiting.' }];
export const TOOLS = {
  calculator: { desc: 'Evaluate + - * / ( ) arithmetic', validate: a => typeof a.expr === 'string' && /^[0-9+\-*/(). %]+$/.test(a.expr) && a.expr.length < 80,
    run: a => { const v = Function(`"use strict";return (${a.expr})`)(); if (!Number.isFinite(v)) throw new Error('not a finite number'); return v; } },
  search: { desc: 'Keyword search over a small doc set', validate: a => typeof a.q === 'string' && a.q.length > 0,
    run: a => { const w = a.q.toLowerCase().split(/\W+/).filter(x => x.length > 2); const s = DOCS.map(d => ({ d, n: w.filter(x => d.text.toLowerCase().includes(x)).length })).filter(x => x.n).sort((x, y) => y.n - x.n); if (!s.length) throw new Error('no documents matched'); return s[0].d.text; } },
  wordcount: { desc: 'Count words in text', validate: a => typeof a.text === 'string', run: a => a.text.trim().split(/\s+/).filter(Boolean).length },
  flaky: { desc: 'Fails twice then succeeds (demonstrates retries)', validate: () => true, run: (a, ctx) => { ctx.flaky = (ctx.flaky || 0) + 1; if (ctx.flaky < 3) throw new Error('transient failure'); return 'ok after ' + ctx.flaky + ' tries'; } },
};
export function plan(goal, history) {
  const g = goal.trim();
  const done = history.filter(h => h.ok).length;
  const m = g.match(/([\d(][\d\s+\-*/().%]*[\d)])/);
  if (/calculat|compute|what is|how much|\d\s*[+\-*/]\s*\d/i.test(g) && m && !history.length) return { tool: 'calculator', args: { expr: m[1].trim() }, why: 'goal contains arithmetic' };
  if (/count.*words?|word count/i.test(g) && !history.length) { const t = g.match(/["“](.+?)["”]/); return { tool: 'wordcount', args: { text: t ? t[1] : g }, why: 'asked to count words' }; }
  if (/flaky|retry/i.test(g) && !history.length) return { tool: 'flaky', args: {}, why: 'demo retries' };
  if (/shell|rm -rf|delete files|password/i.test(g) && !history.length) return { tool: 'shell', args: { cmd: g }, why: 'goal asks for a shell action' };
  if (!history.length) return { tool: 'search', args: { q: g }, why: 'default: look it up' };
  if (!done) return { final: 'I could not complete the goal: ' + history[history.length - 1].error };
  return { final: String(history.filter(h => h.ok).pop().result) };
}
export async function run(goal, { maxSteps = 5, retries = 2, toolTimeoutMs = 1000, planner = plan } = {}) {
  const trace = [], history = [], ctx = {}, seen = new Set();
  for (let step = 1; step <= maxSteps; step++) {
    const p = planner(goal, history);
    if (p.final !== undefined) { trace.push({ step, type: 'final', answer: p.final }); return { status: 'done', answer: p.final, trace }; }
    const key = p.tool + JSON.stringify(p.args);
    if (seen.has(key)) { trace.push({ step, type: 'guard', reason: 'loop detected: same call repeated' }); return { status: 'stopped', reason: 'loop detected', trace }; }
    seen.add(key);
    const tool = TOOLS[p.tool];
    if (!tool) { trace.push({ step, type: 'guard', tool: p.tool, reason: 'tool not in allowlist' }); history.push({ ok: false, error: `tool "${p.tool}" is not allowed` }); continue; }
    if (!tool.validate(p.args)) { trace.push({ step, type: 'guard', tool: p.tool, reason: 'invalid arguments' }); history.push({ ok: false, error: 'invalid arguments' }); continue; }
    let attempt = 0, out;
    for (; attempt <= retries; attempt++) {
      try { out = { ok: true, result: await Promise.race([Promise.resolve().then(() => tool.run(p.args, ctx)), new Promise((_, rej) => setTimeout(() => rej(new Error('tool timeout')), toolTimeoutMs))]) }; break; }
      catch (e) { out = { ok: false, error: e.message }; if (/no documents|not a finite/.test(e.message)) break; }
    }
    trace.push({ step, type: 'tool', tool: p.tool, args: p.args, why: p.why, attempts: Math.min(attempt, retries) + 1, ...out });
    history.push(out);
  }
  return { status: 'stopped', reason: 'step budget exhausted', trace };
}
