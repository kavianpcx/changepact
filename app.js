"use strict";
(() => {
  const $ = id => document.getElementById(id);
  const fields = ["before", "after", "contract"];
  const display = $("status"), rows = $("rows"), save = $("save");
  const demo = [
    { service: {port: 3000, debug: false}, release: {version: "1.2.0", track: "stable"}, labels: {owner: "infra"} },
    { service: {port: 8080, debug: true}, release: {version: "1.2.0", track: "stable"}, labels: {owner: "platform"} },
    { allow: ["/service/port"], allowUnder: ["/labels"], require: ["/release/version"] },
  ];
  let result = null;
  const versions = new Map(), pending = new Set();
  const advance = id => {
    const next = (versions.get(id) || 0) + 1;
    versions.set(id, next);
    return next;
  };
  const setPending = (id, value) => {
    if (value) pending.add(id); else pending.delete(id);
    $("run").disabled = !!pending.size;
  };
  const cancelReads = () => fields.forEach(id => { advance(id); setPending(id, false); });
  function resetResult(message = "No comparison yet.", kind = "") {
    result = null;
    display.textContent = message;
    display.dataset.kind = kind;
    rows.replaceChildren();
    rows.hidden = true;
    $("limit").hidden = true;
    save.disabled = true;
    for (const id of ["allowed", "unexpected", "missing"]) $(id).textContent = "0";
  }
  function render() {
    const data = ChangePact.check(...fields.map(id => $(id).value));
    result = data;
    display.dataset.kind = data.pass ? "ok" : "bad";
    display.textContent = data.pass ? "Contract passed." : "Contract not met. Review the unexpected or missing changes.";
    for (const id of ["allowed", "unexpected", "missing"]) $(id).textContent = data.counts[id];
    const records = [
      ...data.changes.filter(x => !x.allowed).map(x => [x.path, "Unexpected " + x.op, "bad"]),
      ...data.missing.map(path => [path, "Required change missing", "missing"]),
      ...data.changes.filter(x => x.allowed).map(x => [x.path, "Allowed " + x.op, ""]),
    ];
    const frag = document.createDocumentFragment();
    for (const [path, status, kind] of records.slice(0, 300)) {
      const li = document.createElement("li"), code = document.createElement("code"), tag = document.createElement("span");
      code.textContent = path || "(root)";
      tag.className = "tag";
      tag.dataset.kind = kind;
      tag.textContent = status;
      li.append(code, tag); frag.append(li);
    }
    $("limit").textContent = "Showing the first 300 entries. The optional path receipt contains all entries.";
    $("limit").hidden = records.length <= 300;
    rows.hidden = !records.length;
    rows.replaceChildren(frag);
    save.disabled = false;
  }
  function run() {
    if (pending.size) return;
    try { render(); }
    catch (error) { resetResult(error.message, "bad"); }
  }
  for (const id of fields) {
    $(id).addEventListener("input", () => { advance(id); setPending(id, false); resetResult("Inputs changed. Check again to refresh the receipt."); });
    $(id + "-file").addEventListener("change", async event => {
      const file = event.target.files[0];
      event.target.value = "";
      if (!file) return;
      const job = advance(id);
      setPending(id, true);
      resetResult("Reading local file…");
      try {
        if (file.size > ChangePact.LIMIT) throw new Error("File exceeds the 512 KiB limit.");
        const text = new TextDecoder("utf-8", {fatal: true}).decode(await file.arrayBuffer());
        if (job !== versions.get(id)) return;
        $(id).value = text;
        resetResult("Local file loaded. Check changes when ready.");
      } catch (error) {
        if (job !== versions.get(id)) return;
        resetResult(error instanceof TypeError ? "File must contain valid UTF-8." : "Could not load file. Use a UTF-8 JSON file under 512 KiB.", "bad");
      } finally {
        if (job === versions.get(id)) setPending(id, false);
      }
    });
  }
  $("clear").addEventListener("click", () => {
    cancelReads();
    for (const id of fields) $(id).value = "";
    $("paths").checked = false;
    resetResult();
    $("before").focus();
  });
  $("example").addEventListener("click", () => {
    cancelReads();
    fields.forEach((id, i) => { $(id).value = JSON.stringify(demo[i], null, 2); });
    $("paths").checked = false;
    run();
  });
  $("run").addEventListener("click", run);
  save.addEventListener("click", () => {
    if (!result) return;
    const body = JSON.stringify(ChangePact.receipt(result, !$("paths").checked), null, 2) + "\n";
    const url = URL.createObjectURL(new Blob([body], {type: "application/json"}));
    const a = document.createElement("a");
    a.href = url; a.download = "changepact-receipt.json"; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
})();
