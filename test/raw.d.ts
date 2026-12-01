declare module "*.sql?raw" {
  const sql: string;
  export default sql;
}

declare module "*.toml?raw" {
  const text: string;
  export default text;
}
declare module "*.yml?raw" {
  const text: string;
  export default text;
}
declare module "*.md?raw" {
  const text: string;
  export default text;
}
// Vite's import.meta.glob, used by test/site.test.ts to read the website's files (ticket 75).
interface ImportMeta {
  glob(pattern: string, options?: { query?: string; import?: string; eager?: boolean }): Record<string, unknown>;
}
