/**
 * The example trove: the notes in ./trove, plus a sample recording, a sample reading and a sample picture made
 * here, so no audio, PDF or image is kept in the repository, and the website's guide as notes (guide.mjs), so Reedlight
 * can be learnt offline. build.mjs writes it to dist/example-trove; Reedlight copies it
 * into the user's Documents when they ask for it (src/main/example.ts).
 */
import { cp, mkdir, writeFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GUIDE_FOLDER, writeGuide } from './guide.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const EXAMPLE_SOURCE = join(here, 'trove');

/** The sample lecture: quiet, with a soft chime at each timestamp the notes link to. 8 kHz, 8-bit mono WAV. */
export function lectureWav(seconds = 80, chimes = [20, 45, 65]) {
	const rate = 8000;
	const n = rate * seconds;
	const buf = Buffer.alloc(44 + n);
	buf.write('RIFF', 0); buf.writeUInt32LE(36 + n, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
	buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(rate, 24);
	buf.writeUInt32LE(rate, 28); buf.writeUInt16LE(1, 32); buf.writeUInt16LE(8, 34); buf.write('data', 36); buf.writeUInt32LE(n, 40);
	buf.fill(128, 44);
	for (const at of chimes) {
		const start = at * rate;
		const len = Math.floor(rate * 0.6);
		for (let i = 0; i < len && start + i < n; i++) {
			const t = i / rate;
			const v = Math.sin(2 * Math.PI * 880 * t) * Math.exp(-t * 6) * 40 + Math.sin(2 * Math.PI * 1320 * t) * Math.exp(-t * 9) * 15;
			buf[44 + start + i] = Math.max(0, Math.min(255, Math.round(128 + v)));
		}
	}
	return buf;
}

/** Text for the sample reading, page by page: an explanation written for the example, not a published work. */
export const READING = [
	[
		'Sample reading for the Reedlight example trove',
		'Steam and the factory',
		'',
		'[1] Steam power did not sweep the country at once. For decades after Watt',
		'improved the engine, most mills were still driven by water wheels, and',
		'many owners saw no reason to change.',
		'',
		'[2] The first engines were used where water could not do the work: pumping',
		'water out of mines, where coal to burn them lay close at hand.',
	],
	[
		'[3] Where coal was cheap, steam was adopted early; where water was',
		'plentiful, mills kept their wheels for decades.',
		'',
		'[4] What steam changed most was where a factory could be. A mill no longer',
		'had to stand beside a fast river: it could be built in a town, near its',
		'workers, its coal and, later, the railway.',
	],
	[
		'[5] In an essay on the factory system, begin with the machines and the',
		'power that drove them, then ask what they changed for those who worked',
		'them.',
		'',
		'[6] Whatever the answer, the change was gradual: the revolution took a',
		'lifetime, not a decade.',
	],
];

/** A small PDF: Helvetica text, pages labelled from `firstLabel` (so links show the printed page). */
export function readingPdf(pages = READING, firstLabel = 101) {
	const esc = (s) => s.replace(/[\\()]/g, (c) => `\\${c}`);
	const objs = [];
	const ids = pages.map((_, i) => 4 + i * 2);
	objs[1] = `<< /Type /Catalog /Pages 2 0 R /PageLabels << /Nums [0 << /S /D /St ${firstLabel} >>] >> >>`;
	objs[2] = `<< /Type /Pages /Kids [${ids.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`;
	objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
	pages.forEach((lines, i) => {
		const body = lines.map((l, j) => `${j === 0 ? '' : 'T* '}(${esc(l)}) Tj`).join('\n');
		const footer = `BT /F1 10 Tf 290 40 Td (${firstLabel + i}) Tj ET`;
		const stream = `BT /F1 12 Tf 16 TL 72 720 Td\n${body}\nET\n${footer}`;
		objs[4 + i * 2] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`;
		objs[5 + i * 2] = `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`;
	});
	let out = '%PDF-1.4\n';
	const offsets = [];
	for (let id = 1; id < objs.length; id++) { offsets[id] = Buffer.byteLength(out); out += `${id} 0 obj\n${objs[id]}\nendobj\n`; }
	const xref = Buffer.byteLength(out);
	out += `xref\n0 ${objs.length}\n0000000000 65535 f \n${offsets.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
	out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
	return Buffer.from(out, 'latin1');
}

/** CRC-32, as PNG chunks need. */
function crc32(buf) {
	let c = ~0;
	for (const b of buf) {
		c ^= b;
		for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
	}
	return ~c >>> 0;
}

/** The sample picture: a soft teal-to-blue gradient with three bands, as an RGB PNG. */
export function samplePng(width = 480, height = 200) {
	const raw = Buffer.alloc((width * 3 + 1) * height);
	for (let y = 0; y < height; y++) {
		const row = y * (width * 3 + 1);
		raw[row] = 0;
		for (let x = 0; x < width; x++) {
			const t = x / (width - 1);
			const band = Math.floor((y / height) * 3);
			const shade = 1 - band * 0.12;
			const i = row + 1 + x * 3;
			raw[i] = Math.round((40 + 60 * t) * shade);
			raw[i + 1] = Math.round((140 - 30 * t) * shade + 40);
			raw[i + 2] = Math.round((150 + 90 * t) * shade);
		}
	}
	const chunk = (type, data) => {
		const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
		const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
		const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
		return Buffer.concat([len, body, crc]);
	};
	const head = Buffer.alloc(13);
	head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head[8] = 8; head[9] = 2; head[10] = 0; head[11] = 0; head[12] = 0;
	return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** Write the whole example trove to `out` (which must not exist yet, or be empty). */
export async function buildExample(out) {
	await mkdir(out, { recursive: true });
	await cp(EXAMPLE_SOURCE, out, { recursive: true });
	await writeFile(join(out, 'Biology', 'Cells', 'Week 3 lecture.wav'), lectureWav());
	await writeFile(join(out, 'History', 'Industrial Revolution', 'Steam and the factory (sample reading).pdf'), readingPdf());
	await mkdir(join(out, 'attachments'), { recursive: true });
	await writeFile(join(out, 'attachments', 'Sample picture.png'), samplePng());
	await writeGuide(join(out, GUIDE_FOLDER));
}
