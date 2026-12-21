"""Deterministic image IO for native Samsung captures; never redraws email content."""
import argparse
import json
from pathlib import Path
from PIL import Image, ImageChops, ImageStat

MAX_PIXELS = 64_000_000
Image.MAX_IMAGE_PIXELS = MAX_PIXELS


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("operation", choices=["info", "png", "compare"])
    parser.add_argument("input")
    parser.add_argument("--output")
    parser.add_argument("--other")
    args = parser.parse_args()
    with Image.open(args.input) as image:
        if image.width > 16384 or image.height > 65535 or image.width * image.height > MAX_PIXELS:
            raise ValueError("Image exceeds safe size limits")
        image.load()
        result = {"width": image.width, "height": image.height, "format": image.format}
        if args.operation == "png":
            if not args.output:
                raise ValueError("--output required")
            Path(args.output).parent.mkdir(parents=True, exist_ok=True)
            # PNG stores decoded native pixels; no resizing, cropping or synthesized content.
            image.convert("RGB").save(args.output, "PNG")
        elif args.operation == "compare":
            if not args.other:
                raise ValueError("--other required")
            with Image.open(args.other) as other:
                if image.size != other.size:
                    raise ValueError("Screen size changed while scrolling")
                # Ignore the clock and fixed system/navigation bars when checking a stable top.
                box = (int(image.width * .06), int(image.height * .12), int(image.width * .94), int(image.height * .78))
                a = image.crop(box).convert("RGB").resize((120, 180))
                b = other.crop(box).convert("RGB").resize((120, 180))
                result["difference"] = sum(ImageStat.Stat(ImageChops.difference(a, b)).mean) / 3
        print(json.dumps(result))


if __name__ == "__main__":
    main()
