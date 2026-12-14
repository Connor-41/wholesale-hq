import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  assignLead,
  buildLedgerFromSlack,
  commitAssignment,
  managerById,
  nextManager,
  normalizePhone,
  slackMention,
} from "./leadRouting.js";

const corrections = [
  {
    leadId: "6b1c5c19c3c2b6dd1af6339a",
    phone: "2527679193",
    managerId: "dylan",
    reason: "Dylan was already calling Carrie Cooke.",
  },
];

test("normalizes US numbers to 10 digits", () => {
  assert.equal(normalizePhone("+1 (252) 767-9193"), "2527679193");
  assert.equal(normalizePhone("+12527679193"), "2527679193");
  assert.equal(normalizePhone("not a phone"), "");
});

test("alternates new sellers and never adds a second manager", () => {
  let ledger = { corrections: [], assignments: [] };
  const phones = ["2521111111", "2522222222", "2523333333", "2524444444"];
  const owners = [];

  for (const [index, phone] of phones.entries()) {
    const result = assignLead(ledger, {
      leadId: `lead-${index}`,
      phone,
      seller: `Seller ${index}`,
      at: String(1_700_000_000 + index),
    });
    assert.equal(result.reason, "split");
    owners.push(result.manager.id);
    ledger = commitAssignment(ledger, result);
  }

  assert.deepEqual(owners, ["jack", "dylan", "jack", "dylan"]);
  assert.equal(ledger.assignments.length, 4);

  const again = assignLead(ledger, { leadId: "lead-1", phone: "2522222222" });
  assert.equal(again.manager.id, "dylan");
  assert.equal(again.created, false);
  assert.equal(commitAssignment(ledger, again).assignments.length, 4);

  const sameSellerNewProperty = assignLead(ledger, {
    leadId: "different-property",
    phone: "+1 252-222-2222",
  });
  assert.equal(sameSellerNewProperty.manager.id, "dylan");
  assert.equal(sameSellerNewProperty.created, false);
});

test("a correction keeps one manager even when the original mention was the other person", () => {
  const slack = [
    "[2026-12-11 20:31:41 UTC] (ts: 1797021101.537969) <@U09TU37R2F3>: Hey team — a new lead just arrived in REsimpli.",
    "- Address: 122 Wichita Way, Louisburg, NC 27549",
    "- Seller / contact: Carrie Cooke",
    "- Phone: +1 252-767-9193",
    "- Link: https://dashboard.resimpli.com/leads/details?leadsId=6b1c5c19c3c2b6dd1af6339a",
    "<@U09T8Q7649H>",
    "[2026-12-14 19:36:17 UTC] (ts: 1797276977.723219) <@U09TU37R2F3>: Hey team — a new lead just arrived in REsimpli. <@U09T8Q7649H>",
    "- Address: 132 Stella Ct, Morrisville, NC 27560",
    "- Seller / contact: Justin Santhanam",
    "- Phone: +1 (919) 587-6555",
    "- Link: https://dashboard.resimpli.com/leads/details?leadsId=6b2044807e58e5610a7e99e2",
  ].join("\n");

  const ledger = buildLedgerFromSlack(slack, corrections);
  assert.equal(ledger.assignments.length, 2);
  assert.equal(ledger.corrections[0].phoneHash.length, 64);
  assert.equal(ledger.corrections[0].phone, undefined);
  const carrie = ledger.assignments.find(
    (row) => row.leadId === "6b1c5c19c3c2b6dd1af6339a",
  );
  assert.equal(carrie.managerId, "dylan");
  assert.equal(carrie.phone, undefined);
  assert.equal(nextManager(ledger).id, "dylan");

  const repeat = assignLead(ledger, {
    leadId: "6b1c5c19c3c2b6dd1af6339a",
    phone: "+1 252-767-9193",
    seller: "Carrie Cooke",
  });
  assert.equal(repeat.manager.id, "dylan");
  assert.equal(repeat.created, false);
  assert.equal(slackMention(repeat.manager), "<@U0BE3323V7F>");
});

test("posted history has one manager per seller and the next lead is Dylan", () => {
  const ledger = JSON.parse(
    readFileSync(new URL("../data/lead-assignments.json", import.meta.url)),
  );
  const byPhone = new Map();
  const byLead = new Map();
  for (const row of ledger.assignments) {
    assert.ok(row.managerId === "jack" || row.managerId === "dylan");
    assert.equal(row.phone, undefined);
    assert.equal(row.seller, undefined);
    assert.equal(row.address, undefined);
    if (row.phoneHash) {
      assert.equal(byPhone.get(row.phoneHash) || row.managerId, row.managerId);
      byPhone.set(row.phoneHash, row.managerId);
    }
    if (row.leadId) {
      assert.equal(byLead.get(row.leadId) || row.managerId, row.managerId);
      byLead.set(row.leadId, row.managerId);
    }
  }

  const carrie = assignLead(ledger, {
    leadId: "6b1c5c19c3c2b6dd1af6339a",
    phone: "2527679193",
  });
  assert.equal(carrie.manager.id, "dylan");
  assert.equal(managerById("jack").name, "Jack Foley");
  assert.equal(nextManager(ledger).id, "dylan");
});
