import { z } from "zod";

// The site's Content-Security-Policy forbids eval (script-src has no 'unsafe-eval'). Zod 4 otherwise probes for
// `new Function` to speed up parsing, and the browser reports that blocked probe as a CSP violation. Jitless mode
// skips the probe and parses without generated code (same results, and our payloads are tiny).
// Imported first in main.tsx so it is set before any schema runs.
z.config({ jitless: true });
