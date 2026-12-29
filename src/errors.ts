export class UserError extends Error {
  override name = "UserError";
}

export function sentenceFor(error: unknown): string {
  if (error instanceof UserError) return error.message;
  return "The export failed. Live's log has the details.";
}
