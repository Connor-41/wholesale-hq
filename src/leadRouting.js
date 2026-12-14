/** One acquisition manager per seller lead, split evenly between Jack and Dylan. */

import { createHash } from "node:crypto";

export const MANAGERS = [
  { id: "jack", name: "Jack Foley", slackId: "U09T8Q7649H" },
  { id: "dylan", name: "Dylan Orcutt", slackId: "U0BE3323V7F" },
];

const MANAGER_IDS = new Set(MANAGERS.map((manager) => manager.slackId));

export function managerById(id) {
  const manager = MANAGERS.find((candidate) => candidate.id === id);
  if (!manager) throw new Error(`Unknown acquisition manager: ${id}`);
  return manager;
}

export function slackMention(manager) {
  return `<@${manager.slackId}>`;
}

export function normalizePhone(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("1")) return digits.slice(1);
  if (digits.length === 10) return digits;
  return "";
}

export function phoneHash(phone) {
  const normalized = normalizePhone(phone);
  if (!normalized) return "";
  return createHash("sha256").update(normalized).digest("hex");
}

function sameLead(assignment, leadId, hash) {
  if (leadId && assignment.leadId && assignment.leadId === leadId) return true;
  if (hash && assignment.phoneHash && assignment.phoneHash === hash) return true;
  return false;
}

function correctionHash(correction) {
  if (correction.phoneHash) return correction.phoneHash;
  return phoneHash(correction.phone);
}

function correctionFor(ledger, leadId, hash) {
  return (ledger.corrections || []).find((correction) => {
    if (correction.leadId && leadId && correction.leadId === leadId) return true;
    const hashed = correctionHash(correction);
    return Boolean(hashed && hash && hashed === hash);
  });
}

export function nextManager(ledger) {
  const ordered = [...(ledger.assignments || [])]
    .filter((assignment) => assignment.at != null && assignment.managerId)
    .sort((a, b) => Number(a.at) - Number(b.at));
  const last = ordered[ordered.length - 1];
  if (!last) return MANAGERS[0];
  const index = MANAGERS.findIndex((manager) => manager.id === last.managerId);
  if (index < 0) return MANAGERS[0];
  return MANAGERS[(index + 1) % MANAGERS.length];
}

/**
 * Pick the single acquisition manager for a seller lead.
 * An existing lead id, seller phone, or recorded correction always wins,
 * so a second manager is never added.
 */
export function assignLead(ledger, lead) {
  const leadId = String(lead.leadId || "").trim();
  const hash = lead.phoneHash || phoneHash(lead.phone);
  const correction = correctionFor(ledger, leadId, hash);
  if (correction) {
    return {
      manager: managerById(correction.managerId),
      reason: "existing",
      created: false,
    };
  }

  const existing = (ledger.assignments || []).find((assignment) =>
    sameLead(assignment, leadId, hash),
  );
  if (existing) {
    return {
      manager: managerById(existing.managerId),
      reason: "existing",
      created: false,
    };
  }

  const manager = nextManager(ledger);
  return {
    manager,
    reason: "split",
    created: true,
    assignment: {
      leadId,
      phoneHash: hash,
      managerId: manager.id,
      at: lead.at || String(Date.now() / 1000),
    },
  };
}

export function commitAssignment(ledger, result) {
  if (!result.created || !result.assignment) return ledger;
  const assignment = result.assignment;
  const hash = assignment.phoneHash || "";
  const leadId = assignment.leadId || "";
  const already = (ledger.assignments || []).some((row) =>
    sameLead(row, leadId, hash),
  );
  if (already) return ledger;
  return {
    ...ledger,
    assignments: [...(ledger.assignments || []), { ...assignment, phoneHash: hash }],
  };
}

const HEADER =
  /^\[(?<posted>[^\]]+)\] \(ts: (?<ts>\d+(?:\.\d+)?)\) <@(?<author>[A-Z0-9]+)>: (?<body>.*)$/;

export function parseLeadPosts(text) {
  const posts = [];
  let current = null;
  for (const line of String(text).split("\n")) {
    const header = line.match(HEADER);
    if (header) {
      if (current) posts.push(current);
      current = { at: header.groups.ts, lines: [header.groups.body] };
    } else if (current) {
      current.lines.push(line);
    }
  }
  if (current) posts.push(current);

  return posts.map(parsePost).filter(Boolean);
}

function firstManagerMention(text) {
  const ids = [...text.matchAll(/<@(U[A-Z0-9]+)>/g)].map((match) => match[1]);
  return ids.find((id) => MANAGER_IDS.has(id)) || "";
}

function parsePost(post) {
  const text = post.lines.join("\n");
  if (!/new lead/i.test(text)) return null;
  const slackId = firstManagerMention(text);
  const manager = MANAGERS.find((candidate) => candidate.slackId === slackId);
  if (!manager) return null;
  const leadMatch = text.match(/leadsId=([a-f0-9]{8,})/i);
  const phoneMatch = text.match(/^- Phone:\s*(.+)$/m);
  return {
    leadId: leadMatch?.[1] || "",
    phoneHash: phoneHash(phoneMatch?.[1] || ""),
    managerId: manager.id,
    at: post.at,
  };
}

export function buildLedgerFromSlack(text, corrections = []) {
  const parsed = parseLeadPosts(text).sort((a, b) => Number(a.at) - Number(b.at));
  const assignments = [];

  for (const post of parsed) {
    const leadId = post.leadId;
    const hash = post.phoneHash;
    const correction = corrections.find((item) => {
      if (item.leadId && leadId && item.leadId === leadId) return true;
      const hashed = correctionHash(item);
      return Boolean(hashed && hash && hashed === hash);
    });
    const managerId = correction ? correction.managerId : post.managerId;
    const existing = assignments.find((row) => sameLead(row, leadId, hash));
    if (existing) {
      if (!existing.leadId && leadId) existing.leadId = leadId;
      if (!existing.phoneHash && hash) existing.phoneHash = hash;
      if (correction) existing.managerId = correction.managerId;
      continue;
    }
    assignments.push({
      leadId,
      phoneHash: hash,
      managerId,
      at: post.at,
    });
  }

  return {
    corrections: corrections.map((correction) => ({
      leadId: correction.leadId || "",
      phoneHash: correctionHash(correction),
      managerId: correction.managerId,
      reason: correction.reason || "",
    })),
    assignments,
  };
}
