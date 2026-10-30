import csv
import hashlib
import importlib.util
import tempfile
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("prepare_ttn", Path(__file__).parents[1] / "tools/prepare-ttn-import.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class PublicImportPreparationTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.folder = Path(self.directory.name)
        self.pdf = self.folder / "source.pdf"
        self.pdf.write_bytes(b"source fixture")
        self.csv = self.folder / "source.csv"
        self.row = {key: "" for key in module.RAW_FIELDS.values()}
        self.row.update(source_page="6", source_row="1", name="Máy tính", quantity_raw="2", original_value_raw="1.897.152")
        self.manifest = dict(sha256=hashlib.sha256(self.pdf.read_bytes()).hexdigest(), source_url=module.SOURCE_URL,
                             source_organization=module.ORGANIZATION, reporting_year=2025, extracted_rows=1, table_structure_warnings=[])
        self.write()

    def write(self):
        with self.csv.open("w", encoding="utf-8-sig", newline="") as stream:
            writer = csv.DictWriter(stream, fieldnames=self.row.keys())
            writer.writeheader(); writer.writerow(self.row)

    def test_repeat_preparation_keeps_ids_and_raw_values_without_inventing_dates_or_prices(self):
        _, first = module.prepare_rows(self.pdf, self.csv, self.manifest)
        _, second = module.prepare_rows(self.pdf, self.csv, self.manifest)
        self.assertEqual(first[0]["Id"], second[0]["Id"])
        self.assertEqual("1.897.152", first[0]["OriginalValueRaw"])
        self.assertEqual("2", first[0]["QuantityRaw"])
        self.assertEqual("", first[0]["RemainingValueRaw"])
        self.assertNotIn("Price", first[0]); self.assertNotIn("Status", first[0]); self.assertNotIn("Bought", first[0])

    def test_changed_pdf_and_wrong_row_count_are_rejected(self):
        self.manifest["extracted_rows"] = 2
        with self.assertRaises(ValueError): module.prepare_rows(self.pdf, self.csv, self.manifest)
        self.manifest["extracted_rows"] = 1
        self.pdf.write_bytes(b"changed source")
        with self.assertRaises(ValueError): module.prepare_rows(self.pdf, self.csv, self.manifest)

    def test_invalid_source_page_is_rejected(self):
        self.row["source_page"] = "159"; self.write()
        with self.assertRaises(ValueError): module.prepare_rows(self.pdf, self.csv, self.manifest)


if __name__ == "__main__":
    unittest.main()
