import { expect, test } from "vitest";
import { MAX_XML_BYTES, readXml } from "./xml";

test("reads names, attributes, children, text, and literal offsets", () => {
  const source = '  <Message id="a"><Request>hello<Part>world</Part>!</Request></Message>  ';
  const result = readXml(source);
  expect(result.ok).toBe(true);
  if (!result.ok) return;
  expect(result.root.name).toBe("Message");
  expect(result.root.attributes).toEqual({ id: "a" });
  expect(result.root.children[0]?.text).toBe("hello!");
  expect(result.root.children[0]?.children[0]?.text).toBe("world");
  expect(source.slice(result.root.start, result.root.end)).toBe(source.trim());
});

test("decodes the five predefined entities and decimal and hex references", () => {
  const result = readXml('<M a="&quot;&apos;">&amp;&lt;&gt;&quot;&apos;&#65;&#x42;</M>');
  expect(result).toMatchObject({ ok: true, root: { text: "&<>\"'AB", attributes: { a: "\"'" } } });
});

test("accepts a bare DOCTYPE before the root", () => {
  expect(readXml("<!DOCTYPE Message><Message/>")).toMatchObject({
    ok: true,
    root: { name: "Message" },
  });
});

test.each([
  '<!DOCTYPE Message [<!ENTITY x "boom">]><Message/>',
  '<!DOCTYPE Message [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;&a;&a;">]><Message>&b;</Message>',
  '<!DOCTYPE Message SYSTEM "http://example.invalid/x.dtd"><Message/>',
  '<!DOCTYPE Message PUBLIC "id" "http://example.invalid/x.dtd"><Message/>',
  "<!-- comment --><Message/>",
  "<![CDATA[body]]><Message/>",
  '<!ENTITY x "boom"><Message/>',
])("rejects forbidden declaration %s", (source) => {
  expect(readXml(source)).toMatchObject({ ok: false, reason: "forbidden-declaration" });
});

test.each([
  "<Envelope><Body></Body>",
  "<Message></Other>",
  "outside<Message/>",
  "<Message/>&boom;",
  "<Message>&boom;</Message>",
  "<Message a='1' a='2'/>",
  "<Message a/>",
  "<Message>&#0;</Message>",
  "<Message>&#xD800;</Message>",
  "<Message/><Other/>",
])("rejects malformed XML %s", (source) => {
  expect(readXml(source)).toMatchObject({ ok: false, reason: "malformed" });
});

test("limits nesting to 32 element opens", () => {
  const nested = (count: number) => "<x>".repeat(count) + "</x>".repeat(count);
  expect(readXml(nested(32)).ok).toBe(true);
  expect(readXml(nested(200))).toMatchObject({ ok: false, reason: "too-deep" });
});

test("measures the UTF-8 byte limit before scanning", () => {
  const exact = `<M>${"x".repeat(MAX_XML_BYTES - 7)}</M>`;
  expect(new TextEncoder().encode(exact).length).toBe(MAX_XML_BYTES);
  expect(readXml(exact).ok).toBe(true);
  expect(readXml(exact.replace("</M>", "x</M>"))).toMatchObject({ ok: false, reason: "too-large" });
});

test.each([
  "",
  "<",
  "<<<",
  "&",
  "<!DOCTYPE",
  "<?xml",
  "<a>&#x110000;</a>",
  "<a><!ELEMENT x ANY></a>",
])("never throws for hostile input %s", (source) => expect(() => readXml(source)).not.toThrow());
