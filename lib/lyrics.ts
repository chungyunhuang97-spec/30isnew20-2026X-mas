// 〈We Wish You a Merry Christmas〉公版歌曲。每個音：[音節, 音高(MIDI), 拍數, 所屬單字序號]
export type Note = [string, number, number, number];
export type Line = { text: string; words: string[]; notes: Note[] };

const D4 = 62, E4 = 64, Fs4 = 66, G4 = 67, A4 = 69, B4 = 71, C5 = 72, D5 = 74;

const wish = (a: number, b: number, c: number, d: number, e: number, f: number, g: number): Note[] => [
  ['We', a, 1, 0], ['wish', b, 1, 1], ['you', b, .5, 2], ['a', c, .5, 3],
  ['Mer', d, .5, 4], ['ry', e, .5, 4], ['Christ', f, 1, 5], ['mas', g, 1, 5],
];
const wishWords = ['We', 'wish', 'you', 'a', 'Merry', 'Christmas'];
const happy: Note[] = [['And', D4, .5, 0], ['a', D4, .5, 1], ['Hap', E4, 1, 2], ['py', A4, 1, 2], ['New', Fs4, 1, 3], ['Year', G4, 2, 4]];
const happyWords = ['And', 'a', 'Happy', 'New', 'Year'];

export const LINES: Line[] = [
  { text: 'We wish you a Merry Christmas', words: wishWords, notes: wish(D4, G4, A4, G4, Fs4, E4, E4) },
  { text: 'We wish you a Merry Christmas', words: wishWords, notes: wish(E4, A4, B4, A4, G4, Fs4, D4) },
  { text: 'We wish you a Merry Christmas', words: wishWords, notes: wish(D4, B4, C5, B4, A4, G4, E4) },
  { text: 'And a Happy New Year', words: happyWords, notes: happy },
  {
    text: 'Good tidings we bring to you and your kin',
    words: ['Good', 'tidings', 'we', 'bring', 'to', 'you', 'and', 'your', 'kin'],
    notes: [['Good', D4, 1, 0], ['ti', G4, 1, 1], ['dings', G4, 1, 1], ['we', G4, 1, 2], ['bring', Fs4, 2, 3],
      ['to', Fs4, 1, 4], ['you', G4, 1, 5], ['and', Fs4, 1, 6], ['your', E4, 1, 7], ['kin', D4, 2, 8]],
  },
  {
    text: 'Good tidings for Christmas',
    words: ['Good', 'tidings', 'for', 'Christmas'],
    notes: [['Good', A4, 1, 0], ['ti', B4, 1, 1], ['dings', A4, 1, 1], ['for', G4, 1, 2], ['Christ', D5, 1, 3], ['mas', D4, 1, 3]],
  },
  { text: 'And a Happy New Year', words: happyWords, notes: happy },
];

/** 把一句的音符攤平到 seconds 秒內，回傳每個音的開始時間與長度 */
export function timeline(line: Line, seconds: number) {
  const total = line.notes.reduce((a, n) => a + n[2], 0);
  const beat = (seconds * 0.94) / total; // 留一點尾巴
  let t = 0;
  return line.notes.map(([syl, midi, beats, word]) => {
    const item = { syl, midi, start: t, dur: beats * beat, word };
    t += beats * beat;
    return item;
  });
}
