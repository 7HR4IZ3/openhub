/** The confirmation shown before blocking someone, from a post or a profile. */
export function blockQuestion(login: string) {
  return `Block @${login}? You won't see each other's posts, and neither of you can follow, reply to, quote or mention the other.`;
}
