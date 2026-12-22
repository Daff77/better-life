export const isModerator = (id: string): boolean => {
  const trimmed = id.trim();
  if (!trimmed) return false;
  return (process.env.BETTER_LIFE_MODERATOR_IDS ?? "")
    .split(",")
    .some(value => value.trim() === trimmed);
};

export const chefIds = (): string[] =>
  (process.env.BETTER_LIFE_CHEF_IDS ?? "")
    .split(",")
    .map(id => id.trim())
    .filter(Boolean);

export const isChef = (id: string): boolean => {
  const trimmed = id.trim();
  if (!trimmed) return false;
  return chefIds().includes(trimmed);
};
