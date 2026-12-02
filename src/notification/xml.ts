/** Bounds untrusted SIS XML before scanning; 32 KiB accommodates notifications while limiting work. Manual §8.3, pp.44–47. https://canales.redsys.es/canales/ayuda/documentacion/Manual%20integracion%20para%20conexion%20por%20Redireccion.pdf */
export const MAX_XML_BYTES = 32 * 1024;
/** Limits nested element opens before node allocation to prevent excessive recursion. Manual §8.3, pp.44–47. https://canales.redsys.es/canales/ayuda/documentacion/Manual%20integracion%20para%20conexion%20por%20Redireccion.pdf */
export const MAX_XML_DEPTH = 32;

export interface XmlElement {
  readonly name: string;
  readonly attributes: Readonly<Record<string, string>>;
  readonly children: readonly XmlElement[];
  readonly text: string;
  readonly start: number;
  readonly end: number;
}

export type XmlRead =
  | { readonly ok: true; readonly root: XmlElement }
  | {
      readonly ok: false;
      readonly reason: "too-large" | "too-deep" | "forbidden-declaration" | "malformed";
      readonly detail: string;
    };

type FailureReason = Exclude<XmlRead, { ok: true }>["reason"];

class XmlFailure extends Error {
  constructor(
    readonly reason: FailureReason,
    message: string,
  ) {
    super(message);
  }
}

function nameChar(code: number): boolean {
  return (
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122) ||
    (code >= 48 && code <= 57) ||
    code === 45 ||
    code === 46 ||
    code === 58 ||
    code === 95
  );
}

function nameStart(code: number): boolean {
  return nameChar(code) && !(code >= 48 && code <= 57) && code !== 45 && code !== 46;
}

function space(code: number): boolean {
  return code === 32 || code === 9 || code === 10 || code === 13;
}

