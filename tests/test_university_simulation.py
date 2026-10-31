"""Classification boundaries that must never turn non-room assets into equipment."""
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location(
    "simulation", Path(__file__).resolve().parents[1] / "tools/build-university-simulation.py"
)
simulation = importlib.util.module_from_spec(spec)
spec.loader.exec_module(simulation)


class SimulationClassificationTests(unittest.TestCase):
    def test_software_and_vehicle_categories_survive_another_snapshot(self):
        self.assertEqual("software", simulation.classify("Bản quyền quản lý", "Phần mềm")[0])
        self.assertEqual("vehicle", simulation.classify("Xe phục vụ công tác", "Phương tiện")[0])
        self.assertEqual("vehicle", simulation.classify("Ô tô con", "Phương tiện vận tải")[0])

    def test_medical_and_laboratory_furniture_terms_are_specialist_equipment(self):
        for name in ["Bàn mổ đa năng", "Tủ an toàn sinh học", "Tủ cấy vi sinh"]:
            self.assertEqual("equipment", simulation.classify(name, "Máy móc")[0])
        self.assertEqual("furniture", simulation.classify("Bàn làm việc", "Thiết bị")[0])

    def test_real_estate_does_not_follow_device_keywords(self):
        self.assertEqual("building", simulation.classify("Nhà máy phát điện", "Nhà / công trình")[0])
        self.assertEqual("land", simulation.classify("Khu thí nghiệm", "Đất")[0])


if __name__ == "__main__":
    unittest.main()
