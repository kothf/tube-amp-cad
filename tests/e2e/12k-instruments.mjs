// The assistant runs the instruments while it answers: its "[[TOOL]] name {json}" lines are run (the
// oscilloscope on the steady state, the loop gain, a free transient in the Transient tab), each shows as a
// line in the conversation with Show, and the readings go back to it before it answers (a stand-in for the
// provider: no network, no key)
import { cad, check } from "./harness.mjs";

{
  await cad.bringToFront();
  const sent = [];
  const replies = [
    '[[TOOL]] scope {"nets": ["FB L", "NOPE"]}\n[[TOOL]] loop_gain {}\n[[TOOL]] transient {"stop": "3m", "traces": ["FB L"]}',
    "The output is 3.7 Vrms and the loop has 46° of phase margin at the high end."
  ];
  await cad.route("https://api.anthropic.com/**", async route => {
    sent.push(JSON.parse(route.request().postData() || "{}"));
    const text = replies[Math.min(sent.length - 1, replies.length - 1)];
    await route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ content: [{ type: "text", text }], stop_reason: "end_turn" }) });
  });
  await cad.evaluate(() => { localStorage.setItem("tubecad_ai", JSON.stringify({ provider: "anthropic", keys: { anthropic: "sk-ant-test" } })); TubeCAD.state.ai.log = []; TubeCAD.ai.render(); });
  if (!await cad.evaluate(() => TubeCAD.state.comps.some(k => k.label === "VL2"))) {   // run on its own: example 06
    cad.once("dialog", d => d.accept().catch(() => {}));
    await cad.evaluate(() => TubeCAD.openExample(TubeCAD.EXAMPLES.find(x => /^06-/.test(x.file))));
  }
  await cad.waitForFunction(() => TubeCAD.state.comps.some(k => k.label === "VL2") && !TubeCAD.state.sim.busy && TubeCAD.state.sim.result, null, { timeout: 60000 });
  await cad.evaluate(() => TubeCAD.ai.ask("How much signal is at the output and is the feedback loop stable?"));
  await cad.waitForFunction(() => /46° of phase margin/.test(document.getElementById("ai-log").innerText), null, { timeout: 120000 });
  const sys = JSON.stringify(sent[0].system);
  check(/# Instruments you can run/.test(sys) && /\[\[TOOL\]\] name/.test(sys) && /loop_gain/.test(sys), "the assistant is told the instruments it can run and how to ask for them");
  const lines = await cad.evaluate(() => [...document.querySelectorAll("#ai-log .ai-msg.tool")].map(e => e.innerText.replace(/\s+/g, " ")));
  check(lines.length === 3 && /Oscilloscope/.test(lines[0]) && /Loop gain/.test(lines[1]) && /Transient/.test(lines[2]) && lines.every(l => /done in/.test(l) && /Show/.test(l)), `each run is a line in the conversation, done, with Show (${lines.join(" | ")})`);
  const back = sent.length > 1 ? sent[1].messages.map(m => JSON.stringify(m.content)).join("\n") : "";
  check(sent.length === 2 && /Readings from the instruments you ran/.test(back) && /FB L: DC .* AC 3\.\d+Vrms/.test(back) && /NOPE: no such net/.test(back), "the scope's readings (and a net it does not know) go back to the assistant");
  check(/Loop broken at R5/.test(back) && /phase margin \d+°/.test(back) && /Transient from the operating point to 3ms/.test(back), `so do the loop gain's margins and the transient's figures${/Loop broken at R5/.test(back) && /Transient from the operating point/.test(back) ? "" : `: ${back.slice(back.indexOf("## loop_gain"), back.indexOf("## loop_gain") + 600)}`}`);
  check(await cad.evaluate(() => !document.getElementById("ai-log").innerText.includes("[[TOOL]]")), "the tool lines themselves are not shown as an answer");
  // the readings open under their line, and Show opens the instrument's tab
  await cad.locator("#ai-log .ai-msg.tool summary .ai-tool-name").first().click();
  check(await cad.evaluate(() => /Steady state over/.test(document.querySelector("#ai-log .ai-msg.tool details[open] pre").innerText)), "a line opens to the readings the assistant got");
  await cad.evaluate(() => [...document.querySelectorAll("#ai-log .ai-msg.tool")].find(e => /Transient/.test(e.innerText)).querySelector("[data-show]").click());
  check(await cad.evaluate(() => document.querySelector(".dock-tab[aria-selected=true]").dataset.tab === "transient" && TubeCAD.state.tran.traces.some(t => t.expr === "FB L")), "Show opens the Transient tab with the assistant's run");
  // a follow-up question still has the readings
  replies.push("Same as before.");
  await cad.evaluate(() => TubeCAD.ai.ask("And the THD?"));
  await cad.waitForFunction(() => /Same as before/.test(document.getElementById("ai-log").innerText), null, { timeout: 60000 });
  check(/Readings taken while answering/.test(JSON.stringify(sent[sent.length - 1].messages)), "a follow-up question carries the earlier readings");
  await cad.evaluate(() => { localStorage.removeItem("tubecad_ai"); TubeCAD.toggleBom(true, "ai"); });
  await cad.unrouteAll({ behavior: "ignoreErrors" });
}
