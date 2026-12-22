// AI ▾: the settings dialog, the assistant's questions, Explain and Fix the checks, against
// stand-ins for the three providers (no network, no real key)
import { cad, check } from "./harness.mjs";

{
  await cad.bringToFront();
  const sent = [];
  const answer = (text, provider) => (provider === "openai" ? { status: "completed", output: [{ type: "message", content: [{ type: "output_text", text }] }] }
    : provider === "gemini" ? { candidates: [{ content: { parts: [{ text }] }, finishReason: "STOP" }] } : { content: [{ type: "text", text }], stop_reason: "end_turn" });
  const reply = provider => async route => {
    const body = JSON.parse(route.request().postData() || "{}");
    sent.push({ provider, url: route.request().url(), headers: route.request().headers(), body });
    const q = JSON.stringify(body);
    const text = /Reply with the single word/.test(q) ? "ready"
      : /Propose the value changes/.test(q) ? 'Here you are:\n```json\n{"summary": "VL2 runs past its anode rating: a larger cathode resistor lowers its current.", "fixes": [{"part": "R10", "field": "r", "value": "1.5k", "why": "back to the published bias"}, {"part": "R77", "field": "r", "value": "1k", "why": "no such part"}]}\n```'
        : "## Input stage\nVL1.1 amplifies; R3 sets its bias.\n- point one";
    await route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(answer(text, provider)) });
  };
  await cad.route("https://api.anthropic.com/**", reply("anthropic"));
  await cad.route("https://api.openai.com/**", reply("openai"));
  await cad.route("https://generativelanguage.googleapis.com/**", reply("gemini"));
  await cad.evaluate(() => { localStorage.removeItem("tubecad_ai"); TubeCAD.ai.render(); });

  // no key yet: the assistant says how to add one and asks nothing
  await cad.click("#btn-ai"); await cad.click("#menu-ai-explain");
  await cad.waitForSelector("#ai-log [data-settings]");
  check(!sent.length && await cad.evaluate(() => !document.getElementById("ai-pane").hidden), "AI ▾ → Explain without a key opens the AI tab with how to add one, and sends nothing");

  // settings: ChatGPT with a key, Test, Save
  await cad.click("#ai-log [data-settings]");
  check(await cad.evaluate(() => !document.getElementById("ai-modal").hidden && document.getElementById("ai-model").value === "claude-opus-5-5"), "AI settings opens on Claude with Opus 5.5");
  await cad.click('#ai-providers [data-p="openai"]');
  await cad.fill("#ai-key", "sk-test-openai");
  await cad.click("#btn-ai-test");
  await cad.waitForFunction(() => /answered: ready/.test(document.getElementById("ai-test-out").textContent));
  check(sent[0].url === "https://api.openai.com/v1/responses" && sent[0].headers.authorization === "Bearer sk-test-openai" && sent[0].body.model === "gpt-6.1-sol", "Test asks OpenAI with the key and the default model");
  await cad.click("#btn-ai-save");
  check(await cad.evaluate(() => document.getElementById("ai-modal").hidden && /ChatGPT · GPT-6.1 Sol/.test(document.getElementById("ai-who").textContent) && JSON.parse(localStorage.getItem("tubecad_ai")).keys.openai === "sk-test-openai"), "Save keeps the key in this browser and the tab shows ChatGPT · GPT-6.1 Sol");

  // a circuit with a problem: example 06 with VL2's cathode resistor far too small
  cad.once("dialog", d => d.accept().catch(() => {}));
  await cad.evaluate(() => TubeCAD.openExample(TubeCAD.EXAMPLES.find(x => /^06-/.test(x.file))));
  await cad.waitForFunction(() => TubeCAD.state.comps.some(k => k.label === "VL2"));
  await cad.evaluate(() => { const c = TubeCAD.state.comps.find(k => k.label === "R10"); c.params.r = 330; TubeCAD.commit(); });
  await cad.waitForFunction(() => !TubeCAD.state.sim.busy && TubeCAD.circuitIssues().some(i => /VL2/.test(i)), null, { timeout: 60000 });
  const before = await cad.evaluate(() => TubeCAD.circuitIssues().length);

  // a question: the circuit goes with it, the manual goes as the instructions
  sent.length = 0;
  await cad.fill("#ai-input", "Why is VL2 hot?");
  await cad.press("#ai-input", "Enter");
  await cad.waitForSelector(".ai-msg.answer");
  const q = sent[0].body, qText = q.input[q.input.length - 1].content[0].text;
  check(/R10 Resistor \[resistance 330Ω/.test(qText) && /VL2 Vacuum tube/.test(qText) && /Checks.*\n- .*VL2/s.test(qText) && /Question: Why is VL2 hot\?/.test(qText), "a question goes with the circuit: parts, values, nets and the Checks");
  check(/## /.test(q.instructions) && q.instructions.length > 20000, `and the manual as the model's instructions (${q.instructions.length} characters)`);
  const ans = await cad.evaluate(() => document.querySelector(".ai-msg.answer").innerHTML);
  check(/<h4>Input stage<\/h4>/.test(ans) && /data-ref="VL1.1"/.test(ans) && /<li>point one<\/li>/.test(ans), "the answer is formatted and its part designators are links");
  await cad.click('.ai-msg.answer [data-ref="R3"]');
  check(await cad.evaluate(() => [...TubeCAD.state.sel.comps].map(id => TubeCAD.state.comps.find(c => c.id === id).label).join() === "R3"), "clicking a designator selects that part");

  // Fix the checks: a card with Apply; applying re-simulates and the Checks clear
  await cad.click("#btn-ai-fix");
  await cad.waitForSelector(".ai-fixes");
  const card = await cad.evaluate(() => document.querySelector(".ai-fixes").innerText);
  check(/R10\s+Resistance\s+330Ω → 1.5kΩ/.test(card) && /there is no part R77/.test(card), "Fix the checks lists the change from the current value and refuses a part that does not exist");
  await cad.click(".ai-fixes [data-apply]");
  await cad.waitForFunction(() => /Checks: \d+ → \d+/.test(document.getElementById("ai-log").innerText), null, { timeout: 60000 });
  const after = await cad.evaluate(() => ({ r: TubeCAD.state.comps.find(k => k.label === "R10").params.r, n: TubeCAD.circuitIssues().length, text: document.getElementById("ai-log").innerText }));
  check(after.r === 1500 && after.n < before && new RegExp(`Checks: ${before} → ${after.n}`).test(after.text), `Apply sets R10 to 1.5 kΩ, re-simulates and reports the Checks (${before} → ${after.n})`);
  await cad.click("#ai-log [data-undo]");
  check(await cad.evaluate(() => TubeCAD.state.comps.find(k => k.label === "R10").params.r) === 330, "Undo takes the change back");

  // Gemini, through Explain
  await cad.evaluate(() => { const s = JSON.parse(localStorage.getItem("tubecad_ai")); s.provider = "gemini"; s.keys.gemini = "AIza-test"; localStorage.setItem("tubecad_ai", JSON.stringify(s)); });
  sent.length = 0;
  await cad.click("#btn-ai-explain");
  await cad.waitForFunction(() => document.querySelectorAll(".ai-msg.answer").length >= 3);
  check(/gemini-3\.1-pro-preview:streamGenerateContent\?alt=sse$/.test(sent[0].url) && sent[0].headers["x-goog-api-key"] === "AIza-test" && /stage by stage/.test(JSON.stringify(sent[0].body.contents)), "Explain asks Gemini with its key");

  // Other (OpenAI-compatible): a local Ollama, no key; Load list, Test, Save, then Explain streamed
  await cad.route("http://localhost:11434/v1/**", async route => {
    const url = route.request().url(), h = { "access-control-allow-origin": "*" };
    if (/\/models$/.test(url)) return route.fulfill({ status: 200, contentType: "application/json", headers: h, body: JSON.stringify({ object: "list", data: [{ id: "qwen3:32b" }, { id: "llama3.3:70b" }] }) });
    const body = JSON.parse(route.request().postData() || "{}");
    sent.push({ provider: "compat", url, headers: route.request().headers(), body });
    const text = /Reply with the single word/.test(JSON.stringify(body)) ? "ready" : "<think>let me see</think>## Input stage\nVL1.1 amplifies.";
    const sse = [text.slice(0, 9), text.slice(9)].map((t, i) => `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: t }, finish_reason: i ? "stop" : null }] })}\n\n`).join("") + "data: [DONE]\n\n";
    await route.fulfill({ status: 200, contentType: "text/event-stream", headers: h, body: sse });
  });
  sent.length = 0;
  await cad.click("#ai-who");
  await cad.click('#ai-providers [data-p="anthropic"]');
  check(await cad.evaluate(() => { const r = id => document.getElementById(id).getBoundingClientRect(); const lab = [...document.querySelectorAll("#ai-modal .ai-form > span")].find(x => x.textContent.trim() === "API key"); return r("ai-base").width === 0 && r("ai-key").width > 200 && r("ai-model").width > 200 && lab && lab.getBoundingClientRect().left < r("ai-key").left && Math.abs(r("ai-key-link").left - r("ai-key").left) < 2; }), "Claude tab hides the base URL; key and model fields are wide and line up under one label column");
  await cad.click('#ai-providers [data-p="compat"]');
  check(await cad.evaluate(() => !document.getElementById("ai-base").closest(".ai-compat").hidden && !document.getElementById("ai-compat-note").hidden && document.querySelectorAll("#ai-services option").length >= 8), "Other shows the base URL with the known services and the note");
  await cad.fill("#ai-base", "http://localhost:11434/v1");
  await cad.click("#btn-ai-list");
  await cad.waitForFunction(() => /2 models/.test(document.getElementById("ai-test-out").textContent));
  await cad.fill("#ai-model", "qwen3:32b");
  await cad.click("#btn-ai-test");
  await cad.waitForFunction(() => /answered: ready/.test(document.getElementById("ai-test-out").textContent));
  check(sent[0].url === "http://localhost:11434/v1/chat/completions" && !sent[0].headers.authorization && sent[0].body.model === "qwen3:32b", "Test asks the local server's Chat Completions without a key");
  await cad.click("#btn-ai-save");
  check(await cad.evaluate(() => /Ollama · qwen3:32b/.test(document.getElementById("ai-who").textContent)), "the tab shows Ollama · qwen3:32b");
  sent.length = 0;
  await cad.click("#btn-ai-explain");
  await cad.waitForFunction(() => /VL1.1 amplifies/.test([...document.querySelectorAll(".ai-msg.answer")].pop().innerText));
  check(sent[0].body.stream === true && sent[0].body.messages[0].role === "system" && /stage by stage/.test(JSON.stringify(sent[0].body.messages)) && !(await cad.evaluate(() => /let me see/.test(document.getElementById("ai-log").innerText))), "Explain streams from the OpenAI-compatible model and leaves its thinking out");
  await cad.click("#btn-ai-clear");
  check(await cad.evaluate(() => !TubeCAD.state.ai.log.length && !!document.querySelector(".ai-chips")), "Clear starts a new conversation");
  await cad.evaluate(() => localStorage.removeItem("tubecad_ai"));
  await cad.unrouteAll({ behavior: "ignoreErrors" });
}

{
  // browser password managers keep out of the app's fields (Vivaldi put a saved login's "admin"
  // into the parts search): key fields in their own forms, every text field marked
  const r = await cad.evaluate(() => {
    const ins = [...document.querySelectorAll("input")].filter(i => ["text", "search", "number", "password"].includes(i.type));
    const pw = ins.filter(i => i.type === "password");
    const s = document.getElementById("pal-search");
    const extra = document.createElement("input"); extra.type = "text"; document.body.appendChild(extra);
    return new Promise(res => setTimeout(() => {
      const out = {
        pw: pw.length, pwInForm: pw.every(i => i.form && i.form.classList.contains("key-form") && i.autocomplete === "new-password"),
        search: !s.form && s.getAttribute("autocomplete") === "off" && s.dataset.lpignore === "true" && s.hasAttribute("data-1p-ignore"),
        unmarked: ins.filter(i => !i.hasAttribute("data-lpignore") || !i.getAttribute("autocomplete") || i.getAttribute("autocomplete") === "on").map(i => i.id || i.className),
        later: extra.getAttribute("autocomplete") === "off" && extra.dataset.lpignore === "true",
      };
      extra.remove(); res(out);
    }, 50));
  });
  check(r.pw >= 2 && r.pwInForm, `key fields sit in their own forms with autocomplete=new-password (${r.pw})`);
  check(r.search, "the parts search is outside any form and marked for password managers to skip");
  check(r.unmarked.length === 0, `every text field is marked against autofill (${r.unmarked.join(", ") || "all"})`);
  check(r.later, "a field added later is marked too");
  // Enter in a key form does not reload the page
  await cad.evaluate(() => { window.__noReload = 1; document.getElementById("ai-modal").hidden = false; });
  await cad.focus("#ai-model"); await cad.keyboard.press("Enter"); await cad.waitForTimeout(200);
  check(await cad.evaluate(() => window.__noReload === 1), "Enter in the AI settings keeps the page");
  await cad.evaluate(() => { document.getElementById("ai-modal").hidden = true; });

  // the message box's top edge: drag up = taller box, shorter conversation; kept; double-click resets
  {
    await cad.evaluate(() => { localStorage.removeItem("tubecad_ai_box"); TubeCAD.ai.show(); });
    const size = () => cad.evaluate(() => ({ box: document.getElementById("ai-ask").offsetHeight, log: document.getElementById("ai-log").offsetHeight, ta: document.getElementById("ai-input").offsetHeight, pane: document.getElementById("ai-pane").clientHeight }));
    const s0 = await size();
    const g = await (await cad.$("#ai-grip")).boundingBox();
    const x = g.x + g.width / 2, y = g.y + g.height / 2;
    await cad.mouse.move(x, y); await cad.mouse.down(); await cad.mouse.move(x, y - 60, { steps: 4 }); await cad.mouse.up();
    const s1 = await size();
    check(s1.box >= s0.box + 50 && s1.ta >= s0.ta + 50 && s1.log <= s0.log - 50, `dragging the message box's top edge up makes the box taller and the conversation shorter (${s0.box}→${s1.box}, log ${s0.log}→${s1.log})`);
    check(await cad.evaluate(() => +localStorage.getItem("tubecad_ai_box") > 0), "the message box's height is kept in the browser");
    await cad.mouse.move(x, y - 60); await cad.mouse.down(); await cad.mouse.move(x, y - 2000, { steps: 4 }); await cad.mouse.up();
    const s2 = await size();
    check(s2.log >= 58 && s2.box <= s2.pane - 58, `the box stops short of the conversation's last 60 px (box ${s2.box}, log ${s2.log})`);
    await cad.dblclick("#ai-grip");
    const s3 = await size();
    check(Math.abs(s3.box - s0.box) <= 1 && (await cad.evaluate(() => localStorage.getItem("tubecad_ai_box"))) === null, "double-click on the edge puts the box back to two lines");
  }
}
