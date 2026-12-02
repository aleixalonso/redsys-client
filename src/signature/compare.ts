/** Compare received Ds_Signature values in constant time over their UTF-8 bytes. https://pagosonline.redsys.es/desarrolladores-inicio/documentacion-operativa/firmar-una-operacion/ */
export function constantTimeEqual(a: string, b: string): boolean {
  const left = new TextEncoder().encode(a);
  const right = new TextEncoder().encode(b);
  let difference = left.length ^ right.length;
  for (let i = 0; i < Math.max(left.length, right.length); i++)
    difference |= (left[i] ?? 0) ^ (right[i] ?? 0);
  return difference === 0;
}
