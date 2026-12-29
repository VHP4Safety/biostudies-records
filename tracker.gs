/**
 * @OnlyCurrentDoc
 * Keeps the BioStudies rows of the RO inventory tracker as tracker.json describes them.
 * Lives at https://github.com/VHP4Safety/biostudies-records: paste it under Extensions > Apps Script, run install() once.
 */
const API = "https://www.ebi.ac.uk/biostudies/api/v1/";
const MODEL = "https://raw.githubusercontent.com/VHP4Safety/biostudies-records/main/tracker.json";
const ACCESSION = /S-[A-Z]+\d+/;

function install() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("sync").timeBased().everyDays(1).atHour(6).create();
  sync();
}

/** A request that fails is tried twice more: EBI refuses connections now and then. */
function get(url) {
  for (let left = 2; ; left--) {
    try {
      return JSON.parse(UrlFetchApp.fetch(url).getContentText());
    } catch (e) {
      if (!left) throw e;
      Utilities.sleep(2000);
    }
  }
}

/** What tracker.json wants in the tracker row of a record; bsmeta.py holds the same rules. */
function expected(model, study, row, today) {
  const facts = {};
  for (const attributes of [study.section.attributes || [], study.attributes || []]) {
    const found = {};
    for (const a of attributes) (found[a.name] = found[a.name] || []).push(String(a.value || "").trim());
    Object.assign(facts, found);
  }
  facts.accno = [study.accno || ""];
  const attached = (study.section.files || []).flat();
  facts.files = attached.map(f => f.path);
  const out = {};
  for (const [column, spec] of Object.entries(model.columns)) {
    if (!spec.from) continue;
    let values = (facts[spec.from] || []).filter(v => v).map(v => (spec.labels || {})[v] || v);
    if (values.length && spec.present) values = [spec.present];
    values = [...new Set(values)].map(v => (spec.prefix || "") + v);
    if (!values.length) values = [spec.default || ""];
    out[column] = spec.many ? values.join(", ") : values[0];
  }
  // The day the newest RO-Crate was written: the YYYYMMDD in a zip's name, a metadata file's Version.
  const dated = attached.filter(f => /ro-?crate/i.test(f.path)).map(f => [f.path, ...(f.attributes || []).filter(a => a.name === "Version").map(a => a.value)].join(" "));
  const stamps = dated.map(d => (d.match(/(?<!\d)(20\d\d)\.?(\d\d)\.?(\d\d)(?!\d)/) || []).slice(1).join("-")).filter(d => d).sort();
  for (const [column, spec] of Object.entries(model.columns)) if (spec.crate_date) out[column] = stamps.length ? stamps[stamps.length - 1] : "";
  const embargo = row.embargo_date || "";
  const have = row.creative_work_status || "";
  const released = (facts.ReleaseDate || [""])[0] <= today;
  // An embargo date that cannot be read leaves the status alone; check-sheet reports the date.
  if (embargo && !/^\d{4}-\d{2}-\d{2}$/.test(embargo)) out.creative_work_status = have;
  // A crate's metadata file describes the data and holds none of it.
  else out.creative_work_status = facts.files.some(p => p !== "ro-crate-metadata.json") && released && embargo <= today ? "Public" : have === "Public" ? "Shared" : have;
  return out;
}

function sync() {
  const model = get(MODEL);
  // One page of 100 studies: page through when the collection outgrows it.
  // Every request comes before the sheet is read, so rows moved meanwhile cannot move the writes.
  const studies = get(API + model.collection + "/search?pageSize=100").hits.map(hit => get(API + "studies/" + hit.accession));
  const sheet = SpreadsheetApp.getActive().getSheets().find(s => s.getSheetId() === model.gid);
  const table = sheet.getDataRange().getDisplayValues().map(cells => cells.map(c => c.trim()));
  const head = table[0];
  const at = name => {
    const c = head.indexOf(name);
    if (c < 0) throw new Error("The tracker has no column " + name);
    return c + 1;
  };
  // The header notes say what each column holds, as the model defines it.
  for (const [name, spec] of Object.entries(model.columns)) {
    const header = sheet.getRange(1, at(name));
    if (spec.note && header.getNote() !== spec.note) header.setNote(spec.note);
  }
  const rowOf = {};
  table.forEach((cells, i) => {
    const acc = cells[at("identifier") - 1].match(ACCESSION);
    if (!acc) return;
    if (acc[0] in rowOf) throw new Error(acc[0] + " is in rows " + (rowOf[acc[0]] + 1) + " and " + (i + 1) + " of the tracker");
    rowOf[acc[0]] = i;
  });
  const today = Utilities.formatDate(new Date(), "Europe/Amsterdam", "yyyy-MM-dd");
  const set = text => [...new Set(text.split(", "))].sort().join("\n");
  let corrected = 0;
  for (const study of studies) {
    if (!(study.accno in rowOf)) rowOf[study.accno] = table.push(head.map(() => "")) - 1;
    const i = rowOf[study.accno];
    const row = Object.fromEntries(head.map((name, c) => [name, table[i][c]]));
    const want = expected(model, study, row, today);
    for (const [name, value] of Object.entries(want)) {
      const same = model.columns[name].many ? set(row[name]) === set(value) : row[name] === value;
      // The apostrophe keeps the value as text: no date or formula is made of it, and a typed column accepts it.
      if (!same) {
        sheet.getRange(i + 1, at(name)).setValue(value && "'" + value);
        corrected++;
      }
    }
  }
  // A range named lastSync shows when the sync last finished, so a sync that stopped running is seen.
  const stamp = SpreadsheetApp.getActive().getRangeByName("lastSync");
  const now = Utilities.formatDate(new Date(), "Europe/Amsterdam", "yyyy-MM-dd HH:mm");
  if (stamp) stamp.setValue("'" + now + ": " + corrected + " cell" + (corrected === 1 ? "" : "s") + " corrected");
}
