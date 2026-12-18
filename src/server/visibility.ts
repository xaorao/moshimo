import { docs } from "./docs";

export async function hiddenIds(): Promise<Set<string>> {
  return new Set((await docs().list("hiddenworlds")).map((h) => h.id));
}

export async function isHidden(id: string): Promise<boolean> {
  return !!(await docs().get("hiddenworlds", id));
}
