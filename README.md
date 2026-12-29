# VHP4Safety BioStudies metadata

PageTab records for the [VHP4Safety collection](https://www.ebi.ac.uk/biostudies/vhp4safety/) and `bsmeta`, which checks and submits them.

| path | what |
|---|---|
| `bs_records/` | one JSON per accession, `<dataset>.pagetab.json` until BioStudies issues one; unfilled fields in `bs_records/README.md` |
| `template/` | skeleton and conventions for a new record |
| `bsmeta.py` | the tool, standard library only: `python3 bsmeta.py --help` |
| `tracker.json`, `tracker.gs` | which columns of the RO inventory tracker come from a record, and the sheet script that fills them |

## Typical changes

- **New record:** copy `template/TEMPLATE.pagetab.json` to `bs_records/<dataset>.pagetab.json`, fill the `[DRAFT]` values, `check-terms`, `submit`; the file is renamed to its accession.
- **Edit a record:** change the JSON, `fmt`, `check-terms`, commit, PR, then `submit`.
- **Attach an RO-Crate:** `attach`, then `submit`. A zip is stored as `<accession>_rocrate_<YYYYMMDD>.zip` whatever the local file is called, a crate's metadata file as `ro-crate-metadata.json` with the crate's `Version`. Both go to the folder `<accession>/` of the user area, the record's `RootPath`, because the metadata files of all records share one name.

```sh
python3 bsmeta.py fmt [--check] bs_records/*.json           # canonical JSON layout
python3 bsmeta.py check-terms bs_records/*.json             # ontology terms resolve in OLS4
python3 bsmeta.py check-links bs_records/*.json             # method slugs, CompoundCloud ids, DOIs, bioassay names
python3 bsmeta.py check-sheet bs_records/S-VHPS*.json       # RO inventory tracker matches the records
python3 bsmeta.py check-sheet --deposits <dir> bs_records/S-VHPS*.json   # ... and Shared means <dir>/<accession>/source has files, beside a current copy of the record
python3 bsmeta.py diff bs_records/S-VHPS*.json              # differences from the live record
python3 bsmeta.py login                                     # session id -> ~/.config/bsmeta/session
python3 bsmeta.py attach bs_records/<acc>.json <crate>      # upload a crate's zip or ro-crate-metadata.json and list it under section.files
python3 bsmeta.py submit bs_records/<acc>.json              # blank and [DRAFT] attributes are dropped; no accno = new record
```

Python 3.9 or newer, nothing to install. The tests need pytest: `python3 -m pip install pytest`, then `python3 -m pytest -q`.

## Tracker

`tracker.json` defines every column of the [RO inventory tracker](https://docs.google.com/spreadsheets/d/1UfcQIZaGBU11n6jZtI6BmpCBZLy8IbWMBKr5pAqUwq0/edit#gid=1572306711) (its meaning, its schema.org property where there is one, and its allowed values where they are fixed) and, for those that come from a record, the attribute they come from. `tracker.gs` is the sheet's script (Extensions > Apps Script, run `install()` once): once a day it reads `tracker.json` from `main` and the public records of the collection from BioStudies, corrects those columns and adds a row for a new accession, so a record or model change reaches the sheet within a day (run `sync` in the script editor to have it at once). It sets `creative_work_status` to Public once a data file is attached and `embargo_date` (YYYY-MM-DD) has passed, and turns an earlier Public into Shared; other values are set by hand. A row without an identifier is a Draft, which cannot be Private or Public. It also writes each column's meaning into the header notes, and the time and number of corrected cells of its last finished run into the range named `lastSync`. `check-sheet` reports any cell outside the model, applies the same rules to the records here and reports a file attached before its embargo date; `submit` refuses to send such a record.

CI runs the tests, format check and term check on every push, the full freshness check monthly, and submits only from the manual "Run workflow" trigger (`biostudies` environment with `BIOSTUDIES_LOGIN` and `BIOSTUDIES_PASSWORD`). Findings appear as annotations on the run.