/** Read the limited XML vocabulary used by SIS SOAP. Declarations with entities or external IDs are rejected; the manual permits a bare DTD header. Manual §8.3, pp.44–47. https://canales.redsys.es/canales/ayuda/documentacion/Manual%20integracion%20para%20conexion%20por%20Redireccion.pdf */
export function readXml(source: string): XmlRead {
  try {
    if (typeof source !== "string") throw new XmlFailure("malformed", "XML must be text");
    if (new TextEncoder().encode(source).length > MAX_XML_BYTES)
      return { ok: false, reason: "too-large", detail: "XML exceeds 32768 UTF-8 bytes" };
    let i = 0;
    const fail = (reason: FailureReason, detail: string): never => {
      throw new XmlFailure(reason, detail);
    };
    const skipSpace = () => {
      while (i < source.length && space(source.charCodeAt(i))) i++;
    };
    const readName = (): string => {
      const start = i;
      if (!nameStart(source.charCodeAt(i))) fail("malformed", "Invalid XML name");
      i++;
      while (i < source.length && nameChar(source.charCodeAt(i))) i++;
      return source.slice(start, i);
    };
    const decode = (raw: string): string => {
      let output = "";
      for (let at = 0; at < raw.length; at++) {
        if (raw.charCodeAt(at) !== 38) {
          output += raw[at];
          continue;
        }
        const end = raw.indexOf(";", at + 1);
        if (end < 0) fail("malformed", "Unterminated entity reference");
        const entity = raw.slice(at + 1, end);
        const predefined: Record<string, string> = {
          amp: "&",
          lt: "<",
          gt: ">",
          quot: '"',
          apos: "'",
        };
        if (Object.hasOwn(predefined, entity)) output += predefined[entity];
        else if (/^#(?:[0-9]+|x[0-9a-fA-F]+)$/.test(entity)) {
          const point =
            entity[1] === "x"
              ? Number.parseInt(entity.slice(2), 16)
              : Number.parseInt(entity.slice(1), 10);
          if (
            !Number.isInteger(point) ||
            point === 0 ||
            point > 0x10ffff ||
            (point >= 0xd800 && point <= 0xdfff) ||
            (point < 32 && point !== 9 && point !== 10 && point !== 13)
          )
            fail("malformed", "Invalid numeric character reference");
          output += String.fromCodePoint(point);
        } else fail("malformed", "Unknown entity reference");
        at = end;
      }
      return output;
    };
    const skipPi = () => {
      const end = source.indexOf("?>", i + 2);
      if (end < 0) fail("malformed", "Unterminated processing instruction");
      i = end + 2;
    };
    const element = (depth: number): XmlElement => {
      if (depth > MAX_XML_DEPTH) fail("too-deep", "XML nesting exceeds 32 elements");
      const start = i++;
      const name = readName();
      const attributes: Record<string, string> = {};
      const children: XmlElement[] = [];
      let text = "";
      while (true) {
        const before = i;
        skipSpace();
        if (source.startsWith("/>", i)) {
          i += 2;
          return { name, attributes, children, text, start, end: i };
        }
        if (source.charCodeAt(i) === 62) {
          i++;
          break;
        }
        if (i === before || i >= source.length) fail("malformed", "Invalid start tag");
        const attr = readName();
        if (Object.hasOwn(attributes, attr)) fail("malformed", "Duplicate attribute");
        skipSpace();
        if (source.charCodeAt(i++) !== 61) fail("malformed", "Attribute needs a value");
        skipSpace();
        const quote = source.charCodeAt(i++);
        if (quote !== 34 && quote !== 39) fail("malformed", "Attribute needs quotes");
        const valueStart = i;
        while (i < source.length && source.charCodeAt(i) !== quote) {
          if (source.charCodeAt(i) === 60) fail("malformed", "Invalid attribute value");
          i++;
        }
        if (i >= source.length) fail("malformed", "Unterminated attribute");
        attributes[attr] = decode(source.slice(valueStart, i++));
      }
      while (i < source.length) {
        if (source.startsWith("</", i)) {
          i += 2;
          if (readName() !== name) fail("malformed", "Mismatched close tag");
          skipSpace();
          if (source.charCodeAt(i++) !== 62) fail("malformed", "Invalid close tag");
          return { name, attributes, children, text, start, end: i };
        }
        if (source.startsWith("<!", i))
          fail("forbidden-declaration", "Markup declaration is forbidden");
        if (source.startsWith("<?", i)) {
          skipPi();
          continue;
        }
        if (source.charCodeAt(i) === 60) {
          children.push(element(depth + 1));
          continue;
        }
        const textStart = i;
        while (i < source.length && source.charCodeAt(i) !== 60) i++;
        text += decode(source.slice(textStart, i));
      }
      return fail("malformed", "Unclosed element");
    };
    skipSpace();
    while (source.startsWith("<?", i)) {
      skipPi();
      skipSpace();
    }
    if (source.startsWith("<!DOCTYPE", i)) {
      i += 9;
      if (!space(source.charCodeAt(i)))
        fail("forbidden-declaration", "Only a bare DOCTYPE is allowed");
      skipSpace();
      readName();
      skipSpace();
      // Only a bare declaration is permitted; an internal subset, SYSTEM, or
      // PUBLIC ID necessarily leaves content before this closing bracket.
      // Manual §8.3, pp.44–47. https://canales.redsys.es/canales/ayuda/documentacion/Manual%20integracion%20para%20conexion%20por%20Redireccion.pdf
      if (source.charCodeAt(i) !== 62)
        fail("forbidden-declaration", "DOCTYPE entities and external IDs are forbidden");
      i++;
      skipSpace();
    }
    while (source.startsWith("<?", i)) {
      skipPi();
      skipSpace();
    }
    if (source.startsWith("<!", i))
      fail("forbidden-declaration", "Markup declaration is forbidden");
    if (source.charCodeAt(i) !== 60) fail("malformed", "Missing root element");
    const root = element(1);
    skipSpace();
    while (source.startsWith("<?", i)) {
      skipPi();
      skipSpace();
    }
    if (source.startsWith("<!", i))
      fail("forbidden-declaration", "Markup declaration is forbidden");
    if (i !== source.length) fail("malformed", "Text or another root follows the root element");
    return { ok: true, root };
  } catch (cause) {
    if (cause instanceof XmlFailure)
      return { ok: false, reason: cause.reason, detail: cause.message };
    return { ok: false, reason: "malformed", detail: "XML could not be read" };
  }
}
