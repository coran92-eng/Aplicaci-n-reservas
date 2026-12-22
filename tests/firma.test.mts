// Firma de los avisos de Resend (formato Svix). `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { firmaValida } from "../src/lib/firma-webhook.ts";

const clave = Buffer.from("clave-de-prueba-para-los-avisos");
const secreto = "whsec_" + clave.toString("base64");
const cuerpo = '{"type":"email.bounced"}';
const ahora = 1_798_000_000;
const firmar = (id: string, ts: number, c = cuerpo) => "v1," + createHmac("sha256", clave).update(`${id}.${ts}.${c}`).digest("base64");
const caso = (extra: Partial<Parameters<typeof firmaValida>[0]> = {}) =>
  firmaValida({ secreto, id: "msg_1", timestamp: String(ahora), firmas: firmar("msg_1", ahora), cuerpo, ahoraSeg: ahora, ...extra });

test("acepta un aviso bien firmado, aunque venga con varias firmas", () => {
  assert.equal(caso(), true);
  assert.equal(caso({ firmas: "v1,otra== " + firmar("msg_1", ahora) }), true);
});

test("rechaza un aviso con el cuerpo cambiado, sin firma o con otra clave", () => {
  assert.equal(caso({ cuerpo: '{"type":"email.complained"}' }), false);
  assert.equal(caso({ firmas: null }), false);
  assert.equal(caso({ secreto: "whsec_" + Buffer.from("otra").toString("base64") }), false);
});

test("rechaza un aviso de hace más de cinco minutos", () => {
  assert.equal(caso({ ahoraSeg: ahora + 301 }), false);
});
