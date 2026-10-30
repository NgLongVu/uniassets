"""Prepare a lossless, repeatable import of the approved TTN 2025 source.

This command does not connect to a database. Review the generated SQL and rehearse
it on a restored local backup before applying it with psql --set ON_ERROR_STOP=1.
"""
import argparse
import csv
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
from uuid import UUID, uuid5

SOURCE_URL = "https://www.ttn.edu.vn/attachments/article/7132/TB%20vv%20Cong%20khai%20TSC%202025.pdf"
ORGANIZATION = "Trường Đại học Tây Nguyên"
UNIT = "TTN_PUBLIC_2025"
RAW_FIELDS = {
    "SourceRow": "source_row", "Section": "section", "Name": "name",
    "QuantityRaw": "quantity_raw", "AreaRaw": "area_raw",
    "OriginalValueRaw": "original_value_raw", "RemainingValueRaw": "remaining_value_raw",
    "UsedCorrectPurposeRaw": "used_correct_purpose_raw", "UsedWrongPurposeRaw": "used_wrong_purpose_raw",
    "UnusedRaw": "unused_raw", "BrokenRaw": "broken_raw", "NoteRaw": "note_raw",
}
NAMESPACE = UUID("3d27d47d-465d-4979-b2dc-1760d56818c2")


