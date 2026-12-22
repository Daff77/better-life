let account = "signed-out";
let revision = 0;

export function encodeAccountScope(email?: string): string {
  const normalized = email?.trim().toLowerCase() || "signed-out";
  return Array.from(normalized)
    .map((c) => c.codePointAt(0)!.toString(16))
    .join("-");
}

export function setAccountScope(email?: string) {
  const next = email?.trim().toLowerCase() || "signed-out";
  if (next !== account) {
    account = next;
    revision++;
  }
}

export function accountRevision() {
  return revision;
}

export function accountStorageKeyFor(email: string | undefined, base: string) {
  return `${base}_account_${encodeAccountScope(email)}`;
}

export function accountStorageKey(base: string) {
  return `${base}_account_${encodeAccountScope(account)}`;
}
