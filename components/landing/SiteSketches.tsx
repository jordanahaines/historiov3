import Image from "next/image";

type Sketch = {
  name: string;
  /** Intrinsic size of the exported file. */
  width: number;
  height: number;
  /** Position as a share of the whole page, so it scales with page height. */
  top: string;
  left: string;
  /** Rendered width in px. */
  size: number;
  rotate: number;
};

// Scattered by hand to look random but stay stable between renders.
const SKETCHES: Sketch[] = [
  {
    name: "pyramids",
    width: 520,
    height: 284,
    top: "1.5%",
    left: "44%",
    size: 220,
    rotate: -4,
  },
  {
    name: "angkor-wat",
    width: 520,
    height: 388,
    top: "9%",
    left: "86%",
    size: 200,
    rotate: 5,
  },
  {
    name: "parthenon",
    width: 520,
    height: 284,
    top: "15%",
    left: "-2%",
    size: 210,
    rotate: 3,
  },
  {
    name: "taj-mahal",
    width: 290,
    height: 520,
    top: "22%",
    left: "58%",
    size: 120,
    rotate: -3,
  },
  {
    name: "colosseum",
    width: 520,
    height: 284,
    top: "29%",
    left: "88%",
    size: 230,
    rotate: -6,
  },
  {
    name: "petra",
    width: 520,
    height: 284,
    top: "36%",
    left: "3%",
    size: 190,
    rotate: 4,
  },
  {
    name: "hagia-sophia",
    width: 520,
    height: 388,
    top: "44%",
    left: "47%",
    size: 180,
    rotate: 2,
  },
  {
    name: "chichen-itza",
    width: 520,
    height: 284,
    top: "51%",
    left: "84%",
    size: 210,
    rotate: 6,
  },
  {
    name: "stonehenge",
    width: 520,
    height: 290,
    top: "58%",
    left: "-1%",
    size: 220,
    rotate: -5,
  },
  {
    name: "timbuktu",
    width: 520,
    height: 284,
    top: "66%",
    left: "62%",
    size: 200,
    rotate: 3,
  },
  {
    name: "pompeii",
    width: 520,
    height: 284,
    top: "73%",
    left: "26%",
    size: 210,
    rotate: -3,
  },
  {
    name: "forbidden-city",
    width: 520,
    height: 284,
    top: "80%",
    left: "87%",
    size: 220,
    rotate: -4,
  },
  {
    name: "constantinople",
    width: 520,
    height: 284,
    top: "88%",
    left: "6%",
    size: 230,
    rotate: 5,
  },
  {
    name: "trafalgar",
    width: 520,
    height: 290,
    top: "94%",
    left: "52%",
    size: 200,
    rotate: -2,
  },
];

/** Faint pen sketches of historical sites scattered behind the whole landing page. */
export function SiteSketches() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 hidden overflow-hidden md:block"
    >
      {SKETCHES.map((sketch) => (
        <Image
          key={sketch.name}
          src={`/landing/sites/${sketch.name}.webp`}
          alt=""
          width={sketch.width}
          height={sketch.height}
          className="absolute h-auto opacity-25"
          style={{
            top: sketch.top,
            left: sketch.left,
            width: sketch.size,
            transform: `rotate(${sketch.rotate}deg)`,
          }}
        />
      ))}
    </div>
  );
}