def prepare_rows(pdf: Path, source_csv: Path, manifest: dict):
    sha = hashlib.sha256(pdf.read_bytes()).hexdigest()
    if sha != manifest["sha256"] or manifest["source_url"] != SOURCE_URL:
        raise ValueError("Source PDF hash or approved URL does not match the manifest")
    if manifest["source_organization"] != ORGANIZATION or manifest["reporting_year"] != 2025:
        raise ValueError("Unexpected source organization or reporting period")
    if manifest.get("table_structure_warnings"):
        raise ValueError("Resolve extraction warnings before import")
    with source_csv.open(encoding="utf-8-sig", newline="") as stream:
        raw = list(csv.DictReader(stream))
    if not raw or len(raw) != manifest["extracted_rows"]:
        raise ValueError("Source row count does not match the manifest")
    timestamp = datetime.now(timezone.utc).isoformat()
    records = []
    for ordinal, source in enumerate(raw, 1):
        if set(source) != set(RAW_FIELDS.values()) | {"source_page"}:
            raise ValueError(f"Unexpected source columns at row {ordinal}")
        page = int(source["source_page"])
        if not 6 <= page <= 158 or not source["source_row"].isdigit() or not source["name"].strip():
            raise ValueError(f"Invalid source identity at row {ordinal}")
        if any(value is None or "\0" in value for value in source.values()):
            raise ValueError(f"Malformed source row {ordinal}")
        row = {"Id": str(uuid5(NAMESPACE, f"{sha}:{ordinal}")), "UnitId": UNIT,
               "SourceUrl": SOURCE_URL, "SourceSha256": sha, "Organization": ORGANIZATION,
               "ReportYear": 2025, "SourcePage": page, "Ordinal": ordinal}
        row.update({target: source[key] for target, key in RAW_FIELDS.items()})
        row["ImportedAt"] = timestamp
        records.append(row)
    return sha, records


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-folder", type=Path, default=Path(".local/import-sources"))
    args = parser.parse_args()
    folder = args.source_folder.resolve()
    root = Path(__file__).resolve().parents[1]
    if not folder.is_relative_to(root / ".local"):
        raise ValueError("Import artifacts must remain under the ignored .local directory")
    manifest = json.loads((folder / "ttn-2025-source-manifest.json").read_text(encoding="utf-8"))
    sha, rows = prepare_rows(folder / "ttn-cong-khai-tai-san-2025.pdf", folder / "ttn-2025-danh-muc-trich-xuat.csv", manifest)
    normalized = folder / "ttn-2025-db-import.csv"
    with normalized.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=rows[0].keys(), quoting=csv.QUOTE_ALL)
        writer.writeheader(); writer.writerows(rows)
    columns = ",".join('"' + name + '"' for name in rows[0])
    csv_path = normalized.as_posix().replace("'", "''")
    sql = f'''\\set ON_ERROR_STOP on
BEGIN;
SET LOCAL lock_timeout = '15s';
SELECT pg_advisory_xact_lock(724002);
DO $$ BEGIN
 IF inet_server_port() <> 55432 OR NOT (current_database() = 'uniassets_dev' OR current_database() ~ '^uniassets_restore_[a-f0-9]{{32}}$') THEN
  RAISE EXCEPTION 'Only the approved local database or a restored rehearsal database is allowed';
 END IF;
 IF EXISTS (SELECT 1 FROM "Units" WHERE "Id"='{UNIT}' AND ("Name" <> 'Đại học Tây Nguyên — hồ sơ công khai 2025' OR "ParentId" <> 'TRUONG')) THEN
  RAISE EXCEPTION 'Source unit identity collision';
 END IF;
END $$;
CREATE TEMP TABLE import_identity ON COMMIT DROP AS
 SELECT (SELECT md5(string_agg(row_to_json(u)::text, '' ORDER BY u."Id")) FROM "AspNetUsers" u) AS users,
 (SELECT md5(string_agg(row_to_json(g)::text, '' ORDER BY g."Id")) FROM "RoleGrants" g) AS grants;
INSERT INTO "Units" ("Id","Name","Type","ParentId","Version")
 VALUES ('{UNIT}','Đại học Tây Nguyên — hồ sơ công khai 2025','school','TRUONG',gen_random_uuid()) ON CONFLICT ("Id") DO NOTHING;
CREATE TEMP TABLE import_rows (LIKE "PublishedAssets" INCLUDING DEFAULTS) ON COMMIT DROP;
\\copy import_rows ({columns}) FROM '{csv_path}' WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
DO $$ BEGIN
 IF (SELECT count(*) FROM import_rows) <> {len(rows)} OR (SELECT count(DISTINCT "Id") FROM import_rows) <> {len(rows)} THEN
  RAISE EXCEPTION 'Source count or duplicate identity mismatch';
 END IF;
 IF EXISTS (SELECT 1 FROM "PublishedAssets" old JOIN import_rows new ON old."SourceSha256"=new."SourceSha256" AND old."Ordinal"=new."Ordinal"
  WHERE (to_jsonb(old)-'ImportedAt') IS DISTINCT FROM (to_jsonb(new)-'ImportedAt')) THEN
  RAISE EXCEPTION 'Previously imported source content differs; refusing to overwrite';
 END IF;
END $$;
INSERT INTO "PublishedAssets" ({columns}) SELECT {columns} FROM import_rows ON CONFLICT ("SourceSha256","Ordinal") DO NOTHING;
DO $$ BEGIN
 IF (SELECT count(*) FROM "PublishedAssets" WHERE "SourceSha256"='{sha}') <> {len(rows)} THEN RAISE EXCEPTION 'Stored source count mismatch'; END IF;
 IF EXISTS (SELECT 1 FROM import_rows incoming LEFT JOIN "PublishedAssets" stored ON incoming."Id"=stored."Id" WHERE stored."Id" IS NULL OR (to_jsonb(incoming)-'ImportedAt') IS DISTINCT FROM (to_jsonb(stored)-'ImportedAt')) THEN
  RAISE EXCEPTION 'Stored source values differ from the approved extraction';
 END IF;
 IF (SELECT users FROM import_identity) IS DISTINCT FROM (SELECT md5(string_agg(row_to_json(u)::text, '' ORDER BY u."Id")) FROM "AspNetUsers" u)
 OR (SELECT grants FROM import_identity) IS DISTINCT FROM (SELECT md5(string_agg(row_to_json(g)::text, '' ORDER BY g."Id")) FROM "RoleGrants" g) THEN
  RAISE EXCEPTION 'Accounts or role grants changed';
 END IF;
END $$;
INSERT INTO "AuditEntries" ("Id","ActorId","Action","EntityType","EntityId","Detail","CreatedAt")
 SELECT gen_random_uuid(),'local-maintenance','import_public_source','Publication','{sha}',
 json_build_object('sourceUrl','{SOURCE_URL}','rows',{len(rows)},'reportYear',2025,'rawValuesPreserved',true,'accountsAndGrantsUnchanged',true)::text,now()
 WHERE NOT EXISTS (SELECT 1 FROM "AuditEntries" WHERE "EntityType"='Publication' AND "EntityId"='{sha}' AND "Action"='import_public_source');
SELECT count(*) AS stored_publication_rows FROM "PublishedAssets" WHERE "SourceSha256"='{sha}';
COMMIT;
'''
    (folder / "ttn-2025-import.sql").write_text(sql, encoding="utf-8")
    print(f"Prepared {len(rows)} rows; original values preserved; no database connection made.")


if __name__ == "__main__":
    main()
