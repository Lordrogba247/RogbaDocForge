/**
 * Derive up to two uppercase initials for an avatar circle.
 * Prefers the user's name; falls back to the email local part.
 * Examples: "Aderogba Adedapo" -> "AA", "John Miller" -> "JM",
 * "Mary-Jane" -> "MJ", "john.miller@example.com" -> "JM", "Ada" -> "A".
 */
export function getInitials(user) {
  const name = typeof user?.name === "string" ? user.name.trim() : "";
  const email = typeof user?.email === "string" ? user.email.trim() : "";

  const source = name || email.split("@")[0] || "";
  if (!source) return "?";

  // Split on whitespace and common email separators, keeping hyphenated
  // name parts together so "Mary-Jane Watson" reads as M + W.
  const words = source.split(/[\s._+]+/).filter(Boolean);
  if (words.length === 0) return "?";

  const firstLetter = (word) => {
    const match = word.match(/\p{L}/u);
    return match ? match[0].toUpperCase() : "";
  };

  if (words.length === 1) {
    // Single word: a hyphenated name gives both parts ("Mary-Jane" -> "MJ"),
    // otherwise just the first letter ("Ada" -> "A").
    const hyphenParts = words[0].split("-").filter(Boolean);
    if (hyphenParts.length > 1) {
      const initials = (firstLetter(hyphenParts[0]) + firstLetter(hyphenParts[hyphenParts.length - 1])).slice(0, 2);
      return initials || "?";
    }
    return firstLetter(words[0]) || "?";
  }

  const initials = firstLetter(words[0]) + firstLetter(words[words.length - 1]);
  return initials.slice(0, 2) || "?";
}
