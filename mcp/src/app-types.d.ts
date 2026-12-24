// The app's modules that the server's types reach import CSS and JSON (vite handles them in the app); the server
// never runs that code, but the type-check follows the imports.
declare module '*.css';
