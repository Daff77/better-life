export const isModerator = (id: string): boolean => {
  const trimmed = id.trim();
  if (!trimmed) return false;
  return (process.env.BETTER_LIFE_MODERATOR_IDS ?? "")
    .split(",")
    .some(value => value.trim() === trimmed);
};
