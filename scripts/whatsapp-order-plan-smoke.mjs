import assert from "node:assert/strict";
import { planWhatsAppSupplierOrder as plan } from "../supabase/functions/_shared/whatsapp-order-plan.ts";

const item = {id:"bread",supplierId:"bakery",unitId:"box",name:"Bread",available:true};
const route = {supplierId:"bakery",recipient:"+12025550100",consentForRecipient:"+12025550100",optedOut:false,template:"supplier_order",templateApproved:true};
const ctx = {ownerMaySend:true,items:new Map([["bread",item]]),routes:new Map([["bakery",route]]),nowMs:Date.parse("2026-12-03T05:00:00Z")};
const lines = [{itemId:"bread",quantity:3.5,unitId:"box"}];
const manual = {kind:"manual",account:"rozha",orderId:"test-order",displayedRevision:2,snapshotRevision:2,explicit:true,lines};
const scheduled = {kind:"schedule",account:"rozha",scheduleId:"test-schedule",enabled:true,supplierId:"bakery",time:"08:00",weekdays:[4],approvedAt:"2026-12-02T09:00:00+03:00",lines};

const m = plan(manual,ctx), s = plan(scheduled,ctx);
assert.equal(m.preview,true);
assert.equal(m.jobs[0].lines[0].quantity,3.5);
assert.equal(m.jobs[0].key,"rico:order:test-order:2:bakery");
assert.equal(s.preview,true);
assert.equal(s.jobs[0].key,"rico:schedule:test-schedule:2026-12-03:bakery");
assert.equal(plan(scheduled,{...ctx,nowMs:ctx.nowMs+2*60_000}).jobs[0].key,s.jobs[0].key);
for(const [req,c,reason] of [
  [{...manual,account:"yunis"},ctx,"owner_required"],
  [manual,{...ctx,ownerMaySend:false},"owner_required"],
  [{...manual,explicit:false},ctx,"explicit_order_command_required"],
  [{...manual,displayedRevision:1},ctx,"order_changed"],
  [{...scheduled,enabled:false},ctx,"schedule_off"],
  [scheduled,{...ctx,nowMs:ctx.nowMs+5*60_000},"not_due"],
  [{...scheduled,approvedAt:"2026-12-03T08:00:30+03:00"},ctx,"not_due"],
  [{...scheduled,supplierId:"different"},ctx,"supplier_changed"],
  [{...manual,lines:[...lines,...lines]},ctx,"invalid_line"],
  [{...manual,lines:[{...lines[0],unitId:"kg"}]},ctx,"catalog_changed"],
  [manual,{...ctx,items:new Map([["bread",{...item,available:false}]])},"catalog_changed"],
  [manual,{...ctx,routes:new Map([["bakery",{...route,recipient:"+12025550199"}]])},"supplier_not_opted_in"],
  [manual,{...ctx,routes:new Map([["bakery",{...route,optedOut:true}]])},"supplier_not_opted_in"],
  [manual,{...ctx,routes:new Map([["bakery",{...route,templateApproved:false}]])},"template_not_approved"],
]) assert.deepEqual(plan(req,c),{ok:false,reason});

console.log("WhatsApp order plan PASS: both non-sending triggers, exact quantities and revisions, owner, consent and template checks, Erbil schedule and stable occurrence key");
