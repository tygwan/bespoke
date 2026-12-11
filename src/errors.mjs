export function usageError(message) {
  return Object.assign(new Error(message), { exitCode: 2 });
}
