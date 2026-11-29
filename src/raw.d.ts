/** Vite's "?raw" imports: a file's text (used for the crafting guides in src/data/guides). */
declare module "*.md?raw" { const text: string; export default text; }
