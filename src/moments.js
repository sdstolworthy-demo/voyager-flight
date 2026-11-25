import config from "../game.config.json";

// Mission log: real Voyager 1 moments, replayed on a fast clock (seconds of play).
// The 1 light-day milestone (60 s) is handled in world.js.
export const MOMENTS = [
  { at: 10, title: "1979 · JUPITER", text: "Voyager 1 finds volcanoes on Io.", planet: "jupiter" },
  { at: 22, title: "1980 · SATURN", text: "A close pass of Titan flings it out of the planets.", planet: "saturn" },
  { at: 34, title: "1990 · PALE BLUE DOT", text: "It looks back: Earth is less than one pixel.", planet: "earth", discs: 5 },
  { at: 46, title: "2012 · HELIOPAUSE", text: "It leaves the Sun's bubble. Interstellar space!", effect: "interstellar" },
  { at: 95, title: "2030s · POWER FADES", text: "Its nuclear power cells weaken. Instruments go quiet." },
  { at: 130, title: "~2300 · OORT CLOUD", text: "A shell of icy bodies. Comets everywhere!", effect: "oort" },
  { at: 200, title: "~40,000 AD · GLIESE 445", text: "It drifts within 1.6 light-years of another star.", planet: "star" },
];

// Oort cloud: comets spawn this much more often.
export const OORT_COMET_SCALE = config.oortCometScale;
