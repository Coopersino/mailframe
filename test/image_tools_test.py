import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from PIL import Image, ImageDraw

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "image_tools.py"


class ImageToolsTest(unittest.TestCase):
    def run_tool(self, *args):
        completed = subprocess.run([sys.executable, str(SCRIPT), *map(str, args)], check=True, capture_output=True, text=True)
        return json.loads(completed.stdout)

    def test_native_jpeg_to_png_preserves_decoded_pixels_and_dimensions(self):
        with tempfile.TemporaryDirectory() as temp:
            source, target = Path(temp) / "native.jpg", Path(temp) / "result.png"
            image = Image.new("RGB", (30, 80), "white")
            ImageDraw.Draw(image).rectangle((2, 6, 20, 70), fill=(10, 130, 90))
            image.save(source, "JPEG")
            info = self.run_tool("png", source, "--output", target)
            self.assertEqual((info["width"], info["height"]), (30, 80))
            with Image.open(source) as original, Image.open(target) as converted:
                self.assertEqual(original.convert("RGB").tobytes(), converted.tobytes())

    def test_stability_comparison_ignores_fixed_system_bars(self):
        with tempfile.TemporaryDirectory() as temp:
            a, b = Path(temp) / "a.png", Path(temp) / "b.png"
            image = Image.new("RGB", (100, 300), "white"); image.save(a)
            ImageDraw.Draw(image).rectangle((0, 0, 100, 10), fill="black"); image.save(b)
            self.assertEqual(self.run_tool("compare", a, "--other", b)["difference"], 0)
            ImageDraw.Draw(image).rectangle((20, 100, 80, 180), fill="black"); image.save(b)
            self.assertGreater(self.run_tool("compare", a, "--other", b)["difference"], 1)


if __name__ == "__main__":
    unittest.main()
