/**
 * Output formats for the vMix feeds. vMix Data Sources read a flat list of rows (for JSON, an array
 * of objects) and bind title fields to column names, so every value is a plain string and every row
 * of a feed has the same columns, empty when there is nothing to show.
 */
export type VmixRow = Record<string, string>;

export type VmixFormat = 'json' | 'xml' | 'csv';

export function parseFormat(value: string | null): VmixFormat | null {
	const format = value?.toLowerCase() ?? 'json';
	return format === 'json' || format === 'xml' || format === 'csv' ? format : null;
}

const XML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };

function xmlText(value: string): string {
	// Control characters are not allowed in XML 1.0 even when escaped, and names are user input.
	// eslint-disable-next-line no-control-regex
	return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').replace(/[&<>"']/g, (c) => XML_ESCAPES[c]);
}

/** `<rows><row><Name>…</Name></row></rows>`: XPath /rows/row. Column names are ours, so they are valid tags. */
function toXml(rows: VmixRow[]): string {
	const body = rows
		.map(
			(row) =>
				`<row>${Object.entries(row)
					.map(([k, v]) => `<${k}>${xmlText(v)}</${k}>`)
					.join('')}</row>`,
		)
		.join('\n');
	return `<?xml version="1.0" encoding="utf-8"?>\n<rows>\n${body}\n</rows>`;
}

function toCsv(columns: readonly string[], rows: VmixRow[]): string {
	const cell = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
	return [columns.join(','), ...rows.map((row) => columns.map((c) => cell(row[c])).join(','))].join('\r\n');
}

const CONTENT_TYPE: Record<VmixFormat, string> = {
	json: 'application/json; charset=utf-8',
	xml: 'application/xml; charset=utf-8',
	csv: 'text/csv; charset=utf-8',
};

export function feedResponse(rows: VmixRow[], format: VmixFormat): Response {
	const body = format === 'xml' ? toXml(rows) : format === 'csv' ? toCsv(Object.keys(rows[0] ?? {}), rows) : JSON.stringify(rows);
	return new Response(body, { headers: { 'Content-Type': CONTENT_TYPE[format], 'Cache-Control': 'no-store' } });
}
