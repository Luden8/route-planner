/** What a driver can do, what a vehicle has, what a stop asks for: short names, matched without regard to case. */
export const MAX_SKILLS = 20
export const MAX_SKILL_LEN = 50

/** "Fridge, hazmat" as a list: trimmed, without empty names and repeats. */
export function parseSkills(text: string): string[] {
  const out: string[] = []
  for (const name of text.split(/[,;\n]/).map((s) => s.trim().slice(0, MAX_SKILL_LEN))) {
    if (name && !out.some((o) => o.toLowerCase() === name.toLowerCase())) out.push(name)
  }
  return out.slice(0, MAX_SKILLS)
}

export const formatSkills = (skills: string[]) => skills.join(', ')
