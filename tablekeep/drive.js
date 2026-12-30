/* Backups in Google Drive, through the viewer's own Google Drive connector. */
(function () {
  "use strict";
  const SERVER = "Google Drive", FOLDER = "Tablekeep backups", MIME = "application/vnd.google-apps.folder", PART = 400000;
  let mcp;

  const SAY = {
    needs_reauth: "Google Drive needs you to sign in again. Reconnect it in Claude’s connector settings, then try again.",
    server_not_connected: "Google Drive isn’t connected. Add it in Claude’s connector settings, then try again.",
    approval_required: "Google Drive wasn’t allowed for this page. Try again and choose Allow.",
    consent_required: "Google Drive wasn’t allowed for this page. Try again and choose Allow.",
    blocked_by_policy: "Your Claude settings block this Google Drive action.",
    rate_limited: "Google Drive is getting too many requests. Wait a minute, then try again.",
    server_unavailable: "Google Drive didn’t answer. Check the backup list before trying again.",
    response_too_large: "That backup is too large to read here. Download it from Google Drive and use “Restore from a file”."
  };
  const say = e => SAY[e && e.code] || (e && e.message) || "Google Drive didn’t work this time.";

  async function call(tool, input) {
    if (mcp === undefined) mcp = window.claude ? await window.claude.use("mcp") : null;
    if (!mcp) { mcp = undefined; throw Error("Google Drive can’t be reached from this view. Open Tablekeep in Claude while signed in."); }
    let r;
    try { r = await mcp.callTool(SERVER, tool, input); } catch (e) { throw Object.assign(Error(say(e)), { code: e && e.code }); }
    return r;
  }
  const json = r => r.payload && typeof r.payload === "object" ? r.payload : {};

  // Always look the folder up: one that was moved to the trash must not receive backups.
  async function folder(make, recent) {
    const found = json(await call("search_files", { query: "title = '" + FOLDER + "' and mimeType = '" + MIME + "' and owner = 'me' and trashed = false", excludeContentSnippets: true, pageSize: 10 })).files || [];
    const f = found.filter(f => f.title === FOLDER).sort((a, b) => a.createdTime < b.createdTime ? -1 : 1)[0];
    if (f) return f.id;
    if (recent) return recent; // made moments ago and not in Drive's search yet
    if (!make) return null;
    const d = json(await call("create_file", { title: FOLDER, contentMimeType: MIME }));
    const id = d.id || d.file && d.file.id;
    if (!id) throw Error("Google Drive didn’t confirm the backup folder. Try again.");
    return id;
  }

  async function list(id) {
    const files = [];
    let pageToken;
    for (let i = 0; i < 5; i++) {
      const q = { query: "parentId = '" + id + "' and title contains 'Tablekeep backup' and trashed = false", orderBy: "modifiedTime desc", excludeContentSnippets: true, pageSize: 100 };
      if (pageToken) q.pageToken = pageToken;
      const d = json(await call("search_files", q));
      files.push(...d.files || []);
      if (!(pageToken = d.nextPageToken)) break;
    }
    return TK.listBackups(files);
  }

  function decode(r) {
    const b64 = s => { const b = atob(s.replace(/\s/g, "")); return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(b, c => c.charCodeAt(0))); };
    for (const b of r.content || []) if (b.resource) { if (b.resource.blob) return b64(b.resource.blob); if (b.resource.text) return b.resource.text; }
    const c = json(r).content;
    if (typeof c === "string") try { return b64(c); } catch (e) { /* not base64, so there is no file in this reply */ }
    throw Object.assign(Error("Google Drive’s reply didn’t include the file. Download the backup from Drive and use “Restore from a file”."), { code: "no_file" });
  }
  async function read(ids, step) {
    let s = "";
    for (let i = 0; i < ids.length; i++) { step && step("Reading part " + (i + 1) + " of " + ids.length); s += decode(await call("download_file_content", { fileId: ids[i] })); }
    return s;
  }

  /* Upload, then read the files back and compare. Resolves true when the copy matched,
     false when it was uploaded but could not be read back. */
  async function save(parent, text, step) {
    const parts = TK.splitText(text, PART), now = new Date(), tag = TK.uid("").slice(0, 4), ids = [];
    for (let i = 0; i < parts.length; i++) {
      step("Uploading part " + (i + 1) + " of " + parts.length);
      const d = json(await call("create_file", { title: TK.backupName(now, tag, i + 1, parts.length), textContent: parts[i], contentMimeType: "application/json", disableConversionToGoogleType: true, parentId: parent }));
      ids.push(d.id || d.file && d.file.id);
    }
    if (ids.some(id => !id)) return false;
    step("Checking the copy in Drive");
    let back;
    try { back = await read(ids); } catch (e) { return false; }
    if (back !== text) throw Error("The copy in Drive doesn’t match your data. Try backing up again.");
    return true;
  }

  window.TKDrive = { folder, list, read, save, url: id => "https://drive.google.com/drive/folders/" + encodeURIComponent(id) };
})();
