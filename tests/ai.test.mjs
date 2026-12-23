/**
 * AI features without a network: the requests each provider gets (ai-client.js), their answers
 * read back, the errors in words, and the part-library side (ai-circuit.js): values set as the
 * inspector sets them, the catalogue for prompts and answers rendered as safe HTML.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInThisContext } from "node:vm";

globalThis.window = globalThis;
for (const f of ["tube-db.js", "sim-engine.js", "mcu-boards.js", "sim-lcd.js", "cad-components.js", "ai-client.js", "ai-circuit.js"]) runInThisContext(readFileSync(new URL("../" + f, import.meta.url), "utf8"), { filename: f });
const { AiClient: C, AiCircuit: A, CadLib } = globalThis;

const store = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
const reply = (status, body) => async () => ({ ok: status < 300, status, json: async () => body });
const pdf = { name: "EL84.pdf", mime: "application/pdf", data: "JVBERi0=" };

test("settings: defaults for every provider, kept and read back", () => {
  const s = store(), cfg = C.load(s);
  assert.equal(cfg.provider, "anthropic");
  assert.equal(cfg.models.anthropic, "claude-opus-5-6");
  assert.ok(!C.ready(cfg));
  cfg.provider = "gemini"; cfg.keys.gemini = "  AIza-x  "; cfg.models.openai = "gpt-6-luna";
  C.save(cfg, s);
  const back = C.load(s);
  assert.equal(back.provider, "gemini"); assert.equal(back.keys.gemini, "AIza-x"); assert.equal(back.models.openai, "gpt-6-luna");
  assert.ok(C.ready(back));
  assert.equal(C.load({ getItem: () => "not json" }).provider, "anthropic");
});

test("Claude: the browser header, the cached system prompt, a PDF as a document, fallbacks on Opus", () => {
  const { url, init } = C.build("anthropic", "claude-opus-5-6", "sk-ant-1", { system: "manual", messages: [{ role: "user", text: "hi", files: [pdf] }, { role: "assistant", text: "yes" }, { role: "user", text: "more" }] });
  const b = JSON.parse(init.body);
  assert.equal(url, "https://api.anthropic.com/v1/messages");
  assert.equal(init.headers["x-api-key"], "sk-ant-1");
  assert.equal(init.headers["anthropic-dangerous-direct-browser-access"], "true");
  assert.equal(init.headers["anthropic-beta"], "server-side-fallback-2026-07-01");
  assert.equal(b.fallbacks, "default");
  assert.deepEqual(b.system, [{ type: "text", text: "manual", cache_control: { type: "ephemeral" } }]);
  assert.deepEqual(b.messages[0].content[0], { type: "document", source: { type: "base64", media_type: "application/pdf", data: pdf.data } });
  assert.deepEqual(b.messages.map(m => m.role), ["user", "assistant", "user"]);
  assert.ok(!("temperature" in b));
  const h = JSON.parse(C.build("anthropic", "claude-haiku-5-5", "k", { messages: [{ role: "user", text: "x" }] }).init.body);
  assert.ok(!("fallbacks" in h) && !("system" in h));
});

test("ChatGPT: the Responses API, instructions, a PDF as an input file", () => {
  const { url, init } = C.build("openai", "gpt-6.1-sol", "sk-1", { system: "sys", messages: [{ role: "user", text: "read", files: [pdf] }, { role: "assistant", text: "ok" }] });
  const b = JSON.parse(init.body);
  assert.equal(url, "https://api.openai.com/v1/responses");
  assert.equal(init.headers.authorization, "Bearer sk-1");
  assert.equal(b.instructions, "sys");
  assert.deepEqual(b.input[0].content[0], { type: "input_file", filename: "EL84.pdf", file_data: "data:application/pdf;base64," + pdf.data });
  assert.deepEqual(b.input[1].content, [{ type: "output_text", text: "ok" }]);
});

test("Gemini: generateContent with the key in a header, the system instruction, a PDF inline", () => {
  const { url, init } = C.build("gemini", "gemini-3.1-pro-preview", "AIza", { system: "sys", messages: [{ role: "user", text: "q", files: [pdf] }, { role: "assistant", text: "a" }] });
  const b = JSON.parse(init.body);
  assert.equal(url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-pro-preview:generateContent");
  assert.equal(init.headers["x-goog-api-key"], "AIza");
  assert.deepEqual(b.systemInstruction, { parts: [{ text: "sys" }] });
  assert.deepEqual(b.contents.map(c => c.role), ["user", "model"]);
  assert.deepEqual(b.contents[0].parts[0], { inlineData: { mimeType: "application/pdf", data: pdf.data } });
});

test("answers read back from each provider; refusals and blocks become errors", async () => {
  const cfg = p => C.normalise({ provider: p, keys: { [p]: "k" } });
  assert.equal(await C.chat(cfg("anthropic"), { messages: [{ role: "user", text: "q" }] }, reply(200, { content: [{ type: "thinking", thinking: "" }, { type: "text", text: "Hello" }], stop_reason: "end_turn" })), "Hello");
  assert.equal(await C.chat(cfg("openai"), { messages: [{ role: "user", text: "q" }] }, reply(200, { status: "completed", output: [{ type: "reasoning" }, { type: "message", content: [{ type: "output_text", text: "Hi" }] }] })), "Hi");
  assert.equal(await C.chat(cfg("gemini"), { messages: [{ role: "user", text: "q" }] }, reply(200, { candidates: [{ content: { parts: [{ text: "x", thought: true }, { text: "Hey" }] }, finishReason: "STOP" }] })), "Hey");
  assert.match(await C.chat(cfg("anthropic"), { messages: [{ role: "user", text: "q" }] }, reply(200, { content: [{ type: "text", text: "long" }], stop_reason: "max_tokens" })), /cut short/);
  await assert.rejects(C.chat(cfg("anthropic"), { messages: [{ role: "user", text: "q" }] }, reply(200, { content: [], stop_reason: "refusal" })), /declined/);
  await assert.rejects(C.chat(cfg("gemini"), { messages: [{ role: "user", text: "q" }] }, reply(200, { promptFeedback: { blockReason: "SAFETY" } })), /blocked/);
});

test("streamed answers: each provider's events read as they come, cut and refused answers too", async () => {
  const cfg = p => C.normalise({ provider: p, keys: { [p]: "k" } });
  const sse = (events, split) => { const t = events.map(e => (e.event ? `event: ${e.event}\n` : "") + `data: ${JSON.stringify(e.data)}\n\n`).join("");
    const enc = new TextEncoder().encode(t), cuts = [0, split || 7, enc.length];   // split mid-event, as the network does
    return async (url, init) => { seen.push({ url, body: JSON.parse(init.body) }); let k = 0;
      return { ok: true, status: 200, headers: { get: () => "text/event-stream; charset=utf-8" }, body: { getReader: () => ({ read: async () => (k < 2 ? { done: false, value: enc.slice(cuts[k], cuts[++k]) } : { done: true }) }) } }; }; };
  const seen = [], partial = [];
  const a = [{ event: "message_start", data: { type: "message_start" } }, { data: { type: "content_block_delta", delta: { type: "text_delta", text: "Hel" } } },
    { data: { type: "content_block_delta", delta: { type: "text_delta", text: "lo" } } }, { data: { type: "message_delta", delta: { stop_reason: "end_turn" } } }, { data: { type: "message_stop" } }];
  assert.equal(await C.chat(cfg("anthropic"), { messages: [{ role: "user", text: "q" }], onText: t => partial.push(t) }, sse(a, 120)), "Hello");
  assert.equal(seen[0].body.stream, true);
  assert.equal(partial[partial.length - 1], "Hello");
  const cut = a.slice(0, 3).concat([{ data: { type: "message_delta", delta: { stop_reason: "max_tokens" } } }]);
  assert.match(await C.chat(cfg("anthropic"), { messages: [{ role: "user", text: "q" }] }, sse(cut)), /^Hello\n\n\(The answer was cut short/);
  await assert.rejects(C.chat(cfg("anthropic"), { messages: [{ role: "user", text: "q" }] }, sse([{ data: { type: "message_delta", delta: { stop_reason: "refusal" } } }])), /declined/);
  await assert.rejects(C.chat(cfg("anthropic"), { messages: [{ role: "user", text: "q" }] }, sse([{ data: { type: "error", error: { type: "overloaded_error", message: "Overloaded" } } }])), /Overloaded/);
  const o = [{ data: { type: "response.created" } }, { data: { type: "response.output_text.delta", delta: "Hi " } }, { data: { type: "response.output_text.delta", delta: "there" } }, { data: { type: "response.completed", response: { status: "completed" } } }];
  assert.equal(await C.chat(cfg("openai"), { messages: [{ role: "user", text: "q" }] }, sse(o)), "Hi there");
  assert.equal(seen[seen.length - 1].body.stream, true);
  const g = [{ data: { candidates: [{ content: { parts: [{ text: "x", thought: true }, { text: "He" }] } }] } }, { data: { candidates: [{ content: { parts: [{ text: "y" }] }, finishReason: "STOP" }] } }];
  assert.equal(await C.chat(cfg("gemini"), { messages: [{ role: "user", text: "q" }] }, sse(g)), "Hey");
  assert.match(seen[seen.length - 1].url, /:streamGenerateContent\?alt=sse$/);
  assert.equal(C.build("gemini", "m", "k", { messages: [{ role: "user", text: "q" }] }).url.endsWith(":generateContent"), true);
});

test("errors say what to do: no key, a refused key, an unknown model, rate limits, no network", async () => {
  const q = { messages: [{ role: "user", text: "q" }] };
  await assert.rejects(C.chat(C.normalise({}), q, reply(200, {})), /No Claude API key/);
  const cfg = C.normalise({ provider: "openai", keys: { openai: "bad" } });
  await assert.rejects(C.chat(cfg, q, reply(401, { error: { message: "Incorrect API key" } })), e => /refused the API key \(401\).*Incorrect API key/.test(e.message) && e.status === 401);
  await assert.rejects(C.chat(cfg, q, reply(404, { error: { message: "model not found" } })), /does not know this model/);
  await assert.rejects(C.chat(cfg, q, reply(429, {})), /rate-limiting/);
  await assert.rejects(C.chat(cfg, q, async () => { throw new TypeError("Failed to fetch"); }), /Could not reach ChatGPT/);
});

test("Load list: each provider's model list, chat models only", async () => {
  assert.deepEqual(await C.listModels("anthropic", "k", reply(200, { data: [{ id: "claude-opus-5-5" }, { id: "claude-haiku-5-5" }] })), ["claude-opus-5-5", "claude-haiku-5-5"]);
  assert.deepEqual(await C.listModels("openai", "k", reply(200, { data: [{ id: "gpt-6-luna" }, { id: "text-embedding-3" }, { id: "gpt-6-realtime" }, { id: "gpt-6.1-sol" }] })), ["gpt-6.1-sol", "gpt-6-luna"]);
  assert.deepEqual(await C.listModels("gemini", "k", reply(200, { models: [{ name: "models/gemini-3.8-flash", supportedGenerationMethods: ["generateContent"] }, { name: "models/embedding-001", supportedGenerationMethods: ["embedContent"] }] })), ["gemini-3.8-flash"]);
});

test("OpenAI-compatible: base URL, optional key, Chat Completions request and answers", async () => {
  const s = store();
  const cfg = C.load(s);
  cfg.provider = "compat"; cfg.baseUrl = " https://openrouter.ai/api/v1/ "; cfg.models.compat = "deepseek/deepseek-chat";
  C.save(cfg, s);
  const back = C.load(s);
  assert.equal(back.baseUrl, "https://openrouter.ai/api/v1");
  assert.ok(C.ready(back), "a base URL and a model are enough (a local server needs no key)");
  assert.equal(C.label(back), "OpenRouter · deepseek/deepseek-chat");
  assert.ok(!C.ready(C.normalise({ provider: "compat", baseUrl: "http://localhost:11434/v1" })), "no model yet");
  assert.equal(C.serviceName("http://192.168.1.5:8080/v1"), "192.168.1.5:8080");
  assert.ok(C.isLocal("http://localhost:11434/v1") && !C.isLocal("https://api.groq.com/openai/v1"));
  assert.equal(C.cleanBase("http://localhost:1234/v1/chat/completions"), "http://localhost:1234/v1");

  const img = { name: "a.png", mime: "image/png", data: "iVBO" };
  const { url, init } = C.build("compat", "m", "", { system: "sys", stream: true, messages: [{ role: "user", text: "q" }, { role: "assistant", text: "a" }, { role: "user", text: "look", files: [img, pdf] }] }, "http://localhost:11434/v1");
  const b = JSON.parse(init.body);
  assert.equal(url, "http://localhost:11434/v1/chat/completions");
  assert.ok(!("authorization" in init.headers), "no key, no header");
  assert.deepEqual(b.messages[0], { role: "system", content: "sys" });
  assert.equal(b.messages[1].content, "q", "plain text content without files");
  assert.equal(b.messages[2].content, "a");
  assert.deepEqual(b.messages[3].content[0], { type: "image_url", image_url: { url: "data:image/png;base64,iVBO" } });
  assert.equal(b.messages[3].content[1].type, "file");
  assert.equal(b.stream, true); assert.equal(b.max_tokens, 16000);
  assert.equal(C.build("compat", "m", "sk-or", { messages: [{ role: "user", text: "q" }] }, "https://openrouter.ai/api/v1").init.headers.authorization, "Bearer sk-or");

  const ok = C.normalise({ provider: "compat", baseUrl: "https://api.deepseek.com/v1", models: { compat: "deepseek-reasoner" } });
  const q = { messages: [{ role: "user", text: "q" }] };
  assert.equal(await C.chat(ok, q, reply(200, { choices: [{ message: { content: "<think>hmm</think>\nHello" }, finish_reason: "stop" }] })), "Hello", "thinking left out");
  assert.match(await C.chat(ok, q, reply(200, { choices: [{ message: { content: "long" }, finish_reason: "length" }] })), /cut short/);
  // streamed
  const enc = new TextEncoder().encode(["<thi", "nk>x</think>He", "llo"].map((t, i) => `data: ${JSON.stringify({ choices: [{ delta: { content: t }, finish_reason: i === 2 ? "stop" : null }] })}\n\n`).join("") + "data: [DONE]\n\n");
  const partial = [];
  const sse = async () => { let k = 0; return { ok: true, status: 200, headers: { get: () => "text/event-stream" }, body: { getReader: () => ({ read: async () => (k++ ? { done: true } : { done: false, value: enc }) }) } }; };
  assert.equal(await C.chat(ok, Object.assign({ onText: t => partial.push(t) }, q), sse), "Hello");
  assert.ok(partial.every(t => !/think/.test(t)), "the live text never shows the thinking");
  // a server that refuses stream / max_tokens gets one plain try
  const seen = [];
  const picky = async (u, i) => { const body = JSON.parse(i.body); seen.push(body); return body.stream ? { ok: false, status: 400, json: async () => ({ error: { message: "stream not supported" } }) } : { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "fine" } }] }) }; };
  assert.equal(await C.chat(ok, q, picky), "fine");
  assert.equal(seen.length, 2); assert.ok(!("max_tokens" in seen[1]) && !seen[1].stream);
  // a picture to a text-only model: the error says so
  const blind = async () => ({ ok: false, status: 400, json: async () => ({ error: { message: "image input not supported" } }) });
  await assert.rejects(C.chat(ok, { messages: [{ role: "user", text: "q", files: [img] }] }, blind), /may not read pictures or PDFs/);
  // no model, no base URL, unreachable local server
  await assert.rejects(C.chat(C.normalise({ provider: "compat" }), q, reply(200, {})), /No base URL/);
  await assert.rejects(C.chat(C.normalise({ provider: "compat", baseUrl: "http://localhost:11434/v1" }), q, reply(200, {})), /No model chosen/);
  const local = C.normalise({ provider: "compat", baseUrl: "http://localhost:11434/v1", models: { compat: "llama3.3" } });
  await assert.rejects(C.chat(local, q, async () => { throw new TypeError("Failed to fetch"); }), /OLLAMA_ORIGINS.*Enable CORS/);
  await assert.rejects(C.chat(local, q, reply(404, { error: { message: "model not found" } })), /Check the base URL/);
  // Load list
  let asked = null;
  assert.deepEqual(await C.listModels("compat", "", async (u, i) => { asked = { u, i }; return { ok: true, status: 200, json: async () => ({ data: [{ id: "qwen3" }, { id: "llama3.3" }] }) }; }, "http://localhost:11434/v1/"), ["llama3.3", "qwen3"]);
  assert.equal(asked.u, "http://localhost:11434/v1/models"); assert.deepEqual(asked.i.headers, {});
});

test("web search: each provider's tool, a whole answer with its sources, Claude's paused search resumed", async () => {
  const msg = [{ role: "user", text: "find NE5532" }];
  assert.deepEqual(JSON.parse(C.build("anthropic", "claude-opus-5-5", "k", { messages: msg, web: true }).init.body).tools, [{ type: "web_search_20260318", name: "web_search", max_uses: 5 }]);
  assert.equal(C.webTool("claude-haiku-4-5"), "web_search_20250305");
  assert.deepEqual(JSON.parse(C.build("openai", "gpt-6.1-sol", "k", { messages: msg, web: true }).init.body).tools, [{ type: "web_search" }]);
  assert.deepEqual(JSON.parse(C.build("gemini", "gemini-3.8-flash", "k", { messages: msg, web: true }).init.body).tools, [{ google_search: {} }]);
  assert.ok(!("tools" in JSON.parse(C.build("anthropic", "claude-opus-5-5", "k", { messages: msg }).init.body)));
  assert.ok(C.canWeb({ provider: "gemini" }) && !C.canWeb({ provider: "compat" }));
  // Claude pauses a long search once: the request goes again with what it had done, the answer is whole
  const bodies = [];
  const answers = [
    { stop_reason: "pause_turn", content: [{ type: "server_tool_use", id: "s1", name: "web_search", input: { query: "NE5532 datasheet" } },
      { type: "web_search_tool_result", tool_use_id: "s1", content: [{ type: "web_search_result", url: "https://www.ti.com/lit/ds/symlink/ne5532.pdf", title: "NE5532 datasheet" }] }, { type: "text", text: "{\"name\": " }] },
    { stop_reason: "end_turn", content: [{ type: "text", text: "\"NE5532\"}", citations: [{ type: "web_search_result_location", url: "https://example.com/ne5532.lib", title: "Model" }] }] }
  ];
  let got = null;
  const fetchFn = async (url, init) => { bodies.push(JSON.parse(init.body)); return { ok: true, status: 200, headers: { get: () => "application/json" }, json: async () => answers[bodies.length - 1] }; };
  const text = await C.chat({ provider: "anthropic", keys: { anthropic: "k" }, models: { anthropic: "claude-opus-5-5" } }, { messages: msg, web: true, onSources: s => { got = s; } }, fetchFn);
  assert.equal(text, '{"name": "NE5532"}');
  assert.equal(bodies.length, 2);
  assert.ok(!bodies[0].stream, "a search is not streamed");
  assert.equal(bodies[1].messages.at(-1).role, "assistant");
  assert.equal(bodies[1].messages.at(-1).content.length, 3);
  assert.deepEqual(got.map(s => s.url), ["https://www.ti.com/lit/ds/symlink/ne5532.pdf", "https://example.com/ne5532.lib"]);
  // ChatGPT's url citations; an OpenAI-compatible server is asked without a search and says so
  assert.deepEqual(C.sources("openai", { output: [{ type: "message", content: [{ type: "output_text", text: "x", annotations: [{ type: "url_citation", url: "https://a.org/p", title: "P" }, { type: "url_citation", url: "javascript:alert(1)" }] }] }] }), [{ url: "https://a.org/p", title: "P" }]);
  let none = 1;
  const cfg = { provider: "compat", baseUrl: "http://localhost:1234/v1", keys: {}, models: { compat: "m" } };
  const ccBody = [];
  await C.chat(cfg, { messages: msg, web: true, stream: false, onSources: s => { none = s; } }, async (u, init) => { ccBody.push(JSON.parse(init.body)); return { ok: true, status: 200, headers: { get: () => "application/json" }, json: async () => ({ choices: [{ message: { content: "ok" } }] }) }; });
  assert.equal(none, null);
  assert.ok(!("tools" in ccBody[0]));
});

test("extractJson: plain, fenced or wrapped in prose", () => {
  assert.deepEqual(C.extractJson('{"a":1}'), { a: 1 });
  assert.deepEqual(C.extractJson('Here:\n```json\n{"fixes":[]}\n```'), { fixes: [] });
  assert.deepEqual(C.extractJson('Sure! {"x": {"y": 2}} Hope it helps.'), { x: { y: 2 } });
  assert.throws(() => C.extractJson("no json here"), /JSON/);
});

const part = (type, params) => ({ id: "c1", type, x: 0, y: 0, rot: 0, label: "X1", params: Object.assign({}, CadLib.LIB[type].defaults, params) });

test("setValue: engineering values, ratings from their options, tubes by name, bad values refused", () => {
  const r = part("resistor");
  assert.equal(A.setValue(r, "r", "1.5k").value, 1500);
  assert.equal(A.setValue(r, "r", "2.2 MΩ").value, 2.2e6);
  assert.equal(A.setValue(r, "r", 470).value, 470);
  assert.equal(A.setValue(r, "w", "2").value, "2");
  assert.equal(A.setValue(r, "w", "2 W").value, "2");
  assert.equal(A.setValue(r, "w", "8").value, "10", "a rating between the listed ones: the next one up");
  assert.match(A.setValue(r, "w", "80").error, /no option/);
  assert.match(A.setValue(r, "w", "lots").error, /no option/);
  assert.match(A.setValue(r, "r", "abc").error, /not a number/);
  assert.match(A.setValue(r, "c", "1u").error, /not a value/);
  const c = part("electrolytic");
  assert.equal(A.setValue(c, "c", "47u").value, 47e-6);
  assert.ok(Math.abs(A.setValue(c, "c", "100µF").value - 100e-6) < 1e-12);
  const t = part("tube", { tube: "12AX7", connection: "triode" });
  assert.equal(A.setValue(t, "tube", "el84").value, "EL84");
  assert.equal(t.params.connection, "pentode");
  assert.match(A.setValue(t, "tube", "XYZ99").error, /no XYZ99/);
  const q = part("npn");
  assert.equal(A.setValue(q, "model", "2N3904").value, "2N3904");
});

test("OpenRouter: Claude's prompt is marked for the cache, other models' and servers' is plain text", () => {
  const sys = (model, base, more) => JSON.parse(C.build("compat", model, "k", { system: "manual", messages: [{ role: "user", text: "q" }], ...more }, base).init.body).messages[0].content;
  const or = "https://openrouter.ai/api/v1", marked = [{ type: "text", text: "manual", cache_control: { type: "ephemeral" } }];
  assert.deepEqual(sys("anthropic/claude-opus-5.6", or), marked);
  assert.deepEqual(sys("~anthropic/claude-sonnet-latest", or), marked);
  assert.equal(sys("deepseek/deepseek-chat", or), "manual");
  assert.equal(sys("anthropic/claude-opus-5.6", "https://example.com/v1"), "manual");
  assert.equal(sys("anthropic/claude-opus-5.6", or, { plain: true }), "manual");   // the retry after a refusal
});

test("the JSON of an answer: a bracket forgotten at its end is closed, a cut answer is still refused", () => {
  assert.deepEqual(C.extractJson('Here: {"a":{"b":[1,2]},"c":"x } \\" y"'  + "}"), { a: { b: [1, 2] }, c: 'x } " y' });
  assert.deepEqual(C.extractJson('{"model":{"text":"a{b","n":[{"k":1}],"notes":"done"}'), { model: { text: "a{b", n: [{ k: 1 }], notes: "done" } });
  assert.throws(() => C.extractJson('{"a":[1,2,"cut in the mid} '), /did not contain the JSON/);
  assert.throws(() => C.extractJson('{"parts":[{"k":1},{"k":2}'), /did not contain the JSON/);
  assert.throws(() => C.extractJson('{"a":{"k":1}, "b'), /did not contain the JSON/);
  assert.throws(() => C.extractJson('{"a":[1,2}'), /did not contain the JSON/);
});

test("OpenRouter: what it read out of a PDF is kept and sent back, so that it is not paid for twice", async () => {
  const read = [{ type: "file", file: { hash: "h1", name: "a.pdf", content: [{ type: "text", text: "page 1" }] } }], link = { type: "url_citation", url: "https://a.org" };
  const or = "https://openrouter.ai/api/v1", cfg = C.normalise({ provider: "compat", baseUrl: or, models: { compat: "deepseek/deepseek-chat" }, keys: { compat: "k" } }), pdf = { name: "a.pdf", mime: "application/pdf", data: "JVBERg==" };
  const sse = 'data: {"choices":[{"delta":{"content":"{}"}}]}\n\ndata: ' + JSON.stringify({ choices: [{ delta: { content: "", annotations: [link, ...read] }, finish_reason: "stop" }] }) + "\n\ndata: [DONE]\n\n";
  for (const res of [{ ok: true, status: 200, headers: { get: () => "text/event-stream" }, text: async () => sse }, { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "{}", annotations: [link, ...read] } }] }) }]) {
    let got = null;
    assert.equal(await C.chat(cfg, { messages: [{ role: "user", text: "q", files: [pdf] }], onRead: x => { got = x; } }, async () => res), "{}");
    assert.deepEqual(got, read);
  }
  const msgs = base => JSON.parse(C.build("compat", "m", "k", { messages: [{ role: "user", text: "q", files: [pdf] }, { role: "assistant", text: "{}", read }, { role: "user", text: "more" }] }, base).init.body).messages;
  assert.deepEqual(msgs(or)[1], { role: "assistant", content: "{}", annotations: read });
  assert.deepEqual(msgs("https://example.com/v1")[1], { role: "assistant", content: "{}" });
});

test("catalogue: every part type with pins and values; tubes and options listed", () => {
  const cat = A.catalogue();
  assert.match(cat, /^resistor: Resistor\. Pins 1 2\. Values: r \(Resistance, Ω\); w=/m);
  assert.match(cat, /^tube: Vacuum tube\. Pins A G K\. .*tube=<tube name>/m);
  assert.match(cat, /^rail: Power rail\. Pins 1\./m);
  assert.match(cat, /^pot: .*GND on pin 1 and the signal on pin 2/m);
  assert.ok(!/^frame:/m.test(cat));
  assert.match(A.tubeList(), /EL84 \(pentode/);
});

test("markdown: structure kept, HTML escaped, part designators linked", () => {
  const h = A.markdown("## Stage 1\n**VL1.1** biased by R3 <script>x</script>\n- R3 = `1.5k`\n- C2 couples\n\n| a | b |\n|---|---|\n| R30 | 2 |", ["R3", "VL1.1", "C2"]);
  assert.match(h, /<h4>Stage 1<\/h4>/);
  assert.match(h, /<b><a href="#" class="ai-ref" data-ref="VL1.1">VL1.1<\/a><\/b>/);
  assert.match(h, /&lt;script&gt;/);
  assert.ok(!/<script>/.test(h));
  assert.match(h, /<li><a [^>]*data-ref="R3">R3<\/a> = <code>1.5k<\/code><\/li>/);
  assert.match(h, /<td>R30<\/td>/);   // R30 is not R3
  assert.match(A.markdown("```\nx<y\n```"), /<pre>x&lt;y<\/pre>/);
});

test("markdown: a half-written table row never hangs (the answer is drawn while it is written)", () => {
  const t0 = Date.now();
  const html = globalThis.AiCircuit.markdown("Parts:\n| R1 | 100k\n| C1 | 22u |\n|---");
  assert.ok(Date.now() - t0 < 500);
  assert.match(html, /\| R1 \| 100k/);
});

test("catalogue: a part whose pins change with its model lists the pins of the others", () => {
  const cat = A.catalogue(), line = cat.split("\n").filter(l => /Pins with /.test(l));
  assert.ok(line.length > 3, `${line.length} parts`);
  // each list names pins the part really has with that option
  line.slice(0, 5).forEach(l => assert.match(l, /Pins with \w+=[^:]+: \S+/));
});
