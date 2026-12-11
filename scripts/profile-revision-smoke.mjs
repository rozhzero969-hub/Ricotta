import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { transformSync } from "esbuild";

const source = readFileSync(new URL("../supabase/functions/api/index.ts", import.meta.url), "utf8");
const start = source.indexOf("async function readPeople(");
const end = source.indexOf("async function readAccount(", start);
const code = transformSync(source.slice(start, end), { loader: "ts" }).code;
const rows = [
  { id: "rozha", display_name: "Test owner", photo_v: 4, photo: "data:image/jpeg;base64,AAAA" },
  { id: "yunis", display_name: null, photo_v: 5, photo: null },
  { id: "ahmad", display_name: null, photo_v: 0, photo: null },
];
const app = table => {
  assert.equal(table, "accounts");
  return { select: columns => {
    assert.equal(columns, "id,display_name,photo_v", "No JPEGs in bootstrap metadata");
    return { in: async () => ({ data: rows.map(row => Object.fromEntries(columns.split(",").map(k => [k, row[k]]))) }) };
  } };
};
const readPeople = Function("app", code + "\nreturn readPeople;")(app);
assert.deepEqual(await readPeople(), {
  rozha: { name: "Test owner", photoV: 4 },
  yunis: { name: null, photoV: 5 },
  ahmad: { name: null, photoV: 0 },
});
console.log("Profile API returns saved, deleted and initial photo revisions without JPEGs");
