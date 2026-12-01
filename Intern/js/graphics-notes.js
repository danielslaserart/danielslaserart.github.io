export const noteLabels = {
  clef: "Violinschlüssel", bass: "Bassschlüssel", whole: "Ganze Note", half: "Halbe Note",
  quarter: "Viertelnote", eighth: "Achtelnote", sixteenth: "Sechzehntelnote", wholerest: "Ganze Pause",
  halfrest: "Halbe Pause", rest: "Viertelpause", eighthrest: "Achtelpause", sixteenthrest: "Sechzehntelpause",
  sharp: "Kreuz", flat: "Be", natural: "Auflösungszeichen", bar: "Taktstrich", startbar: "Verlängerter Anfangsstrich",
  doublebar: "Doppelstrich", repeat: "Wiederholungsanfang", endrepeat: "Wiederholungsende",
  arc: "Bogen oben", arcBelow: "Bogen unten", arcLeft: "Bogen links offen", arcRight: "Bogen rechts offen",
  accent: "Akzent", forte: "Forte", dot: "Punkt", fermata: "Fermate"
};

const stems = new Set(["half", "quarter", "eighth", "sixteenth"]);
const eighthFlag = '<path d="M11 -65 Q41 -40 19 -22 Q32 -47 11 -55 Z"/>';
const downwardEighthFlag = '<path d="M-11 65 Q19 40 -3 22 Q10 47 -11 55 Z"/>';
const secondFlag = '<path d="M11 -48 q23 10 10 25 q7 -13 -10 -16 Z"/>';

export function noteMarkup(symbol, stemDown = false) {
  if (!stems.has(symbol)) return symbols[symbol] || "";
  const style = symbol === "half" ? 'fill="none" stroke="black" stroke-width="4"' : 'fill="black"';
  const head = `<ellipse rx="13" ry="8.5" transform="rotate(-20)" ${style}/>`;
  const stem = stemDown
    ? '<path d="M-11 0 V65" stroke="black" stroke-width="3"/>'
    : '<path d="M11 0 V-65" stroke="black" stroke-width="3"/>';
  const flag = symbol === "eighth" || symbol === "sixteenth"
    ? (stemDown ? downwardEighthFlag : eighthFlag) : "";
  return head + stem + flag + (symbol === "sixteenth" ? secondFlag : "");
}

const symbols = {
  bass: '<path d="M-25 16C-17 19-1 7 0-7 0-21-19-24-20-10c6-6 12 3 6 7-7 6-15-2-12-10 4-14 23-15 33-5C21-2 2 17-25 19Z"/><circle cx="18" cy="-13" r="3.5"/><circle cx="18" cy="0" r="3.5"/>',
  sharp: '<path d="M-7-24v48M7-28v48M-15-5l30-7M-15 12l30-7" fill="none" stroke="black" stroke-width="4"/>',
  flat: '<path d="M-5-28v51C21 8 17-9-5 3" fill="none" stroke="black" stroke-width="4"/>',
  natural: '<path d="M-8-24v34l16-6m0 20V-10l-16 6" fill="none" stroke="black" stroke-width="4"/>',
  accent: '<path d="M-18-9 17 0-18 9" fill="none" stroke="black" stroke-width="3"/>',
  sixteenthrest: '<circle cx="-8" cy="-14" r="4"/><circle cx="-12" cy="0" r="4"/><path d="M-8-10q9 4 19-8L-5 26M-12 4q10 3 17-7" fill="none" stroke="black" stroke-width="3"/>',
  startbar: '<path d="M 0 -40 V 100" stroke="black" stroke-width="3"/>',
  doublebar: '<path d="M -4 -40 V 40 M 4 -40 V 40" stroke="black" stroke-width="3"/>',
  endrepeat: '<path d="M 10 -40 V 40" stroke="black" stroke-width="9"/><path d="M 0 -40 V 40" stroke="black" stroke-width="3"/><circle cx="-13" cy="-10" r="3.5"/><circle cx="-13" cy="10" r="3.5"/>',
  arcLeft: '<path d="M -30 0 Q -5 -25 30 -10 Q -5 -17 -30 0 Z"/>',
  arcRight: '<path d="M -30 -10 Q 5 -25 30 0 Q 5 -17 -30 -10 Z"/>',
  arcBelow: '<path d="M -30 0 Q 0 28 30 0 Q 0 17 -30 0 Z"/>',
  eighthrest: '<circle cx="-6" cy="-14" r="5"/><path d="M -6 -10 Q 5 -4 12 -17 L -3 25" fill="none" stroke="black" stroke-width="3"/>',
  halfrest: '<rect x="-13" y="-8" width="26" height="8"/>',
  wholerest: '<rect x="-13" y="0" width="26" height="8"/>',
  whole: '<path fill-rule="evenodd" d="M-16 0a16 9 0 1 0 32 0a16 9 0 1 0-32 0ZM-7 0a7 6 0 1 0 14 0a7 6 0 1 0-14 0Z"/>',
  clef: '<path d="M 4 54 C -24 72 -32 40 -15 34 C 2 28 9 52 -7 55 C 18 56 13 29 5 0 L -5 -57 C -10 -87 13 -113 18 -86 C 27 -56 -12 -32 -23 -12 C -45 25 -4 45 16 24 C 35 1 4 -19 -9 0 C -17 12 -5 22 3 19 C -11 10 -2 -1 9 3 C 25 12 10 32 -9 25 C -35 15 -20 -10 -2 -28 C 17 -49 27 -73 13 -93 C 0 -81 0 -65 4 -43 L 16 30 C 23 62 9 76 -9 66 Z"/>',
  rest: '<path d="M -8 -29 L 11 -9 L -2 6 L 10 22 Q -15 10 -5 30 Q -24 14 -8 9 L -15 0 L 1 -16 Z"/>',
  bar: '<path d="M 0 -40 V 40" stroke="black" stroke-width="3"/>',
  repeat: '<path d="M -10 -40 V 40" stroke="black" stroke-width="9"/><path d="M 0 -40 V 40" stroke="black" stroke-width="3"/><circle cx="13" cy="-10" r="3.5"/><circle cx="13" cy="10" r="3.5"/>',
  arc: '<path d="M -30 0 Q 0 -28 30 0 Q 0 -17 -30 0 Z"/>',
  forte: '<path d="M-14 4h27v4h-27zm8 22Q-1 13 3-10q4-23 17-22 8 1 7 6-1 7-6 4-2-2-1-6-5-3-7 9L5 12q-4 18-14 20-8 1-8-5 0-5 5-5 4 0 4 6 1 0 2-2Z"/>',
  dot: '<circle r="4"/>',
  fermata: '<path d="M -22 0 Q 0 -34 22 0" fill="none" stroke="black" stroke-width="4"/><circle cy="-5" r="4"/>'
};

// Positions from the existing Noten-Editor, in its 1200 × 240 coordinate space.
export const notationPreset = [
  ["startbar", 12, 120], ["clef", 55, 140, .9], ["arc", 119, 94, .7], ["whole", 150, 110],
  ["bar", 225, 120], ["rest", 270, 120], ["forte", 288, 34, .85],
  ["quarter", 350, 70, 1, true], ["quarter", 430, 80, 1, true], ["quarter", 530, 90, 1, true], ["repeat", 592, 120],
  ["quarter", 670, 130], ["quarter", 770, 130], ["quarter", 875, 120],
  ["eighth", 960, 110, 1, true], ["eighth", 1070, 100, 1, true], ["arcLeft", 1128, 78, 1, false, 1.8, .7], ["bar", 1160, 120]
];
