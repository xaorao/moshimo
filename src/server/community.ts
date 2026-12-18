import crypto from "node:crypto";
import { docs } from "./docs";

export interface Collection {
  id: string;
  ownerId: string;
  title: string;
  worldIds: string[];
  createdAt: string;
  [k: string]: unknown;
}

export interface Classroom {
  id: string;
  ownerId: string;
  name: string;
  code: string;
  worldIds: string[];
  memberIds: string[];
  createdAt: string;
  [k: string]: unknown;
}

export interface Prediction {
  id: string;
  classId: string;
  userId: string;
  userName: string;
  worldId: string;
  key: string;
  question: string;
  guess: number;
  actual: number | null;
  correct: boolean | null;
  at: string;
  [k: string]: unknown;
}

export interface Note {
  id: string;
  worldId: string;
  userId: string;
  userName: string;
  progress: number;
  moment: string;
  text: string;
  at: string;
  hidden: boolean;
  [k: string]: unknown;
}

export interface Report {
  id: string;
  targetKind: "world" | "note";
  targetId: string;
  worldId: string;
  reason: string;
  userId: string | null;
  at: string;
  status: "open" | "hidden" | "kept";
  [k: string]: unknown;
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export async function newClassCode(): Promise<string> {
  for (let len = 6; len <= 10; len++) {
    for (let i = 0; i < 20; i++) {
      let c = "";
      for (let j = 0; j < len; j++) c += ALPHABET[crypto.randomInt(ALPHABET.length)];
      if (!(await docs().get("classcodes", c))) return c;
    }
  }
  throw new Error("Could not make a unique class code.");
}

export function clean(text: unknown, max: number): string {
  return String(text ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, max);
}
