// 乐谱。每个空格隔开的一组是一拍，组内的音平分这一拍；- 延长，0 休止，' 高八度，, 低八度。
// 《茉莉花》是流传已久的民歌，其余为本项目原创。

export const TRACKS = {
  jasmine: {
    name: '茉莉花', key: 65, bpm: 72, lead: ['zheng', 'xiao'], beat: 0,
    parts: [
      { melody: "3 35 61' 1'6 | 5 56 5 - | 3 35 61' 1'6 | 5 56 5 - | 5 5 5 35 | 6 6 5 - | 3 23 5 32 | 1 12 1 -", bass: '1 5 1 5 1 6 3 1' },
      { melody: "32 13 2 -3 | 5 61' 5 - | 2 35 23 16, | 5, - 6, 1 | 2 -3 12 16, | 5, - - -", bass: '1 5 2 5 2 5' },
    ],
  },
  table: {
    name: '竹里', key: 62, bpm: 80, lead: ['zheng', 'zheng', 'xiao'], beat: 1,
    parts: [
      { melody: "5 -6 1' - | 6 5 3 - | 5 -6 53 2 | 1 - - - | 2 -3 5 - | 6 53 2 - | 3 -5 23 16, | 1 - - -", bass: '1 6 5 1 2 5 6 1' },
      { melody: "1' -2' 1' 6 | 5 6 5 - | 3 -5 6 1' | 6 - - - | 5 -3 2 3 | 5 65 3 - | 2 -3 21 6, | 1 - - -", bass: '1 5 6 6 2 1 5 1' },
      { melody: "6, 12 3 - | 5 32 1 - | 6, 12 35 32 | 2 - - - | 3 56 1' 65 | 3 5 2 - | 1 23 21 6, | 1 - - -", bass: '6 1 6 2 1 6 5 1' },
    ],
  },
  quiet: {
    name: '听雪', key: 60, bpm: 58, lead: ['xiao', 'zheng'], beat: 0,
    parts: [
      { melody: '6, - 1 2 | 3 - - - | 5 -3 2 1 | 2 - - - | 3 -5 6 - | 5 3 2 - | 1 -2 32 1 | 6, - - -', bass: '6 1 2 5 6 3 5 6' },
      { melody: "6 - 5 6 | 3 - - - | 2 -3 5 3 | 2 - - - | 1 -2 3 5 | 6 53 2 - | 2 -1 6, 1 | 6, - - -", bass: '6 6 2 5 1 6 5 6' },
    ],
  },
  festive: {
    name: '闹春', key: 67, bpm: 112, lead: ['zheng'], beat: 2,
    parts: [
      { melody: "55 35 61' 65 | 3 35 2 - | 33 23 56 53 | 2 26, 1 - | 1'1' 61' 2'1' 65 | 6 1' 5 - | 35 61' 65 32 | 1 1 1 0", bass: '1 5 1 1 6 5 1 1' },
      { melody: "11 23 5 5 | 65 32 1 - | 22 35 6 6 | 1'6 53 2 - | 35 6 1'6 5 | 65 35 2 3 | 56 53 23 16, | 1 1 1 0", bass: '1 1 2 5 6 5 5 1' },
    ],
  },
};

const DEGREE = { 1: 0, 2: 2, 3: 4, 4: 5, 5: 7, 6: 9, 7: 11 };

/** 解析旋律：[{ at, len, semitone }]，单位是拍 */
export function parseMelody(text) {
  const notes = [];
  let beat = 0;
  for (const group of text.split(/[\s|]+/).filter(Boolean)) {
    const marks = group.match(/[0-7][',]*|-/g);
    if (!marks || marks.join('') !== group) throw new Error(`乐谱写错了：${group}`);
    marks.forEach((m, i) => {
      const len = 1 / marks.length;
      if (m === '-') { if (notes.length) notes.at(-1).len += len; return; }
      if (m[0] === '0') return;
      const octave = (m.match(/'/g)?.length ?? 0) - (m.match(/,/g)?.length ?? 0);
      notes.push({ at: beat + i * len, len, semitone: DEGREE[m[0]] + 12 * octave });
    });
    beat += 1;
  }
  return { notes, beats: beat };
}

/** 低音按小节走，返回每小节的根音和一个五度 */
export const parseBass = (text) => text.split(' ').map((d) => DEGREE[d]);
