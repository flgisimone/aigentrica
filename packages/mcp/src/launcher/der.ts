// A minimal DER reader for the Fulcio extensions of a certificate npm has already verified (SEC-150-11, way b): it reads
// lengths and tags, never trusts them past the buffer, and throws on anything it does not expect.

interface Node {
  tag: number;
  /** Where the content starts and ends in the buffer. */
  start: number;
  end: number;
}

function read(buf: Buffer, at: number, limit: number): Node {
  if (at + 2 > limit) throw new Error("DER: truncated");
  const tag = buf[at]!;
  if ((tag & 0x1f) === 0x1f) throw new Error("DER: long tags are not used in certificates");
  let length = buf[at + 1]!;
  let start = at + 2;
  if (length & 0x80) {
    const bytes = length & 0x7f;
    if (bytes === 0 || bytes > 4 || start + bytes > limit) throw new Error("DER: bad length");
    length = 0;
    for (let i = 0; i < bytes; i++) length = length * 256 + buf[start + i]!;
    start += bytes;
  }
  const end = start + length;
  if (end > limit) throw new Error("DER: length past the end");
  return { tag, start, end };
}

function children(buf: Buffer, parent: Node): Node[] {
  const out: Node[] = [];
  for (let at = parent.start; at < parent.end; ) {
    const node = read(buf, at, parent.end);
    out.push(node);
    at = node.end;
  }
  return out;
}

function oid(bytes: Buffer): string {
  if (bytes.length === 0) throw new Error("DER: empty OID");
  const parts = [Math.floor(bytes[0]! / 40), bytes[0]! % 40];
  let value = 0;
  for (const byte of bytes.subarray(1)) {
    value = value * 128 + (byte & 0x7f);
    if (value > Number.MAX_SAFE_INTEGER) throw new Error("DER: OID too large");
    if (!(byte & 0x80)) {
      parts.push(value);
      value = 0;
    }
  }
  return parts.join(".");
}

const SEQUENCE = 0x30;
const EXTENSIONS = 0xa3;
const OID = 0x06;
const OCTET_STRING = 0x04;
const UTF8_STRING = 0x0c;

/** The extensions of an X.509 certificate in DER, by OID, with the bytes of their extnValue. */
export function extensions(cert: Buffer): Map<string, Buffer> {
  const root = read(cert, 0, cert.length);
  if (root.tag !== SEQUENCE || root.end !== cert.length) throw new Error("DER: not a certificate");
  const tbs = children(cert, root)[0];
  if (tbs?.tag !== SEQUENCE) throw new Error("DER: no tbsCertificate");
  const wrapper = children(cert, tbs).find((node) => node.tag === EXTENSIONS);
  const out = new Map<string, Buffer>();
  if (!wrapper) return out;
  const list = children(cert, wrapper)[0];
  if (list?.tag !== SEQUENCE) throw new Error("DER: bad extensions");
  for (const ext of children(cert, list)) {
    const parts = children(cert, ext);
    const id = parts[0];
    const value = parts.at(-1);
    if (id?.tag !== OID || value?.tag !== OCTET_STRING) throw new Error("DER: bad extension");
    const key = oid(cert.subarray(id.start, id.end));
    if (out.has(key)) throw new Error(`DER: extension ${key} twice`);
    out.set(key, cert.subarray(value.start, value.end));
  }
  return out;
}

/** The text of a Fulcio extension: a DER UTF8String (the 1.8 onwards ones) or, for the older ones, the raw bytes. */
export function extensionText(value: Buffer): string {
  if (value[0] === UTF8_STRING) {
    const node = read(value, 0, value.length);
    if (node.end !== value.length) throw new Error("DER: trailing bytes");
    return value.subarray(node.start, node.end).toString("utf8");
  }
  return value.toString("utf8");
}
