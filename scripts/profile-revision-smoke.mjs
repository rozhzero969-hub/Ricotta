import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { transformSync } from "esbuild";

const source = readFileSync(new URL("../supabase/functions/api/index.ts", import.meta.url), "utf8");
const start = source.indexOf("async function readPeople(");
const end = source.indexOf("async function readAccount(", start);
const code = transformSync(source.slice(start, end), { loader: "ts" }).code;
const rows = [
  { id: "rozha", display_name: "Test owner", photo_v: 4, bio: "Hello", role_label: null, photo: "data:image/jpeg;base64,AAAA" },
  { id: "yunis", display_name: null, photo_v: 5, bio: null, role_label: "Night shift", photo: null },
  { id: "ahmad", display_name: null, photo_v: 0, bio: null, role_label: null, photo: null },
];
const app = table => {
  assert.equal(table, "accounts");
  return { select: columns => {
    assert.equal(columns, "id,display_name,photo_v,bio,role_label", "No JPEGs in bootstrap metadata");
    return { in: async () => ({ data: rows.map(row => Object.fromEntries(columns.split(",").map(k => [k, row[k]]))) }) };
  } };
};
const readPeople = Function("app", code + "\nreturn readPeople;")(app);
assert.deepEqual(await readPeople(), {
  rozha: { name: "Test owner", photoV: 4, bio: "Hello", role: null },
  yunis: { name: null, photoV: 5, bio: null, role: "Night shift" },
  ahmad: { name: null, photoV: 0, bio: null, role: null },
});
console.log("Profile API returns saved, deleted and initial photo revisions without JPEGs");
